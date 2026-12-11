import test from "node:test";
import assert from "node:assert/strict";
import { load } from "cheerio";
import { states, categories } from "../lib/catalog";
import { match } from "../scripts/collector/identity";
import { publicUrl, publicAddress } from "../scripts/collector/http";
import { chainClasses, perform, seeds } from "../scripts/collector/sources";
import { labelledFigures, modelTables, rupees } from "../scripts/collector/models";
import { extract } from "../scripts/collector/extract";
import { dbSeeds, taskKey } from "../scripts/collector/store";
import {
  render,
  renderedPages,
  renderingConfigured,
} from "../scripts/collector/render";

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

test("an explicit franchise ownership format can fill a missing model", () => {
  const page = recorded.replace("</main>", "<h3>FOCO model</h3><h3>COCO model</h3></main>");
  assert.deepEqual(extract(page, official, { source: official, official: true }).evidence?.profile.models, [
    { name: "FOCO model", source: official },
  ]);
});

test("qualified ownership format labels must agree with the stated operator", () => {
  const page = recorded.replace("</main>", [
    "<button>FICO Model (Company Operated)</button>",
    "<button>FOFO Model (Partner Operated)</button>",
    "<button>COFO Model (Company Operated)</button>",
    "<button>COCO Model (Company Operated)</button>",
    "</main>",
  ].join(""));
  const lead = { source: official, official: true };
  assert.deepEqual(extract(page, official, lead).evidence?.profile.models, [
    { name: "FICO Model", source: official },
    { name: "FOFO Model", source: official },
  ]);
  assert.equal(extract(page.replace(" in India", ""), official, lead).evidence, undefined);
});

