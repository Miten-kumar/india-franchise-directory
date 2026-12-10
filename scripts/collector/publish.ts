import { createClient } from "@supabase/supabase-js";
import { readFile } from "node:fs/promises";
import { isDeepStrictEqual } from "node:util";
import { parseArgs } from "node:util";
import { z } from "zod";
import { brandSchema, type Profile } from "../../lib/catalog";
import { sourceExcluded } from "./http";
import { match } from "./identity";
import { distinctBrandScope } from "./programmes";
import { connect, hash, identities } from "./store";

const manifestSchema = z.array(z.strictObject({
  profile: brandSchema,
  revision: z.number().int().nonnegative(),
  evidenceReview: z.string().trim().min(15).max(2000),
  // The standing the review reached. A manifest without it predates the two
  // standings and is published verified, as it was reviewed to be.
  publishAs: z.enum(["verified", "unverified"]).default("verified"),
  // What the standing rests on. The reviewer decides it, because only the reviewer can
  // see whether the intake packet records a person reading a document or merely asserts
  // an evidence type. Inferring it here from the standing alone filed 4 publications as
  // human document checks that no person had made.
  basis: z.enum(["collector_first_party_programme", "human_document_check", "recorded_intake_packet"])
    .optional(),
  sharedWebsite: z.strictObject({
    differentFrom: z.array(z.string().regex(/^[a-z0-9-]+$/)).min(1).max(100),
    source: z.url().refine((url) => url.startsWith("https://")),
  }).optional(),
})).min(1).max(200);

type BrandRow = {
  revision: number;
  status: "draft" | "published";
  reviewed: boolean;
  profile: Omit<Profile, "slug" | "locations" | "territories">;
  outlet_locations: Profile["locations"];
  franchise_territories: Array<Omit<Profile["territories"][number], "city"> & { city: string | null }>;
};

const columns = "revision,status,reviewed,profile,outlet_locations(state,city,source),franchise_territories(state,city,status,source)";

function sameProfile(row: BrandRow, profile: Profile) {
  const { locations, territories, ...fields } = profile;
  const stored = { slug: profile.slug, ...row.profile };
  const locationKeys = (items: Profile["locations"]) => items.map((x) => [x.state, x.city, x.source].join("\n")).sort();
  const territoryKeys = (items: { state: string; city?: string | null; status: string; source: string }[]) =>
    items.map((x) => [x.state, x.city ?? "", x.status, x.source].join("\n")).sort();
  return isDeepStrictEqual(stored, JSON.parse(JSON.stringify(fields))) &&
    isDeepStrictEqual(locationKeys(row.outlet_locations), locationKeys(locations)) &&
    isDeepStrictEqual(territoryKeys(row.franchise_territories), territoryKeys(territories));
}

