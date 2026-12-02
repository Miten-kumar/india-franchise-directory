import { requireAdmin } from "@/lib/admin";
import { getBrand } from "@/lib/db";
import { Editor } from "@/components/editor";
import { notFound } from "next/navigation";
import Link from "next/link";
export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ saved?: string }>;
}) {
  const db = await requireAdmin();
  const { slug } = await params,
    b = await getBrand(slug, true);
  if (!b) notFound();
  const { data: research, error } = await db
    .from("brand_research_intake")
    .select("source_url,supplied,received_at")
    .eq("brand_slug", slug)
    .order("received_at", { ascending: false });
  if (error) throw Error(error.message);
  return (
    <div className="narrow stack">
      <Link className="text-link" href="/admin">
        Back to dashboard
      </Link>
      <h1>Edit {b.name}</h1>
      {(await searchParams).saved && (
        <div className="notice" role="status">
          Saved as {b.status}.
        </div>
      )}
      {research.length > 0 && (
        <details className="panel">
          <summary>Imported research ({research.length})</summary>
          <p className="subtle top-space">
            Review the supplied claims against their sources before applying
            them to this profile.
          </p>
          {research.map((row) => (
            <dl key={row.source_url} className="data-list top-space">
              {Object.entries(row.supplied as Record<string, string>)
                .filter(([, v]) => v)
                .map(([key, value]) => (
                  <div key={key}>
                    <dt>{key.replaceAll("_", " ")}</dt>
                    <dd style={{ overflowWrap: "anywhere" }}>
                      {key.endsWith("_url") && /^https?:\/\//i.test(value) ? (
                        <a
                          className="inline-link"
                          href={value}
                          target="_blank"
                          rel="noreferrer"
                        >
                          {value}
                        </a>
                      ) : (
                        value
                      )}
                    </dd>
                  </div>
                ))}
            </dl>
          ))}
        </details>
      )}
      <Editor key={b.revision} brand={b} />
    </div>
  );
}
