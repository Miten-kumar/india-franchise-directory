// Keep free-text filtering and autocomplete consistent for names such as Giani’s.
// Latin accents are folded away, but Indic combining marks are kept: dropping
// them reduced ચા to ચ and ફ્રેન્ચાઇઝી to a string of bare consonants, so a Gujarati or Hindi
// query matched brands it shares no word with.
export function searchText(value: string) {
  return value
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/['’]/g, "")
    .replace(/&/g, " and ")
    .replace(/[^\p{L}\p{N}\p{M}]+/gu, " ")
    .normalize("NFC")
    .trim();
}

export type SearchOption = { value: string; detail: string; terms: string[]; aliases?: string[] };

export function escapeLike(value: string) {
  return value.replace(/[\\%_*]/g, (character) => "\\" + character);
}

export function suggest(
  options: SearchOption[],
  input: string,
): SearchOption[] {
  const query = searchText(input);
  if (!query) return [];
  return options
    .map((option) => {
      const name = searchText(option.value);
      const aliases = option.aliases?.map(searchText) ?? [];
      let rank = Infinity;
      if (name === query) rank = 0;
      else if (aliases.includes(query)) rank = 1;
      else if (name.startsWith(query)) rank = 2;
      else if (name.includes(query) || aliases.some((alias) => alias.includes(query))) rank = 3;
      else if (option.terms.some((term) => searchText(term).includes(query))) rank = 4;
      else if (fuzzyNameMatch(name, query)) rank = 5;
      return { option, rank };
    })
    .filter((item) => Number.isFinite(item.rank))
    .sort(
      (a, b) => a.rank - b.rank || a.option.value.localeCompare(b.option.value),
    )
    .slice(0, 7)
    .map((item) => item.option);
}

export function fuzzyNameMatch(name: string, query: string) {
  if (query.length < 4) return false;
  const trigrams = (value: string) => new Set(
    value.split(" ").flatMap((word) => {
      const padded = "  " + word + " ";
      return Array.from({ length: padded.length - 2 }, (_, index) => padded.slice(index, index + 3));
    }),
  );
  const a = trigrams(name);
  const b = trigrams(query);
  const shared = [...a].filter((gram) => b.has(gram)).length;
  return shared / (a.size + b.size - shared) >= 0.42;
}
