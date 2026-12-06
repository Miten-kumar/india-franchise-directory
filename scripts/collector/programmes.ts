import { z } from "zod";
import { getDomain } from "tldts";
import { categories, states } from "../../lib/catalog";
import { hostKey, publicUrl, sourceExcluded } from "./http";
import { match } from "./identity";
import type { Identity, Task } from "./types";

const programmeInput = z.array(z.strictObject({
  url: z.string().max(2000),
  source: z.string().max(2000).optional(),
  name: z.string().trim().min(2).max(160).optional(),
  category: z.enum(categories).optional(),
  searched: z.array(z.enum(states)).max(states.length).optional(),
})).min(1).max(10000);

export function programmes(input: unknown): Task[] {
  return programmeInput.parse(input).map(({ url, source, searched, ...lead }) => {
    const candidate = publicUrl(url).href;
    return {
      kind: "official",
      lead: { ...lead, url: candidate, source: source ? publicUrl(source).href : candidate },
      ...(searched?.length ? { searched } : {}),
    };
  });
}

export function programmeKey(raw: string | undefined) {
  if (!raw) return;
  try {
    const url = publicUrl(raw);
    return hostKey(url.href) + (url.pathname.replace(/\/+$/, "") || "/") + url.search;
  } catch {
    return;
  }
}

export function distinctBrandScope(
  target: Pick<Identity, "name" | "slug" | "website">,
  identities: Identity[],
  reviewedSlugs: string[],
) {
  const candidate = publicUrl(target.website);
  const domain = getDomain(candidate.hostname, { allowPrivateDomains: true });
  const brandPath = candidate.pathname.toLowerCase().replace(/\/+$/, "");
  const reviewed = new Set(reviewedSlugs);
  if (!domain || !brandPath || reviewed.has(target.slug)) throw Error("A distinct branded website path is required");
  const reviewedRows = identities.filter((row) => reviewed.has(row.slug));
  if (reviewedRows.length !== reviewed.size) throw Error("Shared website review references an unknown brand");
  for (const row of reviewedRows) {
    const other = new URL(row.website);
    const otherPath = other.pathname.toLowerCase().replace(/\/+$/, "");
    const nameMatch = match({ name: target.name, source: target.website }, [row]);
    if (getDomain(other.hostname, { allowPrivateDomains: true }) !== domain ||
      (otherPath && (otherPath === brandPath || brandPath.startsWith(otherPath + "/") || otherPath.startsWith(brandPath + "/"))) ||
      nameMatch.slug || nameMatch.ambiguous)
      throw Error("Shared website review must identify separate brand names and website paths");
  }
  return identities.filter((row) => !reviewed.has(row.slug));
}

export function freshProgrammes(tasks: Task[], attempted: Set<string>, restrictedHosts: Set<string>) {
  const queued = new Set<string>();
  return tasks.filter((task) => {
    if (task.kind !== "official") return true;
    const url = task.url ?? task.lead?.url;
    const key = programmeKey(url);
    if (!url || !key || attempted.has(key) || queued.has(key) || restrictedHosts.has(hostKey(url)) || sourceExcluded(publicUrl(url))) return false;
    queued.add(key);
    return true;
  });
}
