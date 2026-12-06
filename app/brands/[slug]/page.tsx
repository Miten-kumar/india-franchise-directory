import { BrandLogo } from "@/components/brand-logo";
import { TrackEvent, TrackedOfficialLink } from "@/components/track-event";
import { BookingCard } from "@/components/booking-card";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ArrowUpRight, ChevronRight, Globe, MapPin } from "lucide-react";
import { PreviewProfile } from "@/components/brand-preview";
import { getBrandOutlets, getPublicProfile } from "@/lib/db";
import {
  NOT_DOCUMENTED,
  categories,
  documentsTerms,
  displayDate,
  investment,
  money,
  sentenceList,
  slugify,
  siteUrl,
  undocumented,
} from "@/lib/catalog";
import { locationPath } from "@/lib/geo";
import { CompareButton } from "@/components/compare";
import { brandCover, coverImageUrl, placeholderCover } from "@/lib/covers";
import { CoverImage } from "@/components/cover-image";
import { StructuredData } from "@/components/structured-data";
import { SourceLabel } from "@/components/brand";
type Props = { params: Promise<{ slug: string }> };

async function BranchAddresses({ slug }: { slug: string }) {
  const outlets = await getBrandOutlets(slug);
  if (!outlets) return null;
  return (
    <details>
      <summary>Documented branch addresses ({outlets.count})</summary>
      <ul className="sources top-space">
        {outlets.rows.map((outlet) => (
          <li key={outlet.outlet_key}>
            <strong>{outlet.name}</strong>
            <p>{outlet.address}</p>
            <small>
              {outlet.city}, {outlet.state} · Checked{" "}
              {displayDate(outlet.checked_on)}
              {outlet.ownership === "franchise" && " · Franchise-owned"}
              {outlet.ownership === "company" && " · Company-owned"}
            </small>
            <a href={outlet.source} target="_blank" rel="noreferrer">
              Official outlet listing
            </a>
          </li>
        ))}
      </ul>
      {outlets.rows.length < outlets.count && (
        <p>
          Showing {outlets.rows.length} of {outlets.count} documented branches.
        </p>
      )}
    </details>
  );
}

