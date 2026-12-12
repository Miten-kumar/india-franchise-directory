import { test } from "node:test";
import assert from "node:assert/strict";
import { fitScore, parseArea } from "../lib/advisor/fit";
import { evidencePack } from "../lib/advisor/evidence";
import { validateAnswer } from "../lib/advisor/answer";
import { templateAnswer } from "../lib/advisor/template";
import type { Brand } from "../lib/catalog";

function brand(overrides: Partial<Brand> = {}): Brand {
  return {
    slug: "test-brand",
    name: "Test Brand",
    category: "Food & Beverage",
    description: "A test brand.",
    website: "https://example.com",
    locations: [],
    territories: [],
    models: [
      {
        name: "Standard",
        minInvestment: 1_000_000,
        maxInvestment: 1_500_000,
        area: "200–400 sq ft",
        source: "https://example.com/franchise",
      },
    ],
    sources: [{ label: "Franchise page", url: "https://example.com/franchise", checked: "2026-01-01" }],
    status: "published",
    updated: "2026-01-01",
    reviewed: true,
    confirmation: null,
    revision: 1,
    ...overrides,
  };
}

test("parseArea reads a range, a single figure and unknown text", () => {
  assert.deepEqual(parseArea("200–400 sq ft"), { min: 200, max: 400 });
  assert.deepEqual(parseArea("At least 1,500 sq ft on the ground floor"), { min: 1500, max: 1500 });
  assert.equal(parseArea("Ground floor required."), undefined);
  assert.equal(parseArea(undefined), undefined);
});

test("fitScore rewards a budget within range and flags one over it", () => {
  const b = brand();
  const within = fitScore(b, { budget: 2_000_000 });
  const over = fitScore(b, { budget: 200_000 });
  assert.ok(within.scores.budget > over.scores.budget);
  assert.ok(within.reasons.some((r) => r.includes("within the stated budget")));
  assert.ok(over.cautions.some((c) => c.includes("above the stated budget")));
});

test("fitScore does not penalise an undocumented figure, only flags it", () => {
  const b = brand({ models: [{ name: "Standard", source: "https://example.com/franchise" }] });
  const fit = fitScore(b, { budget: 1_000_000 });
  assert.equal(fit.scores.budget, 50);
  assert.ok(fit.cautions.some((c) => c.includes("No documented investment")));
});

test("fitScore reads territory status for a requested city", () => {
  const open = brand({
    territories: [{ state: "Gujarat", city: "Ahmedabad", status: "open", source: "https://example.com/franchise" }],
  });
  const closed = brand({
    territories: [{ state: "Gujarat", city: "Ahmedabad", status: "closed", source: "https://example.com/franchise" }],
  });
  const fitOpen = fitScore(open, { city: "Ahmedabad", state: "Gujarat" });
  const fitClosed = fitScore(closed, { city: "Ahmedabad", state: "Gujarat" });
  assert.ok(fitOpen.scores.location > fitClosed.scores.location);
});

test("evidencePack only carries facts with a checked source, and lists the rest as missing", () => {
  const b = brand();
  const fit = fitScore(b, { budget: 2_000_000 });
  const pack = evidencePack(b, fit);
  const investment = pack.facts.find((f) => f.label === "Investment");
  assert.ok(investment);
  assert.equal(investment!.source, "https://example.com/franchise");
  assert.equal(investment!.checked, "2026-01-01");
  assert.ok(pack.missing.includes("franchise fee"));
});

test("evidencePack drops a figure whose source was never checked", () => {
  const b = brand({ sources: [] });
  const fit = fitScore(b, { budget: 2_000_000 });
  const pack = evidencePack(b, fit);
  assert.equal(pack.facts.find((f) => f.label === "Investment"), undefined);
  assert.ok(pack.missing.includes("setup investment"));
});

test("validateAnswer drops a pick for a brand not among the candidates", () => {
  const b = brand();
  const fit = fitScore(b, { budget: 2_000_000 });
  const pack = evidencePack(b, fit);
  const result = validateAnswer(
    {
      summary: "test",
      picks: [{ slug: "unknown-brand", reasons: [{ text: "Fits well.", cite: [] }], cautions: [] }],
      missing: [],
      followUp: null,
    },
    [pack],
  );
  assert.equal(result.picks.length, 0);
  assert.equal(result.droppedPicks, 1);
});

test("validateAnswer drops a reason citing a fact id the pack doesn't have", () => {
  const b = brand();
  const fit = fitScore(b, { budget: 2_000_000 });
  const pack = evidencePack(b, fit);
  const result = validateAnswer(
    {
      summary: "test",
      picks: [
        {
          slug: b.slug,
          reasons: [{ text: "Great fit.", cite: ["test-brand.m0.made-up-field"] }],
          cautions: [],
        },
      ],
      missing: [],
      followUp: null,
    },
    [pack],
  );
  assert.equal(result.picks.length, 0);
  assert.equal(result.droppedPicks, 1);
});

test("validateAnswer rejects a claimed figure that doesn't match its cited fact", () => {
  const b = brand();
  const fit = fitScore(b, { budget: 2_000_000 });
  const pack = evidencePack(b, fit);
  const investmentId = pack.facts.find((f) => f.label === "Investment")!.id;
  const result = validateAnswer(
    {
      summary: "test",
      picks: [
        {
          slug: b.slug,
          reasons: [{ text: "Investment is ₹99,00,000.", cite: [investmentId] }],
          cautions: [],
        },
      ],
      missing: [],
      followUp: null,
    },
    [pack],
  );
  assert.equal(result.picks.length, 0);
});

test("validateAnswer keeps a correctly cited reason", () => {
  const b = brand();
  const fit = fitScore(b, { budget: 2_000_000 });
  const pack = evidencePack(b, fit);
  const investment = pack.facts.find((f) => f.label === "Investment")!;
  const result = validateAnswer(
    {
      summary: "test",
      picks: [
        {
          slug: b.slug,
          reasons: [{ text: "Documented investment is " + investment.value + ".", cite: [investment.id] }],
          cautions: [],
        },
      ],
      missing: [],
      followUp: null,
    },
    [pack],
  );
  assert.equal(result.picks.length, 1);
  assert.equal(result.droppedPicks, 0);
});

test("templateAnswer builds a cited pick with no model call", () => {
  const b = brand();
  const fit = fitScore(b, { budget: 2_000_000 });
  const pack = evidencePack(b, fit);
  const answer = templateAnswer([pack]);
  assert.equal(answer.picks.length, 1);
  assert.ok(answer.picks[0].reasons.every((r) => r.cite.length > 0));
});

test("templateAnswer with no candidates says so plainly", () => {
  const answer = templateAnswer([]);
  assert.equal(answer.picks.length, 0);
  assert.match(answer.summary, /No published brand matched/);
});
