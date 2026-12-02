import test from "node:test";
import assert from "node:assert/strict";
import { load } from "cheerio";
import { states, categories } from "../lib/catalog";
import { match } from "../scripts/collector/identity";
import { publicUrl, publicAddress } from "../scripts/collector/http";
import { seeds } from "../scripts/collector/sources";
import { modelTables, rupees } from "../scripts/collector/models";
import { extract } from "../scripts/collector/extract";
import { taskKey } from "../scripts/collector/store";

const official = "https://igeniusindia.in/franchise";
const recorded =
  '<title>I-Genius Abacus Academy</title><meta property="og:site_name" content="I-Genius Abacus Academy"><main><h2>Start Your Abacus Franchise</h2><p>Learn about I-Genius franchise opportunities in India.</p></main>';
test("verification requires a first-party identity, explicit offer and Indian context", () => {
  const l = { source: official, official: true };
  assert.equal(
    extract(recorded, official, l).evidence?.profile.category,
    "Education",
  );
  assert.ok(!extract(recorded.replace(" in India", ""), official, l).evidence);
  assert.ok(
    !extract(
      recorded.replace("</main>", "<p>We do not offer franchises.</p></main>"),
      official,
      l,
    ).evidence,
  );
  assert.ok(!extract(recorded, official, { source: "Search" }).evidence);
  assert.equal(
    extract(recorded, official, l).evidence?.profile.models,
    undefined,
  );
});
test("same domain with different programmes, fuzzy names, and conflicting domains need human review", () => {
  const rows = [
    {
      slug: "robokidz",
      name: "Robokidz",
      website: "https://www.robokidz.co.in/",
      aliases: [],
    },
    {
      slug: "young-engineers-academy",
      name: "Young Engineers Academy",
      website: "https://robokidz.co.in",
      aliases: ["YEA"],
    },
  ];
  const l = { source: official, url: rows[0].website, name: "Robokidz" };
  assert.equal(match(l, rows).ambiguous, true);
  assert.equal(match({ ...l, name: "YEA" }, [rows[1]]).slug, rows[1].slug);
  assert.equal(
    match({ ...l, url: "https://igeniusindia.in" }, rows).ambiguous,
    true,
  );
  assert.equal(
    match({ name: "Young Engineer Academy", source: official }, rows).ambiguous,
    true,
  );
  assert.deepEqual(
    match(
      { name: "I-Genius Abacus Academy", url: official, source: official },
      rows,
    ).candidates,
    [],
  );
});
test("nationwide search schedules every geography and category, checkpoints distinguish pages", () => {
  const queries = seeds(["search"]);
  assert.ok(
    new Set(queries.map((t) => t.query)).size >=
      states.length * categories.length,
  );
  for (const state of states)
    assert.ok(queries.some((q) => q.query?.endsWith(state + " India")));
  assert.equal(
    seeds(["directory"], "Kerala")[0].url,
    "https://www.businessfranchise.in/states/kerala",
  );
  assert.notEqual(taskKey(queries[0]), taskKey({ ...queries[0], page: 1 }));
});
test("outbound requests reject nonpublic addresses and credentials", () => {
  for (const ip of [
    "127.0.0.1",
    "10.9.1.3",
    "::1",
    "::ffff:127.0.0.1",
    "169.254.169.254",
    "fc00::1",
  ])
    assert.equal(publicAddress(ip), false);
  for (const u of [
    "http://igeniusindia.in",
    "https://user:pass@igeniusindia.in",
    "https://127.0.0.1",
    "https://localhost",
  ])
    assert.throws(() => publicUrl(u));
});
test("commercial data requires an explicit model and exact rupee label, excludes earnings", () => {
  assert.equal(rupees("₹2.5 lakh"), 250000);
  assert.equal(rupees("25,000 per month"), undefined);
  const cells = "<tr><th>Franchise fee</th><td>INR 50,000</td></tr>";
  assert.deepEqual(
    modelTables(load("<table>" + cells + "</table>"), official),
    [],
  );
  const table = load(
    "<table><tr><th>Franchise model</th><td>Unit franchise</td></tr>" +
      cells +
      "<tr><th>Potential earnings</th><td>₹50 lakh</td></tr></table>",
  );
  const [m] = modelTables(table, official);
  assert.equal(m.fee, 50000);
  assert.equal(m.maxInvestment, undefined);
});

test("a store location is independent from new territory availability", async () => {
  const { geography } = await import("../scripts/collector/geography");
  const $ = load(
    "<table><caption>Existing outlets</caption><tr><th>State</th><th>City</th></tr><tr><td>Maharashtra</td><td>Mumbai</td></tr></table>",
  );
  const result = geography($, official);
  assert.equal(result.locations.length, 1);
  assert.deepEqual(result.territories, []);
});

test("operator evidence identifies the brand rather than its Indian operator, without offering territories", async () => {
  const { operatorFor, readOperator } =
    await import("../scripts/collector/operators");
  const tasks = seeds(["operators"], undefined, "Food & Beverage");
  const task = tasks.find((t) => t.lead?.name === "Domino's Pizza")!;
  const operator = operatorFor(task.lead!)!;
  const statement =
    "<p>Jubilant FoodWorks Limited is the Master Franchisee of Domino’s Pizza in India.</p>";
  assert.notEqual(task.lead!.url, task.url);
  const observed = readOperator(operator, statement, task.url!).evidence!;
  assert.equal(observed.profile.website, task.lead!.url);
  assert.equal(observed.url, task.url);
  assert.equal(observed.profile.models?.[0].name, "Master franchise");
  assert.equal(observed.geography, undefined);
  assert.equal(
    readOperator(operator, statement.replace(" is ", " was "), task.url!)
      .evidence,
    undefined,
  );
  assert.equal(
    readOperator(
      operator,
      statement.replace("Domino’s Pizza", "another chain"),
      task.url!,
    ).evidence,
    undefined,
  );
  assert.equal(
    readOperator(operator, statement, "https://example.com/faq.html").evidence,
    undefined,
  );
  assert.ok(
    !seeds(["operators"], undefined, "Retail").some(
      (t) => t.lead?.name === "Domino's Pizza",
    ),
  );
});

test("an unregistered official brand page can establish an Indian master franchise", () => {
  const site = "https://www.dominos.co.in/";
  const lead = {
    name: "Domino's Pizza",
    url: site,
    source: site,
    official: true,
    category: "Food & Beverage" as const,
  };
  const claim =
    "Jubilant FoodWorks Limited is the Master Franchisee of Domino’s Pizza in India.";
  const page = (statement: string) =>
    "<title>Domino’s Pizza</title><p>" + statement + "</p>";
  const result = extract(page(claim), site, lead);
  assert.equal(result.evidence?.profile.models?.[0].name, "Master franchise");
  assert.equal(result.evidence?.geography, undefined);
  for (const wording of [
    claim.replace("India", "France"),
    claim.replace("is the", "plans to become the"),
    claim.replace("Domino’s Pizza", "another brand"),
    "Who " + claim + "?",
  ])
    assert.equal(extract(page(wording), site, lead).evidence, undefined);
});
