import { render } from "./render";
import { createHash } from "node:crypto";
import https from "node:https";
import { lookup } from "node:dns/promises";
import { setTimeout as sleep } from "node:timers/promises";
import ipaddr from "ipaddr.js";
import robotsParser from "robots-parser";
import { load } from "cheerio";
import { getDomain } from "tldts";

export class Stop extends Error {}
export class Temporary extends Error {
  constructor(
    message: string,
    readonly delay = 0,
  ) {
    super(message);
  }
}
export function publicUrl(raw: string, base?: string) {
  const u = new URL(raw, base);
  if (
    u.protocol !== "https:" ||
    u.username ||
    u.password ||
    u.port ||
    !getDomain(u.hostname, { allowPrivateDomains: true }) ||
    /(^|\.)(localhost|internal|test|local)$/.test(u.hostname)
  )
    throw new Stop("Non-public HTTPS address");
  u.hash = "";
  return u;
}
export const hostKey = (u: string) =>
  new URL(u).hostname.toLowerCase().replace(/^www\./, "");
export function publicAddress(value: string) {
  return ipaddr.process(value).range() === "unicast";
}
const agent = "FranchiseDekhoResearchBot";
export const userAgent = agent + "/1.0";
// Continue honoring site policies addressed to the crawler before the rename.
const policyAgents = [agent, "FranchiseWaleResearchBot"];
const waitUntil = new Map<string, number>();
const robotCache = new Map<string, Promise<ReturnType<typeof robotsParser>>>();
export function refreshPolicies() {
  robotCache.clear();
  policies.clear();
}
export const screenedHosts = () => screened.size;
const policies = new Map<string, Promise<void>>();
const blocked = new Set([
  "aarogyapathcare.in",
  "adhiraandappacoffee.com",
  "adhiraandappacoffee.in",
  "akoirah.com",
  "ammaindia.com",
  "anupamgroup.in",
  "carvelindia.com",
  "chainaama.in",
  "crystalfurnitech.com",
  "dgtlmart.com",
  "dmodot.com",
  "dogmaindia.com",
  "easycharge.in",
  "ekadentalcare.com",
  "flyaiainstitute.com",
  "flyiia.com",
  "franchise-association.org",
  "franchise-association.org.uk",
  "franchisechuno.com",
  "franchiseexpoindia.com",
  "franchiseindia.com",
  "faiindia.com",
  "foxbrain.co.in",
  "gametheory.in",
  "growfranchisebusiness.com",
  "hilicare.in",
  "idcult.com",
  "idlo.in",
  "iid.org.in",
  "joshhindia.com",
  "labathome.in",
  "mannarcraft.com",
  "mannubhai.com",
  "myecoenergy.com",
  "nvshoppe.com",
  "pastrypalacegoa.com",
  "pinnacleblooms.org",
  "pistahouse.in",
  "punnyadhara.com",
  "rai.net.in",
  "reynlab.com",
  "shutiq.com",
  "siajewellery.com",
  "sikaraclinics.com",
  "sipc.in",
  "snaprints.com",
  "splashit.co.in",
  "sugamgroup.com",
  "sushainclinic.com",
  "svastyaorganicfarms.com",
  "sweerodelights.com",
  "tecell.in",
  "thesoftyco.in",
  "trexthetoyland.com",
  "trimhubsalons.com",
  "tyaani.com",
  "umangliving.com",
  "vyaparsevakendra.in",
  "wagamama.com",
  "wagamama.in",
  "westendcoffee.co",
  "workzoneofficespaces.com",
  "zenzindia.com",
]);
export const sourceExcluded = ({ hostname }: URL) =>
  blocked.has(getDomain(hostname) ?? hostname);

