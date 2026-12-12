import Link from "next/link";
import { requireAdmin } from "@/lib/admin";
import { displayDate } from "@/lib/catalog";
import { lastPage, requestedPage } from "@/lib/pagination";
import { Pagination } from "@/components/pagination";
import { inboxQuery } from "./query";

type Filters = {
  kind?: string;
  q?: string;
  category?: string;
  field?: string;
  page?: string;
};
type Entry = Record<string, string | number | null>;
const pageSize = 25;
export default async function Inbox({
  searchParams,
}: {
  searchParams: Promise<Filters>;
}) {
  const db = await requireAdmin();
  const { page: rawPage, ...filters } = await searchParams;
  const { kind, waitlist, topics, category, q, field, query, columns } =
    inboxQuery(db, filters);
  const urlFilters = { kind, category, q, field };
  const requested = requestedPage(rawPage);
  let { data, count, error } = await query.range(
    (requested - 1) * pageSize,
    requested * pageSize - 1,
  );
  const page = Math.min(requested, lastPage(count ?? 0, pageSize));
  if (page !== requested)
    ({ data, count, error } = await inboxQuery(db, filters).query.range(
      (page - 1) * pageSize,
      page * pageSize - 1,
    ));
  const title =
    kind === "brand"
      ? "Brand listing submissions"
      : waitlist
        ? "Waitlist registrations"
        : "Contact enquiries";
  const rows = (data || []) as unknown as Entry[];
  const images: Record<string, { logo?: string; cover?: string }> = {};
  if (kind === "brand") {
    const storage = db.storage.from("brand-submission-images");
    await Promise.all(
      rows.map(async (row) => {
        const logoPath = row.logo_path as string | null;
        const coverPath = row.cover_path as string | null;
        const [logo, cover] = await Promise.all([
          logoPath
            ? storage.createSignedUrl(logoPath, 3600).then((r) => r.data?.signedUrl)
            : Promise.resolve(undefined),
          coverPath
            ? storage.createSignedUrl(coverPath, 3600).then((r) => r.data?.signedUrl)
            : Promise.resolve(undefined),
        ]);
        images[String(row.id)] = { logo: logo ?? undefined, cover: cover ?? undefined };
      }),
    );
  }
  const headers: Record<string, string> = {
    created_at: "Received",
    category: kind === "brand" ? "Category" : "Topic",
    name: "Name",
    email: "Email",
    phone: "Phone",
    brand: "Brand",
    website: "Website",
    city: "City",
    origin_city: "Origin city",
    origin_state: "Origin state",
    min_investment: "Min investment (₹)",
    max_investment: "Max investment (₹)",
    franchise_fee: "Fee (₹)",
    area: "Area",
    outlets_count: "Outlets",
    budget: "Budget (₹)",
    reason: "Reason",
    message: "Message",
    logo_path: "Logo",
    cover_path: "Photo",
    status: "Status",
  };
  return (
    <>
      <Link href="/admin" className="inline-link">
        Editorial dashboard
      </Link>
      <h1>{title}</h1>
      <div className="group-links top-space">
        <Link
          className="btn secondary"
          href="/admin/inbox?kind=brand"
          aria-current={kind === "brand" ? "page" : undefined}
        >
          Brand submissions
        </Link>
        <Link
          className="btn secondary"
          href="/admin/inbox?kind=waitlist"
          aria-current={waitlist ? "page" : undefined}
        >
          Waitlist
        </Link>
        <Link
          className="btn secondary"
          href="/admin/inbox?kind=contact"
          aria-current={kind === "contact" ? "page" : undefined}
        >
          Enquiries
        </Link>
      </div>
      <form className="row top-space">
        <input type="hidden" name="kind" value={kind} />
        <label className="field">
          Search
          <input name="q" defaultValue={q} maxLength={120} />
        </label>
        <label className="field">
          Field
          <select name="field" defaultValue={field}>
            <option value="email">Email</option>
            <option value="name">Name</option>
            {kind !== "contact" && <option value="brand">Brand</option>}
          </select>
        </label>
        <label className="field">
          Topic
          <select name="category" defaultValue={category}>
            <option value="">All topics</option>
            {Object.entries(topics).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <button className="btn secondary">Search</button>
        <a
          className="btn secondary"
          href={"/admin/inbox/export?" + new URLSearchParams(urlFilters)}
        >
          Export CSV
        </a>
      </form>
      {error ? (
        <p className="notice error top-space">
          The inbox is unavailable. Check the database migrations and server
          logs.
        </p>
      ) : (
        <>
          <p>
            {count ?? 0}{" "}
            {kind === "brand"
              ? "submissions"
              : waitlist
                ? "registrations"
                : "enquiries"}
          </p>
          {rows.length > 0 && (
            <div className="tab-wrap panel">
              <table className="data-table">
                <thead>
                  <tr>
                    {columns.slice(1).map((column) => (
                      <th key={column} scope="col">
                        {headers[column]}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => (
                    <tr key={row.id}>
                      {columns.slice(1).map((column) => (
                        <td key={column}>
                          {column === "logo_path" || column === "cover_path"
                            ? (() => {
                                const url =
                                  images[String(row.id)]?.[
                                    column === "logo_path" ? "logo" : "cover"
                                  ];
                                return url ? (
                                  <a
                                    className="inline-link"
                                    href={url}
                                    target="_blank"
                                    rel="noreferrer"
                                  >
                                    View
                                  </a>
                                ) : (
                                  "—"
                                );
                              })()
                            : column === "website" && row[column]
                              ? (
                                  <a
                                    className="inline-link"
                                    href={String(row[column])}
                                    target="_blank"
                                    rel="noreferrer"
                                  >
                                    {String(row[column])}
                                  </a>
                                )
                              : row[column] == null
                                ? "—"
                                : column === "created_at"
                                  ? displayDate(String(row[column]))
                                  : column === "category"
                                    ? (topics as Record<string, string>)[
                                        String(row[column])
                                      ]
                                    : row[column]}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <Pagination
            page={page}
            size={pageSize}
            total={count ?? 0}
            path="/admin/inbox"
            filters={urlFilters}
          />
        </>
      )}
    </>
  );
}
