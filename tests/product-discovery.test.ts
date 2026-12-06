import assert from "node:assert/strict";
import { test } from "node:test";
import branded from "../data/brands.json";
import { brandSchema, matches, relevance, type Brand } from "../lib/catalog";
import { monthlyScenario } from "../lib/investment";
import { safeSearchTerm } from "../lib/analytics";
import {
  possibleConflicts,
  validateClaims,
  type ResearchPacket,
} from "../scripts/collector/assist";

const fixture = (slug: string): Brand => {
  const profile = brandSchema.parse(branded.find((item) => item.slug === slug));
  return {
    ...profile,
    status: "published",
    reviewed: true,
    confirmation: null,
    revision: 1,
    updated: "2026-12-06",
  };
};
test("search verifies exact, sourced-alias, partial and typo relevance", () => {
  const brand = fixture("lenskart");
  const alias = {
    ...brand,
    aliases: [{ name: "Polar Vision", source: brand.sources[0].url }],
  };
  assert.equal(relevance(brand, "Lenskart"), 1);
  assert.equal(relevance(alias, "polar vision"), 2);
  assert.equal(relevance(brand, "Lenska"), 3);
  assert.equal(relevance(brand, "ensk"), 4);
  assert.equal(relevance(brand, "Lenscart"), 6);
  assert.equal(relevance(brand, "vegetable pickle"), Infinity);
});
test("investment bands preserve unknown amounts and distinguish tier boundaries", () => {
  const brand = fixture("lenskart");
  const model = brand.models[0];
  const atBoundary = {
    ...brand,
    models: [{ ...model, minInvestment: 100_000, maxInvestment: undefined }],
  };
  const crore = {
    ...brand,
    models: [{ ...model, minInvestment: undefined, maxInvestment: 10_000_000 }],
  };
  const unknown = {
    ...brand,
    models: [{ ...model, minInvestment: undefined, maxInvestment: undefined }],
  };
  assert.equal(matches(atBoundary, { investment: "under-1-lakh" }), false);
  assert.equal(matches(atBoundary, { investment: "1-to-5-lakh" }), true);
  assert.equal(matches(crore, { investment: "50-lakh-to-1-crore" }), true);
  assert.equal(matches(crore, { investment: "above-1-crore" }), false);
  assert.equal(matches(unknown, { investment: "under-1-lakh" }), false);
});
test("scenario arithmetic separates investment, operating costs and payback", () => {
  assert.deepEqual(monthlyScenario(100_000, 40_000, [15_000, 1_000], 10), {
    royalty: 4000,
    monthlyCosts: 20_000,
    profit: 20_000,
    paybackMonths: 5,
  });
  assert.equal(
    monthlyScenario(100_000, 10_000, [15_000], 0).paybackMonths,
    null,
  );
});
test("search analytics elides email, links and phone numbers", () => {
  for (const value of [
    "foo@example.com",
    "http://example.com",
    "+91 98765 43210",
    "<some markup>",
  ]) {
    assert.equal(safeSearchTerm(value), undefined);
  }
  assert.equal(safeSearchTerm("Lenskart Pune"), "lenskart pune");
});
test("AI assistance keeps only claims anchored in the supplied excerpts", () => {
  const packet: ResearchPacket = {
    slug: "test-example",
    brand: "Test Example",
    format: "official-html",
    checked: "2026-12-06",
    source: "https://example.com/franchise",
    reusePermission: "Isolated test fixture",
    text: "The kiosk format requires ₹4 lakh. A second published schedule gives ₹5 lakh for the kiosk. No particular operating city is named.",
  };
  const item = {
    field: "minInvestment" as const,
    model: "kiosk",
    confidence: "medium" as const,
  };
  const result = validateClaims(packet, {
    claims: [
      {
        ...item,
        value: "₹4 lakh",
        excerpt: "The kiosk format requires ₹4 lakh.",
      },
      {
        ...item,
        value: "₹5 lakh",
        excerpt: "A second published schedule gives ₹5 lakh for the kiosk.",
      },
      {
        ...item,
        value: "₹9 lakh",
        excerpt: "The kiosk format requires ₹9 lakh.",
      },
    ],
  });
  assert.equal(result.claims.length, 2);
  assert.equal(result.unsupported, 1);
  assert.equal(result.claims[0].workflow, "editor_review");
  assert.equal(possibleConflicts(result.claims).length, 1);
});
