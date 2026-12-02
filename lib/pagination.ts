export const DIRECTORY_PAGE_SIZE = 12;
export const ADMIN_PAGE_SIZE = 20;
export function requestedPage(raw?: string) {
  if (!raw || !/^[1-9]\d*$/.test(raw)) return 1;
  return Math.min(Number(raw), 2147483647);
}
export function lastPage(total: number, size: number) {
  return Math.max(1, Math.ceil(total / size));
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
