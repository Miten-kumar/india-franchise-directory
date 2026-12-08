import type { Category, Lead } from "./types";
import { publicUrl, Stop } from "./http";

export const indexUrl =
  "https://cdn.jsdelivr.net/npm/name-suggestion-index@9.0.20261121/dist/json/nsi.min.json";

type Entry = {
  id: string;
  displayName: string;
  locationSet?: { include?: unknown[]; exclude?: unknown[] };
  tags: Record<string, string>;
};
type Index = { nsi: Record<string, { items: Entry[] }> };
function categoryFor(key: string): Category {
  if (
    /\/(restaurant|cafe|fast_food|ice_cream|bakery|confectionery|beverages|coffee|tea)$/.test(
      key,
    )
  )
    return "Food & Beverage";
  if (
    /\/(pharmacy|hospital|clinic|doctors|dentist|fitness_centre|beauty|hairdresser)$/.test(
      key,
    )
  )
    return "Health & Wellness";
  if (/\/(school|kindergarten|college|language_school|training)$/.test(key))
    return "Education";
  if (key.startsWith("brands/shop/")) return "Retail";
  if (/\/(bank|atm|post_office|car_rental|hotel|fuel)$/.test(key))
    return "Services";
  return "Other";
}
// A brand reaches India either by naming it or by covering a region that contains it.
// Either way an explicit exclusion of India removes the brand. Whether the brand runs
// an Indian franchise programme is settled later, on its own website.
const indiaRegions = new Set(["in", "001", "142", "034", "sas", "asia", "world"]);
function area(value: unknown) {
  return typeof value === "string" ? value.trim().toLowerCase() : undefined;
}
export function servesIndia(locationSet?: {
  include?: unknown[];
  exclude?: unknown[];
}) {
  const include = (locationSet?.include ?? []).map(area);
  const exclude = (locationSet?.exclude ?? []).map(area);
  if (exclude.includes("in")) return false;
  return include.some((value) => value !== undefined && indiaRegions.has(value));
}
export function indianIndexLeads(data: Index, category?: Category): Lead[] {
  const leads: Lead[] = [];
  for (const [key, group] of Object.entries(data.nsi)) {
    if (!key.startsWith("brands/")) continue;
    const industry = categoryFor(key);
    if (category && category !== industry) continue;
    const [, k, v] = key.split("/");
    for (const item of group.items) {
      if (!servesIndia(item.locationSet)) continue;
      const name = item.displayName?.trim();
      if (!name || !item.id) continue;
      const source =
        "https://nsi.guide/index.html?" +
        new URLSearchParams({ t: "brands", k, v, id: item.id });
      const entity = item.tags["brand:wikidata"];
      leads.push({
        name,
        source,
        category: industry,
        ...(entity && /^Q\d+$/.test(entity) ? { entity } : {}),
      });
    }
  }
  return leads;
}
export function entityWebsite(
  data: {
    entities?: Record<
      string,
      {
        claims?: {
          P856?: {
            rank: string;
            snaktype?: string;
            mainsnak: { datavalue?: { value: string } };
          }[];
        };
      }
    >;
  },
  id: string,
) {
  const claims = data.entities?.[id]?.claims?.P856 ?? [];
  const urls = new Set(
    claims
      .filter((c) => c.rank !== "deprecated")
      .map((c) => c.mainsnak.datavalue?.value)
      .filter(Boolean),
  );
  if (urls.size !== 1) return;
  return [...urls][0];
}

export function wikidataWebsite(raw: string) {
  return publicUrl(raw.replace(/^http:\/\//i, "https://")).href;
}

export async function boundedJson(response: Response, maxBytes: number) {
  if (
    !response.body ||
    Number(response.headers.get("content-length")) > maxBytes
  )
    throw new Stop("Dataset size limit");
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel();
      throw new Stop("Dataset size limit");
    }
    chunks.push(value);
  }
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}