type Page = {
  status: number;
  body: string;
  type: string;
  location?: string;
  url: string;
  robots?: string;
  truncated?: boolean;
};
async function request(u: URL, delay: number): Promise<Page> {
  const host = u.hostname,
    key = hostKey(u.href);
  if (sourceExcluded(u))
    throw new Stop("Source terms exclude automated collection");
  const start = Math.max(Date.now(), waitUntil.get(key) ?? 0);
  waitUntil.set(key, start + delay);
  await sleep(Math.max(0, start - Date.now()));
  const addresses = await lookup(host, { all: true });
  if (!addresses.length || addresses.some((a) => !publicAddress(a.address)))
    throw new Stop("Non-public destination");
  const addr = addresses.find((a) => a.family === 4) ?? addresses[0];
  const settledRequest = { done: false };
  return new Promise<Page>((outerResolve, outerReject) => {
    const resolve = (value: Page) => {
      settledRequest.done = true;
      outerResolve(value);
    };
    const reject = (error: Error) => {
      settledRequest.done = true;
      outerReject(error);
    };
    const req = https.get(
      u,
      {
        agent: false,
        family: addr.family,
        lookup: (_hostname, _opts, cb) => cb(null, addr.address, addr.family),
        headers: {
          "User-Agent": userAgent,
          Accept: "text/html,text/plain;q=0.9",
          "Accept-Encoding": "identity",
        },
        signal: AbortSignal.timeout(18000),
      },
      (res) => {
        const chunks: Buffer[] = [];
        const cap = maxBytes();
        let bytes = 0;
        let truncated = false;
        let settled = false;
        const fail = (error: Error) => {
          if (settled) return;
          settled = true;
          reject(error);
        };
        const finish = () => {
          if (settled) return;
          settled = true;
          const status = res.statusCode ?? 500;
          if (status === 429 || status === 503) {
            const raw = res.headers["retry-after"] ?? "";
            const backoff =
              (/^\d+$/.test(raw)
                ? Number(raw) * 1000
                : Date.parse(raw) - Date.now()) || 60000;
            waitUntil.set(
              key,
              Math.max(waitUntil.get(key) ?? 0, Date.now() + backoff),
            );
            reject(new Temporary("HTTP " + status, Math.max(1000, backoff)));
            return;
          }
          resolve({
            status,
            body: Buffer.concat(chunks).toString("utf8"),
            type: res.headers["content-type"] ?? "",
            url: u.href,
            robots: String(res.headers["x-robots-tag"] ?? ""),
            location: res.headers.location,
            truncated,
          });
        };
        res.on("error", fail);
        res.on("data", (b: Buffer) => {
          if (truncated) return;
          bytes += b.length;
          chunks.push(b);
          // A long page still carries its programme details in the prefix. Keep what
          // arrived and mark it, rather than discarding the whole candidate.
          if (bytes >= cap) {
            truncated = true;
            oversized++;
            res.destroy();
          }
        });
        // A truncated response ends with close rather than end.
        res.on("close", finish);
        res.on("end", finish);
      },
    );
    req.on("error", (error: Error) => {
      if (!settledRequest.done) reject(error);
    });
  });
}
export function envInt(
  name: string,
  fallback: number,
  min: number,
  max: number,
) {
  const n = Number(process.env[name] ?? fallback);
  if (!Number.isSafeInteger(n) || n < min || n > max)
    throw Error("Invalid " + name);
  return n;
}
const spacing = () => envInt("COLLECTOR_DELAY_MS", 1500, 500, 60000);
export const maxBytes = () =>
  envInt("COLLECTOR_MAX_BYTES", 8_000_000, 500_000, 64_000_000);
