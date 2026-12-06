import Link from "next/link";
import { requireAdmin } from "@/lib/admin";
import { ReviewOwnerForm } from "@/components/owner-forms";
import { displayDate } from "@/lib/catalog";

export default async function Page() {
  const db = await requireAdmin();
  const [claims, updates] = await Promise.all([
    db
      .from("brand_owner_claims")
      .select("id,brand_slug,legal_name,evidence,made_at", { count: "exact" })
      .eq("status", "pending")
      .order("made_at")
      .limit(25),
    db
      .from("brand_owner_updates")
      .select(
        "id,brand_slug,field,proposed,evidence_url,made_at,profile_revision,asset_key",
        { count: "exact" },
      )
      .eq("status", "pending")
      .order("made_at")
      .limit(25),
  ]);
  const assets = await Promise.all(
    (updates.data || [])
      .filter(({ asset_key }) => asset_key)
      .map(async ({ id, asset_key }) => {
        const { data } = await db.storage
          .from("brand-owner-logo-review")
          .createSignedUrl(asset_key, 300);
        return [id, data?.signedUrl] as const;
      }),
  );
  const previews = new Map(assets);
  return (
    <>
      <Link className="inline-link" href="/admin">
        Editorial dashboard
      </Link>
      <h1>Brand owner requests</h1>
      <p className="page-intro">
        Verify legal authority independently before approving a claim. Transfer
        approved profile changes through the editorial profile editor.
      </p>
      {(claims.error || updates.error) && (
        <p className="notice error">
          Some requests are unavailable. Check the database migrations and
          server logs.
        </p>
      )}
      <div className="calculator-grid">
        <section className="stack">
          <h2>Ownership claims ({claims.count ?? 0})</h2>
          {claims.data?.map((row) => (
            <article className="panel" key={row.id}>
              <h3>{row.legal_name}</h3>
              <p>
                {row.brand_slug} · {displayDate(row.made_at)}
              </p>
              <p>{row.evidence}</p>
              <ReviewOwnerForm kind="claim" id={row.id} />
            </article>
          ))}
        </section>
        <section className="stack">
          <h2>Profile updates ({updates.count ?? 0})</h2>
          {updates.data?.map((row) => (
            <article className="panel" key={row.id}>
              <h3>
                {row.brand_slug} · {row.field}
              </h3>
              <p>
                {displayDate(row.made_at)} · Profile revision{" "}
                {row.profile_revision}
              </p>
              <p>{row.proposed}</p>
              <div className="row">
                <a
                  className="inline-link"
                  href={row.evidence_url}
                  target="_blank"
                  rel="noreferrer"
                >
                  Review evidence
                </a>
                {previews.get(row.id) && (
                  <a
                    className="inline-link"
                    href={previews.get(row.id)}
                    target="_blank"
                    rel="noreferrer"
                  >
                    Review uploaded logo
                  </a>
                )}
                <Link
                  className="inline-link"
                  href={"/admin/edit/" + row.brand_slug}
                >
                  Open profile editor
                </Link>
              </div>
              <ReviewOwnerForm kind="update" id={row.id} />
            </article>
          ))}
        </section>
      </div>
    </>
  );
}
