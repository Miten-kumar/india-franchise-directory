import { createHash } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { parseArgs } from "node:util";
import path from "node:path";
import { getDomain } from "tldts";
import { brandSchema, type Profile } from "../../lib/catalog";
import { load } from "cheerio";
import { extract } from "./extract";
import {
  envInt,
  hostKey,
  html,
  publicUrl,
  refreshPolicies,
  sourceExcluded,
  Stop,
} from "./http";
import { match, nameKey } from "./identity";
import { flushPolicies, loadPolicies, startScreening } from "./policy";
import { connect, identities } from "./store";
import type pg from "pg";

const log = (event: string, details: object = {}) =>
  console.log(JSON.stringify({ event, ...details }));

// The review rules, versioned. A hold records the gate that refused the draft, and
// only a hold from the current gate suppresses a candidate: when the rules change,
// drafts refused by an older gate are reconsidered under the new one instead of
// staying held on a decision that no longer applies. v2 publishes an established
// Indian brand with an unverified standing where v1 held it for a programme reading.
const gate = "v2";

const { values: a } = parseArgs({
  options: {
    limit: { type: "string" },
    category: { type: "string" },
    out: { type: "string" },
    "skip-recheck": { type: "boolean" },
    "accept-document-check": { type: "boolean" },
    "max-age-days": { type: "string" },
    checkpoint: { type: "boolean" },
  },
});

// Off unless the operator asks for it. See the comment on recheck below for what it
// does and does not accept as evidence.
const acceptDocumentCheck = a["accept-document-check"] ?? false;

const limit = Number(a.limit ?? 50);
if (!Number.isSafeInteger(limit) || limit < 1 || limit > 200)
  throw Error("--limit must be between 1 and 200");
const maxAgeDays = Number(a["max-age-days"] ?? 120);
if (!Number.isSafeInteger(maxAgeDays) || maxAgeDays < 1 || maxAgeDays > 3650)
  throw Error("--max-age-days must be between 1 and 3650");
// --skip-recheck still cannot be checkpointed: it publishes without re-reading the
// cited page at all. --accept-document-check now can, because it no longer produces a
// verified profile: a draft resting on a recorded document check is published with an
// unverified standing, and only a live programme reading marks a brand verified.
if (a.checkpoint && a["skip-recheck"])
  throw Error("--checkpoint requires the standard live verification gate");
const concurrency = envInt("COLLECTOR_REVIEW_CONCURRENCY", 4, 1, 12);

type Candidate = {
  slug: string;
  revision: number;
  profile: Omit<Profile, "slug" | "locations" | "territories">;
  model_count: number;
  source_count: number;
  dated_source: boolean;
  machine_evidence: boolean;
  intake_packet: boolean;
  conflict: boolean;
  evidence_urls: string[] | null;
  locations: Profile["locations"];
  territories: Profile["territories"];
};

/**
 * The gate an editor applies, written down. Every condition here is one the review
 * RPC or the publication RPC already enforces; stating them in one place lets the
 * publisher explain in the manifest exactly what was checked for each brand.
 */
