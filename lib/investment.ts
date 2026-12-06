import type { Brand, Profile } from "./catalog";

export const investmentBands = [
  { value: "under-1-lakh", label: "Under ₹1 lakh", min: 0, max: 100_000 },
  { value: "1-to-5-lakh", label: "₹1–5 lakh", min: 100_000, max: 500_000 },
  { value: "5-to-10-lakh", label: "₹5–10 lakh", min: 500_000, max: 1_000_000 },
  {
    value: "10-to-20-lakh",
    label: "₹10–20 lakh",
    min: 1_000_000,
    max: 2_000_000,
  },
  {
    value: "20-to-50-lakh",
    label: "₹20–50 lakh",
    min: 2_000_000,
    max: 5_000_000,
  },
  {
    value: "50-lakh-to-1-crore",
    label: "₹50 lakh–₹1 crore",
    min: 5_000_000,
    max: 10_000_000,
  },
  {
    value: "above-1-crore",
    label: "Above ₹1 crore",
    min: 10_000_000,
    max: Infinity,
  },
];
export function startingInvestmentBand(price: number | undefined) {
  if (price == null) return undefined;
  return investmentBands.find(
    (band) =>
      price < band.max || (band.max === 10_000_000 && price === band.max),
  )?.value;
}

export const hasInvestment = (brand: Pick<Profile, "models">) =>
  brand.models.some((m) => m.minInvestment != null || m.maxInvestment != null);

export function localOpenTerritoryCount(brands: Brand[]) {
  return brands.filter((b) => b.territories.some((t) => t.status === "open"))
    .length;
}

export function setupTotal(costs: number[]) {
  return costs.reduce((total, cost) => total + cost, 0);
}
export function monthlyScenario(
  setup: number,
  revenue: number,
  expenses: number[],
  royaltyRate: number,
) {
  const royalty = (revenue * royaltyRate) / 100;
  const monthlyCosts = setupTotal(expenses) + royalty;
  const profit = revenue - monthlyCosts;
  return {
    royalty,
    monthlyCosts,
    profit,
    paybackMonths: profit > 0 ? setup / profit : null,
  };
}