async function main() {
  const { values } = parseArgs({ options: { input: { type: "string" }, run: { type: "string" }, apply: { type: "boolean" }, "new-only": { type: "boolean" }, "published-only": { type: "boolean" } } });
  if (Boolean(values.input) === Boolean(values.run)) throw Error("Supply an editorial manifest with --input or a saved publication --run");
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  const editorialKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const token = process.env.COLLECTOR_ADMIN_ACCESS_TOKEN;
  if (!url || !key || (!editorialKey && !token)) throw Error("Supabase editorial access is required");
  const auth = { persistSession: false, autoRefreshToken: false };
  const boundedFetch: typeof fetch = (input, init) => {
    const deadline = AbortSignal.timeout(30_000);
    const requestSignal = init?.signal ?? (input instanceof Request ? input.signal : undefined);
    const signal = requestSignal ? AbortSignal.any([deadline, requestSignal]) : deadline;
    return fetch(input, { ...init, signal });
  };
  const editor = createClient(url, token ? key : editorialKey!, {
    auth,
    global: { fetch: boundedFetch, ...(token ? { headers: { Authorization: "Bearer " + token } } : {}) },
  });
  const publicDb = createClient(url, key, { auth, global: { fetch: boundedFetch } });
  const db = await connect();
  let published = 0;
  let existing = 0;
  const held: { slug: string; reason: string }[] = [];
  try {
    const { rows: [{ acquired }] } = await db.query("select pg_try_advisory_lock(731905,773) acquired");
    if (!acquired) throw Error("Another editorial batch is active");
    const checkpoint = values.run ? (await db.query<{ id: string; options: { manifest: string; approved: unknown; newOnly?: boolean; publishedOnly?: boolean } }>(
      "select id,options from private.collection_runs where mode='publication' and id=$1", [z.uuid().parse(values.run)],
    )).rows[0] : undefined;
    if (values.run && !checkpoint) throw Error("Publication run not found");
    const input = values.input ? await readFile(values.input, "utf8") : undefined;
    const items = manifestSchema.parse(input ? JSON.parse(input) : checkpoint?.options.approved);
    const newOnly = values["new-only"] || checkpoint?.options.newOnly || false;
    const publishedOnly = values["published-only"] || checkpoint?.options.publishedOnly || false;
    if (newOnly && publishedOnly) throw Error("Choose one publication scope");
    if (newOnly && items.some(({ revision, profile }) => revision !== 0 || profile.locations.length || profile.territories.length))
      throw Error("New-only publication requires unstaged records with no geography edits");
    if (publishedOnly && items.some(({ revision }) => revision < 1)) throw Error("Published-only review requires an existing revision");
    if (new Set(items.map((item) => item.profile.slug)).size !== items.length) throw Error("Duplicate slug in editorial manifest");
    for (const { profile, sharedWebsite } of items) {
      if (!profile.models.length || profile.models.some((model) => !model.source.startsWith("https://")))
        throw Error("A sourced franchise model is required for " + profile.slug);
      if (sharedWebsite && !profile.sources.some(({ url }) => url === sharedWebsite.source))
        throw Error("Shared website identity evidence is missing from sources for " + profile.slug);
    }
    const manifest = checkpoint?.options.manifest ?? hash(publishedOnly ? JSON.stringify([input, "published-only"]) : newOnly ? JSON.stringify([input, newOnly]) : input!);
    let run: string | undefined = checkpoint?.id;
    if (values.apply) {
      const { rows } = await db.query<{ id: string }>(`select id from private.collection_runs
        where mode='publication' and options->>'manifest'=$1 order by started_at desc limit 1`, [manifest]);
      run = run ?? rows[0]?.id ?? (await db.query<{ id: string }>(
        "insert into private.collection_runs(mode,options) values('publication',$1) returning id", [{ manifest, approved: items, newOnly, publishedOnly }],
      )).rows[0].id;
      await db.query("update private.collection_runs set status='running',finished_at=null where id=$1", [run]);
      console.log(JSON.stringify({ event: "publication_started", run, profiles: items.length }));
    }
    let identityRows = await identities(db);
    for (const { profile, revision, evidenceReview, sharedWebsite, publishAs, basis } of items) {
      const verified = publishAs === "verified";
      // A manifest from before the distinction existed says only that it was not a live
      // programme reading, which is all that can honestly be recorded for it.
      const standingBasis =
        basis ?? (verified ? "collector_first_party_programme" : "recorded_intake_packet");
      const { slug, name, website } = profile;
      try {
        const evidenceUrls = [...profile.sources.map(({ url }) => url), ...profile.models.map(({ source }) => source)];
        const excluded = evidenceUrls.map((url) => new URL(url)).find(sourceExcluded);
        if (excluded) throw Error("Editorial source excluded by site policy: " + excluded.hostname);
        const row = newOnly
          ? (await db.query<BrandRow>(`select revision,status,reviewed,profile,
               '[]'::jsonb outlet_locations,'[]'::jsonb franchise_territories from public.brands where slug=$1`, [slug])).rows[0]
          : await (publishedOnly ? publicDb : editor).from("brands").select(columns).eq("slug", slug).maybeSingle<BrandRow>().then(({ data, error }) => {
              if (error) throw Error(error.message);
              return data;
            });
        if (publishedOnly && row?.status !== "published") throw Error("Public profile missing");
        const same = row && sameProfile(row, profile);
        // An unverified publication is not "already published" once the brand has
        // been verified: verifying is an upgrade, and never a downgrade.
        const alreadyPublished =
          row?.status === "published" && same && (row.reviewed || !verified);
        const candidates = sharedWebsite ? distinctBrandScope({ name, slug, website }, identityRows, sharedWebsite.differentFrom) : identityRows;
        const identity = match({ name, slug, url: website, source: website }, candidates);
        if (identity.ambiguous || (identity.slug && identity.slug !== slug) || (row && !identity.slug))
          throw Error("Resolve possible duplicate identities");
        if (!alreadyPublished && (revision ? row?.revision !== revision : row && (row.status !== "draft" || !same || (newOnly && row.revision !== 1))))
          throw Error("Review the current profile revision");
        if (newOnly && row && !alreadyPublished) {
          const staged = run && (await db.query(`select 1 from private.collection_audit
            where run_id=$1 and task_key=$2 and event='editorial_staging_intent'`, [run, slug])).rowCount;
          if (!staged) throw Error("Existing draft requires an authenticated editorial review");
        }
        if (!values.apply) {
          console.log(JSON.stringify({ event: alreadyPublished ? "already_verified" : "ready_to_publish", slug }));
          if (!row) identityRows = [...identityRows, { slug, name, website, aliases: [] }];
          continue;
        }
        if (!alreadyPublished) {
          let expectedRevision = row?.revision;
          if (expectedRevision === undefined) {
            if (newOnly) await db.query(`insert into private.collection_audit(run_id,task_key,event,details)
              select $1,$2,'editorial_staging_intent',$3 where not exists (
                select from private.collection_audit where run_id=$1 and task_key=$2 and event='editorial_staging_intent'
              )`, [run, slug, { slug }]);
            const draft = await editor.rpc("save_brand", { p_data: profile, p_status: "draft", p_reviewed: false, p_revision: 0 });
            if (draft.error) throw Error(draft.error.message);
            expectedRevision = 1;
          }
          const save = await editor.rpc("save_brand", { p_data: profile, p_status: "published", p_reviewed: verified, p_revision: expectedRevision });
          if (save.error) throw Error(save.error.message);
          if (!row) identityRows = await identities(db);
        }
        const live = await publicDb.from("brands").select(columns).eq("slug", slug).single<BrandRow>();
        if (live.error || live.data.status !== "published" || !sameProfile(live.data, profile))
          throw Error("Public publication failed");
        if (verified && !live.data.reviewed)
          throw Error("Public verification failed");
        await db.query(`insert into private.collection_audit(run_id,task_key,event,details)
          select $1,$2,'editorial_publication',$3 where not exists (
            select from private.collection_audit where run_id=$1 and task_key=$2 and event='editorial_publication'
          )`, [run, slug, {
            slug,
            revision: live.data.revision,
            // The bases stay apart in the audit trail: a live programme reading, a
            // recorded individual first-party document check, or an intake packet that
            // records an evidence type and nothing about who read it.
            standing: publishAs,
            basis: standingBasis,
            evidenceReview,
            sharedWebsite,
            sources: profile.sources.map((s) => s.url),
          }]);
        if (alreadyPublished) existing++;
        else published++;
        console.log(JSON.stringify({ event: alreadyPublished ? "already_verified" : "published", slug, standing: publishAs }));
      } catch (error) {
        const reason = error instanceof Error ? error.message : String(error);
        held.push({ slug, reason });
        if (values.apply) await db.query(`insert into private.collection_audit(run_id,task_key,event,details)
          select $1,$2,'editorial_publication_hold',$3 where not exists (
            select from private.collection_audit where run_id=$1 and task_key=$2 and event='editorial_publication_hold'
            and details->>'reason'=$4
          )`, [run, slug, { slug, reason }, reason]);
      }
    }
    if (run) await db.query("update private.collection_runs set status=$2,finished_at=now() where id=$1", [run, held.length ? "partial" : "complete"]);
    const { rows: [counts] } = await db.query(`select count(*) filter(where status='published')::int published,
      count(*) filter(where status='published' and (reviewed or confirmation is not null))::int verified_published,
      count(*) filter(where status='draft')::int drafts from public.brands`);
    console.log(JSON.stringify({ event: "publication_batch", run, applied: values.apply ?? false, published, existing, held, counts }));
    if (held.length) process.exitCode = 1;
  } finally {
    await db.end();
  }
}

main().catch((error: Error) => {
  console.error(error.message);
  process.exitCode = 1;
});
