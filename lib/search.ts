// Keep free-text filtering and autocomplete consistent for names such as Giani’s.
export function searchText(value: string) {
  return value
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/['’]/g, "")
    .replace(/&/g, " and ")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

export type SearchOption = { value: string; detail: string; terms: string[] };

export function suggest(
  options: SearchOption[],
  input: string,
): SearchOption[] {
  const query = searchText(input);
  if (!query) return [];
  return options
    .map((option) => {
      const name = searchText(option.value);
      const rank =
        name === query
          ? 0
          : name.startsWith(query)
            ? 1
            : name.split(" ").some((word) => word.startsWith(query))
              ? 2
              : name.includes(query)
                ? 3
                : option.terms.some((term) => searchText(term).includes(query))
                  ? 4
                  : 5;
      return { option, rank };
    })
    .filter((item) => item.rank < 5)
    .sort(
      (a, b) => a.rank - b.rank || a.option.value.localeCompare(b.option.value),
    )
    .slice(0, 7)
    .map((item) => item.option);
}
