import { BookingCard } from "@/components/booking-card";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowUpRight, ChevronRight, Globe, MapPin } from "lucide-react";
import { PreviewProfile } from "@/components/brand-preview";
import { getPublicProfile } from "@/lib/db";
import {
  categories,
  displayDate,
  investment,
  money,
  slugify,
} from "@/lib/catalog";
import { locationPath } from "@/lib/geo";
import { CompareButton } from "@/components/compare";
import { brandCover, defaultCover } from "@/lib/covers";
import { CoverImage } from "@/components/cover-image";
import { SourceLabel } from "@/components/brand";
type Props = { params: Promise<{ slug: string }> };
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
      openGraph: { title, description, images: [defaultCover(b).src] },
    };
  }
  return {
    title: b.name + " franchise profile",
    description: b.description,
    alternates: { canonical: "/brands/" + b.slug },
    openGraph: {
      images: [{ url: brandCover(b).src, alt: brandCover(b).alt }],
      title: b.name + " franchise profile",
      description: b.description,
    },
  };
}
export default async function Profile(p: Props) {
  const b = await resolve(p);
  if ("kind" in b) return <PreviewProfile brand={b} />;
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
          <h1>{b.name}</h1>
          <p className="page-intro">{b.description}</p>
          <div className="row">
            <a
              className="btn"
              href={b.website}
              target="_blank"
              rel="noreferrer"
            >
              <Globe size={16} /> Official website <ArrowUpRight size={16} />
            </a>
            <CompareButton slug={b.slug} />
          </div>
        </div>
        <div className="profile-cover">
          <CoverImage
            cover={brandCover(b)}
            fallback={defaultCover(b)}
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
                <dl>
                  {[
                    ["Total setup investment", investment(m)],
                    [
                      "Franchise fee",
                      m.fee == null ? "Undisclosed" : money(m.fee),
                    ],
                    ["Royalty", m.royalty],
                    ["Property size", m.area],
                    ["Staffing", m.staff],
                  ].map(([k, v]) => (
                    <div key={k}>
                      <dt>{k}</dt>
                      <dd>{v || "Undisclosed"}</dd>
                    </div>
                  ))}
                </dl>
              </div>
            ))}
          </section>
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
            <p>{b.outletSummary || "Outlet count unconfirmed."}</p>
            {b.locations.length > 0 && (
              <details>
                <summary>Documented locations ({b.locations.length})</summary>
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
                ["Origin", b.origin || "Unconfirmed"],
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
