import Link from "next/link";
import { requireAdmin } from "@/lib/admin";
import { displayDate } from "@/lib/catalog";

type Daily = { day: string; kind: string; total: number };
type Top = { kind: string; dimension: string; value: string; total: number };
const labels: Record<string, string> = {
  search: "Searches with results",
  zero_results: "Searches with zero results",
  profile_view: "Profile views",
  compare: "Comparison selections",
  application_click: "Official application clicks",
  website_click: "Official website clicks",
  waitlist: "Waitlist registrations",
};
const dimensions: Record<string, string> = {
  keyword: "Search terms",
  category: "Categories",
  state: "States and union territories",
  city: "Cities",
  district: "Districts",
  budget: "Maximum starting budgets",
  investment: "Investment ranges",
  model: "Models",
  availability: "Availability",
  brand: "Brands",
  filter: "Filter combinations",
};
export default async function Analytics({
  searchParams,
}: {
  searchParams: Promise<{ days?: string }>;
}) {
  const db = await requireAdmin();
  const requested = Number((await searchParams).days);
  const days = [7, 30, 90].includes(requested) ? requested : 30;
  const result = await db.rpc("catalogue_analytics", { p_days: days });
  if (result.error) {
    return (
      <>
        <h1>Search and profile analytics</h1>
        <p className="notice">
          Analytics is unavailable. Check the pending database migrations and
          server logs.
        </p>
        <Link href="/admin">Editorial dashboard</Link>
      </>
    );
  }
  const { daily, top } = result.data as { daily: Daily[]; top: Top[] };
  const eventCount = (kind: string) =>
    daily
      .filter((row) => row.kind === kind)
      .reduce((sum, row) => sum + row.total, 0);
  const searchDays = [
    ...new Set(
      daily
        .filter(({ kind }) => kind === "search" || kind === "zero_results")
        .map(({ day }) => day),
    ),
  ];
  const searchTotal = eventCount("search") + eventCount("zero_results");
  const groups = Map.groupBy(
    top,
    ({ kind, dimension }) => kind + "/" + dimension,
  );
  return (
    <>
      <Link href="/admin" className="inline-link">
        Editorial dashboard
      </Link>
      <h1>Search and profile analytics</h1>
      <form className="row top-space">
        <label className="field">
          Date range
          <select name="days" defaultValue={days}>
            {[7, 30, 90].map((value) => (
              <option key={value} value={value}>
                Last {value} days
              </option>
            ))}
          </select>
        </label>
        <button className="btn secondary">Apply</button>
      </form>
      <dl className="coverage-grid top-space">
        {Object.entries(labels).map(([kind, label]) => (
          <div key={kind} className="panel">
            <dt>{label}</dt>
            <dd>{eventCount(kind)}</dd>
          </div>
        ))}
        <div className="panel">
          <dt>Zero-result rate</dt>
          <dd>
            {searchTotal
              ? ((100 * eventCount("zero_results")) / searchTotal).toFixed(1) +
                "%"
              : "—"}
          </dd>
        </div>
      </dl>
      {searchDays.length > 0 && (
        <section className="panel top-space" aria-labelledby="demand-chart">
          <h2 id="demand-chart">Daily searches</h2>
          {searchDays.map((day) => {
            const success =
              daily.find((r) => r.day === day && r.kind === "search")?.total ??
              0;
            const zero =
              daily.find((r) => r.day === day && r.kind === "zero_results")
                ?.total ?? 0;
            return (
              <div className="analytics-day" key={day}>
                <time dateTime={day}>{displayDate(day)}</time>
                <meter
                  aria-label={
                    success + " with results out of " + (success + zero)
                  }
                  value={success}
                  max={success + zero}
                />
                <span>
                  {success} with results · {zero} without
                </span>
              </div>
            );
          })}
        </section>
      )}
      <section className="top-space">
        <h2>Search demand and engagement</h2>
        <p>
          Repeated zero-result searches can point to missing brands or gaps in
          existing profiles. Search terms appear after three matching events.
        </p>
        {groups.size === 0 && (
          <p>No events have been recorded for this period.</p>
        )}
        <div className="calculator-grid">
          {[...groups].map(([key, rows]) => (
            <section className="panel" key={key}>
              <h3>
                {dimensions[rows[0].dimension] || rows[0].dimension} ·{" "}
                {labels[rows[0].kind]}
              </h3>
              <ol>
                {rows.map(({ value, total }) => (
                  <li key={value}>
                    {value} <span className="subtle">({total})</span>
                  </li>
                ))}
              </ol>
            </section>
          ))}
        </div>
      </section>
    </>
  );
}
