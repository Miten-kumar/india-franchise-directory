import type { Brand } from "./catalog";
import type { SearchOption } from "./search";
export function searchOptions(
  brands: Pick<Brand, "name" | "category" | "subcategory">[],
): SearchOption[] {
  const categories = [...new Set(brands.map((b) => b.category))];
  return [
    ...categories.map((value) => ({ value, detail: "Category", terms: [] })),
    ...brands.map((b) => ({
      value: b.name,
      detail: b.subcategory || b.category,
      terms: [b.category, b.subcategory || ""],
    })),
  ];
}
