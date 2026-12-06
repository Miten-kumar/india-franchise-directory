import { unstable_cache } from "next/cache";
import { connected, listBrands, listListedAddressCities, publicDb } from "./db";
import { categories, states, type CardBrand } from "./catalog";
import { geography } from "./geo";
import {
  localOpenTerritoryCount,
  hasInvestment,
  startingInvestmentBand,
} from "./investment";
import { directoryPage } from "./directory-page";

/**
 * Published brands per investment band, counted through the same filter the
 * band page itself applies, so a tile never promises more than the band holds.
 */
export async function investmentBandCounts(bands: readonly string[]) {
  const counted = await Promise.all(
    bands.map(async (band) => {
      const { total } = await directoryPage({
        investment: band,
        published: "1",
      });
      return [band, total] as const;
    }),
  );
  return Object.fromEntries(counted) as Record<string, number>;
}

type Latest = { slug: string; name: string; category: string; date: string };
export type CategoryCounts = Record<string, number>;

/**
 * Published profiles per parent category. Counted through head requests so the
 * homepage can label each category tile without loading any profile bodies.
 */
const categoryCounts = unstable_cache(
  async (): Promise<CategoryCounts> => {
    if (!connected) {
      const brands = await listBrands();
      return Object.fromEntries(
        categories.map((category) => [
          category,
          brands.filter((brand) => brand.category === category).length,
        ]),
      );
    }
    const db = publicDb();
    const counted = await Promise.all(
      categories.map(async (category) => {
        const { count, error } = await db
          .from("brands")
          .select("slug", { count: "exact", head: true })
          .eq("status", "published")
          .eq("profile->>category", category);
        return [category, error ? 0 : (count ?? 0)] as const;
      }),
    );
    return Object.fromEntries(counted);
  },
  ["public-category-counts"],
  { revalidate: 300, tags: ["public-catalogue"] },
);
type CatalogueSummary = {
  published: number;
  franchisors: number | null;
  outlets: number | null;
  categories: number;
  states: number;
  cities: number;
  investments: number;
  openTerritories: number;
  recentAdded: number | null;
  recentUpdated: number;
  locations: { state: string; city: string }[];
  featured: CardBrand[];
  regional: CardBrand[];
  availableBands: string[];
  popular: CardBrand[];
  added: Latest[];
  updated: Latest[];
  verified: Latest[];
  categoryCounts: CategoryCounts;
};

export const catalogueSummary = unstable_cache(
  async (): Promise<CatalogueSummary> => {
    if (connected) {
      const db = publicDb();
      const [{ data, error }, owners, popular, counts] = await Promise.all([
        db.rpc("catalogue_summary"),
        db.rpc("verified_franchisor_count"),
        db.rpc("catalogue_popular"),
        categoryCounts(),
      ]);
      if (!error)
        return {
          ...data,
          franchisors: owners.error ? null : owners.data,
          popular: popular.data ?? [],
          categoryCounts: counts,
        };
      if (error.code !== "PGRST202")
        throw Error("Unable to load the catalogue summary.");
    }
    const [brands, addresses, counts] = await Promise.all([
      listBrands(),
      listListedAddressCities(),
      categoryCounts(),
    ]);
    const areas = geography(brands);
    for (const { state, city } of addresses) {
      const cities = areas.get(state) ?? new Set<string>();
      cities.add(city);
      areas.set(state, cities);
    }
    const locations = [...areas].flatMap(([state, cities]) =>
      [...cities].map((city) => ({ state, city })),
    );
    let outlets: number | null = null;
    if (connected) {
      const result = await publicDb()
        .from("brand_outlets")
        .select("outlet_key", { count: "exact", head: true })
        .eq("listing_status", "listed");
      if (!result.error) outlets = result.count;
    }
    const latest = (values: Latest[]) =>
      values
        .sort(
          (a, b) =>
            b.date.localeCompare(a.date) || a.slug.localeCompare(b.slug),
        )
        .slice(0, 5);
    return {
      published: brands.length,
      categoryCounts: counts,
      franchisors: null,
      outlets,
      categories: new Set(brands.map((b) => b.category)).size,
      states: new Set(locations.map((l) => l.state)).size,
      cities: locations.length,
      investments: brands.filter(hasInvestment).length,
      openTerritories: localOpenTerritoryCount(brands),
      recentAdded: null,
      recentUpdated: brands.filter(
        (b) => Date.parse(b.updated) >= Date.now() - 30 * 86_400_000,
      ).length,
      locations,
      popular: [],
      regional: brands
        .filter(
          (b) =>
            b.origin?.includes(",") &&
            states.some(
              (state) =>
                state !== "Delhi" &&
                state !== "Chandigarh" &&
                b.origin!.toLowerCase().includes(state.toLowerCase()),
            ),
        )
        .slice(0, 6),
      availableBands: [
        ...new Set(
          brands.flatMap((brand) =>
            brand.models.flatMap((model) => {
              const band = startingInvestmentBand(
                model.minInvestment ?? model.maxInvestment,
              );
              return band ? [band] : [];
            }),
          ),
        ),
      ],
      featured: brands.filter((b) => b.featured).slice(0, 6),
      added: [],
      updated: latest(
        brands.map(({ slug, name, category, updated }) => ({
          slug,
          name,
          category,
          date: updated,
        })),
      ),
      verified: latest(
        brands
          .filter((b) => b.reviewed || b.confirmation)
          .flatMap(({ slug, name, category, sources }) => {
            const date = sources
              .map((s) => s.checked)
              .sort()
              .at(-1);
            return date ? [{ slug, name, category, date }] : [];
          }),
      ),
    };
  },
  ["public-catalogue-summary"],
  { revalidate: 300, tags: ["public-catalogue"] },
);
