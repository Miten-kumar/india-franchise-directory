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
const policies = new Map<string, Promise<void>>();
const blocked = new Set([
  "franchise-association.org",
  "franchise-association.org.uk",
  "franchiseindia.com",
  "faiindia.com",
]);
type Page = {
  status: number;
  body: string;
  type: string;
  location?: string;
  url: string;
  robots?: string;
};
async function request(u: URL, delay: number): Promise<Page> {
  const host = u.hostname,
    key = hostKey(u.href);
  if (blocked.has(getDomain(host) ?? host))
    throw new Stop("Source terms exclude automated collection");
  const start = Math.max(Date.now(), waitUntil.get(key) ?? 0);
  waitUntil.set(key, start + delay);
  await sleep(Math.max(0, start - Date.now()));
  const addresses = await lookup(host, { all: true });
  if (!addresses.length || addresses.some((a) => !publicAddress(a.address)))
    throw new Stop("Non-public destination");
  const addr = addresses.find((a) => a.family === 4) ?? addresses[0];
  return new Promise((resolve, reject) => {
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
        let bytes = 0;
        res.on("error", reject);
        res.on("data", (b: Buffer) => {
          bytes += b.length;
          if (bytes > 2_500_000)
            req.destroy(new Stop("Response exceeds size limit"));
          else chunks.push(b);
        });
        res.on("end", () => {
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
          });
        });
      },
    );
    req.on("error", reject);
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
async function rules(u: URL) {
  const path = new URL("/robots.txt", u);
  if (!robotCache.has(path.href)) {
    const p = request(path, spacing()).then((r) => {
      if (r.status === 404 || r.status === 410)
        return robotsParser(path.href, "");
      if (r.status >= 500)
        throw new Temporary("Robots unavailable: " + r.status);
      if (r.status !== 200 || /<(?:!doctype|html)\b/i.test(r.body))
        throw new Stop("Robots policy unavailable");
      return robotsParser(path.href, r.body);
    });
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
  const r = await request(u, delay);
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
  )
    throw new Stop("Unavailable HTML: HTTP " + r.status);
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
const prohibited =
  /no scraping|(?:must not|may not|prohibit\w*|not permitted|do not|shall not|forbid\w*)[^.]{0,220}\b(scrap\w*|crawlers?|automated (?:access|means|tools|collection)|data mining|bulk (?:copy|extract))|(?:personal|non-commercial) use only/i;
type Policy = { path: string; sha256: string };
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
async function terms(raw: string, policy?: Policy) {
  const explicit = policy?.path;
  const root = await page(new URL("/", raw).href);
  const links = linkedTerms(root);
  if (explicit) links.add(publicUrl(explicit, root.url).href);
  for (const link of links) {
    if (hostKey(link) !== hostKey(root.url))
      throw new Stop("External terms require policy review");
    const legal = load((await page(link)).body);
    legal("script,style,nav,footer").remove();
    const policyText = (legal("main").text() || legal("body").text())
      .replace(/\s+/g, " ")
      .trim();
    if (!policyText) throw new Stop("Terms unavailable");
    if (prohibited.test(policyText))
      throw new Stop("Site terms restrict collection");
    // Unknown or changed legal terms require an operator's review before ingestion.
    if (
      !explicit ||
      new URL(link).pathname !== new URL(explicit, root.url).pathname
    )
      throw new Stop("Terms review needed: " + link);
    if (
      createHash("sha256").update(policyText).digest("hex") !== policy?.sha256
    )
      throw new Stop("Reviewed terms have changed: " + link);
  }
}
export const reviewedTerms: Record<string, Policy> = {
  "businessfranchise.in": {
    path: "/terms",
    sha256: "0d888c9a70c0d876582cfa1725dbb6298653a78892334242407af1b8060b60fb",
  },
};
export async function html(url: string, xml = false) {
  const key = new URL(url).origin;
  if (!policies.has(key)) {
    const p = terms(url, reviewedTerms[hostKey(url)]);
    policies.set(key, p);
    p.catch(() => policies.delete(key));
  }
  await policies.get(key);
  const result = await page(url, 0, xml);
  for (const link of linkedTerms(result)) {
    const known = reviewedTerms[hostKey(url)];
    if (
      !known ||
      hostKey(link) !== hostKey(url) ||
      new URL(link).pathname !== known.path
    )
      throw new Stop("Terms review needed: " + link);
  }
  return result;
}
