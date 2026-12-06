import Link from "next/link";
import { requireAdmin } from "@/lib/admin";
import type { Profile } from "@/lib/catalog";
import { ADMIN_PAGE_SIZE } from "@/lib/pagination";
import { BoardOverview, LeadQueue, path, type BoardSummary, type SearchParams } from "./board";

const tiers = {
  ready_for_admin_review: "Ready for evidence review",
  editor_checked: "Checked by an editor",
  check_model: "Check franchise model",
  check_programme_evidence: "Check programme evidence",
  resolve_conflict: "Resolve identity or evidence conflict",
  editor_hold: "On hold",
  rejected_by_editor: "Rejected by an editor",
};
type Tier = keyof typeof tiers;
type Draft = {
  slug: string;
  profile: Pick<Profile, "name" | "category">;
  source_count: number;
  model_count: number;
};

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const db = await requireAdmin();
  const params = await searchParams;
  const leads = params.view === "leads";
  const [{ data }, verified] = await Promise.all([
    db.rpc("research_board_summary"),
    db.from("brands").select("slug", { count: "exact", head: true })
      .eq("status", "published").or("reviewed.eq.true,confirmation.not.is.null"),
  ]);
  const summary = data as BoardSummary | null;

  return (
    <div className="stack">
      <Link className="text-link" href="/admin">Back to dashboard</Link>
      <h1>Research board</h1>
      {summary ? <BoardOverview summary={summary} verified={verified.count} /> : <p role="status">Research totals are temporarily unavailable.</p>}
      <nav className="row" aria-label="Research board views">
        <Link className={leads ? "btn secondary" : "btn"} aria-current={leads ? undefined : "page"} href={path}>Draft review</Link>
        <Link className={leads ? "btn" : "btn secondary"} aria-current={leads ? "page" : undefined} href={{ pathname: path, query: { view: "leads" } }}>Discovery leads</Link>
        <Link className="btn secondary" href="/admin/new">Create draft</Link>
      </nav>
      {leads ? <LeadQueue db={db} params={params} /> : (
        <DraftQueue db={db} params={params} counts={summary?.draft_counts} />
      )}
    </div>
  );
}

async function DraftQueue({ db, params, counts }: {
  db: Awaited<ReturnType<typeof requireAdmin>>;
  params: SearchParams;
  counts?: BoardSummary["draft_counts"];
}) {
  const tier =
    typeof params.tier === "string" && Object.hasOwn(tiers, params.tier)
      ? (params.tier as Tier)
      : "ready_for_admin_review";
  const after =
    typeof params.after === "string" && /^[a-z0-9-]{1,100}$/.test(params.after)
      ? params.after
      : "";
  const { data, error } = await db.rpc("collector_review_queue", {
    tier,
    after_slug: after,
    batch_size: ADMIN_PAGE_SIZE + 1,
  });
  if (error) throw Error("Unable to load the research review queue.");
  const rows = data as Draft[];
  const drafts = rows.slice(0, ADMIN_PAGE_SIZE);
  const next = rows.length > ADMIN_PAGE_SIZE ? drafts.at(-1)?.slug : undefined;

  return (
    <section className="stack" aria-labelledby="draft-review">
      <h2 id="draft-review">Draft review</h2>
      <p className="page-intro">
        Open a draft to check its programme evidence and franchise model before
        publishing.
      </p>
      <form action={path} className="row">
        <label htmlFor="research-tier">Review status</label>
        <select key={tier} id="research-tier" name="tier" defaultValue={tier}>
          {Object.entries(tiers).map(([value, label]) => (
            <option key={value} value={value}>
              {label}{counts && ` (${(counts[value] ?? 0).toLocaleString("en-IN")})`}
            </option>
          ))}
        </select>
        <button className="btn secondary">Apply</button>
      </form>
      {drafts.length ? (
        <div className="panel tab-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Brand</th>
                <th>Category</th>
                <th>Sources</th>
                <th>Models</th>
              </tr>
            </thead>
            <tbody>
              {drafts.map((draft) => (
                <tr key={draft.slug}>
                  <td>
                    <Link
                      className="inline-link"
                      href={"/admin/edit/" + draft.slug}
                      prefetch={false}
                    >
                      {draft.profile.name}
                    </Link>
                  </td>
                  <td>{draft.profile.category}</td>
                  <td>{draft.source_count}</td>
                  <td>{draft.model_count}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p>
          {after
            ? "No more drafts in this queue."
            : "No drafts have this review status."}
        </p>
      )}
      {(after || next) && (
        <nav className="row" aria-label="Research queue pagination">
          {after && (
            <Link href={{ pathname: path, query: { tier } }}>First page</Link>
          )}
          {next && (
            <Link rel="next" href={{ pathname: path, query: { tier, after: next } }}>
              Next page
            </Link>
          )}
        </nav>
      )}
    </section>
  );
}