function staticChecks(candidate: Candidate, profile: Profile) {
  const failures: string[] = [];
  const site = getDomain(profile.website, { allowPrivateDomains: true });
  if (!site) failures.push("The website has no registrable domain");
  if (candidate.conflict)
    failures.push("An identity or field conflict is open for this draft");
  if (!candidate.dated_source)
    failures.push("No dated first-party source is on file");
  if (!candidate.machine_evidence && !candidate.intake_packet)
    failures.push("No verified evidence packet is on file");
  if (!profile.models.length) failures.push("No franchise model is documented");

  const modelSources = profile.models.map(({ source }) => source);
  if (modelSources.some((url) => !url.startsWith("https://")))
    failures.push("A franchise model cites a source that is not HTTPS");
  // The programme must be documented by the brand's own domain. An issuer filing or
  // other third-party record is evidence for a reviewer, never for the publisher.
  if (
    site &&
    !modelSources.some(
      (url) => getDomain(url, { allowPrivateDomains: true }) === site,
    )
  )
    failures.push("No franchise model is sourced from the brand's own domain");

  const sourceUrls = profile.sources.map(({ url }) => url);
  for (const url of [...sourceUrls, ...modelSources]) {
    try {
      if (sourceExcluded(publicUrl(url)))
        failures.push("A cited source is excluded by site policy: " + hostKey(url));
    } catch {
      failures.push("A cited source is not a public HTTPS address");
    }
  }

  const dated = profile.sources
    .map(({ checked }) => checked)
    .filter((value): value is string => /^\d{4}-\d{2}-\d{2}$/.test(value ?? ""));
  const freshest = dated.sort().at(-1);
  const ageDays = freshest
    ? Math.floor((Date.now() - Date.parse(freshest)) / 86_400_000)
    : undefined;
  if (ageDays === undefined) failures.push("No source carries a checked date");
  else if (ageDays > maxAgeDays)
    failures.push(`The newest source was checked ${ageDays} days ago`);

  for (const place of [...profile.locations, ...profile.territories]) {
    const claim = getDomain(place.source, { allowPrivateDomains: true });
    if (!claim) failures.push("A geography claim cites no registrable domain");
  }
  return { failures, ageDays, site };
}

/**
 * The evidence page is fetched again under the current policy rules before the draft
 * is published, and the confirmation is recorded at the strength it actually reached.
 *
 * "programme" means the extractor read the page and the Indian franchise programme is
 * still stated there. This is the default bar and the only one that stands on its own.
 *
 * "source" means the cited first-party page is still reachable under the site's robots
 * policy and terms, still names the brand and still carries franchise wording, but the
 * extractor could not re-derive the programme from it, most often because the page
 * renders its content in the browser. It is never used unless the operator passes
 * --accept-document-check, and then only for a draft whose packet records an individual
 * first-party document check: the substance was established by that recorded check and
 * this run only confirms the page still stands behind it. It is reported separately so
 * the two bases are never mixed up in the audit trail.
 *
 * Neither tier alters a single profile field: publication changes status, nothing else.
 */
export type Confirmation = {
  url: string;
  // programme: the page states the Indian franchise programme, which verifies the
  // brand. source: the programme rests on a recorded evidence packet. identity: only
  // the brand's identity and India relevance were established on this fetch.
  tier: "programme" | "source" | "identity";
  programme?: string;
  digest: string;
  truncated: boolean;
};
type SourceFailure = { url: string; reason: string; retryable?: boolean };
type Recheck =
  | { confirmed: Confirmation }
  | { failed: SourceFailure[] };
// The brand has to still be named on its own page, and the page has to still be
// about franchising, before a recorded document check counts as standing.
const franchiseWording =
  /\bfranchis(?:e|ee|es|ing|or)\b|\bdealership\b|\bdistributorship\b/i;
// The standing is only claimed for India, so the page has to speak to India at all.
// This is a scope check on an unverified publication, never evidence of a programme.
const indianScope =
  /\bindia\b|\bindian\b|\bbharat\b|₹|\brupees?\b|\binr\b|\bpan india\b|\bgst\b/i;
