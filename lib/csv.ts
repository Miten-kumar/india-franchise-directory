import { parse } from "csv-parse/sync";
import { brandSchema, slugify, type Profile } from "./catalog";
export function readDrafts(
  input: string,
  existing: { slug: string; name: string }[],
) {
  const rows = parse(input, {
    bom: true,
    trim: true,
    skip_empty_lines: true,
    relax_column_count: true,
  }) as string[][];
  const heads = rows.shift() ?? [];
  const required = ["name", "category", "website", "description"];
  const allowed = [
    ...required,
    "slug",
    "subcategory",
    "origin",
    "source_url",
    "source_label",
    "checked",
  ];
  if (
    required.some((k) => !heads.includes(k)) ||
    heads.some((k) => !allowed.includes(k)) ||
    new Set(heads).size !== heads.length
  )
    throw new Error(
      "Use the template headers. Required columns are name, category, website and description.",
    );
  if (!rows.length) throw new Error("The CSV has no data rows.");
  const slugs = new Set(existing.map((b) => b.slug)),
    names = new Set(existing.map((b) => b.name.trim().toLowerCase()));
  const valid: Profile[] = [],
    errors: string[] = [];
  rows.forEach((cells, i) => {
    const row = Object.fromEntries(heads.map((h, j) => [h, cells[j] || ""]));
    const source = [row.source_label, row.source_url, row.checked].some(
      Boolean,
    );
    const data = {
      slug: row.slug || slugify(row.name),
      name: row.name,
      category: row.category,
      description: row.description,
      website: row.website,
      subcategory: row.subcategory || undefined,
      origin: row.origin || undefined,
      locations: [],
      territories: [],
      models: [],
      sources: source
        ? [
            {
              label: row.source_label,
              url: row.source_url,
              checked: row.checked,
            },
          ]
        : [],
    };
    const parsed = brandSchema.safeParse(data);
    let issue =
      cells.length !== heads.length
        ? "Column count differs from header"
        : !parsed.success
          ? parsed.error.issues
              .map((e) => e.path.join(".") + " " + e.message)
              .join(", ")
          : "";
    if (
      !issue &&
      (slugs.has(data.slug) || names.has(data.name.trim().toLowerCase()))
    )
      issue = "Duplicate name or slug";
    if (issue) errors.push("Row " + (i + 2) + ": " + issue);
    else if (parsed.success) {
      valid.push(parsed.data);
      slugs.add(data.slug);
      names.add(data.name.trim().toLowerCase());
    }
  });
  return { valid, errors };
}
