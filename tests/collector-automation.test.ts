import test from "node:test";
import assert from "node:assert/strict";
import { screenTerms, SCREENER_VERSION, hydratePolicies } from "../scripts/collector/http";
import { programmeLinks, wikipediaCategories } from "../scripts/collector/sources";
import { servesIndia, wikidataWebsite } from "../scripts/collector/brand-index";

test("the terms screener excludes sites that forbid automated collection", () => {
  const restricted = [
    "You may not use any robot, spider or other automated means to access the Site.",
    "Scraping is strictly prohibited and will result in termination of access.",
    "The content of this website is provided for personal, non-commercial use only.",
    "Users shall not engage in data mining or bulk extraction of listings.",
    "You agree not to use automated scripts to collect information from this service.",
    "Automated queries are prohibited under these terms.",
    "Commercial use of the directory is strictly prohibited.",
  ];
  for (const text of restricted)
    assert.ok(screenTerms(text), "should have been excluded: " + text);
});

test("the terms screener permits ordinary terms that say nothing about collection", () => {
  const permitted = [
    "These terms govern your use of our website. We may update prices without notice. Franchise enquiries are welcome from applicants across India.",
    "All trademarks shown are the property of their respective owners. Please contact our support team with any questions about your order.",
    "By submitting a franchise enquiry you consent to being contacted by our development team. Investment figures are indicative.",
    "Shipping is available across India. Returns are accepted within 14 days of delivery in original condition.",
    // The ordinary copyright reservation is not a refusal of automated access.
    "No part of this website may be reproduced or transmitted without the prior written permission of the company.",
    "All content is copyright protected. Reproduction without written consent is not allowed.",
  ];
  for (const text of permitted)
    assert.equal(screenTerms(text), undefined, "should have been permitted: " + text);
});

test("only permitted decisions from the current screener are reused", () => {
  const rows = [
    { host: "a.test", path: "/terms", sha256: "a".repeat(64), decision: "permitted", screener: SCREENER_VERSION },
    { host: "b.test", path: "/terms", sha256: "b".repeat(64), decision: "restricted", screener: SCREENER_VERSION },
    { host: "c.test", path: "/terms", sha256: "c".repeat(64), decision: "permitted", screener: SCREENER_VERSION - 1 },
  ];
  // A restricted host is never cleared, and a decision from an older, weaker screener
  // is re-screened rather than trusted.
  assert.equal(hydratePolicies(rows), 1);
  assert.equal(hydratePolicies([]), 0);
});

test("programme links are found by link text and by path, best match first", () => {
  const base = "https://brand.example/";
  const found = programmeLinks(
    [
      { url: "https://brand.example/about", text: "About us" },
      { url: "https://brand.example/contact-us", text: "Contact" },
      { url: "https://brand.example/partner-with-us", text: "Partner with us" },
      { url: "https://brand.example/franchise", text: "Franchise" },
      { url: "https://other.example/franchise", text: "Franchise" },
      { url: "https://brand.example/opportunity", text: "Become a franchisee" },
      { url: "https://brand.example/dealership.php", text: "Dealers" },
    ],
    base,
  );
  assert.deepEqual(found.slice(0, 3), [
    "https://brand.example/franchise",
    "https://brand.example/partner-with-us",
    "https://brand.example/opportunity",
  ]);
  // A franchise page on someone else's host is not this brand's evidence.
  assert.ok(!found.some((url) => url.startsWith("https://other.example")));
  // A path-only signal still counts, so differently labelled links are reached.
  assert.ok(found.includes("https://brand.example/dealership.php"));
  assert.ok(!found.includes("https://brand.example/about"));
});

test("a brand reaches India by naming it or by covering a region that contains it", () => {
  assert.ok(servesIndia({ include: ["in"] }));
  assert.ok(servesIndia({ include: ["001"] }));
  assert.ok(servesIndia({ include: ["142"] }));
  assert.ok(servesIndia({ include: ["in", "lk"], exclude: ["lk"] }));
  // An explicit exclusion of India removes the brand however wide the include is.
  assert.ok(!servesIndia({ include: ["001"], exclude: ["in"] }));
  assert.ok(!servesIndia({ include: ["us", "ca"] }));
  assert.ok(!servesIndia(undefined));
});

test("wikipedia categories cover every industry and never repeat", () => {
  const all = wikipediaCategories();
  assert.equal(new Set(all).size, all.length);
  assert.ok(wikipediaCategories("Food & Beverage").length >= 5);
  assert.ok(all.length > wikipediaCategories("Retail").length);
});

test("a legacy Wikidata website stays on the same host and uses normal public HTTPS validation", () => {
  assert.equal(wikidataWebsite("http://www.example.com/shop"), "https://www.example.com/shop");
  assert.equal(wikidataWebsite("https://www.example.com/shop"), "https://www.example.com/shop");
  assert.throws(() => wikidataWebsite("http://localhost/shop"), /Non-public/);
  assert.throws(() => wikidataWebsite("http://user@example.com/shop"), /Non-public/);
});
