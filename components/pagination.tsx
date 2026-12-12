import Link from "next/link";
import { lastPage, pageHref, pageNumbers } from "@/lib/pagination";
export function Pagination({
  total,
  page,
  size,
  path,
  filters = {},
}: {
  total: number;
  page: number;
  size: number;
  path: string;
  filters?: Record<string, string | undefined>;
}) {
  const last = lastPage(total, size);
  if (last <= 1) return null;
  return (
    <nav aria-label="Pagination" className="pagination">
      <span>
        Showing {(page - 1) * size + 1}–{Math.min(page * size, total)} of{" "}
        {total}
      </span>
      <div>
        {page > 1 && (
          <Link rel="prev" href={pageHref(path, page - 1, filters)}>
            Previous
          </Link>
        )}
        <ul className="pagination-numbers">
          {pageNumbers(page, last).map((n, i) =>
            n === "ellipsis" ? (
              <li key={`ellipsis-${i}`} aria-hidden="true">
                …
              </li>
            ) : (
              <li key={n}>
                {n === page ? (
                  <span aria-current="page">{n}</span>
                ) : (
                  <Link href={pageHref(path, n, filters)}>{n}</Link>
                )}
              </li>
            ),
          )}
        </ul>
        {page < last && (
          <Link rel="next" href={pageHref(path, page + 1, filters)}>
            Next
          </Link>
        )}
      </div>
    </nav>
  );
}
