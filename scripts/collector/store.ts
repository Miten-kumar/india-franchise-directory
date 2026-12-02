import pg from "pg";
import { createHash } from "node:crypto";
import { slugify, brandSchema } from "../../lib/catalog";
import { searchText } from "../../lib/search";
import { operatorFor } from "./operators";
import { match, nameKey } from "./identity";
import type { Category, Identity, Lead, Result, Task } from "./types";
export const hash = (s: string) => createHash("sha256").update(s).digest("hex");
export function taskKey(t: Task) {
  if (t.kind === "entity" && t.lead?.entity)
    return hash(JSON.stringify(["entity", t.lead.entity]));
  return hash(
    JSON.stringify([
      t.kind,
      t.url,
      t.query,
      t.page ?? 0,
      t.lead?.slug,
      t.lead?.name,
      t.lead?.url,
      t.lead?.source,
    ]),
  );
}
export function leadKey(l: Lead) {
  return hash(JSON.stringify([nameKey(l.name ?? ""), l.url ?? "", l.source]));
}
export async function connect() {
  const url =
    process.env.COLLECTOR_DATABASE_URL ||
    "postgresql://postgres:postgres@127.0.0.1:55422/postgres";
  const db = new pg.Client({
    connectionString: url,
    application_name: "franchisedekho-collector",
    connectionTimeoutMillis: 12000,
  });
  await db.connect();
  await db.query("set role franchise_collector");
  return db;
}
export async function identities(db: pg.Client): Promise<Identity[]> {
  return (
    await db.query(`with aliases as (
 select brand_slug,name from private.collection_aliases union select brand_slug,supplied->>'brand_name' from public.brand_research_intake
 ) select slug,profile->>'name' name,profile->>'website' website,
 array(select name from aliases where brand_slug=b.slug and name is not null) aliases from public.brands b order by slug`)
  ).rows;
}
export async function dbSeeds(
  db: pg.Client,
  mode: string,
  sources: string[],
  category?: Category,
): Promise<Task[]> {
  const tasks: Task[] = [];
  if (mode === "discover") return tasks;
  if (sources.includes("catalog")) {
    const rows = (
      await db.query(
        `select slug,profile from public.brands where ($1::text is null or profile->>'category'=$1) order by slug`,
        [category ?? null],
      )
    ).rows;
    for (const b of rows) {
      const p = b.profile,
        domain = new URL(p.website).hostname.replace(/^www\./, "");
      const src = p.sources.find(
        (s: { url: string }) =>
          new URL(s.url).hostname.replace(/^www\./, "") === domain &&
          /franchis|partner/i.test(s.url),
      );
      const lead: Lead = {
        slug: b.slug,
        name: p.name,
        url: src?.url ?? p.website,
        category: p.category,
        source: p.website,
        official: true,
      };
      tasks.push({ kind: mode === "deduplicate" ? "match" : "official", lead });
    }
  }
  if (sources.includes("candidates")) {
    const rows = (
      await db.query(
        `select brand_name,category,candidate_source_url from public.research_candidates
 where ($1::text is null or category=$1) order by brand_name,candidate_source_url`,
        [category ?? null],
      )
    ).rows;
    for (const r of rows)
      tasks.push({
        kind: mode === "deduplicate" ? "match" : "official",
        lead: {
          name: r.brand_name,
          category: r.category ?? undefined,
          source: r.candidate_source_url,
          url: r.candidate_source_url,
        },
      });
  }
  if (
    sources.includes("leads") ||
    (sources.includes("nsi") && ["verify", "enrich"].includes(mode))
  ) {
    const leads = (
      await db.query(
        "select payload from private.collection_leads where ($1::text is null or payload->>'category'=$1 or not payload?'category') and ($2 or discovered_at like 'https://nsi.guide/%') order by checked_at nulls first,key",
        [category ?? null, sources.includes("leads")],
      )
    ).rows;
    for (const { payload: l } of leads)
      tasks.push({
        kind: l.url && mode !== "deduplicate" ? "official" : "match",
        url: operatorFor(l)?.source,
        lead: l,
      });
  }
  return tasks;
}
export async function enqueue(db: pg.Client, id: string, tasks: Task[]) {
  if (!tasks.length) return;
  const items = tasks.map((t) => ({ key: taskKey(t), payload: t }));
  await db.query(
    `insert into private.collection_tasks(run_id,key,payload)
 select $1,key,payload from jsonb_to_recordset($2) as x(key text,payload jsonb) on conflict do nothing`,
    [id, JSON.stringify(items)],
  );
}
async function leadRow(db: pg.Client, l: Lead) {
  const key = leadKey(l);
  const inserted = await db.query(
    `insert into private.collection_leads(key,name,url,discovered_at,payload)
 values($1,$2,$3,$4,$5) on conflict do nothing`,
    [key, l.name ?? null, l.url ?? null, l.source, l],
  );
  return { key, inserted: inserted.rowCount === 1 };
}
export async function record(
  db: pg.Client,
  t: Task,
  r: Result,
  mode: string,
  rows: Identity[],
  category?: Category,
  searchLookup = false,
) {
  const children = [...(r.tasks ?? [])];
  const events: { event: string; details: Record<string, unknown> }[] = [];
  for (const l of r.leads ?? []) {
    const { key, inserted } = await leadRow(db, l);
    const identity = match(l, rows);
    if (identity.ambiguous)
      await db.query(
        "update private.collection_leads set possible_matches=$2,verification=case when verification='unverified' then 'ambiguous' else verification end where key=$1",
        [key, identity.candidates],
      );
    else if (identity.slug)
      await db.query(
        "update private.collection_leads set brand_slug=coalesce(brand_slug,$2) where key=$1",
        [key, identity.slug],
      );
    events.push({
      event: "discovered",
      details: {
        name: l.name,
        url: l.url,
        inserted,
        possible: identity.candidates,
        match: identity.slug,
      },
    });
    if (mode !== "discover")
      children.push({ kind: l.url ? "official" : "match", lead: l });
  }
  if (!t.lead) {
    if (r.reason)
      events.push({
        event: "unverified",
        details: { reason: r.reason, url: t.url },
      });
    return { children, events };
  }
  const l = t.lead,
    { key } = await leadRow(db, l),
    e = r.evidence;
  const identity = match(
    e ? { ...l, name: e.profile.name } : l,
    mode === "deduplicate" ? rows.filter((b) => b.slug !== l.slug) : rows,
  );
  let action = "unverified",
    reason = r.reason ?? "Missing first-party Indian franchise evidence",
    slug = identity.slug;
  let verified = false;
  if (identity.ambiguous) {
    action = "ambiguous";
    reason = "Identity requires review";
  } else if (t.kind === "match" || mode === "discover") {
    action = slug
      ? "matched"
      : mode === "deduplicate"
        ? "distinct"
        : "discovered";
    reason = slug ? "Existing identity" : "Discovery only";
    if (slug && mode !== "deduplicate")
      await db.query(
        "update private.collection_leads set brand_slug=coalesce(brand_slug,$2) where key=$1",
        [key, slug],
      );
    if (t.kind === "match" && mode !== "deduplicate" && mode !== "discover") {
      const b = rows.find((b) => b.slug === slug);
      if (b)
        children.push({
          kind: "official",
          lead: { ...l, slug: b.slug, official: true, url: b.website },
        });
      else if (l.entity && /^Q\d+$/.test(l.entity))
        children.push({
          kind: "entity",
          lead: l,
          url:
            "https://www.wikidata.org/wiki/Special:EntityData/" +
            l.entity +
            ".json",
        });
      else if (
        !identity.ambiguous &&
        searchLookup &&
        process.env.BRAVE_SEARCH_API_KEY &&
        process.env.COLLECTOR_SEARCH_STORAGE === "allowed" &&
        l.name
      )
        children.push({
          kind: "search",
          query: l.name + " official franchise India",
          page: 0,
        });
    }
  } else if (e && (!category || category === e.profile.category)) {
    const profile = {
      ...e.profile,
      website: e.profile.website ?? rows.find((b) => b.slug === slug)?.website,
    };
    const target = slug ?? slugify(searchText(profile.name!));
    const parsed = brandSchema.safeParse({
      ...profile,
      slug: target,
      models: profile.models ?? [],
      locations: e.geography?.locations ?? [],
      territories: e.geography?.territories ?? [],
      sources: [
        {
          label: "Official franchise programme",
          url: e.url,
          checked: new Date().toISOString().slice(0, 10),
        },
      ],
    });
    if (!parsed.success || (!slug && rows.some((b) => b.slug === target))) {
      action = "ambiguous";
      reason = "Invalid or conflicting profile identity";
    } else {
      const result =
        mode === "verify"
          ? {
              action: "verified",
              fields: Object.fromEntries(
                Object.keys(profile).map((k) => [k, "proposed"]),
              ),
            }
          : (
              await db.query(
                "select private.collector_save($1,$2,$3,$4) result",
                [target, profile, e.url, !slug],
              )
            ).rows[0].result;
      action = result.action;
      if (mode !== "verify") slug = target;
      verified = true;
      reason = "Official Indian franchise programme";
      const fields: Record<string, unknown> = {
        ...profile,
        programme: e.programme,
      };
      if (profile.models?.length) {
        const terms =
          mode === "verify"
            ? {}
            : (
                await db.query(
                  "select private.collector_model_fields($1,$2,$3) as fields",
                  [target, JSON.stringify(profile.models), e.url],
                )
              ).rows[0].fields;
        for (const model of profile.models)
          for (const [key, value] of Object.entries(model)) {
            if (key === "name" || key === "source" || value == null) continue;
            const field = "models." + model.name + "." + key;
            fields[field] = value;
            result.fields[field] =
              result.fields.models === "applied"
                ? "applied"
                : (terms[field] ?? "proposed");
            if (action === "matched" && terms[field] === "applied")
              action = "updated";
          }
      }
      for (const kind of ["locations", "territories"] as const) {
        for (const observation of e.geography?.[kind] ?? []) {
          const field = kind + "." + observation.state + "." + observation.city;
          const disposition =
            mode === "verify"
              ? "proposed"
              : (
                  await db.query(
                    "select private.collector_location($1,$2,$3) disposition",
                    [target, kind, observation],
                  )
                ).rows[0].disposition;
          fields[field] = observation;
          result.fields[field] = disposition;
          if (action === "matched" && disposition === "applied")
            action = "updated";
        }
      }
      for (const [field, value] of Object.entries(fields)) {
        await db.query(
          `insert into private.collection_fields(lead_key,field,evidence_url,value,disposition) values($1,$2,$3,$4,$5)
 on conflict(lead_key,field,evidence_url) do update set value=excluded.value,disposition=case
 when excluded.disposition='proposed' and private.collection_fields.value=excluded.value then private.collection_fields.disposition
 when excluded.disposition='proposed' and private.collection_fields.disposition in ('applied','corroborated','staged') then 'staged'
 else excluded.disposition end,checked_at=now()`,
          [
            key,
            field,
            e.url,
            JSON.stringify(value),
            result.fields[field] ?? "evidence",
          ],
        );
      }
      events.push({
        event: "official_evidence",
        details: { slug, url: e.url, fields: result.fields, values: fields },
      });
    }
  } else if (e) {
    reason = "Outside requested industry";
  }
  // Discovery/dedup passes must never erase a prior check.
  if (
    action === "ambiguous" &&
    (mode === "discover" || mode === "deduplicate" || t.kind === "match")
  ) {
    await db.query(
      "update private.collection_leads set possible_matches=$2,reason=$3,verification=case when verification='official_evidence' then verification else 'ambiguous' end where key=$1",
      [key, identity.candidates, reason],
    );
  } else if (t.kind === "official" && mode !== "discover") {
    await db.query(
      `update private.collection_leads set name=coalesce($2,name),verification=$3,brand_slug=$4,possible_matches=$5,reason=$6,checked_at=now() where key=$1 and not ($7 and verification='official_evidence')`,
      [
        key,
        e?.profile.name ?? l.name,
        verified
          ? "official_evidence"
          : action === "ambiguous"
            ? "ambiguous"
            : "unverified",
        slug ?? null,
        identity.candidates,
        reason,
        r.unavailable ?? false,
      ],
    );
  }
  events.push({
    event: action,
    details: {
      name: e?.profile.name ?? l.name,
      url: l.url,
      slug,
      reason,
      matches: identity.candidates,
    },
  });
  return { children, events };
}

