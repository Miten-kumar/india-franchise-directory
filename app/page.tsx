import { CountUp } from "@/components/count-up";
import { Suspense, type ComponentType, type CSSProperties } from "react";
import Image from "next/image";
import { DiscoveryForm } from "@/components/discovery-form";
import { LocationBrowser } from "@/components/location-browser";
import { BookingCard } from "@/components/booking-card";
import {
  ArrowRight,
  Check,
  Calculator,
  CalendarPlus,
  ChevronDown,
  ChevronRight,
  Compass,
  GitCompareArrows,
  IndianRupee,
  Landmark,
  LayoutGrid,
  MapPin,
  RefreshCw,
  Store,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { BrandCard, CategoryTiles } from "@/components/brand";
import { displayDate, states as allStates } from "@/lib/catalog";
import { catalogueSummary, investmentBandCounts } from "@/lib/public-dashboard";
import { hasInvestment, investmentBands } from "@/lib/investment";
import { QuickSearch } from "@/components/quick-search";
import { StorefrontIcon } from "@/components/storefront-icon";
import { discoveryHref } from "@/lib/discovery-filters";
import { directoryPage } from "@/lib/directory-page";

const count = new Intl.NumberFormat("en-IN");
export const dynamic = "force-dynamic";

/** Illustrative scenes, not photographs of any listed brand. See the note the
 * footer carries on every page. */
const heroPanes = [
  {
    className: "lead",
    src: "/images/hero/hero-cafe.webp",
    sizes: "(max-width: 900px) 70vw, 42vw",
  },
  {
    className: "upper",
    src: "/images/hero/hero-business.webp",
    sizes: "(max-width: 900px) 40vw, 24vw",
  },
  {
    className: "lower",
    src: "/images/hero/hero-retail.webp",
    sizes: "(max-width: 900px) 40vw, 24vw",
  },
];

// Simplified from Survey of India's 1:16 million boundary vector.
// https://surveyofindia.gov.in/pages/outline-maps-of-india
function IndiaOutline() {
  return (
    <svg
      className="india-outline"
      viewBox="0 0 36 36"
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path
        d="M10.7 1.6 11.3 1.6 13.1 3.4 14.9 2.8 15.8 3.3 15.5 4.3 14.5 5.1 15.1 6.5 14.5 6.9 14.0 6.6
           14.0 7.0 14.4 8.1 16.5 9.2 15.6 10.8 18.2 12.2 19.6 12.2 21.3 13.2 23.4 13.3 23.4 11.5 24.1
           11.4 24.5 12.7 27.4 12.5 26.8 11.4 27.8 11.3 29.6 9.5 30.4 9.7 31.0 9.2 31.6 9.9 31.3 10.3
           32.4 10.6 32.0 11.1 32.3 11.7 31.4 11.6 30.4 12.4 29.7 15.5 28.9 15.4 28.7 17.7 27.9 15.9
           27.3 16.8 26.8 16.1 27.9 14.4 25.3 14.3 25.1 13.3 24.8 13.6 23.8 13.0 23.5 13.9 24.5 14.4
           23.5 15.1 24.3 15.5 24.8 18.1 24.0 18.5 23.6 17.8 23.5 18.4 22.6 18.9 22.8 19.5 22.1 20.4
           20.6 21.2 18.0 23.7 18.0 24.3 15.8 25.2 15.4 31.2 14.7 31.3 14.3 32.1 14.9 32.5 13.7 32.6
           12.7 33.7 11.6 32.8 8.5 24.7 7.8 20.5 7.9 18.7 8.3 18.5 7.8 18.1 8.2 17.8 7.5 18.1 7.4 18.9
           6.0 19.4 4.2 17.5 5.4 17.4 6.3 16.7 4.8 17.0 4.0 16.5 4.1 15.8 3.6 16.0 4.2 15.3 6.6 15.4 5.3
           12.2 6.1 11.4 6.6 11.7 7.6 11.5 10.4 8.2 10.4 7.3 11.1 7.0 9.5 5.9 9.4 4.3 10.1 3.7 8.6 2.7
           9.2 1.9Z
           M29.4 28.5 29.5 29.3
           M29.6 27.7 29.5 28.4
           M29.5 27.3 29.7 26.9 29.5 27.7Z
           M31.2 34.0 31.3 34.5"
      />
    </svg>
  );
}

function InvestmentOutline() {
  return (
    <svg viewBox="0 0 32 32" fill="none" stroke="currentColor" aria-hidden="true">
      <path d="M4 19h5v9H4zM13.5 12h5v16h-5zM23 5h5v23h-5z" />
    </svg>
  );
}

function OutletOutline() {
  return <StorefrontIcon outlet />;
}

const opportunities = [
  {
    title: "Tea & café brands",
    image: "/images/cafe.webp",
    href: discoveryHref({ category: "Food & Beverage", q: "tea" }),
  },
  {
    title: "Eyewear brands",
    image: "/images/eyewear.webp",
    href: discoveryHref({ category: "Retail", q: "eyewear" }),
  },
  {
    title: "Health & fitness brands",
    image: "/images/fitness.webp",
    href: "/categories/health-wellness",
  },
];

export default function Home() {
  return (
    <>
      <section className="hero-band">
        <div className="container hero">
          <div className="hero-content">
            <h1>
              Find the right franchise.
              <br />
              <em>Start your next chapter.</em>
            </h1>
            <p>
              Discover, compare and research franchise opportunities across
              India.
            </p>
            <span className="hero-rule" aria-hidden="true" />
          </div>
          <div className="hero-art">
            <div className="hero-mosaic" aria-hidden="true">
              {heroPanes.map(({ className, src, sizes }, index) => (
                <figure className={"hero-pane " + className} key={src}>
                  <Image
                    src={src}
                    alt=""
                    fill
                    sizes={sizes}
                    fetchPriority={index === 0 ? "high" : undefined}
                    loading={index === 0 ? "eager" : undefined}
                  />
                </figure>
              ))}
            </div>
            <div className="hero-badge">
              <span className="hero-badge-icon">
                <Check size={16} strokeWidth={2.5} aria-hidden="true" />
              </span>
              <span>
                <b>First-party sources</b>
                <small>Cited and dated on every profile</small>
              </span>
            </div>
          </div>
          <DiscoveryForm hero>
            <Suspense fallback={<div className="quick-search-skeleton" />}>
              <QuickSearch />
            </Suspense>
          </DiscoveryForm>
        </div>
      </section>
      <div className="container home">
        <Suspense
          fallback={
            <p className="home-section subtle" role="status">
              Loading catalogue coverage…
            </p>
          }
        >
          <HomeCatalogue />
        </Suspense>
      </div>
    </>
  );
}

const planningTools: {
  href: string;
  icon: LucideIcon;
  title: string;
  copy: string;
  note?: string;
}[] = [
  {
    href: "/compare",
    icon: GitCompareArrows,
    title: "Compare franchises",
    copy: "Put up to three published brands side by side on documented formats, investment and terms.",
  },
  {
    href: "/calculators",
    icon: Calculator,
    title: "Investment and operating calculator",
    copy: "Model setup costs, monthly expenses and payback from your own assumptions.",
  },
  {
    href: "/booking?interest=list",
    icon: Store,
    title: "Add your franchise brand",
    copy: "Register interest in a listing. Editors verify sources before anything is published.",
    note: "Waitlist",
  },
];

async function HomeCatalogue() {
  const summary = await catalogueSummary();
  // What a visitor can actually reach from the directory: published profiles and
  // released previews together, counted through the same query the directory runs,
  // so the headline figure and the directory's own total cannot drift apart.
  const { total: catalogued } = await directoryPage({});
  const bands = investmentBands.filter((band) =>
    summary.availableBands.includes(band.value),
  );
  const bandCounts = await investmentBandCounts(
    bands.map((band) => band.value),
  );
  type Metric = [label: string, value: number | null, icon: ComponentType];
  const metrics: Metric[] = [
    ["Brands in catalogue", catalogued, LayoutGrid],
    ["Published brands", summary.published, StorefrontIcon],
    ["Documented outlets", summary.outlets, OutletOutline],
    ["States & UTs", summary.states, IndiaOutline],
    ["Brands with investment data", summary.investments, InvestmentOutline],
  ];
  const extraMetrics: Metric[] = [
    ["Documented cities", summary.cities, MapPin],
    ["Verified franchisor organizations", summary.franchisors, Landmark],
    ["Categories", summary.categories, LayoutGrid],
    ["Brands with open territories", summary.openTerritories, Compass],
    ["Added in the last 30 days", summary.recentAdded, CalendarPlus],
    ["Updated in the last 30 days", summary.recentUpdated, RefreshCw],
  ];
  const stat = ([label, value, Icon]: Metric) =>
    value === null ? null : (
      <div key={label}>
        <dt>
          <span aria-hidden="true">
            <Icon />
          </span>{" "}
          {label}
        </dt>
        <dd>
          <CountUp value={value} />
        </dd>
      </div>
    );
  // Documented investment answers the first question a visitor asks, so those
  // profiles lead the spotlight. The order never invents a figure: a brand
  // without one simply follows.
  const featured = [...summary.featured].sort(
    (a, b) => Number(hasInvestment(b)) - Number(hasInvestment(a)),
  );
  const popular = summary.popular
    .filter((brand) => !featured.some((b) => b.slug === brand.slug))
    .slice(0, 3);
  // One brand per documented origin state, and none already shown above, so
  // the regional row actually widens the geography on the page.
  const shown = new Set([...featured, ...popular].map((brand) => brand.slug));
  const seenOrigin = new Set<string>();
  const regional = summary.regional
    .filter((brand) => {
      const origin = allStates.find((state) =>
        brand.origin?.toLowerCase().includes(state.toLowerCase()),
      );
      const key = origin ?? brand.origin ?? brand.slug;
      if (shown.has(brand.slug) || seenOrigin.has(key)) return false;
      seenOrigin.add(key);
      return true;
    })
    .slice(0, 3);
  return (
    <>
      <section className="home-section coverage-sec" aria-labelledby="coverage">
        <h2 id="coverage" className="sr-only">Catalogue coverage</h2>
        <div className="stat-band">
          <dl className="coverage-grid">
            {metrics.map(stat)}
          </dl>
        </div>
        <Link className="text-link coverage-verify" href="/about">
          How we verify profiles <ChevronRight size={16} />
        </Link>
        <details className="coverage-more">
          <summary>
            <span>More coverage figures</span>
            <ChevronDown size={16} aria-hidden="true" />
          </summary>
          <dl className="coverage-grid secondary">
            {extraMetrics.map(stat)}
          </dl>
          <p className="subtle">
            Outlet addresses show where brands operate. Open territories show
            where sources document new opportunities.
          </p>
        </details>
      </section>
      <section id="categories" className="home-section">
        <div className="section-heading">
          <h2>Explore by category</h2>
        </div>
        <CategoryTiles counts={summary.categoryCounts} />
      </section>
      <section className="home-section">
        <div className="section-heading">
          <h2>Discover franchise opportunities</h2>
          <Link className="text-link" href="/directory">
            View all brands <ArrowRight size={18} aria-hidden="true" />
          </Link>
        </div>
        <div className="brand-grid">
          {opportunities.map(({ title, image, href }) => (
            <Link className="brand-card opportunity-card" href={href} key={title}>
              <div className="brand-art">
                <Image
                  src={image}
                  alt=""
                  fill
                  sizes="(max-width: 700px) 92vw, (max-width: 900px) 46vw, 31vw"
                />
              </div>
              <div className="card-body">
                <h3>{title}</h3>
                <span className="card-explore">
                  Explore opportunities <ArrowRight size={17} aria-hidden="true" />
                </span>
              </div>
            </Link>
          ))}
        </div>
      </section>
      {featured.length > 0 && (
        <section className="home-section feature-sec">
          <div className="section-heading">
            <h2>Featured franchise brands</h2>
            <Link className="text-link" href="/directory">
              View all brands <ChevronRight size={16} />
            </Link>
          </div>
          <div className="brand-grid">
            {featured.map((b) => (
              <BrandCard key={b.slug} b={b} />
            ))}
          </div>
        </section>
      )}
      {popular.length > 0 && (
        <section className="home-section">
          <div className="section-heading">
            <h2>Most viewed in the last 30 days</h2>
            <Link className="text-link" href="/directory?sort=updated">
              View directory <ChevronRight size={16} />
            </Link>
          </div>
          <div className="brand-grid">
            {popular.map((brand) => (
              <BrandCard key={brand.slug} b={brand} />
            ))}
          </div>
        </section>
      )}
      <section className="home-section" id="investment">
        <div className="section-heading">
          <div className="section-title">
            <span className="section-kicker">
              <IndianRupee size={13} /> BUDGET
            </span>
            <h2>Browse by setup investment</h2>
          </div>
          <Link className="text-link" href="/directory">
            Open the full filter <ChevronRight size={16} />
          </Link>
        </div>
        <p className="subtle">
          Bands use the documented starting amount, or the upper bound when it
          is the only published figure.
        </p>
        <div
          className="band-grid top-space"
          style={
            {
              "--band-cols": bands.length % 4 === 1 ? 3 : 4,
            } as CSSProperties
          }
        >
          {bands.map((band) => (
            <Link
              key={band.value}
              className="band-tile"
              href={"/investment/" + band.value}
            >
              <span className="band-icon">
                <Wallet size={18} aria-hidden="true" />
              </span>
              <span className="band-text">
                <strong>{band.label}</strong>
                <small>
                  {count.format(bandCounts[band.value] ?? 0)}{" "}
                  {bandCounts[band.value] === 1 ? "brand" : "brands"}
                </small>
              </span>
              <ChevronRight size={17} aria-hidden="true" />
            </Link>
          ))}
        </div>
      </section>
      <section className="home-section">
        <span className="section-kicker">
          <MapPin size={13} /> GEOGRAPHY
        </span>
        <h2 className="section-h2">Explore by state and city</h2>
        <p className="subtle">
          Documented across {count.format(summary.states)} states and union
          territories.
        </p>
        <LocationBrowser locations={summary.locations} />
      </section>
      {regional.length > 0 && (
        <section className="home-section">
          <div className="section-heading">
            <h2>Brands with documented regional origins</h2>
          </div>
          <div className="brand-grid">
            {regional.map((brand) => (
              <BrandCard key={brand.slug} b={brand} />
            ))}
          </div>
        </section>
      )}
      <section className="home-section">
        <div className="section-heading">
          <div className="section-title">
            <h2>Franchise planning tools</h2>
          </div>
        </div>
        <p className="subtle">
          Compare documented formats and estimate your own setup costs and
          monthly expenses.
        </p>
        <div className="tool-grid top-space">
          {planningTools.map(({ href, icon: Icon, title, copy, note }) => (
            <Link className="tool-card" key={href} href={href}>
              <span className="tool-icon">
                <Icon size={20} aria-hidden="true" />
              </span>
              <strong>
                {title}
                {note && <em className="tool-note">{note}</em>}
              </strong>
              <small>{copy}</small>
              <span className="tool-go">
                Open <ChevronRight size={15} aria-hidden="true" />
              </span>
            </Link>
          ))}
        </div>
      </section>
      <div className="home-section">
        <BookingCard />
      </div>
      <div className="home-section recent-columns">
        {(
          [
            ["Recently added", summary.added],
            ["Recently source-checked", summary.verified],
            ["Recently updated", summary.updated],
          ] as const
        )
          .filter(([, entries]) => entries.length > 0)
          .map(([title, entries]) => (
            <section key={title}>
              <div className="section-heading">
                <h2 className="title-3">{title}</h2>
              </div>
              <ul className="catalogue-recent panel">
                {entries.map(({ slug, name, category, date }) => (
                  <li key={slug}>
                    <Link className="inline-link" href={"/brands/" + slug}>
                      {name}
                    </Link>
                    <span>{category}</span>
                    <time dateTime={date}>{displayDate(date)}</time>
                  </li>
                ))}
              </ul>
            </section>
          ))}
      </div>
    </>
  );
}
