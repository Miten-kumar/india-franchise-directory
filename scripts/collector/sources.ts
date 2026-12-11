import { load } from "cheerio";
import { setTimeout as sleep } from "node:timers/promises";
import { categories, states, slugify } from "../../lib/catalog";
import {
  html,
  publicUrl,
  hostKey,
  Stop,
  Temporary,
  envInt,
  userAgent,
} from "./http";
import {
  boundedJson,
  entityWebsite,
  indexUrl,
  indianIndexLeads,
  wikidataWebsite,
} from "./brand-index";
import { extract } from "./extract";
import type { Task, Result, Lead, Category } from "./types";

import { operatorSeeds, operatorFor, readOperator } from "./operators";

export const sourceNames = [
  "nsi",
  "official",
  "operators",
  "regional",
  "directory",
  "labs",
  "association",
  "wikidata",
  "wikipedia",
  "probe",
  "catalog",
  "incomplete",
  "drafts",
  "alternatives",
  "unchecked",
  "candidates",
  "leads",
  "search",
] as const;
// How Wikidata classifies a chain of outlets, and only that. Each of these was
// read before it was trusted: asked for Indian entries carrying a website,
// `retail chain` returns Shoppers Stop and V-Mart, `restaurant chain` returns Goli
// Vada Pav and Anjappar. The classes left out were read too. `brand` (Q431289)
// returns government ministries, university faculties and record labels; the class
// that looked like a hotel chain (Q2366457) is `department` and returns 143
// ministries; `restaurant` (Q11707) returns single restaurants, not chains. A
// class that broad buys fetches rather than brands.
export const chainClasses = [
  "Q507619", // retail chain
  "Q18534542", // restaurant chain
  "Q18509232", // fast food restaurant chain
  "Q18043413", // supermarket chain
] as const;
export const knownOfficial = [
  { url: "https://igeniusindia.in/", category: "Education" },
  {
    name: "Kumon",
    url: "https://in.kumonglobal.com/becoming-a-kumon-franchise-instructor-faqs/",
    category: "Education",
  },
  {
    name: "5àsec India",
    url: "https://5asec.in/franchise/unit-franchise/",
    category: "Services",
  },
  {
    name: "Helen O'Grady International",
    url: "https://www.helenogrady.co.in/facts.php",
    category: "Education",
  },
  {
    name: "Bikanervala",
    url: "https://bikanervala.com/pages/contact",
    category: "Food & Beverage",
  },
  {
    url: "https://www.indianabacus.com/franchise-opportunity",
    category: "Education",
  },
] as const;
// Wikipedia category listings name chains that operate in India. The article itself is
// never the evidence: each member resolves to a Wikidata entity, then to the brand's own
// website, where the franchise programme must still be established.
const categoriesByIndustry: Record<Category, string[]> = {
  "Food & Beverage": [
    "Restaurant chains in India",
    "Fast-food chains of India",
    "Fast-food franchises",
    "Coffeehouse chains of India",
    "Food and drink companies of India",
    "Bakeries of India",
    "Ice cream brands of India",
    "Dairy products companies of India",
    "Soft drinks companies of India",
  ],
  Retail: [
    "Retail companies of India",
    "Supermarkets of India",
    "Convenience stores of India",
    "Department stores of India",
    "Clothing retailers of India",
    "Jewellery retailers of India",
    "Footwear companies of India",
    "Furniture companies of India",
    "Online retailers of India",
    "Indian brands",
  ],
  Education: [
    "Education companies of India",
    "Coaching institutes in India",
    "Preschool education",
    "Vocational education in India",
    "Tutoring companies",
  ],
  "Health & Wellness": [
    "Health care companies of India",
    "Pharmacies of India",
    "Pharmaceutical companies of India",
    "Hospital networks in India",
    "Medical diagnostics companies of India",
    "Gyms",
    "Cosmetics companies of India",
  ],
  Services: [
    "Service companies of India",
    "Hotel chains in India",
    "Courier companies of India",
    "Logistics companies of India",
    "Travel agencies of India",
    "Automotive companies of India",
    "Financial services companies of India",
    "Information technology companies of India",
  ],
  Other: [
    "Companies based in India",
    "Manufacturing companies of India",
    "Energy companies of India",
    "Agriculture companies of India",
    "Entertainment companies of India",
  ],
};
export function wikipediaCategories(category?: Category) {
  const names = category
    ? categoriesByIndustry[category]
    : Object.values(categoriesByIndustry).flat();
  return [...new Set(names)];
}
const sectorsForSearch: Record<Category, string[]> = {
  "Food & Beverage": [
    "restaurant cafe and bakery",
    "ice cream dairy and beverage",
  ],
  Retail: [
    "apparel jewellery and eyewear",
    "grocery pharmacy and speciality retail",
  ],
  Education: [
    "preschool coaching and vocational education",
    "abacus STEM and skills training",
  ],
  "Health & Wellness": [
    "diagnostics clinical healthcare",
    "salons and fitness",
  ],
  Services: [
    "courier travel and logistics",
    "laundry automotive repair and home services",
    "financial and technology services",
  ],
  Other: [
    "EV energy and agriculture",
    "manufacturing industrial and entertainment",
  ],
};
export function seeds(
  sources: string[],
  state?: string,
  category?: Category,
  city?: string,
  terms?: string[],
): Task[] {
  const tasks: Task[] = [];
  if (sources.includes("nsi"))
    tasks.push({ kind: "nsi", url: indexUrl, category });
  if (
    sources.includes("regional") &&
    (!category || category === "Food & Beverage") &&
    (!state || state === "Tamil Nadu")
  ) {
    const url = "https://mrgolisoda.com/franchise";
    tasks.push({
      kind: "official",
      lead: {
        name: "Mr. Goli Soda",
        url,
        source: url,
        category: "Food & Beverage",
        official: true,
      },
    });
  }
  if (
    sources.includes("regional") &&
    (!category || category === "Food & Beverage") &&
    (!state || ["Andhra Pradesh", "Telangana"].includes(state))
  ) {
    const url = "https://bharathiya.co/careers";
    tasks.push({
      kind: "official",
      lead: {
        name: "Bharathiya",
        url,
        source: url,
        category: "Food & Beverage",
        official: true,
      },
    });
  }
  if (sources.includes("operators")) tasks.push(...operatorSeeds(category));
  if (sources.includes("official"))
    for (const s of knownOfficial.filter(
      (s) => !category || category === s.category,
    ))
      tasks.push({
        kind: "official",
        lead: { ...s, official: true, source: s.url },
      });
  if (sources.includes("directory")) {
    const base = "https://www.businessfranchise.in";
    const sectors: Record<Category, string[]> = {
      "Food & Beverage": ["food", "dairy"],
      Retail: ["retail"],
      Education: ["education"],
      "Health & Wellness": ["health", "beauty"],
      Services: ["finance", "auto", "logistics"],
      Other: ["fuel"],
    };
    const paths = state
      ? ["/states/" + slugify(state)]
      : category
        ? sectors[category].map((s) => "/sectors/" + s)
        : [
            "/franchises",
            "/sectors",
            ...Object.values(sectors)
              .flat()
              .map((s) => "/sectors/" + s),
            ...states.map((s) => "/states/" + slugify(s)),
          ];
    if (!category && !state)
      tasks.push({ kind: "sitemap", url: base + "/sitemap.xml" });
    tasks.push(
      ...paths.map((path) => ({
        kind: "business" as const,
        url: base + path,
        page: 0,
      })),
    );
  }
  if (sources.includes("labs"))
    tasks.push({
      kind: "labs",
      url: "https://franchiselabs.in/franchises",
      page: 0,
    });
  if (
    sources.includes("association") &&
    (!category || category === "Food & Beverage")
  )
    tasks.push({
      kind: "association",
      url: "https://www.iicma.in/Managing%20Committee.html",
    });
  if (sources.includes("wikidata")) {
    tasks.push({ kind: "wikidata", page: 0 });
    // The query above reaches a company only through its recorded industry, which
    // most Indian entries leave empty. A chain is also classified as one, so asking
    // by class reaches brands the industry query never sees.
    for (const id of chainClasses) tasks.push({ kind: "wikidata", query: id, page: 0 });
  }
  if (sources.includes("wikipedia"))
    for (const name of wikipediaCategories(category))
      tasks.push({ kind: "wikipedia", query: name, page: 0 });
  if (sources.includes("search"))
    for (const st of state ? [state] : states)
      for (const cat of category ? [category] : categories)
        for (const sector of sectorsForSearch[cat])
          tasks.push({
            kind: "search",
            query: [
              sector,
              "franchise partner official apply",
              city,
              st,
              "India",
            ]
              .filter(Boolean)
              .join(" "),
            page: 0,
          });
  if (sources.includes("search"))
    for (const sector of category ? [category] : categories)
      tasks.push({
        kind: "search",
        query: [
          sector,
          "international brand master franchise operator",
          city,
          state,
          "India",
        ]
          .filter(Boolean)
          .join(" "),
        page: 0,
      });
  if (sources.includes("search") && terms?.length) {
    for (const place of state ? [state] : states) {
      for (const phrase of terms)
        tasks.push({
          kind: "search",
          page: 0,
          query: [phrase, category, city, place, "India"]
            .filter(Boolean)
            .join(" "),
        });
    }
  }
  return tasks;
}
// A site's own franchise page is reached from its navigation. Matching the link text
// and the link path together finds the page on sites that label it differently,
// which is most of them. Every candidate is still fetched under the same policy
// checks, and the programme itself still has to be established on the page.
const programmeText =
  /^(?:franchise|franchising|franchise (?:opportunit(?:y|ies)|enquiry|enquiries|inquiry|model|models|india|programme|program|partner|partners|partnership)|become (?:a |an )?(?:franchisee|franchise partner|partner|dealer|distributor)|franchise with us|partner with us|open (?:a |your own )?(?:store|outlet|centre|center|branch|studio|clinic|restaurant)|dealership|dealerships|business opportunit(?:y|ies)|own (?:a|your) (?:store|outlet|franchise))$/i;
