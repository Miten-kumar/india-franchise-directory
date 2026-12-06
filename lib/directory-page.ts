import { unstable_cache } from "next/cache";
import { cache } from "react";
import {
  connected,
  publicDb,
  listBrands,
  listListedAddressCities,
  listPreviewIdentities,
  type PreviewIdentity,
} from "./db";
import {
  matches,
  relevance,
  type Brand,
  type CardBrand,
  type Filters,
} from "./catalog";
import { DIRECTORY_PAGE_SIZE, lastPage, requestedPage } from "./pagination";

type Summary = Pick<Brand, "name" | "category" | "subcategory" | "aliases">;
type PreviewCard = PreviewIdentity & { kind: "preview" };
export type DirectoryResult = {
  total: number;
  page: number;
  rows: (CardBrand | PreviewCard)[];
  suggestions: Summary[];
};

const catalogueCache = { revalidate: 60, tags: ["public-catalogue"] };
const readDistricts = unstable_cache(
  async (state: string): Promise<string[] | null> => {
    if (!connected) return null;
    const { data, error } = await publicDb().rpc("published_districts", {
      p_state: state,
    });
    if (error?.code === "PGRST202") return null;
    if (error) throw Error("Unable to load districts.");
    return data;
  },
  ["directory-districts"],
  catalogueCache,
);

export async function publishedDistricts(state: string) {
  return (await readDistricts(state)) ?? [];
}

export const publishedCities = cache(
  unstable_cache(
    async (state: string): Promise<string[]> => {
      if (!connected) {
        const cities = (await listBrands())
          .flatMap((b) => [...b.locations, ...b.territories])
          .filter((location) => !state || location.state === state)
          .flatMap((location) => location.city || []);
        return [...new Set(cities)].sort();
      }
      const [{ data, error }, addresses] = await Promise.all([
        publicDb().rpc("published_cities", { p_state: state }),
        listListedAddressCities(),
      ]);
      if (error) throw Error("Unable to load cities.");
      return [
        ...new Set<string>([
          ...data,
          ...addresses
            .filter((l) => !state || l.state === state)
            .map((l) => l.city),
        ]),
      ].sort();
    },
    ["directory-cities"],
    catalogueCache,
  ),
);

async function readRpcDirectory(
  f: Filters,
  page: number,
): Promise<DirectoryResult> {
  const { data, error } = await publicDb().rpc("directory_page", {
    f,
    requested_page: page,
  });
  if (error) throw Error("Unable to load directory results.");
  return data;
}
const cachedRpcDirectory = unstable_cache(
  readRpcDirectory,
  ["directory-faceted-page"],
  catalogueCache,
);

function allowsPreview(f: Filters) {
  return (
    !f.state &&
    !f.city &&
    !f.district &&
    !f.model &&
    !f.investment &&
    f.published !== "1" &&
    (!f.availability || f.availability === "unknown" || f.unknown === "1") &&
    (!f.budget || f.unknown === "1")
  );
}

export async function directoryPage(f: Filters): Promise<DirectoryResult> {
  const requested = requestedPage(f.page);
  const query = { ...f };
  delete query.page;
  delete query.group;
  if (connected && (await readDistricts("")) !== null) {
    return query.q
      ? readRpcDirectory(query, requested)
      : cachedRpcDirectory(query, requested);
  }

  // The hosted directory RPC may still be on the earlier schema. Apply the
  // same filters to the public catalogue in that case, before slicing a page.
  const [brands, previews, addresses] = await Promise.all([
    listBrands(),
    allowsPreview(f) ? listPreviewIdentities() : [],
    f.state || f.city || f.q ? listListedAddressCities() : [],
  ]);
  const byBrand = Map.groupBy(addresses, (row) => row.brand_slug);
  const restrictions = { ...f, q: undefined };
  const publicBrands = brands.flatMap((brand) => {
    const locations = byBrand
      .get(brand.slug)
      ?.map(({ state, city, source }) => ({ state, city, source }));
    const searchBrand = locations
      ? ({ ...brand, locations: [...brand.locations, ...locations] } as Brand)
      : brand;
    const rank = relevance(searchBrand, f.q || "");
    return Number.isFinite(rank) && matches(searchBrand, restrictions)
      ? [{ item: brand, rank, updated: brand.updated }]
      : [];
  });
  const released = previews.flatMap(({ slug, name, category, updated }) => {
    if (f.category && category !== f.category) return [];
    const rank = relevance({ name, category, locations: [] }, f.q || "");
    return Number.isFinite(rank)
      ? [
          {
            item: { kind: "preview" as const, slug, name, category },
            rank,
            updated,
          },
        ]
      : [];
  });
  const hits = [...publicBrands, ...released].sort(
    (a, b) =>
      (f.sort === "updated"
        ? b.updated.localeCompare(a.updated)
        : f.sort === "name"
          ? 0
          : a.rank - b.rank) ||
      a.item.name.localeCompare(b.item.name) ||
      a.item.slug.localeCompare(b.item.slug),
  );
  const page = Math.min(requested, lastPage(hits.length, DIRECTORY_PAGE_SIZE));
  return {
    total: hits.length,
    page,
    rows: hits
      .slice((page - 1) * DIRECTORY_PAGE_SIZE, page * DIRECTORY_PAGE_SIZE)
      .map(({ item }) => item),
    suggestions:
      f.suggest === "1"
        ? hits.slice(0, 24).map(({ item }) => ({
            name: item.name,
            category: item.category,
            ...(!("kind" in item) && {
              subcategory: item.subcategory,
              aliases: item.aliases,
            }),
          }))
        : [],
  };
}
