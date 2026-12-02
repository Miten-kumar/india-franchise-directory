import Link from "next/link";
import { requireAdmin } from "@/lib/admin";
import { Pagination } from "@/components/pagination";
import { ADMIN_PAGE_SIZE, lastPage, requestedPage } from "@/lib/pagination";
import { logout } from "@/app/actions";
import { CopyLink } from "@/components/forms";
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ page?: string; status?: string }>;
}) {
  const db = await requireAdmin(),
    params = await searchParams;
  const status =
    params.status === "draft" || params.status === "published"
      ? params.status
      : undefined;
  const [pub, draft, pending] = await Promise.all([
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
  ]);
  if (pub.error || draft.error || pending.error)
    throw Error("Unable to read editorial counts.");
  const published = pub.count ?? 0,
    drafts = draft.count ?? 0,
    count = pending.count ?? 0;
  const total =
    status === "draft"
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
        <Link href="/admin?status=published" className="inline-link">
          {published} published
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
        <Link className="btn" href="/admin/new">
          Create draft
        </Link>
        <Link className="btn secondary" href="/admin/import">
          Import CSV
        </Link>
        <Link className="btn secondary" href="/admin/reviews">
          Brand reviews
        </Link>
      </div>
      <div className="panel tab-wrap">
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
                    <CopyLink slug={b.slug} />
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
            Create a draft or import your first batch of profiles.
          </p>
        )}
      </div>
      <Pagination
        page={page}
        total={total}
        size={ADMIN_PAGE_SIZE}
        path="/admin"
        filters={{ status }}
      />
    </>
  );
}
