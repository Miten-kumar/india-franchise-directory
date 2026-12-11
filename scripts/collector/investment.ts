/**
 * Fills the commercial figures a published profile never carried.
 *
 * Most brands in the catalogue document a franchise format but no money: the
 * figures were on the page all along, written as prose under the publisher's own
 * labels rather than in the labelled table the collector used to be able to read.
 * This pass re-reads a page the profile already cites, under the site's robots
 * policy and terms, and fills only the figures the page states outright.
 *
 * It runs on brands that document exactly one format. Where a page offers two,
 * which format a loose figure belongs to is the page's to say, and a page that
 * has not said it is not guessed at.
 *
 *   node --import tsx scripts/collector/investment.ts --limit 50          # report only
 *   node --import tsx scripts/collector/investment.ts --limit 50 --apply  # write them
 */
import { parseArgs } from "node:util";
import { load } from "cheerio";
import { createClient } from "@supabase/supabase-js";
import { getDomain } from "tldts";
import { brandSchema } from "../../lib/catalog";
import { html, refreshPolicies } from "./http";
import { labelledFigures, type Figures } from "./models";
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
const limit = Math.min(Math.max(Number(a.limit ?? 100), 1), 4000);
const deadline =
  Date.now() + Math.min(Math.max(Number(a["max-seconds"] ?? 1800), 30), 21600) * 1000;

const columns =
  "revision,status,reviewed,profile,outlet_locations(state,city,source),franchise_territories(state,city,status,source)";
type Model = { name: string; source: string } & Figures;
type BrandRow = {
  revision: number;
  status: string;
  reviewed: boolean;
  profile: Record<string, unknown> & {
    name: string;
    website?: string;
    models: Model[];
    sources: { url: string }[];
  };
  outlet_locations: { state: string; city: string; source: string }[];
  franchise_territories: { state: string; city: string | null; status: string; source: string }[];
};

const fields = ["minInvestment", "maxInvestment", "fee", "royalty", "area", "staff"] as const;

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
  const filled: Record<string, number> = {};
  const skipped: Record<string, number> = {};
  const note = (reason: string) => {
    skipped[reason] = (skipped[reason] ?? 0) + 1;
  };
  try {
    const { rows: [lock] } = await db.query<{ acquired: boolean }>(
      "select pg_try_advisory_lock(731905,778) acquired",
    );
    if (!lock.acquired) throw Error("Another investment pass is active");
    refreshPolicies();
    startScreening();
    await loadPolicies(db);
    // A brand holding a representative confirmation is left alone: saving a changed
    // profile clears that confirmation, and a figure is not worth discarding it.
    const { rows: pending } = await db.query<{ slug: string }>(
      `select slug from public.brands
       where status='published' and confirmation is null
         and jsonb_array_length(profile->'models') = 1
         and not exists (
           select 1 from jsonb_array_elements(profile->'models') m
           where m ? 'minInvestment' or m ? 'maxInvestment' or m ? 'fee'
             or m ? 'royalty' or m ? 'area' or m ? 'staff')
       order by slug limit $1`,
      [limit],
    );
    log("investment_backfill_started", { candidates: pending.length, apply: Boolean(a.apply) });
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
      const model = brand.profile.models[0];
      const site = getDomain(String(brand.profile.website ?? ""), { allowPrivateDomains: true });
      const own = (source: string) =>
        Boolean(site) && getDomain(source, { allowPrivateDomains: true }) === site;
      // The page the model already cites comes first, so a figure found there needs
      // no new citation; then the rest of the profile's own-domain sources, then the
      // brand's home page.
      const pages = [
        ...new Set([
          ...(own(model.source) ? [model.source] : []),
          ...brand.profile.sources.map(({ url: source }) => source).filter(own),
          ...(site && brand.profile.website ? [brand.profile.website] : []),
        ]),
      ].slice(0, 4);
      if (!pages.length) {
        note("no page on the brand's own domain");
        continue;
      }
      let figures: Figures | undefined;
      let citation = model.source;
      for (const source of pages) {
        read++;
        try {
          const page = await html(source);
          // A page that redirected to another domain is not the page we cited.
          if (!own(page.url)) {
            note("cited page redirects off the brand's domain");
            continue;
          }
          const document = load(page.body);
          // The same strip the collector applies when it reads a page for evidence:
          // a figure in site furniture belongs to another page's offer, not this one.
          document("script,style,noscript,nav,footer,header,form,aside").remove();
          const stated = labelledFigures(document);
          if (!Object.keys(stated).length) continue;
          figures = stated;
          citation = source;
          break;
        } catch (error) {
          note(error instanceof Error ? error.message : String(error));
        }
      }
      if (!figures) {
        note("no stated figure on any page of the brand's own site");
        continue;
      }
      found++;
      for (const field of fields) if (figures[field] !== undefined) filled[field] = (filled[field] ?? 0) + 1;
      const profile = {
        ...brand.profile,
        slug,
        // The figures are the substantive claim, so the format cites the page that
        // states them rather than the page that merely named the format.
        models: [{ ...model, ...figures, source: citation }],
        locations: brand.outlet_locations,
        territories: brand.franchise_territories,
      };
      const parsed = brandSchema.safeParse(profile);
      if (!parsed.success) {
        const where = parsed.error.issues
          .map((issue) => issue.path.join("."))
          .filter(Boolean)
          .slice(0, 3)
          .join(", ");
        note("profile fails the published schema at " + (where || "an unnamed field"));
        continue;
      }
      if (!a.apply) {
        log("figures_found", { slug, ...figures, page: citation });
        continue;
      }
      // Status and review standing are republished as they stand: this pass adds
      // figures and never verifies, unverifies or unpublishes a brand.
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
      log("figures_written", { slug, ...figures, page: citation });
    }
    await flushPolicies(db);
  } finally {
    await db.end();
  }
  log("investment_backfill_complete", { pages_read: read, brands_with_figures: found, written, filled, skipped });
}

main().catch((error) => {
  log("investment_backfill_failed", { error: error instanceof Error ? error.message : String(error) });
  process.exitCode = 1;
});
