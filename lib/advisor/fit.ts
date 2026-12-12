/** Deterministic candidate ranking for the AI advisor. A model never decides
 * which brand fits: it only explains a ranking this module already computed
 * from the published catalogue. See docs/AI_ADVISOR_PLAN.md. */
import type { Brand, Profile } from "../catalog";
import { startingInvestmentBand } from "../investment";

export type AdvisorProfile = {
  budget?: number;
  city?: string;
  state?: string;
  areaSqft?: number;
  category?: string;
};

type Model = Profile["models"][number];

/** Reads "200–500 sq ft", "At least 1,500 sq ft", "About 250 sq ft" and
 * similar free text. Returns the smallest number found as the floor and the
 * largest as the ceiling; a single figure is both. Text with no number near a
 * size unit is left unknown rather than guessed at. */
export function parseArea(text: string | undefined): { min: number; max: number } | undefined {
  if (!text) return undefined;
  const unit = /(sq\.?\s?ft|sqft|square\s?feet)/i;
  if (!unit.test(text)) return undefined;
  const numbers = [...text.matchAll(/\d[\d,]*/g)]
    .map((m) => Number(m[0].replace(/,/g, "")))
    .filter((n) => Number.isFinite(n) && n > 0);
  if (!numbers.length) return undefined;
  return { min: Math.min(...numbers), max: Math.max(...numbers) };
}

export type SubScores = {
  budget: number;
  location: number;
  area: number;
  category: number;
  evidence: number;
};

export type Fit = {
  slug: string;
  modelIndex: number;
  total: number;
  scores: SubScores;
  reasons: string[];
  cautions: string[];
};

const territoryMatch = (b: Brand, profile: AdvisorProfile) => {
  if (!profile.city && !profile.state) return undefined;
  const here = b.territories.filter(
    (t) =>
      (!profile.state || t.state === profile.state) &&
      (!profile.city || !t.city || t.city.toLowerCase() === profile.city.toLowerCase()),
  );
  if (here.some((t) => t.status === "closed")) return "closed" as const;
  if (here.some((t) => t.status === "open")) return "open" as const;
  const outlet = b.locations.some(
    (l) =>
      (!profile.state || l.state === profile.state) &&
      (!profile.city || l.city.toLowerCase() === profile.city.toLowerCase()),
  );
  return outlet ? ("outlet" as const) : undefined;
};

/** Scores one model of one brand against a visitor profile. Each sub-score is
 * 0–100 so the caller can both rank and explain. Unknown data is neutral
 * (50), never counted against the brand, and flagged in `reasons` as a gap
 * rather than silently assumed. */
export function scoreModel(
  brand: Brand,
  model: Model,
  modelIndex: number,
  profile: AdvisorProfile,
): Fit {
  const reasons: string[] = [];
  const cautions: string[] = [];

  let budget = 50;
  const starting = model.minInvestment ?? model.maxInvestment;
  if (profile.budget != null) {
    if (starting == null) {
      cautions.push("No documented investment figure to check against the budget.");
    } else if (starting <= profile.budget) {
      budget = 100;
      reasons.push("Starting investment is within the stated budget.");
    } else {
      const over = starting / profile.budget;
      budget = over <= 1.3 ? 55 : over <= 1.8 ? 25 : 5;
      cautions.push("Starting investment is above the stated budget.");
    }
  }

  let location = 50;
  const territory = territoryMatch(brand, profile);
  if (profile.city || profile.state) {
    if (territory === "open") {
      location = 100;
      reasons.push("Territory is recorded as open in this location.");
    } else if (territory === "outlet") {
      location = 85;
      reasons.push("An outlet is already documented in this location.");
    } else if (territory === "closed") {
      location = 10;
      cautions.push("Territory is recorded as closed in this location.");
    } else {
      location = 45;
      cautions.push("No documented territory status for this location.");
    }
  }

  let area = 50;
  const band = parseArea(model.area);
  if (profile.areaSqft != null) {
    if (!band) {
      cautions.push("No documented area requirement to compare.");
    } else if (profile.areaSqft >= band.min && profile.areaSqft <= band.max * 1.25) {
      area = 100;
      reasons.push("Documented area requirement fits the space available.");
    } else if (profile.areaSqft < band.min) {
      area = 20;
      cautions.push("Documented area requirement is larger than the space available.");
    } else {
      area = 70;
    }
  }

  let category = 50;
  if (profile.category) {
    category = brand.category === profile.category ? 100 : 20;
    if (category === 100) reasons.push("Matches the requested category.");
  }

  const documented = [
    model.minInvestment != null || model.maxInvestment != null,
    Boolean(model.area?.trim()),
    Boolean(model.fee != null),
    brand.territories.length > 0 || brand.locations.length > 0,
  ].filter(Boolean).length;
  const evidence = Math.min(100, 40 + documented * 15);

  const scores: SubScores = { budget, location, area, category, evidence };
  const weights: Record<keyof SubScores, number> = {
    budget: 0.3,
    location: 0.25,
    area: 0.15,
    category: 0.2,
    evidence: 0.1,
  };
  const total =
    Object.entries(scores).reduce(
      (sum, [key, value]) => sum + value * weights[key as keyof SubScores],
      0,
    ) || 0;

  return { slug: brand.slug, modelIndex, total: Math.round(total), scores, reasons, cautions };
}

/** Keeps the best-fitting model per brand, so a brand with five formats isn't
 * ranked five times. */
export function fitScore(brand: Brand, profile: AdvisorProfile): Fit {
  const models = brand.models.length ? brand.models : [undefined];
  const scored = models.map((model, index) =>
    model
      ? scoreModel(brand, model, index, profile)
      : { ...scoreModel(brand, {} as Model, -1, profile), modelIndex: -1 },
  );
  return scored.sort((a, b) => b.total - a.total)[0];
}

export function startingBandLabel(price: number | undefined) {
  return startingInvestmentBand(price);
}
