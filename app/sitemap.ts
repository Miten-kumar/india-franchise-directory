import type { MetadataRoute } from "next";
import { listBrands, listPreviewIdentities } from "@/lib/db";
import { siteUrl, slugify } from "@/lib/catalog";
import { geography, locationPath } from "@/lib/geo";
export const dynamic = "force-dynamic";
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [brands, previews] = await Promise.all([
    listBrands(),
    listPreviewIdentities(),
  ]);
  const visible = [...brands, ...previews];
  const paths = [
    "/",
    "/directory",
    "/booking",
    ...[...new Set(visible.map((b) => b.category))].map(
      (c) => "/categories/" + slugify(c),
    ),
  ];
  for (const [s, cities] of geography(brands)) {
    paths.push(locationPath(s));
    for (const c of cities) paths.push(locationPath(s, c));
  }
  return [
    ...paths.map((p) => ({ url: siteUrl + p })),
    ...visible.map((b) => ({
      url: siteUrl + "/brands/" + b.slug,
      lastModified: new Date(b.updated),
    })),
  ];
}