async function recheck(profile: Profile, candidate: Candidate): Promise<Recheck> {
  const site = getDomain(profile.website, { allowPrivateDomains: true });
  const ordered = [
    ...profile.models.map(({ source }) => source),
    ...(candidate.evidence_urls ?? []),
    ...profile.sources.map(({ url }) => url),
  ].filter((url) => getDomain(url, { allowPrivateDomains: true }) === site);
  const tried: SourceFailure[] = [];
  let standing: Confirmation | undefined;
  for (const url of [...new Set(ordered)].slice(0, 4)) {
    try {
      const page = await html(url);
      if (getDomain(page.url, { allowPrivateDomains: true }) !== site) {
        tried.push({ url, reason: "The evidence page now redirects to a different brand domain" });
        continue;
      }
      const digest = createHash("sha256").update(page.body).digest("hex");
      const found = extract(page.body, page.url, {
        name: profile.name,
        url: page.url,
        source: profile.website,
        category: profile.category,
        official: true,
      });
      if (!found.evidence) {
        const text = load(page.body).text().replace(/\s+/g, " ");
        const namesBrand = nameKey(text).includes(nameKey(profile.name));
        const franchising = franchiseWording.test(text);
        const indian = indianScope.test(text);
        // Publication and verification are separate states. A page that still names
        // the brand, still carries franchise wording and still refers to India
        // establishes the identity and India relevance an unverified standing claims,
        // which is all this records; the programme itself remains unverified, and the
        // profile carries the unverified tag everywhere in the catalogue. Holding the
        // draft instead would keep an established Indian brand out of the directory
        // over evidence the standing never asserts.
        if (namesBrand && franchising && indian)
          standing ??= {
            url: page.url,
            tier:
              acceptDocumentCheck && candidate.intake_packet
                ? "source"
                : "identity",
            digest,
            truncated: Boolean(page.truncated),
          };
        tried.push({
          url,
          reason:
            (found.reason ?? "No franchise programme found") +
            (namesBrand ? "" : "; the page no longer names the brand") +
            (franchising ? "" : "; the page carries no franchise wording") +
            (indian ? "" : "; the page does not refer to India"),
        });
        continue;
      }
      // A truncated page still parsed and still showed the programme, so the
      // evidence stands; the manifest records the digest of what was read.
      return {
        confirmed: {
          url: page.url,
          tier: "programme",
          programme: found.evidence.programme,
          digest,
          truncated: Boolean(page.truncated),
        },
      };
    } catch (error) {
      tried.push({
        url,
        reason: error instanceof Error ? error.message : String(error),
        retryable: !(error instanceof Stop),
      });
    }
  }
  return standing ? { confirmed: standing } : { failed: tried };
}

function evidenceReview(
  profile: Profile,
  candidate: Candidate,
  checks: ReturnType<typeof staticChecks>,
  confirmed: Confirmation | undefined,
  humanDocumentCheck: boolean,
) {
  const today = new Date().toISOString().slice(0, 10);
  const models = profile.models.map(({ name }) => name).join(", ");
  const basis = [
    candidate.machine_evidence ? "collector first-party evidence" : undefined,
    candidate.intake_packet
      ? humanDocumentCheck
        ? "an individual first-party document check"
        : "a recorded first-party evidence packet, not an individual document check"
      : undefined,
  ]
    .filter(Boolean)
    .join(" and ");
  const recheckLine = !confirmed
    ? "The cited pages were not re-fetched in this batch; publication rests on the evidence already on file."
    : confirmed.tier === "programme"
      ? `Re-fetched ${confirmed.url} under the site's robots policy and terms before publishing: the page still states the Indian franchise programme (${confirmed.programme}). Page digest ${confirmed.digest.slice(0, 16)}.`
      : confirmed.tier === "source"
        ? `Re-fetched ${confirmed.url} under the site's robots policy and terms before publishing: it is still reachable, still names the brand, still carries franchise wording and still refers to India, but the extractor could not re-derive the programme text from the page. The programme rests on ${humanDocumentCheck ? "the recorded individual first-party document check" : "the recorded first-party evidence packet"}, not on this fetch, so the profile is published with an unverified standing and is not presented as a confirmed franchise opportunity. Page digest ${confirmed.digest.slice(0, 16)}.`
        : `Re-fetched ${confirmed.url} under the site's robots policy and terms before publishing: it is still reachable, still names the brand, still carries franchise wording and still refers to India, but the extractor could not re-derive the programme text, and this review does not rest the programme on a recorded evidence packet. This fetch establishes the brand's identity and India relevance and nothing further, so the profile is published with an unverified standing, carries the unverified tag throughout the catalogue and is not presented as a confirmed franchise opportunity. Page digest ${confirmed.digest.slice(0, 16)}.`;
  const lines = [
    `Automated editorial review on ${today} (collector gate ${gate}, confirmation: ${confirmed?.tier ?? "none, evidence on file"}, standing: ${confirmed?.tier === "programme" ? "verified" : "unverified"}).`,
    `Draft ${candidate.slug} revision ${candidate.revision} satisfies every readiness rule the editorial review enforces: a dated first-party source, ${profile.models.length} documented franchise model(s) (${models}) sourced from the brand's own domain, ${basis}, and no open identity or field conflict.`,
    recheckLine,
    `Identity matched against the full catalogue with no ambiguous or conflicting match. Cited sources use public HTTPS addresses and ${confirmed?.tier === "programme" ? `the verified programme is on ${checks.site}` : `the cited sources are on ${checks.site}`}. Newest source checked ${checks.ageDays} day(s) ago.`,
    `No profile field was altered by this review, and no availability is claimed beyond the sourced geography already recorded.`,
  ];
  return lines.join(" ").slice(0, 2000);
}

