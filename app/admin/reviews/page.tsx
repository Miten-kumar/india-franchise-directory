import Link from "next/link";
import { requireAdmin } from "@/lib/admin";
import { ModerateForm } from "@/components/forms";
import { displayDate, type Review } from "@/lib/catalog";
export default async function Page() {
  const db = await requireAdmin();
  const { data, error } = await db
    .from("brand_reviews")
    .select("*")
    .eq("status", "pending")
    .order("created_at");
  if (error) throw Error("Review queue unavailable");
  return (
    <div className="narrow stack">
      <Link className="text-link" href="/admin">
        Back to dashboard
      </Link>
      <h1>Brand review queue</h1>
      {data.length === 0 && (
        <div className="empty">
          <h2>No pending submissions</h2>
        </div>
      )}
      {(data as Review[]).map((r) => (
        <section className="panel stack" key={r.id}>
          <div className="row">
            <h2>{r.brand_slug}</h2>
            <span className="tag">{r.kind}</span>
          </div>
          <p>{r.message}</p>
          <p className="subtle">
            {r.name} · {r.role} · {r.email} · {displayDate(r.created_at)}
          </p>
          <Link className="inline-link" href={"/admin/edit/" + r.brand_slug}>
            Edit or unpublish this profile
          </Link>
          <ModerateForm review={r} />
        </section>
      ))}
    </div>
  );
}
