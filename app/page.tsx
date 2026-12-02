import { Dropdown } from "@/components/dropdown";
import { BookingCard } from "@/components/booking-card";
import { MapPin, ChevronRight, Compass, Layers3 } from "lucide-react";
import Link from "next/link";
import { SearchInput } from "@/components/search-input";
import { searchOptions } from "@/lib/search-options";
import { BrandCard, CategoryTiles, Recent } from "@/components/brand";
import { listBrands, listPreviewIdentities } from "@/lib/db";
import { states } from "@/lib/catalog";
export const dynamic = "force-dynamic";
export default async function Home() {
  const [brands, previews] = await Promise.all([
      listBrands(),
      listPreviewIdentities(),
    ]),
    featured = brands
      .filter((b) => b.featured)
      .sort((a, b) => order(a.slug) - order(b.slug));
  function order(s: string) {
    return { lenskart: 0, amul: 1, "tea-time": 2 }[s] ?? 3;
  }
  return (
    <div className="container home">
      <section className="hero">
        <div className="hero-content">
          <span className="hero-eyebrow">
            <span className="live-dot" /> INDIA FRANCHISE DIRECTORY
          </span>
          <h1>
            Discover your next
            <br />
            <em>franchise in India.</em>
          </h1>
          <p>
            Explore national and regional brands. Compare opportunities
            <br className="desktop-break" /> by industry, location, and
            investment.
          </p>
          <form action="/directory" className="hero-search">
            <SearchInput
              hero
              options={searchOptions([...brands, ...previews])}
            />
            <div className="hero-state">
              <MapPin size={17} />
              <Dropdown
                compact
                label="Filter by state or union territory"
                name="state"
                placeholder="All locations"
                options={states}
              />
            </div>
            <button>Search</button>
          </form>
        </div>
        <span className="hero-caption">
          <MapPin size={13} /> India
        </span>
      </section>
      <section id="categories" className="home-section">
        <div className="section-heading">
          <div className="section-title">
            <span className="section-kicker">
              <Layers3 size={13} /> INDUSTRIES
            </span>
            <h2>Browse by category</h2>
          </div>
          <span className="subtle">6 categories</span>
        </div>
        <CategoryTiles />
      </section>
      {featured.length > 0 && (
        <section className="home-section feature-sec">
          <div className="section-heading">
            <div className="section-title">
              <span className="section-kicker">
                <Compass size={13} /> SPOTLIGHT
              </span>
              <h2>Featured franchises</h2>
            </div>
            <Link className="text-link" href="/directory">
              View directory <ChevronRight size={16} />
            </Link>
          </div>
          <div className="brand-grid">
            {featured.map((b) => (
              <BrandCard key={b.slug} b={b} />
            ))}
          </div>
        </section>
      )}
      <BookingCard />
      <section className="home-section">
        <div className="section-heading">
          <h2>Recently updated</h2>
          <Link className="text-link" href="/directory?sort=updated">
            View all <ChevronRight size={16} />
          </Link>
        </div>
        {brands.length ? (
          <Recent
            brands={[...brands]
              .sort(
                (a, b) =>
                  b.updated.localeCompare(a.updated) ||
                  a.name.localeCompare(b.name),
              )
              .slice(0, 5)}
          />
        ) : (
          <p>Published profiles will appear here.</p>
        )}
      </section>
    </div>
  );
}
