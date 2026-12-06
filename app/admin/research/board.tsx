import Link from "next/link";
import type { requireAdmin } from "@/lib/admin";
import { categories, displayDate } from "@/lib/catalog";
import { ADMIN_PAGE_SIZE } from "@/lib/pagination";

export const path = "/admin/research";
const publicationTarget = 4_000;
export type SearchParams = Record<string, string | string[] | undefined>;

type Source = {
  source_host: string;
  leads: number;
  unmatched: number;
  unchecked: number;
  with_evidence: number;
};

export type BoardSummary = {
  lead_count: number;
  unmatched_count: number;
  unchecked_count: number;
  sources: Source[];
  coverage: { category: string; published: number; drafts: number; checked: number }[];
  draft_counts: Record<string, number>;
};

const leadStatuses = {
  unmatched: "No recorded match",
  unchecked: "No verification recorded",
  ambiguous: "Possible duplicate",
  official_evidence: "Official evidence found",
  all: "All leads",
};

type Lead = {
  key: string;
  name: string | null;
  category: string | null;
  source: string;
  source_host: string | null;
  url: string | null;
  verification: "unverified" | "ambiguous" | "official_evidence";
  brand_slug: string | null;
  possible_matches: string[];
  checked_at: string | null;
  reason: string | null;
};

const number = new Intl.NumberFormat("en-IN");

