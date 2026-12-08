import { createHash } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { parseArgs } from "node:util";
import path from "node:path";
import { getDomain } from "tldts";
import { brandSchema, type Profile } from "../../lib/catalog";
import { load } from "cheerio";
import { extract } from "./extract";
import {
  hostKey,
  html,
  publicUrl,
  refreshPolicies,
  sourceExcluded,
} from "./http";
import { match, nameKey } from "./identity";
import { flushPolicies, loadPolicies, startScreening } from "./policy";
import { connect, identities } from "./store";
import type pg from "pg";

const log = (event: string, details: object = {}) =>
  console.log(JSON.stringify({ event, ...details }));

const { values: a } = parseArgs({
  options: {
    limit: { type: "string" },
    category: { type: "string" },
    out: { type: "string" },
    "skip-recheck": { type: "boolean" },
    "accept-document-check": { type: "boolean" },
    "max-age-days": { type: "string" },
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
  tier: "programme" | "source";
  programme?: string;
  digest: string;
  truncated: boolean;
};
type Recheck =
  | { confirmed: Confirmation }
  | { failed: { url: string; reason: string }[] };
// The brand has to still be named on its own page, and the page has to still be
// about franchising, before a recorded document check counts as standing.
const franchiseWording =
  /\bfranchis(?:e|ee|es|ing|or)\b|\bdealership\b|\bdistributorship\b/i;
async function recheck(profile: Profile, candidate: Candidate): Promise<Recheck> {
  const site = getDomain(profile.website, { allowPrivateDomains: true });
  const ordered = [
    ...profile.models.map(({ source }) => source),
    ...(candidate.evidence_urls ?? []),
    ...profile.sources.map(({ url }) => url),
  ].filter((url) => getDomain(url, { allowPrivateDomains: true }) === site);
  const tried: { url: string; reason: string }[] = [];
  let standing: Confirmation | undefined;
  for (const url of [...new Set(ordered)].slice(0, 4)) {
    try {
      const page = await html(url);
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
        if (acceptDocumentCheck && candidate.intake_packet && namesBrand && franchising)
          standing ??= {
            url: page.url,
            tier: "source",
            digest,
            truncated: Boolean(page.truncated),
          };
        tried.push({
          url,
          reason:
            (found.reason ?? "No franchise programme found") +
            (namesBrand ? "" : "; the page no longer names the brand") +
            (franchising ? "" : "; the page carries no franchise wording"),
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
) {
  const today = new Date().toISOString().slice(0, 10);
  const models = profile.models.map(({ name }) => name).join(", ");
  const basis = [
    candidate.machine_evidence ? "collector first-party evidence" : undefined,
    candidate.intake_packet ? "an individual first-party document check" : undefined,
  ]
    .filter(Boolean)
    .join(" and ");
  const recheckLine = !confirmed
    ? "The cited pages were not re-fetched in this batch; publication rests on the evidence already on file."
    : confirmed.tier === "programme"
      ? `Re-fetched ${confirmed.url} under the site's robots policy and terms before publishing: the page still states the Indian franchise programme (${confirmed.programme}). Page digest ${confirmed.digest.slice(0, 16)}.`
      : `Re-fetched ${confirmed.url} under the site's robots policy and terms before publishing: it is still reachable, still names the brand and still carries franchise wording, but the extractor could not re-derive the programme text from the page. The programme rests on the recorded first-party document check, not on this fetch. Page digest ${confirmed.digest.slice(0, 16)}.`;
  const lines = [
    `Automated editorial review on ${today} (collector gate v1, confirmation: ${confirmed?.tier ?? "none, evidence on file"}).`,
    `Draft ${candidate.slug} revision ${candidate.revision} satisfies every readiness rule the editorial review enforces: a dated first-party source, ${profile.models.length} documented franchise model(s) (${models}) sourced from the brand's own domain, ${basis}, and no open identity or field conflict.`,
    recheckLine,
    `Identity matched against the full catalogue with no ambiguous or conflicting match. Every cited source is a public HTTPS address on ${checks.site}, none excluded by site policy. Newest source checked ${checks.ageDays} day(s) ago.`,
    `No profile field was altered by this review, and no availability is claimed beyond the sourced geography already recorded.`,
  ];
  return lines.join(" ").slice(0, 2000);
}

async function candidates(db: pg.Client): Promise<Candidate[]> {
  const { rows } = await db.query<Candidate>(
    `select c.slug,c.revision,c.profile,c.model_count,c.source_count,c.dated_source,
       c.machine_evidence,c.intake_packet,c.conflict,
       coalesce((select array_agg(value) from jsonb_array_elements_text(coalesce(c.evidence_urls,'[]'::jsonb))),'{}') evidence_urls,
       c.locations,c.territories
     from private.collection_publication_candidates c
     where ($1::text is null or c.profile->>'category'=$1)
     order by c.slug limit $2`,
    [a.category ?? null, limit],
  );
  return rows;
}

async function main() {
  const db = await connect();
  const held: { slug: string; reasons: string[] }[] = [];
  const approved: unknown[] = [];
  const tiers: Record<string, number> = {};
  try {
    refreshPolicies();
    startScreening();
    await loadPolicies(db);
    const rows = await candidates(db);
    log("auto_review_started", {
      candidates: rows.length,
      limit,
      max_age_days: maxAgeDays,
      recheck: a["skip-recheck"] ? "skipped" : "required",
      accept_document_check: acceptDocumentCheck,
    });
    const catalogue = await identities(db);
    for (const candidate of rows) {
      const assembled = {
        ...candidate.profile,
        slug: candidate.slug,
        locations: candidate.locations ?? [],
        territories: candidate.territories ?? [],
      };
      const parsed = brandSchema.safeParse(assembled);
      if (!parsed.success) {
        held.push({
          slug: candidate.slug,
          reasons: ["The stored draft does not satisfy the published profile schema"],
        });
        continue;
      }
      const profile = parsed.data;
      const checks = staticChecks(candidate, profile);
      // The publisher refuses an ambiguous identity; the reviewer must not offer one.
      const identity = match(
        { name: profile.name, slug: profile.slug, url: profile.website, source: profile.website },
        catalogue,
      );
      if (identity.ambiguous)
        checks.failures.push("Identity matches more than one catalogue entry");
      if (identity.slug && identity.slug !== profile.slug)
        checks.failures.push("Identity resolves to a different catalogue entry: " + identity.slug);
      if (checks.failures.length) {
        held.push({ slug: candidate.slug, reasons: checks.failures });
        log("auto_review_held", { slug: candidate.slug, reasons: checks.failures });
        continue;
      }
      let confirmed: Confirmation | undefined;
      if (!a["skip-recheck"]) {
        const result = await recheck(profile, candidate);
        if ("failed" in result) {
          const reasons = result.failed.length
            ? result.failed.map(({ url, reason }) => `${url}: ${reason}`)
            : ["No first-party evidence URL on the brand's own domain"];
          held.push({ slug: candidate.slug, reasons });
          log("auto_review_held", { slug: candidate.slug, reasons });
          continue;
        }
        confirmed = result.confirmed;
      }
      approved.push({
        profile,
        revision: candidate.revision,
        evidenceReview: evidenceReview(profile, candidate, checks, confirmed),
      });
      const tier = confirmed?.tier ?? "evidence on file";
      tiers[tier] = (tiers[tier] ?? 0) + 1;
      log("auto_review_approved", {
        slug: candidate.slug,
        revision: candidate.revision,
        confirmation: confirmed?.tier ?? "evidence on file",
        evidence: confirmed?.url,
      });
    }
    await flushPolicies(db);
    const day = new Date().toISOString().slice(0, 10);
    const directory = a.out ?? path.join("backups", "collector", day);
    await mkdir(directory, { recursive: true });
    const stamp = new Date().toISOString().replace(/[:.]/g, "-");
    const file = path.join(directory, `auto-review-${stamp}.json`);
    const holdFile = path.join(directory, `auto-review-${stamp}-held.json`);
    if (approved.length) await writeFile(file, JSON.stringify(approved, null, 1));
    if (held.length) await writeFile(holdFile, JSON.stringify(held, null, 1));
    log("auto_review_complete", {
      approved: approved.length,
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
