import type { Brand } from "./catalog";
import type { SearchOption } from "./search";
export function searchOptions(
  brands: Pick<Brand, "name" | "category" | "subcategory" | "aliases">[],
): SearchOption[] {
  const categories = [...new Set(brands.map((b) => b.category))];
  return [
    ...categories.map((value) => ({ value, detail: "Category", terms: [] })),
    ...brands.map((b) => ({
      value: b.name,
      detail: b.subcategory || b.category,
      aliases: b.aliases?.map(({ name }) => name),
      terms: [b.category, b.subcategory || ""],
    })),
  ];
}
