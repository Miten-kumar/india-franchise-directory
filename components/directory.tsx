import { directoryPage, publishedCities } from "@/lib/directory-page";
import { DIRECTORY_PAGE_SIZE } from "@/lib/pagination";
import { Pagination } from "./pagination";
import { notFound } from "next/navigation";
import { Dropdown } from "./dropdown";
import Link from "next/link";
import { ChevronRight, SlidersHorizontal, Search } from "lucide-react";
import { BrandCard, PreviewCard } from "./brand";
import { SearchInput } from "./search-input";
import { searchOptions } from "@/lib/search-options";
import {
  budgets,
  categories,
  states,
  slugify,
  type Filters,
} from "@/lib/catalog";
export async function Directory({
  f,
  title = "Franchise directory",
  collectionPath,
}: {
  f: Filters;
  title?: string;
  collectionPath?: string;
}) {
  const [result, cities] = await Promise.all([
    directoryPage(f),
    publishedCities(f.state || ""),
  ]);
  const { rows: found, total, page, suggestions } = result;
  if (collectionPath && !total) notFound();
  return (
    <div className="container page">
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
        <form action="/directory" className="filter-panel">
          <h2 className="row">
            <SlidersHorizontal size={19} /> Filters
          </h2>
          <SearchInput
            key={f.q || ""}
            initial={f.q}
            options={searchOptions(suggestions)}
          />
          <Dropdown
            key={"category:" + f.category}
            label="Category"
            name="category"
            placeholder="All categories"
            defaultValue={f.category}
            options={categories}
          />
          <Dropdown
            key={"state:" + f.state}
            label="State or union territory"
            name="state"
            placeholder="All locations"
            defaultValue={f.state}
            options={states}
          />
          <Dropdown
            key={"city:" + f.city}
            label="City"
            name="city"
            freeText
            placeholder="Any city"
            defaultValue={f.city}
            options={cities}
          />
          <Dropdown
            key={"budget:" + f.budget}
            label="Starting budget"
            name="budget"
            placeholder="Any budget"
            defaultValue={f.budget}
            options={budgets}
          />
          <Dropdown
            key={"availability:" + f.availability}
            label="Territory availability"
            name="availability"
            placeholder="Any status"
            defaultValue={f.availability}
            options={[
              { value: "open", label: "Open" },
              { value: "closed", label: "Closed" },
              { value: "unknown", label: "Unknown" },
            ]}
          />
          <Dropdown
            key={"sort:" + f.sort}
            label="Sort by"
            name="sort"
            defaultValue={f.sort}
            options={[
              { value: "name", label: "Brand name" },
              { value: "updated", label: "Recently updated" },
            ]}
          />
          <label className="check">
            <input
              type="checkbox"
              name="unknown"
              value="1"
              defaultChecked={f.unknown === "1"}
            />
            Include unknown budget or territory values
          </label>
          <div className="row">
            <button className="btn">Apply filters</button>
            <Link href="/directory" className="text-link">
              Reset
            </Link>
          </div>
        </form>
        <section className="results">
          <div
            className="row"
            style={{ justifyContent: "space-between", marginBottom: 14 }}
          >
            <h2>
              {total} {total === 1 ? "brand" : "brands"}
            </h2>
            {f.state && (
              <Link
                className="text-link"
                href={"/locations/" + slugify(f.state)}
              >
                {f.state}
              </Link>
            )}
          </div>
          {found.length ? (
            <div className="brand-grid">
              {found.map((b) =>
                "kind" in b ? (
                  <PreviewCard b={b} key={b.slug} />
                ) : (
                  <BrandCard b={b} key={b.slug} />
                ),
              )}
            </div>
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
