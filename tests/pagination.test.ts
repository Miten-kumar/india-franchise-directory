import { test } from "node:test";
import assert from "node:assert/strict";
import { requestedPage, lastPage, pageHref, pageNumbers } from "../lib/pagination";
test("pagination handles malformed requests, empty results and large offsets", () => {
  for (const value of [undefined, "", "-1", "0", "2x", "1.5"])
    assert.equal(requestedPage(value), 1);
  assert.equal(requestedPage("2"), 2);
  assert.equal(requestedPage("99999999999999999"), 2147483647);
  assert.equal(lastPage(0, 12), 1);
  assert.equal(lastPage(13, 12), 2);
});
test("page links preserve nonempty filters and reset the first page URL", () => {
  const f = { category: "Food & Beverage", q: "tea", page: "2", state: "" };
  assert.equal(
    pageHref("/directory", 1, f),
    "/directory?category=Food+%26+Beverage&q=tea",
  );
  assert.equal(pageHref("/locations/kerala", 2), "/locations/kerala?page=2");
});
test("page numbers collapse distant pages into one ellipsis on each side", () => {
  assert.deepEqual(pageNumbers(1, 1), [1]);
  assert.deepEqual(pageNumbers(1, 3), [1, 2, 3]);
  assert.deepEqual(pageNumbers(1, 10), [1, 2, "ellipsis", 10]);
  assert.deepEqual(pageNumbers(5, 10), [1, "ellipsis", 4, 5, 6, "ellipsis", 10]);
  assert.deepEqual(pageNumbers(10, 10), [1, "ellipsis", 9, 10]);
  assert.deepEqual(pageNumbers(2, 10), [1, 2, 3, "ellipsis", 10]);
});
