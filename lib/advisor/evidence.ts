/** Builds the evidence pack a model is allowed to cite from. Every fact
 * carries a stable id, its value and the source that documents it, so the
 * validator can refuse any claim the pack doesn't back. See
 * docs/AI_ADVISOR_PLAN.md. */
import { investment, money, type Brand } from "../catalog";
import type { Fit } from "./fit";

export type Fact = {
  id: string;
  label: string;
  value: string;
  source: string;
  checked: string;
};

export type EvidencePack = {
  slug: string;
  name: string;
  category: string;
  website: string;
  fit: Fit;
  facts: Fact[];
  missing: string[];
};

const checkedFor = (brand: Brand, source: string | undefined) =>
  brand.sources.find((s) => s.url === source)?.checked;

/** One stable id per fact: `<slug>.m<modelIndex>.<field>`, or `<slug>.<field>`
 * for brand-level facts that aren't tied to a model. */
function fact(
  brand: Brand,
  modelIndex: number,
  field: string,
  label: string,
  value: string | undefined,
  source: string | undefined,
): Fact | undefined {
  if (!value || !source) return undefined;
  const checked = checkedFor(brand, source);
  if (!checked) return undefined;
  const id = modelIndex >= 0 ? `${brand.slug}.m${modelIndex}.${field}` : `${brand.slug}.${field}`;
  return { id, label, value, source, checked };
}

export function evidencePack(brand: Brand, fit: Fit): EvidencePack {
  const model = fit.modelIndex >= 0 ? brand.models[fit.modelIndex] : undefined;
  const facts: Fact[] = [];
  const missing: string[] = [];

  const push = (f: Fact | undefined, gap: string) => {
    if (f) facts.push(f);
    else missing.push(gap);
  };

  if (model) {
    push(
      fact(
        brand,
        fit.modelIndex,
        "investment",
        "Investment",
        model.minInvestment != null || model.maxInvestment != null ? investment(model) : undefined,
        model.source,
      ),
      "setup investment",
    );
    push(
      fact(brand, fit.modelIndex, "fee", "Franchise fee", model.fee != null ? money(model.fee) : undefined, model.source),
      "franchise fee",
    );
    push(fact(brand, fit.modelIndex, "area", "Area required", model.area, model.source), "area required");
    push(fact(brand, fit.modelIndex, "royalty", "Royalty", model.royalty, model.source), "royalty");
  } else {
    missing.push("documented franchise model");
  }

  for (const territory of brand.territories.slice(0, 6)) {
    const f = fact(
      brand,
      -1,
      `territory.${territory.state}.${territory.city ?? "state"}`,
      "Territory",
      [territory.city, territory.state, "— " + territory.status].filter(Boolean).join(", "),
      territory.source,
    );
    if (f) facts.push(f);
  }
  if (!brand.territories.length) missing.push("open or closed territories");

  return {
    slug: brand.slug,
    name: brand.name,
    category: brand.category,
    website: brand.website,
    fit,
    facts,
    missing: [...new Set(missing)],
  };
}
