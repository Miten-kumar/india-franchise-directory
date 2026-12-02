import { cache } from "react";
import { connected, publicDb, listBrands, type PreviewIdentity } from "./db";
import { matches, type Brand, type CardBrand, type Filters } from "./catalog";
import { DIRECTORY_PAGE_SIZE, lastPage, requestedPage } from "./pagination";
type Summary = Pick<Brand, "name" | "category" | "subcategory">;
export type DirectoryResult = {
  total: number;
  page: number;
  rows: (CardBrand | (PreviewIdentity & { kind: "preview" }))[];
  suggestions: Summary[];
};
export const publishedCities = cache(
  async (state: string): Promise<string[]> => {
    if (!connected) {
      const cities = (await listBrands())
        .flatMap((b) => [...b.locations, ...b.territories])
        .filter((l) => !state || l.state === state)
        .map((l) => l.city)
        .filter((s): s is string => !!s);
      return [...new Set(cities)].sort();
    }
    const { data, error } = await publicDb().rpc("published_cities", {
      p_state: state,
    });
    if (error) throw Error(error.message);
    return data;
  },
);
export async function directoryPage(f: Filters): Promise<DirectoryResult> {
  const requested = requestedPage(f.page);
  if (connected) {
    const { data, error } = await publicDb().rpc("directory_page", {
      f,
      requested_page: requested,
    });
    if (error) throw Error(error.message);
    return data;
  }
  const all = await listBrands();
  const eligible = all.filter((b) => matches(b, { ...f, q: "" }));
  const hits = eligible
    .filter((b) => matches(b, f))
    .sort(
      (a, b) =>
        (f.sort === "updated" ? b.updated.localeCompare(a.updated) : 0) ||
        a.name.localeCompare(b.name) ||
        a.slug.localeCompare(b.slug),
    );
  const page = Math.min(requested, lastPage(hits.length, DIRECTORY_PAGE_SIZE));
  return {
    total: hits.length,
    page,
    rows: hits.slice(
      (page - 1) * DIRECTORY_PAGE_SIZE,
      page * DIRECTORY_PAGE_SIZE,
    ),
    suggestions: eligible,
  };
}