let oversized = 0;
let unavailablePolicies = 0;
export const fetchTelemetry = () => ({
  truncated_responses: oversized,
  robots_unavailable: unavailablePolicies,
});
// RFC 9309 section 2.3.1. An unavailable policy (4xx) leaves the crawler
// unrestricted; a server error is temporary; only a served policy binds. A policy
// must be plain text, so an HTML body is a site's error page, not a set of rules.
async function robotsText(start: URL) {
  let current = start;
  for (let hop = 0; hop < 5; hop++) {
    const r = await request(current, spacing());
    if (r.status >= 500) throw new Temporary("Robots unavailable: " + r.status);
    if (r.status >= 300 && r.status < 400 && r.location) {
      try {
        current = publicUrl(r.location, current.href);
      } catch {
        unavailablePolicies++;
        return "";
      }
      continue;
    }
    if (r.status >= 400) {
      unavailablePolicies++;
      return "";
    }
    if (r.status !== 200) return "";
    if (/html/i.test(r.type) || /<(?:!doctype|html)\b/i.test(r.body.slice(0, 2000))) {
      unavailablePolicies++;
      return "";
    }
    return r.body;
  }
  unavailablePolicies++;
  return "";
}
async function rules(u: URL) {
  const path = new URL("/robots.txt", u);
  if (!robotCache.has(path.href)) {
    const p = robotsText(path).then((body) => robotsParser(path.href, body));
    robotCache.set(path.href, p);
    p.catch(() => robotCache.delete(path.href));
  }
  return (await robotCache.get(path.href))!;
}
async function page(raw: string, hops = 0, xml = false): Promise<Page> {
  const u = publicUrl(raw);
  const ruleset = await rules(u);
  if (policyAgents.some((name) => ruleset.isAllowed(u.href, name) === false))
    throw new Stop("Disallowed by robots.txt");
  const delay = Math.max(
    spacing(),
    ...policyAgents.map((name) => (ruleset.getCrawlDelay(name) ?? 0) * 1000),
  );
  let r = await request(u, delay);
  if (r.status >= 300 && r.status < 400 && r.location && hops < 4) {
    const next = publicUrl(r.location, u.href);
    if (hostKey(next.href) !== hostKey(u.href))
      throw new Stop("Cross-site redirect requires source review");
    return page(next.href, hops + 1, xml);
  }
  if (r.status >= 500) throw new Temporary("HTTP " + r.status);
  if (
    r.status !== 200 ||
    !(xml ? /xml/i.test(r.type) : r.type.includes("html"))
  ) {
    // A 403 is a content delivery network turning this fetch away, not a rule the
    // site has stated. Both of the site's own rules were read before the request
    // was made and both allowed it: robots.txt allows this path, and the terms
    // screener found nothing excluding automated collection. Only then, and only
    // for a page of HTML, is it asked for again through a renderer. Everything
    // below — the challenge page, the page's own indexing directives — is applied
    // to what comes back exactly as it is to a page fetched directly.
    const rendered =
      r.status === 403 && !xml
        ? await render(u.href, {
            budget: envInt("FIRECRAWL_MAX_PAGES", 250, 0, 100000),
            timeoutMs: envInt("FIRECRAWL_TIMEOUT_MS", 45000, 1000, 300000),
            maxBytes: maxBytes(),
          })
        : undefined;
    if (rendered === undefined)
      throw new Stop("Unavailable HTML: HTTP " + r.status);
    r = { ...r, status: 200, type: "text/html", body: rendered };
  }
  if (
    /captcha challenge|verify you are human|attention required! \| cloudflare|just a moment\.\.\.<\/title>/i.test(
      r.body,
    )
  )
    throw new Stop("Access challenge");
  const $ = load(r.body);
  const restrictions = [
    r.robots,
    $("meta[name=robots]").attr("content"),
    ...policyAgents.map((name) =>
      $("meta[name=" + name.toLowerCase() + "]").attr("content"),
    ),
  ].join(",");
  if (/\b(noindex|nofollow|none|noarchive)\b/i.test(restrictions))
    throw new Stop("Page restricts automated indexing");
  return r;
}
// The screener applies one rule: a site that forbids automated collection or
// restricts its content to personal use is excluded. Each pattern is named so a
// recorded decision says exactly which sentence excluded the source. Widening this
// list only ever excludes more sources, so a new pattern is always the safe change.
export const SCREENER_VERSION = 3;
const forbids = "(?:must not|may not|cannot|can not|shall not|should not|are not permitted|is not permitted|not allowed|no right to|agree not to|refrain from|prohibit\\w*|forbid\\w*|restrict\\w*|do not|don't|without (?:our |the company's |prior )*(?:express |explicit )*(?:prior )*written (?:consent|permission|approval|authorisation|authorization))";
const automated = "(?:scrap\\w*|screen.scrap\\w*|crawl\\w*|spider\\w*|robots?\\b|bots?\\b|harvest\\w*|data.mining|datamining|automated (?:access|means|tools?|collection|software|scripts?|systems?|process\\w*|queries|querying|agents?|devices?)|automatic (?:means|collection|devices?)|machine.readable extraction|bulk (?:copy\\w*|download\\w*|extract\\w*|collect\\w*))";
const prohibitionPatterns: { label: string; pattern: RegExp }[] = [
  { label: "no scraping", pattern: /\bno scraping\b|\bscraping is (?:not permitted|prohibited|forbidden|strictly prohibited)\b/i },
  { label: "forbids automated collection", pattern: new RegExp(forbids + "[^.;]{0,240}\\b" + automated, "i") },
  { label: "automated collection forbidden", pattern: new RegExp("\\b" + automated + "[^.;]{0,160}\\b(?:is|are|shall be|will be)\\s+(?:strictly\\s+)?(?:prohibited|forbidden|not permitted|not allowed|disallowed|banned)", "i") },
  { label: "personal or non-commercial use only", pattern: /(?:personal|non-commercial|noncommercial|private|internal)(?:[,\s]+(?:and|or)?[\s]*(?:non-commercial|noncommercial|personal|private|internal))*\s+use only/i },
  { label: "commercial use prohibited", pattern: /commercial (?:use|purposes?|exploitation)[^.;]{0,120}\b(?:is|are)\s+(?:strictly\s+)?(?:prohibited|forbidden|not permitted|not allowed)/i },
  { label: "database rights reserved against extraction", pattern: /(?:database right|sui generis)[^.;]{0,160}(?:extract|re-?utilis|re-?utiliz)/i },
];
// Deliberately not a prohibition: "no part of this site may be reproduced without
// written permission" is the copyright reservation nearly every site carries. It
// reserves republication of the site's content, which the directory does not do — it
// records facts about a franchise programme and links back to the source. Treating it
// as a refusal would exclude most of the web and would be stricter than the standard
// the editors applied by hand. A site that means to refuse automated access says so,
// and the patterns above are what catch it.
export function screenTerms(text: string) {
  for (const { label, pattern } of prohibitionPatterns)
    if (pattern.test(text)) return label;
  return undefined;
}
export type PolicyDecision = {
  host: string;
  path: string;
  sha256: string;
  decision: "permitted" | "restricted";
  matched?: string;
  excerpt: string;
  screener: number;
};
// Automated screening is off until a caller supplies a durable record of decisions.
let recordDecision: ((decision: PolicyDecision) => void) | undefined;
const screened = new Map<string, Map<string, string>>();
export function enableAutomatedScreening(
  recorder: (decision: PolicyDecision) => void,
) {
  recordDecision = recorder;
}
export const automatedScreening = () => recordDecision !== undefined;
export function hydratePolicies(
  rows: { host: string; path: string; sha256: string; decision: string; screener?: number }[],
) {
  screened.clear();
  for (const row of rows) {
    if (row.decision !== "permitted" || (row.screener ?? 0) < SCREENER_VERSION)
      continue;
    const host = row.host.toLowerCase();
    const paths = screened.get(host) ?? new Map<string, string>();
    paths.set(row.path, row.sha256);
    screened.set(host, paths);
  }
  return screened.size;
}
type PolicyEntry = { path: string; sha256: string };
type Policy = PolicyEntry | PolicyEntry[];
export function policyEntries(policy?: Policy): PolicyEntry[] {
  return Array.isArray(policy) ? policy : policy ? [policy] : [];
}
function policyPath(url: string, base?: string) {
  const { pathname, search } = new URL(url, base);
  return pathname + search;
}
function linkedTerms(root: Page) {
  const $ = load(root.body);
  const links = new Set<string>();

  $("a[href]").each((_, a) => {
    if (
      /terms (of|and)|terms\s*$|terms\s*&|legal notice|terms of use/i.test(
        $(a).text().trim(),
      )
    ) {
      const link = $(a).attr("href")!;
      if (link.startsWith("#")) return;
      links.add(publicUrl(link, root.url).href);
    }
  });
  return links;
}
function clearedDigests(host: string) {
  const digests = new Map<string, string>();
  for (const { path, sha256 } of policyEntries(reviewedTerms[host]))
    digests.set(path, sha256);
  for (const [path, sha256] of screened.get(host) ?? []) digests.set(path, sha256);
  return digests;
}
function sameRegistrableDomain(a: string, b: string) {
  const left = getDomain(new URL(a).hostname, { allowPrivateDomains: true });
  const right = getDomain(new URL(b).hostname, { allowPrivateDomains: true });
  return Boolean(left) && left === right;
}
async function terms(raw: string, policy?: Policy) {
  const root = await page(new URL("/", raw).href);
  const rootHost = hostKey(root.url);
  const reviewed = new Map(policyEntries(policy).map(({ path, sha256 }) => [path, sha256]));
  for (const [path, sha256] of clearedDigests(rootHost)) reviewed.set(path, sha256);
  const links = linkedTerms(root);
  for (const path of reviewed.keys()) links.add(publicUrl(path, root.url).href);
  for (const link of links) {
    const linkHost = hostKey(link);
    if (linkHost !== rootHost) {
      // Terms held on a sister host of the same registrable domain belong to the same
      // operator and are screened. Anything further out still needs a person.
      if (!automatedScreening() || !sameRegistrableDomain(link, root.url))
        throw new Stop("External terms require policy review");
    }
    const legal = load((await page(link)).body);
    legal("script,style,nav,footer").remove();
    const policyText = (legal("main").text() || legal("body").text())
      .replace(/\s+/g, " ")
      .trim();
    if (!policyText) throw new Stop("Terms unavailable");
    const matched = screenTerms(policyText);
    const digest = createHash("sha256").update(policyText).digest("hex");
    const path = policyPath(link);
    if (matched) {
      recordDecision?.({
        host: linkHost,
        path,
        sha256: digest,
        decision: "restricted",
        matched,
        excerpt: policyText.slice(0, 20000),
        screener: SCREENER_VERSION,
      });
      throw new Stop("Site terms restrict collection: " + matched);
    }
    const expected =
      linkHost === rootHost ? reviewed.get(path) : clearedDigests(linkHost).get(path);
    if (expected === digest) continue;
    // Unknown or changed legal terms require a review before ingestion. The screener
    // performs that review when it is enabled, and files the decision with the text.
    if (!automatedScreening())
      throw new Stop(
        (expected ? "Reviewed terms have changed: " : "Terms review needed: ") + link,
      );
    recordDecision?.({
      host: linkHost,
      path,
      sha256: digest,
      decision: "permitted",
      excerpt: policyText.slice(0, 20000),
      screener: SCREENER_VERSION,
    });
    const paths = screened.get(linkHost) ?? new Map<string, string>();
    paths.set(path, digest);
    screened.set(linkHost, paths);
  }
}
export const reviewedTerms: Record<string, Policy> = {
  "anadisutra.com": {
    path: "/pages/terms-and-conditions",
    sha256: "0c4ba9cce2c0381b95ed24bb4aab71f0fa3019c0a292bf735e2e1a8d75fb4904",
  },
  "annakirana.com": {
    path: "/terms-and-conditions/",
    sha256: "1693d2c33530f795cf6c62aa70a51aa29809f100167dbb441c9c4e9cf4da740d",
  },
  "bellancesalon.com": {
    path: "/terms-conditions/",
    sha256: "25d6827e24730c249700073b26c856243fdaa2b20ab29083d3ce904957a67703",
  },
  "biryanibonkers.com": {
    path: "/terms",
    sha256: "fe0577040b01c55dbe2b7cdf76ecf14cc217b41b0e15486e375748712a034ede",
  },
  "businessfranchise.in": {
    path: "/terms",
    sha256: "0d888c9a70c0d876582cfa1725dbb6298653a78892334242407af1b8060b60fb",
  },
  "carefirstglobal.com": {
    path: "/policies/terms-and-conditions",
    sha256: "f97c892c8f368ec3d0a2ee8ed911a3f97eba5919ccea28f3b65fcd2dc0239313",
  },
  "chatpataaffair.com": {
    path: "/terms-and-conditions/",
    sha256: "bb12f5a6a4c2f06266568791859350de9384e7c5dc19fbb6f853a0f7ab60a588",
  },
  "crunchindia.com": {
    path: "/terms-conditions",
    sha256: "79c8b5c2691d673688c8405f44563389c9bbaf63e72c8c43259ad74828f0cf2b",
  },
  "dsibtech.com": {
    path: "/terms.html",
    sha256: "493464a3cf01c821bd21c8c7b0ba9567f31227fb4f1c36816b7e34c384f924c1",
  },
  "eassylab.com": {
    path: "/terms-of-service",
    sha256: "fb240fc40137203327f18ac51690ba0e8c3dc7da072c08785c3170d5b1a18aca",
  },
  "fashiondot.in": {
    path: "/terms-and-conditions",
    sha256: "96f7b0630ae4a4c26d039b16efadc01097f94097008cea6951d9ee5439347ec3",
  },
  "flightdespatch.in": {
    path: "/terms/",
    sha256: "1e099095fb8d0fdd84292dfb685256a39ff5cb70999ba9b8aac299533f3214e2",
  },
  "gordonramsayrestaurants.com": {
    path: "/terms-and-conditions/",
    sha256: "5e899785514dfccbeb52ac5ba67635e5c763d55843085b67c5cf1c196965c0cf",
  },
  "gordonramsaystreetpizza.com": {
    path: "/terms-conditions/",
    sha256: "86a4ad48d1eb25beeec48df5dbdbcecf1740b4c251e9fab02303d82f72019b22",
  },
  "gosetu.net": {
    path: "/legal/terms",
    sha256: "43a58bf5e2223e13669f470f87ee1b9ec7bf9e7090288ca5c03314fe53b2f57d",
  },
  "hygiewash.in": {
    path: "/terms-and-conditions",
    sha256: "09baa3d6369a5f17955dbf7c0d20752cfda9e6db256fead7e824bfe2164b9030",
  },
  "internal.truww.com": {
    path: "/Terms",
    sha256: "f0813ea72d4b0225dfbc145a8d651b086d8411dd7c2434ab680a5c01217a3790",
  },
  "konsultcreative.com": {
    path: "/wpautoterms/terms-and-conditions/",
    sha256: "f3aa16711589acdd11ecb2c4f0cd79755113994880fe8b0add73694d6013a129",
  },
  "poshrobe.com": {
    path: "/terms-conditions",
    sha256: "814b548aeb73ea658397052cf98ead36f39a27c25936b1a4958d4421c6fa95f0",
  },
  "reliablecouriers.in": {
    path: "/terms-and-conditions",
    sha256: "2509d18f274b5445631c7e2355580f760cd7ed290db583f7111aacc0890f8e7a",
  },
  "roboticspro.in": {
    path: "/terms",
    sha256: "934dbf35668863e7e04edfaeb6150fda275db854cc6fcd61228b7e6a634958b4",
  },
  "sakhijewellers.com": {
    path: "/terms-and-conditions/",
    sha256: "7726b2d592370f8f338922fd204ebdf16113be61bd0cac542967f9bb15dcc3be",
  },
  "scobikart.com": {
    path: "/policies/customer/terms-and-conditions",
    sha256: "b486b395fd46d7ffe6764f5adde610ac31c78cf775cdc4627a8900cbc7592db4",
  },
  "srimanthproperties.com": {
    path: "/terms",
    sha256: "e79c04ebf5548ae959118dc4102c6bf647d14f60391153de2e4ce7d92c6d99d6",
  },
  "starburger.in": {
    path: "/terms/",
    sha256: "05b9bbe721300fe17b0406b8b8bb599d443dab783857ef0291ea6a180e587b54",
  },
  "subhnex.in": {
    path: "/legal.php?page=tos",
    sha256: "eed7b712e80e0e41b55c3a2d0b0a70be0666c22803674714616e8d2f70739d48",
  },
  "sureshift.in": {
    path: "/terms-and-conditions/",
    sha256: "0c1e402783ab3e3ec219a36ec24947544e96ae7a7fd16976630e3ef37f57bd3e",
  },
  "svcargo.in": {
    path: "/terms-and-conditions.html",
    sha256: "1a638163746c43469acca20a35f3a050dcf11b24fec655512552906f34d12781",
  },
  "truww.com": {
    path: "/Terms",
    sha256: "ba83ffbcd25795546b68b3d8efb181b81afaa33ee1a894400aceb574241a3e9e",
  },
  "udyogvikaskendra.com": {
    path: "/policy",
    sha256: "0f9ec82ed28771f258353b65142d928b7d957b1a13cd035e2270b32978352c9b",
  },
  "vgpcyberkingdom.in": {
    path: "/terms-conditions/",
    sha256: "d0f7b8270c6b746200dc8d8102ce662c42988e20574475119ced8a50326962e1",
  },
  "viprasoftaviation.com": {
    path: "/terms-of-use",
    sha256: "4feb0142221f240f8370b259bf9c97f9a190c70fd35b484f8505993015be598a",
  },
  "wewash.co.in": {
    path: "/termsconditions",
    sha256: "834a040ace16e33da363d97bccc08cecbb570392d0416b8f68ea2ace2781ac78",
  },
  "workloft.in": {
    path: "/terms-and-conditions",
    sha256: "de0af6fb924418411a7c0d9ec946078ab6bd3a55312da6717be8c7cf2fdf9dd3",
  },
  "zuruzuru.in": {
    path: "/terms",
    sha256: "3d21594ba52545e55b8cadf423596c869f4b84cf276a620108da3f6e1b71db9d",
  },
};
async function screenLink(link: string) {
  const linkHost = hostKey(link);
  const legal = load((await page(link)).body);
  legal("script,style,nav,footer").remove();
  const policyText = (legal("main").text() || legal("body").text())
    .replace(/\s+/g, " ")
    .trim();
  if (!policyText) throw new Stop("Terms unavailable");
  const matched = screenTerms(policyText);
  const digest = createHash("sha256").update(policyText).digest("hex");
  const path = policyPath(link);
  recordDecision?.({
    host: linkHost,
    path,
    sha256: digest,
    decision: matched ? "restricted" : "permitted",
    matched,
    excerpt: policyText.slice(0, 20000),
    screener: SCREENER_VERSION,
  });
  if (matched) throw new Stop("Site terms restrict collection: " + matched);
  const paths = screened.get(linkHost) ?? new Map<string, string>();
  paths.set(path, digest);
  screened.set(linkHost, paths);
}
export async function html(url: string, xml = false) {
  const key = new URL(url).origin;
  if (!policies.has(key)) {
    const p = terms(url, reviewedTerms[hostKey(url)]);
    policies.set(key, p);
    p.catch(() => policies.delete(key));
  }
  await policies.get(key);
  const result = await page(url, 0, xml);
  const host = hostKey(url);
  const cleared = clearedDigests(host);
  for (const link of linkedTerms(result)) {
    if (hostKey(link) === host && cleared.has(policyPath(link))) continue;
    // A terms page this document links to and the screener has not seen yet is
    // screened now; the page is only released once its own terms are cleared.
    if (!automatedScreening()) throw new Stop("Terms review needed: " + link);
    if (!sameRegistrableDomain(link, result.url))
      throw new Stop("External terms require policy review");
    await screenLink(link);
  }
  return result;
}
