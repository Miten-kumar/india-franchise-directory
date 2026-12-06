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
  "catalog",
  "drafts",
  "alternatives",
  "unchecked",
  "candidates",
  "leads",
  "search",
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
  if (sources.includes("wikidata")) tasks.push({ kind: "wikidata", page: 0 });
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
          lead: { ...l, category: undefined, url: publicUrl(site).href },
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
  if (t.kind === "wikidata") {
    // CC0 company directory. A listed company is only an identity/website candidate.
    const u = new URL("https://query.wikidata.org/sparql");
    u.searchParams.set("format", "json");
    u.searchParams.set(
      "query",
      `SELECT DISTINCT ?company ?companyLabel ?website WHERE {
 ?company (wdt:P17|wdt:P2541) wd:Q668; wdt:P856 ?website; wdt:P452 ?industry .
 VALUES ?industry { wd:Q126793 wd:Q507619 wd:Q540912 wd:Q29584307 wd:Q941594 }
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
              url: publicUrl(r.website.value).href,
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
    if (!result.evidence && !page) {
      const next = links(r.body, r.url).filter(
        (a) =>
          hostKey(a.url) === hostKey(r.url) &&
          a.url !== r.url &&
          /^(?:franchise|franchising|franchise opportunity|franchise opportunities|become a franchisee|franchise with us)$/i.test(
            a.text,
          ),
      );
      if (next.length)
        return {
          reason: result.reason,
          tasks: [{ ...t, page: 1, lead: { ...l, url: next[0].url } }],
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
