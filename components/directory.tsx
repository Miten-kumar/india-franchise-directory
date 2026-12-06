import { directoryPage } from "@/lib/directory-page";
import { DIRECTORY_PAGE_SIZE } from "@/lib/pagination";
import { Pagination } from "./pagination";
import { notFound } from "next/navigation";
import Link from "next/link";
import { ChevronRight, Search, X } from "lucide-react";
import { BrandCard, PreviewCard } from "./brand";
import { DiscoveryForm } from "./discovery-form";
import { discoveryHref, filterLabels } from "@/lib/discovery-filters";
import type { Filters } from "@/lib/catalog";
import { searchText } from "@/lib/search";
import { TrackEvent } from "./track-event";
import { analyticsEvent } from "@/lib/analytics";
export async function Directory({
  f,
  title = "Franchise directory",
  collectionPath,
}: {
  f: Filters;
  title?: string;
  collectionPath?: string;
}) {
  const result = await directoryPage(f);
  const { rows: found, total, page } = result;
  if (collectionPath && !total) notFound();
  const applied = filterLabels(f);
  const groups =
    f.group === "category"
      ? [...Map.groupBy(found, (brand) => brand.category)]
      : [[null, found] as const];
  const hasFilters = [
    "q",
    "category",
    "state",
    "city",
    "district",
    "budget",
    "investment",
    "model",
    "availability",
  ].some((key) => f[key]);
  const query = searchText(f.q || "");
  const exactBrand = query
    ? found.find(
        (brand) =>
          !("kind" in brand) &&
          (searchText(brand.name) === query ||
            brand.aliases?.some((alias) => searchText(alias.name) === query)),
      )
    : null;
  const analytics = analyticsEvent.safeParse(
    Object.fromEntries(
      Object.entries({
        ...f,
        brand: exactBrand?.slug,
        kind: total ? "search" : "zero_results",
      }).filter(([, value]) => value),
    ),
  );
  return (
    <div className="container page">
      {page === 1 && !f.page && hasFilters && analytics.success && (
        <TrackEvent event={analytics.data} />
      )}
      <div className="crumb">
        <Link href="/">Discover</Link>
        <ChevronRight size={14} /> Directory
      </div>
      <h1>{title}</h1>
      <p className="page-intro">
        Browse franchise profiles and brand previews. Research previews identify
        brands whose franchise details are still being checked.
      </p>
      <div className="filter-layout">
        <DiscoveryForm key={JSON.stringify(f)} initial={f} />
        <section className="results">
          <div className="directory-result-heading">
            <h2>
              {total} {total === 1 ? "brand" : "brands"}
            </h2>
            {f.group === "category" && total > 0 && (
              <span className="subtle">Grouped by category on this page</span>
            )}
          </div>
          {applied.length > 0 && (
            <ul className="applied-filters" aria-label="Active filters">
              {applied.map(({ key, label }) => {
                const next = { ...f, [key]: undefined };
                return (
                  <li key={key}>
                    <Link
                      prefetch={false}
                      href={discoveryHref(next)}
                      aria-label={"Remove filter " + label}
                    >
                      {label}
                      <X size={14} aria-hidden="true" />
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
          {found.length ? (
            groups.map(([category, brands]) => (
              <div className="directory-group" key={category ?? "all"}>
                {category && <h3>{category}</h3>}
                <div className="brand-grid">
                  {brands.map((brand) =>
                    "kind" in brand ? (
                      <PreviewCard b={brand} key={brand.slug} />
                    ) : (
                      <BrandCard b={brand} key={brand.slug} />
                    ),
                  )}
                </div>
              </div>
            ))
          ) : (
            <div className="empty">
              <Search size={26} />
              <h2>No matching franchises</h2>
              <p>Try another location or a wider investment budget.</p>
              <Link href="/directory" className="btn secondary">
                Clear filters
              </Link>
            </div>
          )}
          <Pagination
            page={page}
            total={total}
            size={DIRECTORY_PAGE_SIZE}
            path={collectionPath || "/directory"}
            filters={collectionPath ? {} : f}
          />
        </section>
      </div>
    </div>
  );
}
