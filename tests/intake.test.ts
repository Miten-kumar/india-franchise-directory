import { test } from "node:test";
import assert from "node:assert/strict";
import { brandListingSchema } from "../lib/intake";

test("a brand listing submission needs a name, email, brand and category", () => {
  const minimal = brandListingSchema.safeParse({
    name: "Asha Patel",
    email: "Asha@Example.com",
    brand: "Asha Chai",
    category: "Food & Beverage",
  });
  assert.equal(minimal.success, true);
  if (minimal.success) {
    assert.equal(minimal.data.email, "asha@example.com");
    assert.equal(minimal.data.minInvestment, undefined);
  }
  const missingCategory = brandListingSchema.safeParse({
    name: "Asha Patel",
    email: "asha@example.com",
    brand: "Asha Chai",
  });
  assert.equal(missingCategory.success, false);
  const badCategory = brandListingSchema.safeParse({
    name: "Asha Patel",
    email: "asha@example.com",
    brand: "Asha Chai",
    category: "Not a real category",
  });
  assert.equal(badCategory.success, false);
});
test("a brand listing's numbers and website are parsed, blank or malformed ones are rejected", () => {
  const full = brandListingSchema.safeParse({
    name: "Asha Patel",
    email: "asha@example.com",
    brand: "Asha Chai",
    category: "Food & Beverage",
    website: "https://ashachai.in",
    minInvestment: "500000",
    maxInvestment: "900000",
    franchiseFee: "",
    outletsCount: "12",
  });
  assert.equal(full.success, true);
  if (full.success) {
    assert.equal(full.data.minInvestment, 500000);
    assert.equal(full.data.maxInvestment, 900000);
    assert.equal(full.data.franchiseFee, undefined);
    assert.equal(full.data.outletsCount, 12);
  }
  const badWebsite = brandListingSchema.safeParse({
    name: "Asha Patel",
    email: "asha@example.com",
    brand: "Asha Chai",
    category: "Food & Beverage",
    website: "ashachai.in",
  });
  assert.equal(badWebsite.success, false);
});