export function BoardOverview({ summary, verified }: { summary: BoardSummary; verified: number | null }) {
  const published = summary.coverage.reduce((total, row) => total + row.published, 0);
  const drafts = summary.coverage.reduce((total, row) => total + row.drafts, 0);
  return (
    <section className="panel stack" aria-labelledby="research-progress">
      <h2 id="research-progress">Progress toward {number.format(publicationTarget)} verified published brands</h2>
      {verified !== null && (
        <progress
          className="research-progress"
          aria-labelledby="research-progress"
          value={Math.min(verified, publicationTarget)}
          max={publicationTarget}
        />
      )}
      <p className="page-intro">
        {verified === null ? (
          <>Verified count temporarily unavailable · {number.format(published)} published in total</>
        ) : (
          <><strong>{number.format(verified)} verified and published</strong> · {number.format(Math.max(0, publicationTarget - verified))} to go · {number.format(published)} published in total</>
        )}
      </p>
      <div className="row">
        <Link className="inline-link" href={path}>{number.format(drafts)} drafts</Link>
        <Link className="inline-link" href={{ pathname: path, query: { view: "leads", review: "all" } }}>
          {number.format(summary.lead_count)} lead records
        </Link>
        <Link className="inline-link" href={{ pathname: path, query: { view: "leads", review: "unmatched" } }}>
          {number.format(summary.unmatched_count)} without a match
        </Link>
        <Link className="inline-link" href={{ pathname: path, query: { view: "leads", review: "unchecked" } }}>
          {number.format(summary.unchecked_count)} without a check
        </Link>
      </div>
      <details>
        <summary>Coverage by category</summary>
        <div className="tab-wrap top-space">
          <table className="data-table">
            <thead><tr><th>Category</th><th>Published</th><th>Source checked</th><th>Drafts</th></tr></thead>
            <tbody>
              {summary.coverage.map((item) => (
                <tr key={item.category}>
                  <td><Link className="inline-link" href={{ pathname: path, query: { view: "leads", category: item.category } }}>{item.category}</Link></td>
                  <td>{number.format(item.published)}</td><td>{number.format(item.checked)}</td><td>{number.format(item.drafts)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
      <details>
        <summary>Sources with the most unmatched leads</summary>
        {summary.sources.length ? (
          <div className="tab-wrap top-space">
            <table className="data-table">
              <thead><tr><th>Source</th><th>Lead records</th><th>Unmatched</th><th>Unchecked</th><th>Official evidence</th></tr></thead>
              <tbody>
                {summary.sources.map((source) => (
                  <tr key={source.source_host}>
                    <td><Link className="inline-link" href={{ pathname: path, query: { view: "leads", review: "all", source: source.source_host } }}>{source.source_host}</Link></td>
                    <td>{number.format(source.leads)}</td><td>{number.format(source.unmatched)}</td>
                    <td>{number.format(source.unchecked)}</td><td>{number.format(source.with_evidence)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <p>No lead sources recorded yet.</p>}
      </details>
    </section>
  );
}

function sourceLink(value: string | null) {
  if (!value) return undefined;
  try {
    const url = new URL(value);
    if (url.protocol === "https:" && !url.username && !url.password) return url.href;
  } catch {
    return undefined;
  }
}

export async function LeadQueue({ db, params }: {
  db: Awaited<ReturnType<typeof requireAdmin>>;
  params: SearchParams;
}) {
  const review = typeof params.review === "string" && Object.hasOwn(leadStatuses, params.review)
    ? params.review as keyof typeof leadStatuses : "unmatched";
  const q = typeof params.q === "string" ? params.q.trim().slice(0, 100) : "";
  const category = categories.find((item) => item === params.category) ?? "";
  const source = typeof params.source === "string" && /^[a-z0-9.-]{1,253}$/i.test(params.source)
    ? params.source.toLowerCase().replace(/^www\./, "") : "";
  const after = typeof params.after === "string" && /^[a-f0-9]{64}$/.test(params.after) ? params.after : "";
  const { data, error } = await db.rpc("research_board_lead_queue", {
    lead_status: review, search_term: q, category_filter: category,
    source_filter: source, after_key: after, batch_size: ADMIN_PAGE_SIZE + 1,
  });
  const leads = ((data ?? []) as Lead[]).slice(0, ADMIN_PAGE_SIZE);
  const next = data?.length > ADMIN_PAGE_SIZE ? leads.at(-1)?.key : undefined;
  const query = { view: "leads", review, q, category, source };

  return (
    <section className="stack" aria-labelledby="discovery-leads">
      <h2 id="discovery-leads">Discovery leads</h2>
      <p className="page-intro">Find a brand, follow its source, and compare possible matches before adding a profile. A brand may have several lead records.</p>
      <form action={path} className="panel research-lead-form">
        <input type="hidden" name="view" value="leads" />
        <div className="field">
          <label htmlFor="lead-name">Brand name</label>
          <input id="lead-name" key={q} type="search" name="q" maxLength={100} defaultValue={q} />
        </div>
        <div className="field">
          <label htmlFor="lead-status">Lead status</label>
          <select id="lead-status" key={review} name="review" defaultValue={review}>
            {Object.entries(leadStatuses).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </div>
        <div className="field">
          <label htmlFor="lead-category">Category</label>
          <select id="lead-category" key={category} name="category" defaultValue={category}>
            <option value="">All categories</option>
            {categories.map((item) => <option key={item}>{item}</option>)}
          </select>
        </div>
        <div className="field">
          <label htmlFor="lead-source">Source domain</label>
          <input id="lead-source" key={source} name="source" maxLength={253} defaultValue={source} />
        </div>
        <button className="btn secondary">Filter leads</button>
      </form>
      {error ? <p role="status">Unable to load discovery leads.</p> : leads.length ? (
        <div className="panel tab-wrap">
          <table className="data-table">
            <thead><tr><th>Brand</th><th>Discovery and website</th><th>Verification</th><th>Catalogue match</th></tr></thead>
            <tbody>
              {leads.map((lead) => {
                const discovery = sourceLink(lead.source);
                const website = sourceLink(lead.url);
                const lookup = lead.name && lead.verification === "unverified"
                  ? "https://www.google.com/search?" + new URLSearchParams({ q: `"${lead.name}" India franchise` })
                  : undefined;
                return (
                  <tr key={lead.key}>
                    <td><strong>{lead.name ?? "Unnamed lead"}</strong>{lead.category && <div>{lead.category}</div>}</td>
                    <td>
                      {discovery && <a className="inline-link" href={discovery} target="_blank" rel="noreferrer">{lead.source_host ?? "Discovery source"}</a>}
                      {website && website !== discovery && <div><a className="inline-link" href={website} target="_blank" rel="noreferrer">Website to check</a></div>}
                      {!discovery && !website && "Source unavailable"}
                      {lookup && <div><a className="inline-link" href={lookup} target="_blank" rel="noreferrer">Find the official programme</a></div>}
                    </td>
                    <td>
                      <strong>{lead.verification === "unverified" ? "First-party evidence needed" : leadStatuses[lead.verification]}</strong>
                      {lead.checked_at && <div>Checked {displayDate(lead.checked_at.slice(0, 10))}</div>}
                      {lead.reason && <div>{lead.reason}</div>}
                    </td>
                    <td>
                      {lead.brand_slug ? (
                        <Link className="inline-link" href={"/admin/edit/" + lead.brand_slug} prefetch={false}>Open matched profile</Link>
                      ) : lead.possible_matches.length ? lead.possible_matches.map((slug) => (
                        <div key={slug}><Link className="inline-link" href={"/admin/edit/" + slug} prefetch={false}>{slug}</Link></div>
                      )) : "No recorded match"}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : <p>{after ? "No more leads match these filters." : "No leads match these filters."}</p>}
      {!error && (after || next) && (
        <nav className="row" aria-label="Lead queue pagination">
          {after && <Link href={{ pathname: path, query }}>First page</Link>}
          {next && <Link rel="next" href={{ pathname: path, query: { ...query, after: next } }}>Next page</Link>}
        </nav>
      )}
    </section>
  );
}
