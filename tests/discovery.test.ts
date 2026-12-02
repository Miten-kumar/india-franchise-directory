import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import data from "../data/brands.json";
import { brandSchema, matches, type Brand } from "../lib/catalog";
import { brandCover } from "../lib/covers";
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
    assert.equal(cover.src, "/images/brands/" + brand.slug + ".webp");
    assert.ok(cover.source && new URL(cover.source));
    const bytes = readFileSync("public" + cover.src);
    assert.equal(bytes.toString("ascii", 8, 12), "WEBP");
  }
  const future = brandCover({
    ...brands[0],
    slug: "new-brand",
    category: "Services",
    subcategory: undefined,
  });
  assert.ok(readFileSync("public" + future.src).length);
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
