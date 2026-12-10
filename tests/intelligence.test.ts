import assert from "node:assert/strict";
import { test } from "node:test";
import { parseIntent } from "../lib/intelligence/intent";
import { discoveryFilters } from "../lib/discovery-filters";
import { searchText } from "../lib/search";
import { score } from "../scripts/intelligence/bench-intent";
import brands from "../data/brands.json";
import corpus from "./fixtures/intent-benchmark.json";
import holdout from "./fixtures/intent-holdout.json";

const names = brands.map((brand) => brand.name);

test("a Gujarati or Hindi query keeps its combining marks", () => {
  // Dropping them reduced ચા to ચ, so an unrelated query matched a tea brand.
  assert.equal(searchText("ચા"), "ચા");
  assert.equal(searchText("ફ્રેન્ચાઇઝી").split(" ").length, 1);
  assert.equal(searchText("चाय"), "चाय");
  // Latin folding is unchanged.
  assert.equal(searchText("Giani’s"), "gianis");
  assert.equal(searchText("Café"), "cafe");
});

test("the deterministic parser answers the labelled corpus without a model", () => {
  const measured = score(corpus);
  assert.equal(measured.tools, measured.total);
  assert.ok(
    measured.exact / measured.total >= 0.95,
    "development corpus exact rate fell to " + measured.exact + "/" + measured.total,
  );
  const held = score(holdout);
  assert.ok(
    held.exact / held.total >= 0.85,
    "holdout exact rate fell to " + held.exact + "/" + held.total,
  );
});

test("every filter the parser emits is one the directory already accepts", () => {
  for (const item of [...corpus, ...holdout]) {
    const { filters } = parseIntent(item.q, { brands: names });
    // discoveryFilters drops anything outside the published enums, so an
    // unchanged round trip proves the parser invented no filter value.
    assert.deepEqual(discoveryFilters(filters), filters, item.q);
  }
});

test("the parser reports no brand facts, only filters and subjects", () => {
  const result = parseIntent("ahmedabad ma 10 lakh ma chai no franchise joiye", {
    brands: names,
  });
  assert.deepEqual(Object.keys(result).sort(), [
    "amount",
    "brands",
    "confidence",
    "filters",
    "matched",
    "needsModel",
    "tool",
  ]);
  assert.equal(result.filters.city, "Ahmedabad");
  assert.equal(result.filters.budget, "1000000");
  assert.equal(result.needsModel, false);
});

test("a sentence it cannot read asks for help instead of guessing", () => {
  for (const query of ["hello", "sdkjfh skdjfh", "aaj nu weather"]) {
    const result = parseIntent(query, { brands: names });
    assert.equal(result.tool, "unknown", query);
    assert.ok(result.needsModel, query);
    assert.deepEqual(result.filters, {}, query);
  }
});

test("a comparison without two subjects escalates rather than inventing one", () => {
  const result = parseIntent("કિડઝી અને યુરોકિડ્સ ની સરખામણી", { brands: names });
  assert.equal(result.tool, "compare");
  assert.deepEqual(result.brands, []);
  assert.ok(result.needsModel);
});
