import Link from "next/link";
import { lastPage, pageHref } from "@/lib/pagination";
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
        <span aria-current="page">
          Page {page} of {last}
        </span>
        {page < last && (
          <Link rel="next" href={pageHref(path, page + 1, filters)}>
            Next
          </Link>
        )}
      </div>
    </nav>
  );
}
