import test from "node:test";
import assert from "node:assert/strict";
import {
  indianIndexLeads,
  entityWebsite,
} from "../scripts/collector/brand-index";
import { directoryMap, listPages, seeds } from "../scripts/collector/sources";
import { taskKey } from "../scripts/collector/store";
import { states } from "../lib/catalog";
import cities from "../data/geography/india-cities.json";
import { readFileSync } from "node:fs";

test("index selects explicit India brands, retaining source identity without asserting franchise activity", () => {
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
  assert.equal(leads.length, 1);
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
