import { requireAdmin } from "@/lib/admin";
import { inboxQuery } from "../query";

const cell = (value: unknown) => {
  const raw = String(value ?? "");
  const safe = /^[\s\uFEFF]*[=+@-]|^[\t\r\n]/u.test(raw) ? "'" + raw : raw;
  return '"' + safe.replaceAll('"', '""') + '"';
};
export async function GET(request: Request) {
  const db = await requireAdmin();
  const params = new URL(request.url).searchParams;
  const filters = Object.fromEntries(params.entries());
  const { waitlist, columns } = inboxQuery(db, filters);
  const rows = [columns.map(cell).join(",")];
  for (let offset = 0; ; offset += 500) {
    const { data, error } = await inboxQuery(db, filters).query.range(
      offset,
      offset + 499,
    );
    if (error) return new Response("Export unavailable", { status: 503 });
    for (const row of data as unknown as Record<string, unknown>[]) {
      rows.push(columns.map((column) => cell(row[column])).join(","));
    }
    if (data.length < 500) break;
  }
  return new Response(rows.join("\r\n") + "\r\n", {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition":
        'attachment; filename="' +
        (waitlist ? "franchisedekho-waitlist" : "franchisedekho-enquiries") +
        '.csv"',
      "Cache-Control": "no-store",
    },
  });
}