const programmePath =
  /(?:^|\/)(?:franchise|franchises|franchising|franchisee|franchise-opportunit(?:y|ies)|franchise-enquiry|franchise-india|become-a-franchisee|become-a-partner|partner-with-us|dealership|dealerships|business-opportunity|own-a-store|franchise-model)(?:\.(?:html?|php|aspx))?\/?$/i;
export function programmeLinks(
  anchors: { url: string; text: string }[],
  base: string,
) {
  const found = new Map<string, number>();
  for (const a of anchors) {
    if (hostKey(a.url) !== hostKey(base) || a.url === base) continue;
    const path = new URL(a.url).pathname;
    const byText = programmeText.test(a.text.trim());
    const byPath = programmePath.test(path);
    if (!byText && !byPath) continue;
    // A link matching on both signals is the most likely programme page.
    const rank = byText && byPath ? 0 : byText ? 1 : 2;
    const seen = found.get(a.url);
    if (seen === undefined || rank < seen) found.set(a.url, rank);
  }
  return [...found.entries()]
    .sort((x, y) => x[1] - y[1] || x[0].length - y[0].length)
    .map(([url]) => url);
}
function links(body: string, url: string) {
  const $ = load(body);
  return $("a[href]")
    .toArray()
    .flatMap((el) => {
      const a = $(el);
      if (a.attr("rel")?.toLowerCase().split(/\s+/).includes("nofollow"))
        return [];
      try {
        return [
          {
            url: publicUrl(a.attr("href")!, url).href,
            text: a.text().replace(/\s+/g, " ").trim(),
            next: a.attr("rel")?.split(/\s+/).includes("next"),
          },
        ];
      } catch {
        return [];
      }
    });
}
let apiNext = 0;
async function api(
  url: URL,
  headers: Record<string, string> = {},
  maxBytes = 5_000_000,
) {
  const at = Math.max(Date.now(), apiNext);
  apiNext = at + envInt("COLLECTOR_DELAY_MS", 1500, 500, 60000);
  await sleep(at - Date.now());
  const r = await fetch(url, {
    headers: {
      "User-Agent": userAgent,
      Accept: "application/json",
      ...headers,
    },
    redirect: "error",
    signal: AbortSignal.timeout(25000),
  });
  if (r.status === 429 || r.status >= 500) {
    const raw = r.headers.get("retry-after") ?? "";
    const delay =
      (/^\d+$/.test(raw) ? Number(raw) * 1000 : Date.parse(raw) - Date.now()) ||
      60000;
    apiNext = Math.max(apiNext, Date.now() + delay);
    throw new Temporary("API HTTP " + r.status, delay);
  }
  if (!r.ok) throw new Stop("API HTTP " + r.status);
  return boundedJson(r, maxBytes);
}
export async function perform(t: Task): Promise<Result> {
  const page = t.page ?? 0,
    more =
      !process.env.COLLECTOR_PAGES ||
      page + 1 < envInt("COLLECTOR_PAGES", 3, 1, 100000);
  if (t.kind === "match") return {};
  if (t.kind === "nsi") {
    const leads = indianIndexLeads(
      await api(new URL(indexUrl), {}, 24_000_000),
      t.category,
    );
    return { leads };
  }
  if (t.kind === "entity") {
    const l = t.lead!;
    if (!/^Q[0-9]+$/.test(l.entity ?? ""))
      throw new Stop("Invalid Wikidata entity");
    const u = new URL(
      "https://www.wikidata.org/wiki/Special:EntityData/" + l.entity + ".json",
    );
    const site = entityWebsite(await api(u), l.entity!);
    if (!site) return { reason: "No single documented website on Wikidata" };
    // P856 supplies a website candidate. The official-page extractor must still establish brand identity.
    return {
      tasks: [
        {
          kind: "official",
          lead: { ...l, category: undefined, url: wikidataWebsite(site) },
        },
      ],
    };
  }
  if (t.kind === "sitemap") {
    const page = await html(t.url!, true);
    return { tasks: directoryMap(page.body, page.url) };
  }
  if (t.kind === "search") {
    const u = new URL("https://api.search.brave.com/res/v1/web/search");
    u.search = new URLSearchParams({
      q: t.query!,
      country: "IN",
      count: "20",
      offset: String(page),
    }).toString();
    const d = await api(u, {
      "X-Subscription-Token": process.env.BRAVE_SEARCH_API_KEY!,
    });
    const leads: Lead[] = (d.web?.results ?? []).flatMap(
      (r: { url: string }) => {
        try {
          return [
            {
              url: publicUrl(r.url).href,
              source: "Brave web search: " + t.query,
            },
          ];
        } catch {
          return [];
        }
      },
    );
    return {
      leads,
      tasks:
        more && page < 9 && d.query?.more_results_available
          ? [{ ...t, page: page + 1 }]
          : [],
    };
  }
  if (t.kind === "wikipedia") {
    const u = new URL("https://en.wikipedia.org/w/api.php");
    u.search = new URLSearchParams({
      action: "query",
      format: "json",
      formatversion: "2",
      generator: "categorymembers",
      gcmtitle: "Category:" + t.query!,
      gcmlimit: "500",
      gcmtype: "page",
      prop: "pageprops",
      ppprop: "wikibase_item",
      ...(t.cursor ? { gcmcontinue: t.cursor } : {}),
    }).toString();
    const d = await api(u);
    const pages: { title?: string; pageprops?: { wikibase_item?: string } }[] =
      d.query?.pages ?? [];
    const leads: Lead[] = pages.flatMap((entry) => {
      const name = entry.title?.trim();
      const entity = entry.pageprops?.wikibase_item;
      if (!name || name.length > 160 || /^(?:List of|Category:)/i.test(name)) return [];
      if (!entity || !/^Q\d+$/.test(entity)) return [];
      return [{
        name,
        entity,
        category: t.category,
        source: "https://en.wikipedia.org/wiki/Category:" + encodeURIComponent(t.query!),
      }];
    });
    const cursor: string | undefined = d.continue?.gcmcontinue;
    return {
      leads,
      tasks: more && cursor ? [{ ...t, page: page + 1, cursor }] : [],
    };
  }
  if (t.kind === "wikidata") {
    // CC0 company directory. A listed company is only an identity/website candidate.
    const u = new URL("https://query.wikidata.org/sparql");
    u.searchParams.set("format", "json");
    // A task round-trips through the database, so the class it carries is checked
    // against the shape of an entity id before it reaches the query.
    if (t.query !== undefined && !/^Q\d+$/.test(t.query))
      throw new Stop("Invalid Wikidata class");
    u.searchParams.set(
      "query",
      t.query
        ? `SELECT DISTINCT ?company ?companyLabel ?website WHERE {
 ?company wdt:P31/wdt:P279* wd:${t.query}; wdt:P856 ?website .
 { ?company wdt:P17 wd:Q668 } UNION { ?company wdt:P159/wdt:P17 wd:Q668 }
 SERVICE wikibase:label { bd:serviceParam wikibase:language "en". } }
 ORDER BY ?company ?website LIMIT 50 OFFSET ${page * 50}`
        :
      `SELECT DISTINCT ?company ?companyLabel ?website WHERE {
 ?company (wdt:P17|wdt:P2541) wd:Q668; wdt:P856 ?website; wdt:P452 ?industry .
 VALUES ?industry { wd:Q126793 wd:Q507619 wd:Q540912 wd:Q29584307 wd:Q941594
  wd:Q11707 wd:Q1639378 wd:Q2995644 wd:Q1047113 wd:Q3966 wd:Q188784 wd:Q131734
  wd:Q43183 wd:Q178790 wd:Q3914 wd:Q31855 wd:Q1058914 wd:Q1358919 wd:Q7278
  wd:Q215380 wd:Q2111088 wd:Q39911 wd:Q11661 wd:Q1030034 wd:Q2990216 wd:Q1141518 }
 SERVICE wikibase:label { bd:serviceParam wikibase:language "en". } } ORDER BY ?company ?website LIMIT 50 OFFSET ${page * 50}`,
    );
    const rows = (await api(u)).results.bindings as {
      company: { value: string };
      companyLabel: { value: string };
      website: { value: string };
    }[];
    return {
      leads: rows.flatMap((r) => {
        try {
          return [
            {
              name: r.companyLabel.value,
              url: wikidataWebsite(r.website.value),
              source: r.company.value,
              official: true,
            },
          ];
        } catch {
          return [];
        }
      }),
      tasks: more && rows.length === 50 ? [{ ...t, page: page + 1 }] : [],
    };
  }
  if (t.kind === "official") {
    const l = t.lead!;
    const operator = operatorFor(l);
    if (operator) {
      const r = await html(operator.source);
      return readOperator(operator, r.body, r.url);
    }
    const r = await html(l.url!);
    const result = extract(r.body, r.url, l);
    if (!result.evidence && page < 2) {
      const next = programmeLinks(links(r.body, r.url), r.url);
      if (next.length)
        return {
          reason: result.reason,
          tasks: next
            .slice(0, page ? 1 : 3)
            .map((url) => ({ ...t, page: page + 1, lead: { ...l, url } })),
        };
    }
    return result;
  }
  const r = await html(t.url!);
  const $ = load(r.body),
    anchors = links(r.body, r.url);
  if (t.kind === "labs") {
    const leads: Lead[] = [];
    $("h3 a[href]").each((_, a) => {
      const name = $(a).text().trim();
      if (name && name.length <= 160)
        leads.push({ name, source: publicUrl($(a).attr("href")!, r.url).href });
    });
    if (!leads.length) throw new Stop("Franchise Labs layout not recognised");
    return { leads, tasks: more ? listPages(anchors, r.url, t) : [] };
  }
  if (t.kind === "association") {
    const names = new Set<string>();
    $("h4 + p").each((_, p) => {
      const name = $(p).text().split(",")[0].trim().replace(/\.$/, "");
      if (name.length > 2 && name.length <= 160) names.add(name);
    });
    if (!names.size) throw new Stop("Association member layout not recognised");
    return {
      leads: [...names].map((name) => ({
        name,
        category: "Food & Beverage",
        source: r.url,
      })),
    };
  }
  if (t.kind === "detail") {
    const official = anchors.find(
      (a) =>
        /^apply on the official page/i.test(a.text) &&
        hostKey(a.url) !== hostKey(r.url),
    );
    const name = $("nav[aria-label*=readcrumb i]")
      .last()
      .find('[aria-current="page"]')
      .last()
      .text()
      .trim();
    const candidate = name && name.length <= 160 ? name : undefined;
    if (official)
      return {
        leads: [
          {
            name: candidate,
            url: official.url,
            source: r.url,
            official: !candidate,
          },
        ],
      };
    return candidate
      ? { leads: [{ name: candidate, source: r.url }] }
      : { reason: "No explicit official programme link" };
  }
  const paths = [
    ...new Set(
      anchors
        .map((a) => a.url)
        .filter(
          (u) =>
            hostKey(u) === hostKey(r.url) &&
            new URL(u).pathname.startsWith("/franchise/"),
        ),
    ),
  ];

  const tasks: Task[] = paths.map((url) => ({ kind: "detail", url }));
  if (new URL(r.url).pathname === "/sectors") {
    for (const a of anchors)
      if (
        new URL(a.url).origin === new URL(r.url).origin &&
        /^\/sectors\/[a-z0-9-]+$/.test(new URL(a.url).pathname)
      )
        tasks.push({ kind: "business", url: a.url, page: 0 });
  }
  if (more) tasks.push(...listPages(anchors, r.url, t));
  if (!tasks.length) throw new Stop("Directory layout not recognised");
  return { tasks };
}

