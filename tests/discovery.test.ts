import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import data from "../data/brands.json";
import { brandSchema, matches, type Brand } from "../lib/catalog";
import { brandCover, monogram } from "../lib/covers";
import { searchOptions } from "../lib/search-options";
import { suggest } from "../lib/search";

const brands: Brand[] = data.map((row) => ({
  ...brandSchema.parse(row),
  status: "published",
  reviewed: false,
  updated: "2026-11-29",
  revision: 1,
  confirmation: null,
}));
test("each launch profile has its own sourced local WebP cover", () => {
  for (const brand of brands) {
    const cover = brandCover(brand);
    assert.equal(cover.kind, "photo");
    assert.ok(cover.kind === "photo");
    assert.equal(cover.src, "/images/brands/" + brand.slug + ".webp");
    assert.ok(cover.source && new URL(cover.source));
    const bytes = readFileSync("public" + cover.src);
    assert.equal(bytes.toString("ascii", 8, 12), "WEBP");
  }
});
test("a brand with no photograph on file gets a monogram, never a stock photo", () => {
  const future = brandCover({ slug: "new-brand", name: "New Brand" });
  assert.deepEqual(future, {
    kind: "placeholder",
    monogram: "NB",
    label: "No brand image on file",
  });
  // The parent category rides along so the placeholder can show generic
  // category artwork. It never turns the placeholder into a photograph: the
  // kind and the "no brand image" label are unchanged.
  assert.deepEqual(
    brandCover({ slug: "new-brand", name: "New Brand", category: "Retail" }),
    {
      kind: "placeholder",
      monogram: "NB",
      label: "No brand image on file",
      category: "Retail",
    },
  );
  // A single-word name still yields two letters, punctuation is ignored, and a
  // possessive "s" is not mistaken for a second word.
  assert.equal(monogram("Giani’s"), "GI");
  assert.equal(monogram("Domino’s Pizza"), "DP");
  assert.equal(monogram("Chai Sutta Bar"), "CS");
  assert.equal(monogram("Amul"), "AM");
  assert.equal(monogram("!!!"), "—");
});
test("suggestions accept partial names, categories and punctuation and lead to matches", () => {
  const options = searchOptions(brands);
  for (const [query, value] of [
    ["apo", "Apollo Diagnostics"],
    ["food and bev", "Food & Beverage"],
    ["giani's", "Giani’s"],
  ]) {
    assert.equal(suggest(options, query)[0]?.value, value);
    assert.ok(brands.some((b) => matches(b, { q: query })));
    assert.ok(brands.some((b) => matches(b, { q: value })));
  }
  assert.deepEqual(suggest(options, ""), []);
  assert.deepEqual(suggest(options, "doesnotexist"), []);
});
