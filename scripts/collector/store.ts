import pg from "pg";
import { createHash } from "node:crypto";
import { getDomain } from "tldts";
import { slugify, brandSchema } from "../../lib/catalog";
import { searchText } from "../../lib/search";
import { operatorFor } from "./operators";
import { match, nameKey } from "./identity";
import { hostKey, publicUrl, sourceExcluded } from "./http";
import { programmeKey } from "./programmes";
import type { Category, Identity, Lead, Result, Task } from "./types";
export const hash = (s: string) => createHash("sha256").update(s).digest("hex");
export function taskKey(t: Task) {
  if (t.kind === "entity" && t.lead?.entity)
    return hash(JSON.stringify(t.legacyWebsiteRetry
      ? ["entity", t.lead.entity, "https"]
      : ["entity", t.lead.entity]));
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
    query_timeout: 60_000,
  });
  await db.connect();
  try {
    await db.query("set role franchise_collector");
    return db;
  } catch (error) {
    await db.end();
    throw error;
  }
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
  const draftsOnly = sources.includes("drafts") && !sources.includes("catalog");
  // "incomplete" is the depth-first seed: only brands whose own site has never been read
  // for the commercial programme. It drains as those checks succeed, so a repeating loop
  // makes progress instead of re-queueing the catalogue from the top each cycle.
  const incompleteOnly = sources.includes("incomplete") && !sources.includes("catalog");
  if (sources.includes("catalog") || draftsOnly || incompleteOnly) {
    const rows = (
      await db.query(
        `select b.slug,b.profile,array(select i.source_url from public.brand_research_intake i
           where i.brand_slug=b.slug and $2 order by i.received_at desc,i.source_url) intake_urls
         from public.brands b
         where ($1::text is null or b.profile->>'category'=$1)
           and (not $2 or b.status='draft')
           and (not $3 or exists (select 1 from private.collection_catalogue_answers a
             where a.slug=b.slug and not a.site_settled))
         order by b.slug`,
        [category ?? null, draftsOnly, incompleteOnly],
      )
    ).rows;
    for (const b of rows) {
      const p = b.profile,
        domain = new URL(p.website).hostname.replace(/^www\./, "");
      let intakeUrl: string | undefined;
      const site = getDomain(domain, { allowPrivateDomains: true });
      for (const link of b.intake_urls as string[]) {
        try {
          const url = new URL(link);
          if (
            url.protocol === "https:" && !url.username && !url.password &&
            site && site === getDomain(url.hostname, { allowPrivateDomains: true })
          ) {
            intakeUrl = url.href;
            break;
          }
        } catch {
          // A legacy intake URL may be malformed. The known website remains available.
        }
      }
      const src = p.sources.find(
        (s: { url: string }) =>
          new URL(s.url).hostname.replace(/^www\./, "") === domain &&
          /franchis|partner/i.test(s.url),
      );
      const lead: Lead = {
        slug: b.slug,
        name: p.name,
        url: intakeUrl ?? src?.url ?? p.website,
        category: p.category,
        source: p.website,
        official: true,
      };
      tasks.push({
        kind: mode === "deduplicate" ? "match" : "official",
        lead,
        ...(draftsOnly ? { existingDraft: true } : {}),
      });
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

export async function alternativeProgrammeSeeds(db: pg.Client, category?: Category): Promise<Task[]> {
  const { rows } = await db.query<{
    slug: string;
    name: string;
    category: Category;
    website: string;
    urls: string[];
  }>(`select b.slug,b.profile->>'name' name,b.profile->>'category' category,
    b.profile->>'website' website,array(
      select s->>'url' from jsonb_array_elements(b.profile->'sources') s
      union select i.source_url from public.brand_research_intake i where i.brand_slug=b.slug
    ) urls
    from public.brands b where b.status='draft'
    and ($1::text is null or b.profile->>'category'=$1) order by b.slug`, [category ?? null]);
  return rows.flatMap(({ slug, name, website, category, urls }) => {
    const domain = getDomain(website, { allowPrivateDomains: true });
    return [...new Set([...urls, website])].flatMap((url): Task[] => {
      if (!domain || !programmeKey(url) || getDomain(url, { allowPrivateDomains: true }) !== domain) return [];
      return [{ kind: "official", existingDraft: true, lead: { slug, name, url, source: website, category, official: true } }];
    });
  });
}

// Every host already in the lead pool that has never yielded first-party evidence is
// worth one visit to its own front page: the programme link is found from there. Hosts
// whose policy excluded them stay excluded, because the request is never made.
export async function probeSeeds(
  db: pg.Client,
  category?: Category,
): Promise<Task[]> {
  const { rows } = await db.query<{ host: string; name: string | null; category: Category | null }>(
    `select host,min(name) name,min(category) category from (
       select regexp_replace(split_part(split_part(l.url,'//',2),'/',1),'^www\\.','') host,
         l.name,l.payload->>'category' category
       from private.collection_leads l
       where l.url like 'https://%' and l.verification <> 'official_evidence'
         and ($1::text is null or l.payload->>'category'=$1)
     ) hosts where host <> '' and host like '%.%' group by host order by host`,
    [category ?? null],
  );
  return rows.flatMap(({ host, name, category: industry }): Task[] => {
    let url: string;
    try {
      url = publicUrl("https://" + host + "/").href;
    } catch {
      return [];
    }
    if (sourceExcluded(new URL(url))) return [];
    return [{
      kind: "official",
      lead: {
        ...(name ? { name } : {}),
        url,
        source: url,
        ...(industry ? { category: industry } : {}),
      },
    }];
  });
}

export async function uncheckedProgrammeSeeds(db: pg.Client, category?: Category): Promise<Task[]> {
  const { rows } = await db.query<{ payload: Lead }>(`select l.payload
    from private.collection_leads l
    where l.brand_slug is null and cardinality(l.possible_matches)=0 and l.checked_at is null
    and ($1::text is null or l.payload->>'category'=$1)
    and (l.url is not null or (l.payload->>'entity' ~ '^Q[0-9]+$' and not exists (
      select 1 from private.collection_tasks t where t.payload->>'kind'='entity'
      and t.payload->'lead'->>'entity'=l.payload->>'entity'
    )))
    order by l.key`, [category ?? null]);
  const { rows: oldEntities } = await db.query<{ payload: Task }>(`select distinct on (t.key) t.payload
    from private.collection_tasks t
    where t.status='blocked' and t.error='Non-public HTTPS address' and t.payload->>'kind'='entity'
    and not (t.payload ? 'legacyWebsiteRetry')
    and ($1::text is null or t.payload->'lead'->>'category'=$1)
    and not exists (
      select from private.collection_leads l where l.payload->>'entity'=t.payload->'lead'->>'entity'
      and (l.brand_slug is not null or cardinality(l.possible_matches)>0)
    ) order by t.key`, [category ?? null]);
  const tasks = rows.flatMap(({ payload: lead }): Task[] => {
    if (lead.url) return [{ kind: "official", lead }];
    if (!lead.entity) return [];
    return [{ kind: "entity", lead, url: "https://www.wikidata.org/wiki/Special:EntityData/" + lead.entity + ".json" }];
  });
  return [...tasks, ...oldEntities.map(({ payload }) => ({ ...payload, legacyWebsiteRetry: true }))];
}

export async function attachProgrammeIdentities(db: pg.Client, tasks: Task[]) {
  if (!tasks.length) return tasks;
  const { rows } = await db.query<{ slug: string; status: string; profile: { name: string; website: string; category: Category } }>(
    "select slug,status,profile from public.brands",
  );
  const identitiesByDomain = new Map<string, typeof rows>();
  for (const row of rows) {
    const domain = getDomain(row.profile.website, { allowPrivateDomains: true });
    if (!domain) continue;
    const sameSite = identitiesByDomain.get(domain) ?? [];
    sameSite.push(row);
    identitiesByDomain.set(domain, sameSite);
  }
  return tasks.map((task) => {
    const lead = task.lead;
    const domain = lead?.url && getDomain(lead.url, { allowPrivateDomains: true });
    const candidates = domain && identitiesByDomain.get(domain);
    if (!lead || !candidates || candidates.length !== 1) return task;
    const [{ slug, status, profile }] = candidates;
    if (status !== "draft" || (lead.name && nameKey(lead.name) !== nameKey(profile.name))) return task;
    return {
      ...task,
      existingDraft: true,
      lead: { ...lead, slug, name: profile.name, category: profile.category, official: true },
    };
  });
}

// A host is off limits when its own policy says so: the operator blocklist, or terms
// the screener read and found prohibitive. Those decisions stand until the site changes
// them. The remaining historical failures — terms nobody had read yet, a robots file
// that could not be fetched — described a gap in the collector, not a refusal by the
// site, and are retried now that the collector screens terms and reads robots policies
// the way the standard prescribes.
const refusedCollection =
  /^(?:Source terms exclude automated collection|Site terms restrict collection|Disallowed by robots\.txt|Page restricts automated indexing)/;
export async function programmeHistory(db: pg.Client, recheck = false) {
  const { rows } = await db.query<{ key: string; kind: string; url: string; error: string | null; status: string }>(`select distinct key,
    payload->>'kind' kind,coalesce(payload->>'url',payload->'lead'->>'url') url,error,status
    from private.collection_tasks`);
  const scheduled = new Set<string>();
  const attempted = new Set<string>();
  const restrictedHosts = new Set<string>();
  // Tasks a recheck pass re-opens: the attempt ended without reaching the page, for a
  // reason that was never the site's refusal — a robots file that could not be
  // fetched, a transport or certificate error, a response that exceeded the size
  // limit. The task key was queued once, so the scheduled filter would otherwise drop
  // it for good and the brand behind it would never be read. A task that completed is
  // not re-opened: it has already given what it had.
  const retryable = new Set<string>();
  for (const { key: task, kind, url, error, status } of rows) {
    scheduled.add(task);
    if (
      recheck &&
      (status === "blocked" || status === "failed") &&
      !(error && refusedCollection.test(error))
    )
      retryable.add(task);
    if (kind !== "official") continue;
    const key = programmeKey(url);
    if (!key) continue;
    // A recheck pass revisits programmes that were tried under the earlier rules.
    // A host that refused collection is still never revisited.
    if (!recheck || (error && refusedCollection.test(error))) attempted.add(key);
    if (error && refusedCollection.test(error)) restrictedHosts.add(hostKey(url));
  }
  return { attempted, restrictedHosts, scheduled, retryable };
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

export type DraftCheck = {
  key: string;
  lead?: Lead;
  status: "done" | "blocked" | "pending" | "failed";
  error?: string;
  retry: number;
  reason: string;
  events: { event: string; details: Record<string, unknown> }[];
};

export async function recordDraftChecks(db: pg.Client, run: string, checks: DraftCheck[]) {
  if (!checks.length) return;
  const batch = checks.map(({ key, lead, status, error, retry, reason, events }) => ({
    key, status, error, retry, reason, events,
    lead_key: lead ? leadKey(lead) : null,
    name: lead?.name, url: lead?.url, source: lead?.source,
    slug: lead?.slug, payload: lead,
  }));
  await db.query(
    `with checks as (
       select * from jsonb_to_recordset($2) as x(key text,status text,error text,retry integer,
         reason text,events jsonb,lead_key text,name text,url text,source text,slug text,payload jsonb)
     ), leads as (
       insert into private.collection_leads as previous
         (key,name,url,discovered_at,payload,brand_slug,reason,checked_at)
       select lead_key,name,url,source,payload,slug,reason,now() from checks where lead_key is not null
       on conflict (key) do update set name=coalesce(excluded.name,previous.name),
         verification='unverified',brand_slug=excluded.brand_slug,possible_matches='{}',
         reason=excluded.reason,checked_at=excluded.checked_at
       where previous.verification<>'official_evidence'
     ), tasks as (
       update private.collection_tasks t set status=x.status,attempts=t.attempts+1,error=x.error,
         available_at=clock_timestamp()+x.retry*interval '1 millisecond'
       from checks x where t.run_id=$1 and t.key=x.key
     )
     insert into private.collection_audit(run_id,task_key,event,details)
     select $1,x.key,e.event,e.details from checks x
     cross join lateral jsonb_to_recordset(x.events) as e(event text,details jsonb)`,
    [run, JSON.stringify(batch)],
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

async function discoveredLeads(db: pg.Client, leads: Lead[], rows: Identity[]) {
  if (!leads.length) return [];
  const sightings = leads.map((lead) => ({ key: leadKey(lead), lead, identity: match(lead, rows) }));
  const deduplicated = new Map<string, (typeof sightings)[number]>();
  for (const sighting of sightings)
    if (!deduplicated.has(sighting.key)) deduplicated.set(sighting.key, sighting);
  const records = JSON.stringify([...deduplicated.values()].map(({ key, lead, identity }) => ({
    key,
    name: lead.name,
    url: lead.url,
    source: lead.source,
    brand_slug: identity.slug,
    possible_matches: identity.candidates,
    payload: lead,
  })));
  const { rows: inserted } = await db.query<{ key: string }>(`insert into private.collection_leads
    (key,name,url,discovered_at,payload,brand_slug,possible_matches,verification)
    select key,name,url,source,payload,brand_slug,possible_matches,
      case when cardinality(possible_matches)>0 then 'ambiguous' else 'unverified' end
    from jsonb_to_recordset($1) as x(key text,name text,url text,source text,payload jsonb,brand_slug text,possible_matches text[])
    on conflict do nothing returning key`, [records]);
  const newlyInserted = new Set(inserted.map(({ key }) => key));
  await db.query(`update private.collection_leads l set
      brand_slug=coalesce(l.brand_slug,x.brand_slug),
      possible_matches=case when cardinality(x.possible_matches)>0 then x.possible_matches else l.possible_matches end,
      verification=case when cardinality(x.possible_matches)>0 and l.verification='unverified' then 'ambiguous' else l.verification end
    from jsonb_to_recordset($1) as x(key text,brand_slug text,possible_matches text[])
    where l.key=x.key and not(l.key=any($2::text[]))
      and (x.brand_slug is not null or cardinality(x.possible_matches)>0)`,
  [records,[...newlyInserted]]);
  return sightings.map((sighting) => ({ ...sighting, inserted: newlyInserted.delete(sighting.key) }));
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
  for (const { lead: l, inserted, identity } of await discoveredLeads(db, r.leads ?? [], rows)) {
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
  if (identity.ambiguous || (t.existingDraft && t.kind === "official" && slug !== l.slug)) {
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
                [
                  target,
                  t.existingDraft ? { website: profile.website, models: profile.models } : profile,
                  e.url,
                  !t.existingDraft && !slug,
                ],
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
        r.unavailable || (t.existingDraft === true && !verified),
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