export function directoryMap(xml: string, base: string): Task[] {
  const $ = load(xml, { xmlMode: true });
  const tasks: Task[] = [];
  for (const node of $("url > loc, sitemap > loc").toArray()) {
    const url = publicUrl($(node).text(), base);
    if (url.origin !== new URL(base).origin) continue;
    if (/^\/franchise\/[a-z0-9-]+\/?$/i.test(url.pathname))
      tasks.push({ kind: "detail", url: url.href });
    else if ($(node).parent().is("sitemap") && /\.xml$/.test(url.pathname))
      tasks.push({ kind: "sitemap", url: url.href });
  }
  if (!tasks.length) throw new Stop("No directory entries in sitemap");
  return tasks;
}
export function listPages(
  anchors: { url: string; text: string; next?: boolean }[],
  base: string,
  task: Task,
): Task[] {
  const here = new URL(base),
    current = task.page ?? 0;
  const pages = new Map<string, Task>();
  for (const a of anchors) {
    const u = new URL(a.url);
    if (
      u.origin !== here.origin ||
      u.href === here.href ||
      u.pathname.replace(/\/page\/\d+\/?$/, "") !==
        here.pathname.replace(/\/page\/\d+\/?$/, "")
    )
      continue;
    const numeric = /^\d+$/.test(a.text) ? Number(a.text) : undefined;
    if (!numeric && !(a.next || /^next(?: page)?[ »→]*$/i.test(a.text)))
      continue;
    const page = numeric === undefined ? current + 1 : numeric - 1;
    if (
      page <= current ||
      (process.env.COLLECTOR_PAGES &&
        page >= Number(process.env.COLLECTOR_PAGES))
    )
      continue;
    pages.set(u.href, { ...task, url: u.href, page });
  }
  return [...pages.values()];
}
