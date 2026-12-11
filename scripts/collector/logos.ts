/**
 * Fills the logo a published profile never carried.
 *
 * The collector reads a brand's logo while it reads the brand's page, so brands
 * collected before that existed show a monogram with no image on file. This pass
 * re-reads a page the profile already cites, under the site's robots policy and
 * terms, and writes only the logo: every other field, every outlet and every
 * territory is republished exactly as it stands. When no cited page carries an
 * image, the brand's own home page is read last.
 *
 *   node --import tsx scripts/collector/logos.ts --limit 50          # report only
 *   node --import tsx scripts/collector/logos.ts --limit 50 --apply  # write them
 */
import { parseArgs } from "node:util";
import { createClient } from "@supabase/supabase-js";
import { getDomain } from "tldts";
import { brandSchema } from "../../lib/catalog";
import { readLogo } from "./extract";
import { html, refreshPolicies } from "./http";
import { flushPolicies, loadPolicies, startScreening } from "./policy";
import { connect } from "./store";

const log = (event: string, details: object = {}) =>
  console.log(JSON.stringify({ event, ...details }));

const { values: a } = parseArgs({
  options: {
    limit: { type: "string" },
    "max-seconds": { type: "string" },
    apply: { type: "boolean" },
  },
});
const limit = Math.min(Math.max(Number(a.limit ?? 100), 1), 2000);
const deadline = Date.now() + Math.min(Math.max(Number(a["max-seconds"] ?? 1800), 30), 21600) * 1000;

const columns =
  "revision,status,reviewed,profile,outlet_locations(state,city,source),franchise_territories(state,city,status,source)";
type BrandRow = {
  revision: number;
  status: string;
  reviewed: boolean;
  profile: Record<string, unknown> & { name: string; sources: { url: string }[] };
  outlet_locations: { state: string; city: string; source: string }[];
  franchise_territories: { state: string; city: string | null; status: string; source: string }[];
};

async function main() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  const editorialKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const token = process.env.COLLECTOR_ADMIN_ACCESS_TOKEN;
  if (!url || !key || (!editorialKey && !token))
    throw Error("Supabase editorial access is required");
  const auth = { persistSession: false, autoRefreshToken: false };
  const editor = createClient(url, token ? key : editorialKey!, {
    auth,
    global: token ? { headers: { Authorization: "Bearer " + token } } : {},
  });
  const db = await connect();
  let read = 0;
  let found = 0;
  let written = 0;
  const skipped: Record<string, number> = {};
  const note = (reason: string) => {
    skipped[reason] = (skipped[reason] ?? 0) + 1;
  };
  try {
    const { rows: [lock] } = await db.query<{ acquired: boolean }>(
      "select pg_try_advisory_lock(731905,777) acquired",
    );
    if (!lock.acquired) throw Error("Another logo pass is active");
    refreshPolicies();
    startScreening();
    await loadPolicies(db);
    // A brand holding a representative confirmation is left alone: saving a changed
    // profile clears that confirmation, and an image is not worth discarding it.
    const { rows: pending } = await db.query<{ slug: string }>(
      `select slug from public.brands
       where status='published' and not (profile ? 'logo') and confirmation is null
       order by slug limit $1`,
      [limit],
    );
    log("logo_backfill_started", { candidates: pending.length, apply: Boolean(a.apply) });
    for (const { slug } of pending) {
      if (Date.now() > deadline) {
        note("deadline reached");
        break;
      }
      const row = await editor.from("brands").select(columns).eq("slug", slug).maybeSingle<BrandRow>();
      if (row.error || !row.data) {
        note("profile could not be read");
        continue;
      }
      const brand = row.data;
      const site = getDomain(String(brand.profile.website ?? ""), { allowPrivateDomains: true });
      // Only a page the profile already cites, so the image carries a source the
      // published profile lists, and only one on the brand's own domain.
      const cited = brand.profile.sources
        .map(({ url: source }) => source)
        .filter((source) => site && getDomain(source, { allowPrivateDomains: true }) === site);
      // The brand's own site, as the profile declares it. A franchise enquiry page
      // often carries no mark at all, while the home page is the one place a brand
      // reliably shows its own; it is read only after every page the profile cites,
      // so a cited source still wins when it has an image.
      const home = String(brand.profile.website ?? "");
      const pages = [...new Set([...cited, ...(site && home ? [home] : [])])].slice(0, 4);
      if (!pages.length) {
        note("no page on the brand's own domain");
        continue;
      }
      let logo: { src: string; source: string; alt: string } | undefined;
      for (const source of pages) {
        read++;
        try {
          const page = await html(source);
          // A page that redirected to another domain is not the cited page.
          if (getDomain(page.url, { allowPrivateDomains: true }) !== site) {
            note("cited page redirects off the brand's domain");
            continue;
          }
          const src = readLogo(page.body, page.url);
          if (!src) continue;
          logo = { src, source, alt: brand.profile.name + " logo" };
          break;
        } catch (error) {
          note(error instanceof Error ? error.message : String(error));
        }
      }
      if (!logo) {
        note("no image on any page of the brand's own site");
        continue;
      }
      found++;
      const profile = {
        ...brand.profile,
        slug,
        logo,
        locations: brand.outlet_locations,
        territories: brand.franchise_territories,
      };
      const parsed = brandSchema.safeParse(profile);
      if (!parsed.success) {
        // Naming the field that failed: the parse covers the whole profile, so the
        // refusal is as often a field that drifted before this pass as the logo itself.
        const where = parsed.error.issues
          .map((issue) => issue.path.join("."))
          .filter(Boolean)
          .slice(0, 3)
          .join(", ");
        note("profile fails the published schema at " + (where || "an unnamed field"));
        continue;
      }
      if (!a.apply) {
        log("logo_found", { slug, src: logo.src, source: logo.source });
        continue;
      }
      // Status and review standing are republished as they stand: this pass adds an
      // image and never verifies, unverifies or unpublishes a brand.
      const save = await editor.rpc("save_brand", {
        p_data: parsed.data,
        p_status: brand.status,
        p_reviewed: brand.reviewed,
        p_revision: brand.revision,
      });
      if (save.error) {
        note(save.error.message);
        continue;
      }
      written++;
      log("logo_written", { slug, src: logo.src, source: logo.source });
    }
    await flushPolicies(db);
  } finally {
    await db.end();
  }
  log("logo_backfill_complete", { pages_read: read, logos_found: found, written, skipped });
}

main().catch((error) => {
  log("logo_backfill_failed", { error: error instanceof Error ? error.message : String(error) });
  process.exitCode = 1;
});