async function resolve(p: Props) {
  const { slug } = await p.params;
  const b = await getPublicProfile(slug);
  if (!b) notFound();
  return b;
}
export async function generateMetadata(p: Props) {
  const b = await resolve(p);
  if ("kind" in b) {
    const title = b.name + " | Brand research preview";
    const description =
      "Research status and listed website for " +
      b.name +
      " in the " +
      b.category +
      " directory. Indian franchise details are under review.";
    return {
      title,
      description,
      alternates: { canonical: "/brands/" + b.slug },
      openGraph: { title, description },
      robots: { index: false, follow: true },
    };
  }
  const photo = coverImageUrl(b);
  return {
    title: b.name + " franchise profile",
    description: b.description,
    alternates: { canonical: "/brands/" + b.slug },
    openGraph: {
      ...(photo && { images: [{ url: photo.src, alt: photo.alt }] }),
      title: b.name + " franchise profile",
      description: b.description,
    },
  };
}
export default async function Profile(p: Props) {
  const b = await resolve(p);
  if ("kind" in b) return <PreviewProfile brand={b} />;
  const gaps = undocumented(b);
  const ref = (url: string) => {
    const n = b.sources.findIndex((s) => s.url === url) + 1;
    return (
      <a
        href={"#source-" + n}
        className="inline-link"
        aria-label={"Source " + n}
      >
        [{n}]
      </a>
    );
  };
  return (
    <div className="container page">
      <StructuredData value={{
        "@context": "https://schema.org",
        "@type": "WebPage",
        name: b.name + " franchise profile",
        url: siteUrl + "/brands/" + b.slug,
        description: b.description,
        dateModified: b.updated,
        about: { "@type": "Brand", name: b.name, url: b.website, ...(b.aliases?.length && { alternateName: b.aliases.map((alias) => alias.name) }) },
        breadcrumb: { "@type": "BreadcrumbList", itemListElement: [
          { "@type": "ListItem", position: 1, name: "Directory", item: siteUrl + "/directory" },
          { "@type": "ListItem", position: 2, name: b.category, item: siteUrl + "/categories/" + slugify(b.category) },
          { "@type": "ListItem", position: 3, name: b.name, item: siteUrl + "/brands/" + b.slug },
        ] },
      }} />
      <TrackEvent event={{ kind: "profile_view", brand: b.slug }} />
      <div className="crumb">
        <Link href="/directory">Directory</Link>
        <ChevronRight size={14} />
        <Link href={"/categories/" + slugify(b.category)}>{b.category}</Link>
      </div>
      <div className="profile-header">
        <div className="detail-intro">
          <div className="row">
            <span className={"tag cat-" + categories.indexOf(b.category)}>
              {b.subcategory || b.category}
            </span>
            <SourceLabel b={b} />
          </div>
          <h1 className="profile-title">
            {b.logo && <BrandLogo src={b.logo.src} size={64} alt={b.logo.alt} />}
            {b.name}
          </h1>
          {b.logo && <a className="inline-link" href={b.logo.source} target="_blank" rel="noreferrer">Logo source</a>}
          <p className="page-intro">{b.description}</p>
          <p className="subtle">Profile updated {displayDate(b.updated)}</p>
          <div className="row">
            <TrackedOfficialLink href={b.application || b.website} brand={b.slug} application={Boolean(b.application)}>
              <Globe size={16} /> {b.application ? "Official franchise application" : "Official website"} <ArrowUpRight size={16} />
            </TrackedOfficialLink>
            <CompareButton slug={b.slug} />
          </div>
        </div>
        <div className={"profile-cover cat-" + categories.indexOf(b.category)}>
          <CoverImage
            cover={brandCover(b)}
            fallback={placeholderCover(b)}
            sizes="(max-width:700px) 95vw, 40vw"
            showCredit
          />
        </div>
      </div>
      <div className="detail-body">
        <div className="stack">
          <section className="panel stack">
            <h2>Franchise models</h2>
            {b.models.map((m, i) => (
              <div className="model stack" key={i}>
                <h3>
                  {m.name} {ref(m.source)}
                </h3>
                {!documentsTerms(m) ? (
                  <p className="gap-note">
                    The source for this format records no investment, fee,
                    royalty, property or staffing figures.
                  </p>
                ) : (
                  <dl>
                    {[
                      ["Total setup investment", investment(m)],
                      [
                        "Franchise fee",
                        m.fee == null ? NOT_DOCUMENTED : money(m.fee),
                      ],
                      ["Royalty", m.royalty],
                      ["Property size", m.area],
                      ["Staffing", m.staff],
                      ...(m.setupInteriors == null ? [] : [["Setup and interiors", money(m.setupInteriors)]]),
                      ...(m.equipment == null ? [] : [["Equipment", money(m.equipment)]]),
                      ...(m.inventory == null ? [] : [["Opening inventory", money(m.inventory)]]),
                      ...(m.workingCapital == null ? [] : [["Working capital", money(m.workingCapital)]]),
                      ...(m.securityDeposit == null ? [] : [["Security deposit", money(m.securityDeposit)]]),
                      ...(m.marketingFees ? [["Marketing fees", m.marketingFees]] : []),
                      ...(m.recurringCharges ? [["Other recurring charges", m.recurringCharges]] : []),
                    ].map(([k, v]) => (
                      <div key={k}>
                        <dt>{k}</dt>
                        <dd>{v || NOT_DOCUMENTED}</dd>
                      </div>
                    ))}
                  </dl>
                )}
              </div>
            ))}
          </section>
          {b.trainingSupport && <section className="panel stack">
            <h2>Training and support</h2><p>{b.trainingSupport} {b.trainingSource && ref(b.trainingSource)}</p>
          </section>}
          <section className="panel stack">
            <h2>New franchise territories</h2>
            {b.territories.length ? (
              <details open={b.territories.length <= 8}>
                <summary>
                  {b.territories.length} documented{" "}
                  {b.territories.length === 1 ? "territory" : "territories"}
                </summary>
                <div className="tab-wrap">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>State / UT</th>
                        <th>City or territory</th>
                        <th>Availability</th>
                      </tr>
                    </thead>
                    <tbody>
                      {b.territories.map((t, i) => (
                        <tr key={i}>
                          <td>{t.state}</td>
                          <td>{t.city || "State-wide territory"}</td>
                          <td>
                            {t.status} {ref(t.source)}
                            {b.sources.find((source) => source.url === t.source)?.checked &&
                              <small>Checked {displayDate(b.sources.find((source) => source.url === t.source)!.checked)}</small>}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </details>
            ) : (
              <p>
                Unknown. The sources checked do not identify open or closed
                territories.
              </p>
            )}
          </section>
          <section className="panel stack">
            <h2>Existing outlets</h2>
            <p>
              {b.outletSummary ||
                "The sources checked do not state how many outlets this brand operates."}
            </p>
            {b.locations.length === 0 && (
              <p className="gap-note">
                No individual outlet cities are documented for this brand yet.
              </p>
            )}
            {b.locations.length > 0 && (
              <details>
                <summary>Documented cities ({b.locations.length})</summary>
                <div className="stack top-space">
                  {b.locations.map((l, i) => (
                    <div className="row" key={i}>
                      <MapPin size={14} />
                      <Link
                        className="inline-link"
                        href={locationPath(l.state, l.city)}
                      >
                        {l.city}, {l.state}
                      </Link>
                      {ref(l.source)}
                    </div>
                  ))}
                </div>
              </details>
            )}
            <Suspense fallback={null}>
              <BranchAddresses slug={b.slug} />
            </Suspense>
          </section>
          {gaps.length > 0 && (
            <section className="panel stack" id="gaps">
              <h2>Not documented yet</h2>
              <p>
                The sources checked for this profile do not record{" "}
                {sentenceList(gaps)}. Anything marked “{NOT_DOCUMENTED}” was not
                found in the sources listed below — it does not mean the brand
                declined to disclose it, or that the figure is zero.
              </p>
              <Link
                className="text-link"
                href={"/brands/" + b.slug + "/review"}
              >
                Know these details? Send them to us
                <ChevronRight size={15} />
              </Link>
            </section>
          )}
          <section className="panel">
            <h2>Similar franchise opportunities</h2>
            <p>Find published profiles in {b.category}.</p>
            <Link className="inline-link" href={"/directory?" + new URLSearchParams({ category: b.category, published: "1", ...(b.subcategory && { q: b.subcategory }) })}>Browse related brands</Link>
          </section>
          <section className="panel" id="sources">
            <h2>Sources and check dates</h2>
            <ol className="sources">
              {b.sources.map((s, i) => (
                <li key={i} id={"source-" + (i + 1)}>
                  <a href={s.url} target="_blank" rel="noreferrer">
                    {s.label}
                  </a>
                  <small>
                    {new URL(s.url).hostname} · Checked {displayDate(s.checked)}
                  </small>
                </li>
              ))}
            </ol>
          </section>
        </div>
        <aside className="stack">
          <BookingCard compact />
          <section className="panel stack">
            <h2>Profile details</h2>
            <dl className="data-list" style={{ gridTemplateColumns: "1fr" }}>
              {[
                ["Primary category", b.category],
                ["Origin", b.origin || NOT_DOCUMENTED],
                ["Last updated", displayDate(b.updated)],
              ].map(([k, v]) => (
                <div key={k}>
                  <dt>{k}</dt>
                  <dd>{v}</dd>
                </div>
              ))}
            </dl>
            {b.confirmation && (
              <div>
                <strong>
                  Brand verified · {displayDate(b.confirmation.date)}
                </strong>
                <p>{b.confirmation.scope}</p>
              </div>
            )}
          </section>
          <section className="panel stack">
            <h2>Represent {b.name}?</h2>
            <p>
              Confirm these details, suggest a correction, or request removal.
            </p>
            <Link
              className="btn secondary"
              href={"/brands/" + b.slug + "/review"}
            >
              Review this profile
            </Link>
          </section>
        </aside>
      </div>
    </div>
  );
}
