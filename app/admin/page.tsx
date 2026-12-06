import Link from "next/link";
import bundledCovers from "@/data/covers.json";
import { requireAdmin } from "@/lib/admin";
import { Pagination } from "@/components/pagination";
import { ADMIN_PAGE_SIZE, lastPage, requestedPage } from "@/lib/pagination";
import { logout } from "@/app/actions";
import { displayDate } from "@/lib/catalog";
import { CopyLink } from "@/components/forms";
import { escapeLike } from "@/lib/search";
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{
    page?: string;
    status?: string;
    sourceCheck?: string;
    q?: string;
  }>;
}) {
  const db = await requireAdmin(),
    params = await searchParams;
  const status =
    params.status === "draft" || params.status === "published"
      ? params.status
      : undefined;
  const sourceCheck =
    status === "published" && params.sourceCheck === "pending"
      ? "pending"
      : undefined;
  const q = typeof params.q === "string" ? params.q.trim().slice(0, 120) : "";
  const pattern = "%" + escapeLike(q) + "%";
  const searchCount = () => {
    let query = db
      .from("brands")
      .select("slug", { head: true, count: "exact" })
      .ilike("profile->>name", pattern);
    if (status) query = query.eq("status", status);
    if (sourceCheck) query = query.eq("reviewed", false);
    return query;
  };
  const [pub, draft, pending, unchecked, quality, matching] = await Promise.all(
    [
      db
        .from("brands")
        .select("slug", { head: true, count: "exact" })
        .eq("status", "published"),
      db
        .from("brands")
        .select("slug", { head: true, count: "exact" })
        .eq("status", "draft"),
      db
        .from("brand_reviews")
        .select("id", { head: true, count: "exact" })
        .eq("status", "pending"),
      db
        .from("brands")
        .select("slug", { head: true, count: "exact" })
        .eq("status", "published")
        .eq("reviewed", false),
      db.rpc("editorial_quality", {
        p_bundled_images: Object.keys(bundledCovers),
      }),
      q ? searchCount() : null,
    ],
  );
  const coverage = quality.data as Record<
    string,
    | number
    | Record<string, number>
    | { subject: string; action: string; happened: string }[]
  > | null;
  if (
    pub.error ||
    draft.error ||
    pending.error ||
    unchecked.error ||
    matching?.error
  )
    throw Error("Unable to read editorial counts.");
  const published = pub.count ?? 0,
    drafts = draft.count ?? 0,
    count = pending.count ?? 0,
    awaitingSourceCheck = unchecked.count ?? 0;
  const total = matching
    ? (matching.count ?? 0)
    : sourceCheck
      ? awaitingSourceCheck
      : status === "draft"
        ? drafts
        : status === "published"
          ? published
          : published + drafts;
  const page = Math.min(
    requestedPage(params.page),
    lastPage(total, ADMIN_PAGE_SIZE),
  );
  let query = db
    .from("brands")
    .select("slug,status,name:profile->>name,category:profile->>category")
    .order("slug");
  if (status) query = query.eq("status", status);
  if (sourceCheck) query = query.eq("reviewed", false);
  if (q) query = query.ilike("profile->>name", pattern);
  const { data: brands, error } = await query.range(
    (page - 1) * ADMIN_PAGE_SIZE,
    page * ADMIN_PAGE_SIZE - 1,
  );
  if (error) throw Error(error.message);
  return (
    <>
      <div className="row" style={{ justifyContent: "space-between" }}>
        <h1>Editorial dashboard</h1>
        <form action={logout}>
          <button className="btn secondary">Sign out</button>
        </form>
      </div>
      <p className="page-intro">
        {published + drafts} total brand records ·{" "}
        <Link href="/admin?status=published" className="inline-link">
          {published} published
        </Link>{" "}
        ·{" "}
        <Link
          href="/admin?status=published&sourceCheck=pending"
          className="inline-link"
          aria-current={sourceCheck ? "page" : undefined}
        >
          {awaitingSourceCheck} published awaiting source check
        </Link>{" "}
        ·{" "}
        <Link href="/admin?status=draft" className="inline-link">
          {drafts} drafts
        </Link>{" "}
        · {count} pending reviews
      </p>
      {status && (
        <Link href="/admin" className="text-link">
          Show all profiles
        </Link>
      )}
      <div className="row admin-links">
        <Link className="btn" href="/admin/research">
          Research board
        </Link>
        <Link className="btn secondary" href="/admin/new">
          Create draft
        </Link>
        <Link className="btn secondary" href="/admin/import">
          Import CSV
        </Link>
        <Link className="btn secondary" href="/admin/reviews">
          Brand reviews
        </Link>
      </div>
      <div className="group-links top-space">
        <Link className="btn secondary" href="/admin/inbox">
          Waitlist and contact inbox
        </Link>
        <Link className="btn secondary" href="/admin/analytics">
          Search and profile analytics
        </Link>
        <Link className="btn secondary" href="/admin/owners">
          Brand owner requests
        </Link>
      </div>
      {coverage && (
        <section className="top-space">
          <h2>Published coverage and queue health</h2>
          <dl className="coverage-grid">
            {Object.entries({
              missingInvestment: "Without setup investment",
              missingCities: "Without operating cities",
              missingTerritories: "Without open or closed territories",
              missingImages: "Without sourced images",
              duplicateLeads: "Possible duplicate leads",
              claimRequests: "Pending owner claims",
              ownerUpdates: "Pending owner updates",
              waitlist: "Waitlist registrations",
              contact: "Contact enquiries",
            }).map(([key, label]) => (
              <div className="panel" key={key}>
                <dt>{label}</dt>
                <dd>{String(coverage[key])}</dd>
              </div>
            ))}
          </dl>
          <p className="subtle top-space">
            Collector jobs ·{" "}
            {Object.entries(coverage.collectorJobs as Record<string, number>)
              .map(([status, total]) => total + " " + status)
              .join(" · ") || "No jobs recorded"}
          </p>
        </section>
      )}
      {Array.isArray(coverage?.recentActions) &&
        coverage.recentActions.length > 0 && (
          <details className="panel top-space">
            <summary>Recent editorial activity</summary>
            <ul>
              {coverage.recentActions.map(
                ({ subject, action, happened }, index) => (
                  <li key={subject + action + index}>
                    <time dateTime={happened}>{displayDate(happened)}</time> ·{" "}
                    {subject} · {action}
                  </li>
                ),
              )}
            </ul>
          </details>
        )}
      <form action="/admin" className="row top-space">
        {status && <input type="hidden" name="status" value={status} />}
        {sourceCheck && (
          <input type="hidden" name="sourceCheck" value={sourceCheck} />
        )}
        <label className="field">
          Find a brand
          <input name="q" defaultValue={q} maxLength={120} />
        </label>
        <button className="btn secondary">Search</button>
      </form>
      <div className="panel tab-wrap top-space">
        <table className="data-table">
          <thead>
            <tr>
              <th>Brand</th>
              <th>Category</th>
              <th>Status</th>
              <th>Profile</th>
            </tr>
          </thead>
          <tbody>
            {brands.map((b) => (
              <tr key={b.slug}>
                <td>
                  <Link className="inline-link" href={"/admin/edit/" + b.slug}>
                    {b.name}
                  </Link>
                </td>
                <td>{b.category}</td>
                <td>{b.status}</td>
                <td>
                  {b.status === "published" ? (
                    sourceCheck ? (
                      <Link href={"/admin/edit/" + b.slug}>Check sources</Link>
                    ) : (
                      <CopyLink slug={b.slug} />
                    )
                  ) : (
                    <Link href={"/admin/edit/" + b.slug}>Review draft</Link>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!brands.length && (
          <p className="top-space">
            {q
              ? "No profiles match this search."
              : sourceCheck
                ? "No published profiles are awaiting a source check."
                : "Create a draft or import your first batch of profiles."}
          </p>
        )}
      </div>
      <Pagination
        page={page}
        total={total}
        size={ADMIN_PAGE_SIZE}
        path="/admin"
        filters={{ status, sourceCheck, q }}
      />
    </>
  );
}