// readiness treats an intake packet as sufficient evidence whether a person read the
// document or the packet merely asserts that a franchise page exists. For the audit
// trail those are not the same thing, and the spec requires them kept apart: of 433
// packets on file, 420 record only an evidence type, and 9 record an actual individual
// first-party document check. Only the latter may be described as one.
async function humanChecked(db: pg.Client, slugs: string[]) {
  if (!slugs.length) return new Set<string>();
  const { rows } = await db.query<{ brand_slug: string }>(
    `select distinct brand_slug from public.brand_research_intake
     where brand_slug = any($1::text[])
       and supplied->>'research_method' = 'individual first-party document check'`,
    [slugs],
  );
  return new Set(rows.map(({ brand_slug }) => brand_slug));
}

async function candidates(db: pg.Client): Promise<Candidate[]> {
  const { rows } = await db.query<Candidate>(
    `with last_hold as (
       select distinct on (task_key, details->>'revision') task_key,
         details->>'revision' revision, details->>'retry_after' retry_after
       from private.collection_audit
       where $3::boolean and event='auto_review_hold' and details->>'gate'=$4
       order by task_key, details->>'revision', id desc
     )
     select c.slug,c.revision,c.profile,c.model_count,c.source_count,c.dated_source,
       c.machine_evidence,c.intake_packet,c.conflict,
       coalesce((select array_agg(value) from jsonb_array_elements_text(coalesce(c.evidence_urls,'[]'::jsonb))),'{}') evidence_urls,
       c.locations,c.territories
     from private.collection_publication_candidates c
     left join last_hold h on h.task_key=c.slug and h.revision=c.revision::text
     where ($1::text is null or c.profile->>'category'=$1)
       and (h.task_key is null or h.retry_after::timestamptz <= now())
     order by case when $3 then h.task_key is not null end,
       case when $3 then not c.machine_evidence end, c.slug limit $2`,
    [a.category ?? null, limit, a.checkpoint ?? false, gate],
  );
  return rows;
}

async function inspect(
  candidate: Candidate,
  catalogue: Awaited<ReturnType<typeof identities>>,
  humanDocumentCheck: boolean,
) {
  const parsed = brandSchema.safeParse({
    ...candidate.profile,
    slug: candidate.slug,
    locations: candidate.locations ?? [],
    territories: candidate.territories ?? [],
  });
  if (!parsed.success)
    return { reasons: ["The stored draft does not satisfy the published profile schema"] };
  const profile = parsed.data;
  const checks = staticChecks(candidate, profile);
  const identity = match(
    { name: profile.name, slug: profile.slug, url: profile.website, source: profile.website },
    catalogue,
  );
  if (identity.ambiguous)
    checks.failures.push("Identity matches more than one catalogue entry");
  if (identity.slug && identity.slug !== profile.slug)
    checks.failures.push("Identity resolves to a different catalogue entry: " + identity.slug);
  if (checks.failures.length) return { reasons: checks.failures };
  let confirmed: Confirmation | undefined;
  if (!a["skip-recheck"]) {
    const result = await recheck(profile, candidate);
    if ("failed" in result)
      return {
        reasons: result.failed.length
          ? result.failed.map(({ url, reason }) => `${url}: ${reason}`)
          : ["No first-party evidence URL on the brand's own domain"],
        retryable: result.failed.some(({ retryable }) => retryable),
      };
    confirmed = result.confirmed;
  }
  return {
    profile,
    confirmed,
    humanDocumentCheck,
    evidenceReview: evidenceReview(profile, candidate, checks, confirmed, humanDocumentCheck),
  };
}

