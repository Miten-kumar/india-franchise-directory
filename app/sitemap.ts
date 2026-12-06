import { investmentBands } from "@/lib/investment";
import { matches } from "@/lib/catalog";
import type { MetadataRoute } from "next";
import { listBrands } from "@/lib/db";
import { siteUrl, slugify } from "@/lib/catalog";
import { catalogueSummary } from "@/lib/public-dashboard";
import { geography, locationPath } from "@/lib/geo";
export const dynamic = "force-dynamic";
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [brands, summary] = await Promise.all([
    listBrands(),
    catalogueSummary(),
  ]);
  const paths = [
    "/",
    "/about",
    "/contact",
    "/privacy",
    "/directory",
    "/booking",
    "/calculators",
    ...investmentBands
      .filter((band) =>
        brands.some((b) => matches(b, { investment: band.value })),
      )
      .map((band) => "/investment/" + band.value),
    ...[...new Set(brands.map((b) => b.category))].map(
      (c) => "/categories/" + slugify(c),
    ),
  ];
  const areas = geography(brands);
  for (const { state, city } of summary.locations) {
    const cities = areas.get(state) ?? new Set<string>();
    cities.add(city);
    areas.set(state, cities);
  }
  for (const [s, cities] of areas) {
    paths.push(locationPath(s));
    for (const c of cities) paths.push(locationPath(s, c));
  }
  return [
    ...paths.map((p) => ({ url: siteUrl + p })),
    ...brands.map((b) => ({
      url: siteUrl + "/brands/" + b.slug,
      lastModified: new Date(b.updated),
    })),
  ];
}
