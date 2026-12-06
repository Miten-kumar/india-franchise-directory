import assert from "node:assert/strict";
import { test } from "node:test";
import {
  brandSchema,
  states,
  categories,
  matches,
  type Brand,
} from "../lib/catalog";
import { readDrafts } from "../lib/csv";
import { geography } from "../lib/geo";
import records from "../data/brands.json";
const brands: Brand[] = records.map((r) => ({
  ...brandSchema.parse(r),
  status: "published",
  updated: r.sources[0].checked,
  reviewed: false,
  confirmation: null,
  revision: 1,
}));
test("all launch claims retain first-party source references and geography", () => {
  assert.equal(new Set(brands.map((b) => b.slug)).size, brands.length);
  assert.deepEqual(new Set(brands.map((b) => b.category)), new Set(categories));
  assert.deepEqual(new Set(geography(brands).keys()), new Set(states));
  for (const b of brands) {
    assert.ok(b.models.length);
    assert.ok(b.sources.length);
  }
});
test("outlet presence and an open territory are independent", () => {
  const b = brands.find((b) => b.slug === "lenskart")!;
  assert.ok(matches(b, { state: "Delhi", city: "New Delhi" }));
  assert.equal(
    matches(b, { state: "Delhi", city: "New Delhi", availability: "open" }),
    false,
  );
  assert.ok(
    matches(b, {
      state: "Delhi",
      city: "New Delhi",
      availability: "open",
      unknown: "1",
    }),
  );
});
test("open, closed and unknown stay scoped to the selected location", () => {
  const b = brands.find((b) => b.slug === "chai-sutta-bar")!;
  const t = b.territories[0];
  assert.ok(matches(b, { state: t.state, city: t.city, availability: "open" }));
  assert.equal(
    matches(b, {
      state: t.state,
      city: t.city,
      availability: "closed",
      unknown: "1",
    }),
    false,
  );
});
test("unknown budgets require opt-in; known budgets match a documented model", () => {
  const b = brands.find((b) => b.slug === "gianis")!,
    unknown = brands.find((b) => b.slug === "lenskart")!;
  assert.equal(matches(b, { budget: "500000" }), false);
  assert.ok(matches(b, { budget: "2500000" }));
  assert.equal(matches(unknown, { budget: "500000" }), false);
  assert.ok(matches(unknown, { budget: "500000", unknown: "1" }));
});
test("Tea Time's unit package remains visible with unknown total setup cost", () => {
  const teaTime = brands.find((b) => b.slug === "tea-time")!;
  assert.match(teaTime.description, /₹5 lakh unit package/);
  assert.equal(matches(teaTime, { budget: "500000" }), false);
  assert.ok(matches(teaTime, { budget: "500000", unknown: "1" }));
});
test("CSV handles quoted values, duplicates, invalid rows, and incomplete sources", () => {
  const head = "name,category,website,description\n",
    row = 'Test Brand,Services,https://example.com,"A, B"';
  assert.equal(readDrafts(head + row, []).valid[0].description, "A, B");
  const r = readDrafts(head + row + "\n" + row + "\nInvalid,Foo,abc,x", []);
  assert.deepEqual(
    r.errors.map((e) => e.slice(0, 5)),
    ["Row 3", "Row 4"],
  );
  assert.equal(
    readDrafts(head + row, [{ slug: "test-brand", name: "Different" }]).errors
      .length,
    1,
  );
  assert.throws(() => readDrafts("name,category\nx,y", []));
  assert.equal(
    readDrafts(
      "name,category,website,description,source_url\nA,Services,https://example.com,desc,https://example.com",
      [],
    ).errors.length,
    1,
  );
});
test("a documented whole-state territory applies inside its state", () => {
  const b = {
    ...brands[0],
    territories: [
      {
        state: "Kerala" as const,
        status: "open" as const,
        source: "https://example.test",
      },
    ],
  };
  assert.ok(
    matches(b, { state: "Kerala", city: "Kochi", availability: "open" }),
  );
  assert.equal(
    matches(b, { state: "Maharashtra", city: "Mumbai", availability: "open" }),
    false,
  );
});