test("the draft pass uses a first-party intake URL and marks the task as draft scoped", async () => {
  const db = {
    async query(statement: string, values: unknown[]) {
      assert.match(statement, /b.status='draft'/);
      assert.deepEqual(values, ["Education", true, false]);
      return { rows: [{
        slug: "education-brand",
        profile: { name: "Education Brand", website: "https://brand.co.in/", category: "Education", sources: [] },
        intake_urls: ["https://directory.co.in/brand", "https://user:pass@brand.co.in/partner", "https://join.brand.co.in/apply"],
      }] };
    },
  } as unknown as Parameters<typeof dbSeeds>[0];

  const [task] = await dbSeeds(db, "enrich", ["drafts"], "Education");
  assert.equal(task.existingDraft, true);
  assert.equal(task.lead?.slug, "education-brand");
  assert.equal(task.lead?.url, "https://join.brand.co.in/apply");
});
test("the depth-first pass seeds only brands whose own site has never been read", async () => {
  let statement = "";
  const db = {
    async query(sql: string, values: unknown[]) {
      statement = sql;
      assert.deepEqual(values, [null, false, true]);
      return { rows: [{
        slug: "thin-brand",
        profile: { name: "Thin Brand", website: "https://thin.co.in/", category: "Retail", sources: [] },
        intake_urls: [],
      }] };
    },
  } as unknown as Parameters<typeof dbSeeds>[0];

  const [task] = await dbSeeds(db, "enrich", ["incomplete", "alternatives"]);
  assert.match(statement, /collection_catalogue_answers/);
  assert.match(statement, /not a\.site_settled/);
  assert.equal(task.kind, "official");
  assert.equal(task.lead?.slug, "thin-brand");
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
test("a shared computer-education descriptor cannot make unrelated brands duplicates", () => {
  const known = [{ slug: "kict", name: "KICT Computer Education", website: "https://kict.example.org", aliases: [] }];
  const checks = ["TNCS", "RPPS"].map((name) => match({ name: name + " Computer Education", url: "https://institute.example.net", source: official }, known));
  assert.ok(checks.every((row) => !row.ambiguous));
  assert.ok(match({ name: "KIKT Computer Education", source: official }, known).ambiguous);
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

// A profile's image is read from the page it already cites, so it carries the same
// source and check date as every other claim. A brand whose page offers no usable
// image keeps its monogram: nothing is substituted from a third party.
test("a brand logo is sourced from the page the profile cites", () => {
  const l = { source: official, official: true };
  const withLogo = recorded.replace(
    "<main>",
    '<script type="application/ld+json">{"@type":"Organization","logo":{"url":"https://igeniusindia.in/img/logo.png"}}</script><main>',
  );
  const logo = extract(withLogo, official, l).evidence?.profile.logo;
  assert.equal(logo?.src, "https://igeniusindia.in/img/logo.png");
  // The citation is the page that was read, which the publisher lists as a source.
  assert.equal(logo?.source, official);
  assert.match(logo?.alt ?? "", /I-Genius/);
  // The brand's own declaration outranks a social preview image.
  const both = withLogo.replace(
    "<main>",
    '<meta property="og:image" content="https://igeniusindia.in/img/banner.jpg"><main>',
  );
  assert.equal(
    extract(both, official, l).evidence?.profile.logo?.src,
    "https://igeniusindia.in/img/logo.png",
  );
  // No image on the page, and none invented.
  assert.equal(extract(recorded, official, l).evidence?.profile.logo, undefined);
  // An insecure or non-image address is not accepted.
  const insecure = recorded.replace(
    "<main>",
    '<link rel="apple-touch-icon" href="http://igeniusindia.in/icon.png"><main>',
  );
  assert.equal(extract(insecure, official, l).evidence?.profile.logo, undefined);
});

test("a figure is read from the words a publisher actually used", () => {
  const read = (body: string) => labelledFigures(load(body));
  // Prose with a label and an amount, which is how these pages are really written.
  assert.deepEqual(read("<p>Investment: ₹2.36 Lakh</p>"), {
    minInvestment: 236000,
    maxInvestment: 236000,
  });
  // A range names its unit once, at the end, and covers both ends.
  assert.deepEqual(read("<li>Total investment — Rs 12-27 Lakhs</li>"), {
    minInvestment: 1200000,
    maxInvestment: 2700000,
  });
  // A floor is a floor: it may not stand in for the whole range.
  assert.deepEqual(read("<p>Investment required: ₹50 lakh and above</p>"), {
    minInvestment: 5000000,
  });
  assert.deepEqual(read("<p>Investment: up to ₹10 lakh</p>"), {
    maxInvestment: 1000000,
  });
  // The label in one element and the amount in the next.
  assert.deepEqual(read("<dl><dt>Franchise fee</dt><dd>₹1,50,000</dd></dl>"), {
    fee: 150000,
  });
  assert.deepEqual(
    read("<div><span>Royalty</span><span>6% of net sales</span></div>"),
    { royalty: "6% of net sales" },
  );
  assert.deepEqual(read("<table><tr><td>Area required</td><td>500 - 800 sq ft</td></tr></table>"), {
    area: "500 - 800 sq ft",
  });
  // Two different answers to one label: the page has not said which applies.
  assert.deepEqual(
    read("<p>Investment: ₹5 lakh</p><p>Investment: ₹20 lakh</p>"),
    {},
  );
  // Nothing is read without a label, without an amount, or from a hedge.
  assert.deepEqual(read("<p>₹15 lakh</p>"), {});
  assert.deepEqual(read("<p>Investment: 500</p>"), {});
  assert.deepEqual(read("<p>Investment: varies by city</p>"), {});
  assert.deepEqual(read("<p>Investment: on request</p>"), {});
  // A sentence that mentions investment is not a label for the number in it.
  assert.deepEqual(
    read("<p>Our brand has grown on an investment of trust since 1998, with ₹40 lakh in grants.</p>"),
    {},
  );
  // A franchise fee is one amount; a range leaves it unsaid rather than halved.
  assert.deepEqual(read("<p>Franchise fee: ₹2-4 lakh</p>"), {});
  // A percentage is a royalty, and an outlay far too small to be one is not read.
  assert.deepEqual(read("<p>Investment: 6%</p>"), {});
  assert.deepEqual(read("<p>Investment: ₹900</p>"), {});
});

test("a figure stated in a sentence is read, and the company's own spending is not", () => {
  const read = (body: string) => labelledFigures(load(body));
  assert.deepEqual(read("<p>An investment of Rs 12-27 Lakhs is needed, depending on the town.</p>"), {
    minInvestment: 1200000,
    maxInvestment: 2700000,
  });
  assert.deepEqual(read("<li>Ready to invest 5-6 lakhs of rupees.</li>"), {
    minInvestment: 500000,
    maxInvestment: 600000,
  });
  assert.deepEqual(read("<p>Investment capacity of ₹50 lakh and above.</p>"), {
    minInvestment: 5000000,
  });
  assert.deepEqual(read("<p>The programme requires an investment of ₹18 lakh.</p>"), {
    minInvestment: 1800000,
    maxInvestment: 1800000,
  });
  // What the company spent, raised or earns is not what it asks of a franchisee.
  assert.deepEqual(read("<p>We have invested ₹40 crore in our supply chain.</p>"), {});
  assert.deepEqual(read("<p>The company raised an investment of ₹25 crore in 2024.</p>"), {});
  assert.deepEqual(read("<p>Investment of ₹2 lakh per month covers the rent.</p>"), {});
  // A sentence that merely uses the word is not a statement of a figure.
  assert.deepEqual(read("<p>Our investment in people is what built the ₹5 crore brand.</p>"), {});
});

test("the Wikidata source asks by chain class as well as by industry", () => {
  const tasks = seeds(["wikidata"]);
  // The industry query, then one task per class, so no single query carries a
  // property path over several classes: the endpoint refuses that one outright.
  assert.deepEqual(tasks[0], { kind: "wikidata", page: 0 });
  assert.deepEqual(
    tasks.slice(1).map((t) => t.query),
    [...chainClasses],
  );
  assert.ok(chainClasses.every((id) => /^Q\d+$/.test(id)));
  // A class reaches the query from a task that was stored and read back, so it is
  // checked against the shape of an entity id first.
  assert.rejects(
    () => perform({ kind: "wikidata", query: "Q1 } UNION { ?x ?y ?z", page: 0 }),
    /Invalid Wikidata class/,
  );
});

test("a brand's own picture becomes its cover, and its mark does not", () => {
  const page = (head: string) =>
    extract("<head>" + head + "</head>" + recorded, official, {
      source: official,
      official: true,
    }).evidence?.profile;
  // The picture the brand publishes of itself, cited to the page it came from.
  assert.deepEqual(
    page('<meta property="og:image" content="https://igeniusindia.in/store.jpg">')
      ?.cover,
    {
      src: "https://igeniusindia.in/store.jpg",
      source: official,
      alt: "I-Genius Abacus Academy image from its own site",
    },
  );
  // Twitter's tag carries it on pages that declare no Open Graph image.
  assert.equal(
    page('<meta name="twitter:image" content="https://igeniusindia.in/a.png">')
      ?.cover?.src,
    "https://igeniusindia.in/a.png",
  );
  // A page that offers its mark as the picture too has published no picture of
  // itself, and the same file must not be shown twice on one card.
  const markOnly = page(
    '<meta property="og:logo" content="https://igeniusindia.in/logo.png">' +
      '<meta property="og:image" content="https://igeniusindia.in/logo.png">',
  );
  assert.equal(markOnly?.logo?.src, "https://igeniusindia.in/logo.png");
  assert.equal(markOnly?.cover, undefined);
  // The picture a page offers for sharing is not a mark: it is read as the cover,
  // and never shrunk into the slot beside the name.
  const pictureOnly = page(
    '<meta property="og:image" content="https://igeniusindia.in/wide.jpg">',
  );
  assert.equal(pictureOnly?.logo, undefined);
  assert.equal(pictureOnly?.cover?.src, "https://igeniusindia.in/wide.jpg");
  // Nothing is invented, and an insecure or private address is refused.
  assert.equal(page("")?.cover, undefined);
  assert.equal(
    page('<meta property="og:image" content="http://igeniusindia.in/x.jpg">')
      ?.cover,
    undefined,
  );
});

test("a page is rendered only where a renderer is configured", async () => {
  // Without a key the collector behaves exactly as it did before: no request is
  // made, so a 403 stays a 403 and the brand stays uncollected.
  const key = process.env.FIRECRAWL_API_KEY;
  delete process.env.FIRECRAWL_API_KEY;
  try {
    assert.equal(renderingConfigured(), false);
    assert.equal(
      await render("https://example.com/franchise", {
        budget: 10,
        timeoutMs: 1000,
        maxBytes: 1000,
      }),
      undefined,
    );
    assert.equal(renderedPages(), 0);
  } finally {
    if (key !== undefined) process.env.FIRECRAWL_API_KEY = key;
  }
});
