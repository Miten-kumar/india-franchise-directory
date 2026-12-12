export const DIRECTORY_PAGE_SIZE = 12;
export const ADMIN_PAGE_SIZE = 20;
export function requestedPage(raw?: string) {
  if (!raw || !/^[1-9]\d*$/.test(raw)) return 1;
  return Math.min(Number(raw), 2147483647);
}
export function lastPage(total: number, size: number) {
  return Math.max(1, Math.ceil(total / size));
}
export function pageNumbers(page: number, last: number): (number | "ellipsis")[] {
  const keep = new Set<number>([1, last, page - 1, page, page + 1]);
  const pages = [...keep].filter((n) => n >= 1 && n <= last).sort((a, b) => a - b);
  const result: (number | "ellipsis")[] = [];
  let prev: number | undefined;
  for (const n of pages) {
    if (prev !== undefined && n - prev > 1) result.push("ellipsis");
    result.push(n);
    prev = n;
  }
  return result;
}
export function pageHref(
  path: string,
  page: number,
  filters: Record<string, string | undefined> = {},
) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(filters))
    if (key !== "page" && value) params.set(key, value);
  if (page > 1) params.set("page", String(page));
  return params.size ? path + "?" + params : path;
}