const pendingStages = `with quota as (select greatest(search_budget-search_requests,0) available from private.collection_runs where id=$1),
            stages as (
              select paid,available,(select private.collection_stage(payload) from private.collection_tasks
                where run_id=$1 and status='pending' and ((payload->>'kind')='search')=paid
                order by private.collection_stage(payload),key limit 1) stage
              from quota cross join (values(false),(true)) flags(paid) where not paid or available>0
            )`;
export async function nextWave(db: pg.Client, id: string, size: number) {
  return (
    await db.query(
      pendingStages +
        `
select j.key,j.payload,j.attempts from stages s cross join lateral (
              select key,payload,attempts from private.collection_tasks where run_id=$1 and status='pending'
                and ((payload->>'kind')='search')=s.paid and private.collection_stage(payload)=s.stage
                and available_at<=clock_timestamp() order by key limit (case when s.paid then least(s.available,$2) else $2 end)
            ) j where s.stage=(select min(stage) from stages) order by j.key limit $2`,
      [id, size],
    )
  ).rows;
}
export async function nextWake(db: pg.Client, id: string) {
  return (
    await db.query(
      pendingStages +
        `
 select extract(epoch from min(t.available_at)-clock_timestamp())*1000 delay
 from private.collection_tasks t join stages s on s.paid=((t.payload->>'kind')='search')
   and private.collection_stage(t.payload)=s.stage where t.run_id=$1 and t.status='pending'
   and s.stage=(select min(stage) from stages)`,
      [id],
    )
  ).rows[0].delay;
}
