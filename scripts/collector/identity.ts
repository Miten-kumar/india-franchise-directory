import { getDomain } from "tldts";
import { searchText } from "../../lib/search";
import type { Identity, Lead } from "./types";
export function nameKey(name: string) {
  return searchText(name)
    .replace(/\b(?:private limited|pvt ltd|pvt limited|limited|llp)\b/g, "")
    .replace(/[^\p{L}\p{N}]/gu, "");
}
function domain(url?: string) {
  try {
    return (
      url && getDomain(new URL(url).hostname, { allowPrivateDomains: true })
    );
  } catch {
    return undefined;
  }
}
const grams = (n: string) =>
  new Set(
    Array.from({ length: Math.max(0, n.length - 2) }, (_, i) =>
      n.slice(i, i + 3),
    ),
  );
function similar(a: string, b: string) {
  const sharedDescriptor = "computereducation";
  if (a.endsWith(sharedDescriptor) && b.endsWith(sharedDescriptor)) {
    a = a.slice(0, -sharedDescriptor.length);
    b = b.slice(0, -sharedDescriptor.length);
    // One short acronym typo still warrants review. The common service name alone does not.
    if (a.length === b.length && a.length >= 2 && a.length < 5)
      return [...a].filter((char, index) => char !== b[index]).length <= 1;
  }
  if (
    a.length < 5 ||
    b.length < 5 ||
    Math.min(a.length, b.length) / Math.max(a.length, b.length) < 0.72
  )
    return false;
  const x = grams(a),
    y = grams(b);
  return (
    (2 * [...x].filter((g) => y.has(g)).length) / (x.size + y.size) >= 0.78
  );
}
// A database identity snapshot is immutable for a processing wave. Rebuild its index
// when the caller refreshes the rows under the database identity lock.
type Indexed = { row: Identity; keys: string[] };
const snapshots = new WeakMap<
  Identity[],
  {
    all: Indexed[];
    names: Map<string, Identity[]>;
    domains: Map<string, Identity[]>;
  }
>();
function snapshot(rows: Identity[]) {
  const cached = snapshots.get(rows);
  if (cached) return cached;
  const names = new Map<string, Identity[]>(),
    domains = new Map<string, Identity[]>();
  const add = (
    map: Map<string, Identity[]>,
    key: string | undefined,
    row: Identity,
  ) => {
    if (!key) return;
    const bucket = map.get(key);
    if (bucket) bucket.push(row);
    else map.set(key, [row]);
  };
  const all = rows.map((row) => {
    const keys = [...new Set([row.name, ...row.aliases].map(nameKey))];
    for (const key of keys) add(names, key, row);
    add(domains, domain(row.website) || undefined, row);
    return { keys, row };
  });
  const index = { all, names, domains };
  snapshots.set(rows, index);
  return index;
}
export function match(lead: Lead, rows: Identity[]) {
  const k = nameKey(lead.name ?? ""),
    d = domain(lead.url),
    index = snapshot(rows);
  const exact = [
    ...new Set([
      ...(index.names.get(k) ?? []),
      ...(lead.slug ? rows.filter((b) => b.slug === lead.slug) : []),
    ]),
  ];
  const sites = d ? (index.domains.get(d) ?? []) : [];
  const fuzzy = k
    ? index.all
        .filter((b) => b.keys.some((n) => similar(k, n)))
        .map((b) => b.row)
    : [];
  const candidates = [
    ...new Set([...exact, ...sites, ...fuzzy].map((b) => b.slug)),
  ];
  // A shared corporate domain, same name at a different site or fuzzy spelling needs review.
  if (
    exact.length === 1 &&
    (!d || sites.some((b) => b.slug === exact[0].slug)) &&
    (lead.slug === exact[0].slug ||
      sites.every((b) => b.slug === exact[0].slug))
  )
    return { slug: exact[0].slug, candidates: [], ambiguous: false };
  return { slug: undefined, candidates, ambiguous: candidates.length > 0 };
}
