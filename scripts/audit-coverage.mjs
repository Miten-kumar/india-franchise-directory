/**
 * Measures what the public catalogue actually documents, so the gap between
 * "published" and "answers a visitor's question" stays visible.
 *
 *   npm run audit:coverage          human-readable report
 *   npm run audit:coverage -- --json  one JSON object, for tracking over time
 *
 * Reads with the publishable key only, so it sees exactly what a visitor sees.
 */
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
if (!url || !key)
  throw Error(
    "Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY.",
  );
const asJson = process.argv.includes("--json");
const db = createClient(url, key, { auth: { persistSession: false } });

const photographed = new Set(
  Object.keys(
    JSON.parse(
      readFileSync(new URL("../data/covers.json", import.meta.url), "utf8"),
    ),
  ),
);

async function page(table, select, filter = (q) => q) {
  const rows = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await filter(db.from(table).select(select)).range(
      from,
      from + 999,
    );
    if (error) throw Error(table + ": " + error.message);
    rows.push(...data);
    if (data.length < 1000) break;
  }
  return rows;
}

const brands = await page("brands", "slug,profile,reviewed", (q) =>
  q.eq("status", "published"),
);
const cities = await page("outlet_locations", "brand_slug,state,city");
const addresses = await page("brand_outlets", "brand_slug,state,city",
  (q) => q.eq("listing_status", "listed")).catch(() => null);
const territories = await page("franchise_territories", "brand_slug,status");
const { count: previews } = await db
  .from("brand_previews")
  .select("slug", { count: "exact", head: true });

const total = brands.length;
const withCity = new Set(cities.map((r) => r.brand_slug));
const withAddress = new Set((addresses ?? []).map((r) => r.brand_slug));
const withTerritory = new Set(territories.map((r) => r.brand_slug));
const onAnyModel = (b, f) =>
  (b.profile.models ?? []).some(
    (m) => m?.[f] != null && String(m[f]).trim() !== "",
  );
const hasInvestment = (b) =>
  onAnyModel(b, "minInvestment") || onAnyModel(b, "maxInvestment");
const hasPhoto = (b) =>
  Boolean(b.profile.cover?.src) || photographed.has(b.slug);

const have = {
  "brand photograph": brands.filter(hasPhoto).length,
  "authorized logo": brands.filter((b) => b.profile.logo?.src).length,
  "official franchise enquiry link": brands.filter((b) => b.profile.application).length,
  "documented training and support": brands.filter((b) => b.profile.trainingSupport && b.profile.trainingSource).length,
  "documented alias": brands.filter((b) => b.profile.aliases?.length).length,
  description: brands.filter((b) => String(b.profile.description ?? "").trim())
    .length,
  "description over 120 chars": brands.filter(
    (b) => String(b.profile.description ?? "").trim().length >= 120,
  ).length,
  origin: brands.filter((b) => String(b.profile.origin ?? "").trim()).length,
  "outlet summary": brands.filter((b) =>
    String(b.profile.outletSummary ?? "").trim(),
  ).length,
  "setup investment": brands.filter(hasInvestment).length,
  "franchise fee": brands.filter((b) => onAnyModel(b, "fee")).length,
  royalty: brands.filter((b) => onAnyModel(b, "royalty")).length,
  "property size": brands.filter((b) => onAnyModel(b, "area")).length,
  staffing: brands.filter((b) => onAnyModel(b, "staff")).length,
  "≥1 outlet city": brands.filter((b) => withCity.has(b.slug)).length,
  "≥1 outlet address": brands.filter((b) => withAddress.has(b.slug)).length,
  "≥1 territory record": brands.filter((b) => withTerritory.has(b.slug)).length,
  "≥1 source": brands.filter((b) => (b.profile.sources ?? []).length > 0)
    .length,
  "official source checked": brands.filter((b) => b.reviewed).length,
};

const byCategory = {};
for (const b of brands) {
  const c = b.profile.category ?? "Unknown";
  byCategory[c] ??= { published: 0, photo: 0, investment: 0, city: 0 };
  byCategory[c].published++;
  if (hasPhoto(b)) byCategory[c].photo++;
  if (hasInvestment(b)) byCategory[c].investment++;
  if (withCity.has(b.slug)) byCategory[c].city++;
}

if (asJson) {
  console.log(
    JSON.stringify(
      {
        measured_on: new Date().toISOString().slice(0, 10),
        published: total,
        released_previews: previews,
        documented_outlet_addresses: addresses?.length ?? null,
        states_with_operating_cities: new Set([...cities, ...(addresses ?? [])].map(({ state }) => state)).size,
        cities_with_operating_evidence: new Set([...cities, ...(addresses ?? [])].map(({ state, city }) => state + "\u0000" + city)).size,
        brands_with_open_territory: new Set(territories.filter(({ status }) => status === "open").map(({ brand_slug }) => brand_slug)).size,
        have,
        by_category: byCategory,
      },
      null,
      2,
    ),
  );
} else {
  const pct = (n) => ((n / total) * 100).toFixed(1).padStart(5) + "%";
  console.log(
    `\nPublic catalogue coverage · ${new Date().toISOString().slice(0, 10)}`,
  );
  console.log(`${total} published profiles · ${previews} identity previews\n`);
  console.log("  field                       documented   missing");
  for (const [label, n] of Object.entries(have))
    console.log(
      "  " +
        label.padEnd(27) +
        String(n).padStart(6) +
        pct(n).padStart(8) +
        String(total - n).padStart(8),
    );
  console.log("\n  by category");
  console.table(byCategory);
}