async function main() {
  const db = await connect();
  const held: { slug: string; reasons: string[] }[] = [];
  const approved: unknown[] = [];
  const tiers: Record<string, number> = {};
  try {
    if (a.checkpoint) {
      const { rows: [lock] } = await db.query<{ acquired: boolean }>(
        "select pg_try_advisory_lock(731905,776) acquired",
      );
      if (!lock.acquired) throw Error("Another automated review batch is active");
    }
    refreshPolicies();
    startScreening();
    await loadPolicies(db);
    const rows = await candidates(db);
    log("auto_review_started", {
      gate,
      candidates: rows.length,
      limit,
      max_age_days: maxAgeDays,
      recheck: a["skip-recheck"] ? "skipped" : "required",
      accept_document_check: acceptDocumentCheck,
    });
    const catalogue = await identities(db);
    const humanChecks = await humanChecked(db, rows.map(({ slug }) => slug));
    const run = a.checkpoint && rows.length
      ? (await db.query<{ id: string }>(
          "insert into private.collection_runs(mode,options) values('auto_review',$1) returning id",
          [{ category: a.category, limit }],
        )).rows[0].id
      : undefined;
    for (let offset = 0; offset < rows.length; offset += concurrency) {
      const wave = rows.slice(offset, offset + concurrency);
      const decisions = await Promise.all(
        wave.map((candidate) => inspect(candidate, catalogue, humanChecks.has(candidate.slug))),
      );
      for (const [index, result] of decisions.entries()) {
        const { slug, revision } = wave[index];
        if (result.reasons) {
          const hold = { slug, reasons: result.reasons };
          held.push(hold);
          log("auto_review_held", hold);
          if (run) {
            const retryAfter = result.retryable
              ? new Date(Date.now() + 86_400_000).toISOString()
              : null;
            await db.query(
              "insert into private.collection_audit(run_id,task_key,event,details) values($1,$2,'auto_review_hold',$3)",
              [run, slug, { revision, gate, reasons: hold.reasons, retry_after: retryAfter }],
            );
          }
          continue;
        }
        const { profile, confirmed, evidenceReview: review, humanDocumentCheck } = result;
        // Only a live programme reading verifies a brand. Everything else is
        // searchable with an unverified standing and says so on the profile.
        const publishAs =
          confirmed?.tier === "programme" ? "verified" : "unverified";
        // What the standing rests on, named for the audit trail rather than inferred
        // from it. An intake packet that only records an evidence type is not a person
        // reading a document, and must not be filed as one.
        const basis =
          publishAs === "verified"
            ? "collector_first_party_programme"
            : confirmed?.tier === "identity"
              ? "identity_and_india_scope"
              : humanDocumentCheck
                ? "human_document_check"
                : "recorded_intake_packet";
        approved.push({ profile, revision, evidenceReview: review, publishAs, basis });
        const tier = confirmed?.tier ?? "evidence on file";
        tiers[tier] = (tiers[tier] ?? 0) + 1;
        log("auto_review_approved", {
          slug,
          revision,
          confirmation: tier,
          publish_as: publishAs,
          basis,
          evidence: confirmed?.url,
        });
      }
      await flushPolicies(db);
    }
    const day = new Date().toISOString().slice(0, 10);
    const directory = a.out ?? path.join("backups", "collector", day);
    await mkdir(directory, { recursive: true });
    const stamp = new Date().toISOString().replace(/[:.]/g, "-");
    const file = path.join(directory, `auto-review-${stamp}.json`);
    const holdFile = path.join(directory, `auto-review-${stamp}-held.json`);
    if (approved.length) await writeFile(file, JSON.stringify(approved, null, 1));
    if (held.length) await writeFile(holdFile, JSON.stringify(held, null, 1));
    if (run) await db.query(
      "update private.collection_runs set status='complete',finished_at=now() where id=$1",
      [run],
    );
    log("auto_review_complete", {
      approved: approved.length,
      run,
      by_confirmation: tiers,
      held: held.length,
      manifest: approved.length ? file : null,
      holds: held.length ? holdFile : null,
    });
  } finally {
    await db.end();
  }
}

main().catch((error: Error) => {
  console.error(error.message);
  process.exitCode = 1;
});
