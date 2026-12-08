import test from "node:test";
import assert from "node:assert/strict";
import {
  indianIndexLeads,
  entityWebsite,
} from "../scripts/collector/brand-index";
import { directoryMap, listPages, seeds } from "../scripts/collector/sources";
import { taskKey } from "../scripts/collector/store";
import { distinctBrandScope, freshProgrammes, programmeKey, programmes } from "../scripts/collector/programmes";
import { match } from "../scripts/collector/identity";
import type { Identity } from "../scripts/collector/types";
import { states } from "../lib/catalog";
import cities from "../data/geography/india-cities.json";
import { readFileSync } from "node:fs";

test("index selects brands that reach India, retaining source identity without asserting franchise activity", () => {
  const make = (id: string, include: string[], exclude: string[] = []) => ({
    id,
    displayName: "Bloom Hotel",
    locationSet: { include, exclude },
    tags: { "brand:wikidata": "Q130536721" },
  });
  const entries = [
    make("bloomhotel-b22a38", ["in"]),
    make("global", ["001"]),
    make("excluded", ["in"], ["in"]),
    make("other", ["jp"]),
  ];
  const leads = indianIndexLeads({
    nsi: {
      "brands/tourism/hotel": { items: entries },
      "operators/tourism/hotel": { items: entries },
    },
  });
  // A brand named for India and a brand whose coverage contains India are both
  // candidates; whether either runs an Indian franchise programme is settled on its
  // own website. A brand that excludes India, or never reaches it, is not a candidate.
  assert.equal(leads.length, 2);
  assert.equal(leads[0].official, undefined);
  assert.equal(leads[0].url, undefined);
  assert.equal(leads[0].entity, "Q130536721");
  assert.equal(
    taskKey({ kind: "entity", lead: leads[0] }),
    taskKey({ kind: "entity", lead: { ...leads[0], source: "second tag" } }),
  );
  const claim = (value: string) => ({
    rank: "normal",
    mainsnak: { datavalue: { value } },
  });
  assert.equal(
    entityWebsite(
      {
        entities: {
          Q1: {
            claims: {
              P856: [
                claim("https://example.com"),
                claim("https://example.org"),
              ],
            },
          },
        },
      },
      "Q1",
    ),
    undefined,
  );
});
test("directory sitemap and visible pagination stay within the supported directory", () => {
  const base = "https://www.businessfranchise.in";
  const paths = [
    base + "/franchise/3m-car-care-studio-franchise",
    base + "/hi/franchise/a",
    "https://example.org/franchise/a",
  ];
  assert.deepEqual(
    directoryMap(
      "<urlset>" +
        paths.map((u) => "<url><loc>" + u + "</loc></url>").join("") +
        "</urlset>",
      base,
    ),
    [{ kind: "detail", url: paths[0] }],
  );
  const url = "https://franchiselabs.in/franchises";
  const anchors = [1, 2, 3].map((i) => ({
    url: url + "?page=" + i,
    text: String(i),
  }));
  assert.deepEqual(
    listPages(anchors, url, { kind: "labs", url, page: 0 }).map((t) => t.page),
    [1, 2],
  );
  assert.ok(seeds(["directory"]).some((t) => t.url?.endsWith("/sectors/auto")));
});
test("geography covers every jurisdiction and the existing export keeps its 27 columns", () => {
  assert.deepEqual(Object.keys(cities).sort(), [...states].sort());
  assert.ok(Object.values(cities).every((names) => names.length > 0));
  assert.ok(
    seeds(["search"], "Kerala", "Education", "Kochi").every((t) =>
      t.query?.includes("Kochi Kerala India"),
    ),
  );
  assert.equal(
    readFileSync("data/franchise-research-template.csv", "utf8")
      .split(/\r?\n/)[0]
      .split(",").length,
    27,
  );
});

test("incremental programme work skips prior URLs and restricted hosts without trusting discovery input", () => {
  const candidates = programmes([
    { url: "https://www.example.org/franchise/#form", name: "An example", searched: ["Kerala"] },
    { url: "https://example.org/partner" },
    { url: "https://example.org/partner/" },
    { url: "https://restricted.org/apply" },
    { url: "https://www.workzoneofficespaces.com/franchise/" },
  ]);
  assert.deepEqual(candidates[0].searched, ["Kerala"]);
  assert.equal(candidates[0].lead?.official, undefined);
  assert.throws(() => programmes([{ url: "https://example.org", official: true }]));
  assert.deepEqual(freshProgrammes(candidates, new Set([programmeKey("https://example.org/franchise")!]), new Set(["restricted.org"])), [candidates[1]]);
});

test("shared website review only clears explicitly reviewed distinct brand paths", () => {
  const make = (name: string, slug: string, path: string, aliases: string[] = []): Identity => ({
    name, slug, website: "https://www.example.org" + path, aliases,
  });
  const brand = make("Marigold Hotels", "marigold-hotels", "/marigold");
  const owner = make("Example Hospitality", "example-hospitality", "/");
  const sibling = make("Seaside Stays", "seaside-stays", "/seaside");
  const lead = { name: brand.name, source: brand.website, url: brand.website };
  const rows = [owner, sibling];
  assert.equal(match(lead, distinctBrandScope(brand, rows, [owner.slug])).ambiguous, true);
  assert.deepEqual(distinctBrandScope(brand, rows, [owner.slug, sibling.slug]), []);
  assert.throws(() => distinctBrandScope(brand, rows, ["unknown"]), /unknown brand/);
  assert.throws(() => distinctBrandScope({ ...brand, website: owner.website }, rows, [owner.slug]), /branded website path/);
  const nested = make("Marigold Airport", "marigold-airport", "/marigold/airport");
  assert.throws(() => distinctBrandScope(brand, [nested], [nested.slug]), /separate brand names and website paths/);
  const alias = make("Old Brand", "old-brand", "/old-brand", [brand.name]);
  assert.throws(() => distinctBrandScope(brand, [alias], [alias.slug]), /separate brand names and website paths/);
});
