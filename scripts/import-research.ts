import { readFile } from "node:fs/promises";
import { parse } from "csv-parse/sync";
import { createClient } from "@supabase/supabase-js";
import {
  brandSchema,
  categories,
  dateOnly,
  slugify,
  httpUrl,
} from "../lib/catalog";
import { searchText } from "../lib/search";

async function main() {
  const file = process.argv[2];
  if (!file) throw Error("Supply the path to the franchise research CSV.");
  const db = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { persistSession: false } },
  );
  const rows: Record<string, string>[] = parse(await readFile(file), {
    columns: true,
    bom: true,
    trim: true,
    skip_empty_lines: true,
  });
  if (!rows.length) throw Error("Empty research file.");
  if (
    "candidate_source_url" in rows[0] &&
    !("franchise_evidence_url" in rows[0])
  ) {
    const leads = rows.map((r, i) => {
      if (
        !r.brand_name ||
        !r.why_excluded ||
        (r.category && !categories.some((c) => c === r.category)) ||
        !httpUrl.safeParse(r.candidate_source_url).success ||
        !dateOnly.safeParse(r.last_checked_date).success
      )
        throw Error("Invalid candidate at row " + (i + 2));
      return {
        brand_name: r.brand_name,
        category: r.category || null,
        candidate_source_url: r.candidate_source_url,
        last_checked_date: r.last_checked_date,
        why_excluded: r.why_excluded,
      };
    });
    const { error } = await db.from("research_candidates").upsert(leads, {
      onConflict: "brand_name,candidate_source_url",
    });
    if (error) throw Error(error.message);
    console.log("Private candidate rows processed:", leads.length);
    return;
  }
  const identities: { slug: string; name: string; website: string }[] = [];
  for (let offset = 0; ; offset += 500) {
    const { data, error } = await db
      .from("brands")
      .select("slug,name:profile->>name,website:profile->>website")
      .order("slug")
      .range(offset, offset + 499);
    if (error) throw Error(error.message);
    identities.push(...data);
    if (data.length < 500) break;
  }
  const websiteKey = (s: string) => {
    const u = new URL(s);
    return (
      u.hostname.toLowerCase().replace(/^www\./, "") +
      u.pathname.replace(/\/$/, "")
    );
  };
  const seen = new Set<string>();
  const items = rows.map((r, i) => {
    try {
      if (
        r.status !== "draft" ||
        r.brand_verification_status !== "pending_admin_review"
      )
        throw Error("Expected unreviewed draft research.");
      const name = r.brand_name,
        slug = slugify(searchText(name)),
        site = websiteKey(r.official_website_url);
      const named = identities.filter(
        (b) => b.slug === slug || searchText(b.name) === searchText(name),
      );
      // Multiple programmes can legitimately share the parent company's site.
      const matches = named.length
        ? named
        : identities.filter((b) => websiteKey(b.website) === site);
      if (matches.length > 1) throw Error("Ambiguous existing brand");
      const id = matches[0]?.slug ?? slug;
      if (seen.has(id)) throw Error("Duplicate brand in batch");
      seen.add(id);
      const primary = httpUrl.parse(r.franchise_evidence_url);
      const sources = [
        {
          url: primary,
          checked: r.last_checked_date,
          label: [r.franchise_evidence_type, r.franchise_evidence_scope]
            .join(" · ")
            .replaceAll("_", " "),
        },
      ];
      if (r.additional_evidence_url)
        sources.push({
          url: httpUrl.parse(r.additional_evidence_url),
          checked: r.last_checked_date,
          label: "Additional franchise evidence",
        });
      const money = (s: string) => {
        if (!s) return undefined;
        if (!/^\d+(\.\d+)?$/.test(s)) throw Error("Invalid monetary value");
        return Number(s);
      };
      const terms = (min: string, max: string) =>
        min && max
          ? min === max
            ? min
            : min + "–" + max
          : min
            ? "At least " + min
            : max
              ? "Up to " + max
              : undefined;
      const names = (r.franchise_models || "")
        .split("|")
        .map((n) => n.trim())
        .filter(Boolean);
      if (r.cost_model && !names.includes(r.cost_model))
        names.push(r.cost_model);
      const models = names.map((n) => {
        const source =
          n === "Manufacturing" && r.additional_evidence_url
            ? r.additional_evidence_url
            : primary;
        if (n !== r.cost_model) return { name: n, source };
        const area = terms(r.property_min_sq_ft, r.property_max_sq_ft);
        return {
          name: n,
          source,
          minInvestment: money(r.setup_investment_min_inr),
          maxInvestment: money(r.setup_investment_max_inr),
          fee:
            r.franchise_fee_min_inr === r.franchise_fee_max_inr
              ? money(r.franchise_fee_min_inr)
              : undefined,
          area: area ? area + " sq ft" : undefined,
          royalty: r.royalty_terms || undefined,
          staff: r.staffing || undefined,
        };
      });
      const profile = brandSchema.parse({
        name,
        slug: id,
        category: r.category,
        subcategory: r.subcategory || undefined,
        website: r.official_website_url,
        description: r.subcategory || r.category,
        sources,
        models,
        origin:
          [r.origin_city, r.origin_state].filter(Boolean).join(", ") ||
          undefined,
        locations: [],
        territories: r.example_territory_status
          ? [
              {
                state: r.example_territory_state,
                city: r.example_territory_city || undefined,
                status: r.example_territory_status,
                source: primary,
              },
            ]
          : [],
      });
      return { existing: matches.length === 1, profile, supplied: r };
    } catch (e) {
      throw Error("Row " + (i + 2) + " (" + r.brand_name + "): " + String(e));
    }
  });
  const { data, error } = await db.rpc("import_research_batch", { items });
  if (error) throw Error(error.message);
  console.log(JSON.stringify(data));
  console.log(
    "Matched records:",
    items
      .filter((i) => i.existing)
      .map((i) => i.profile.name)
      .join(", "),
  );
}
main().catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
});
