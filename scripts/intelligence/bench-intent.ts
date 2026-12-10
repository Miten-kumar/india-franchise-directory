/** Scores the deterministic intent parser against the labelled corpus, with no
 * provider key and no network. Run: npm run intel:bench [-- --failures]
 *
 * The same corpus is the baseline any optional language model has to beat
 * before it earns a place in the request path. */
import { parseIntent } from "../../lib/intelligence/intent";
import type { Filters } from "../../lib/catalog";
import brands from "../../data/brands.json";
import corpus from "../../tests/fixtures/intent-benchmark.json";
import holdout from "../../tests/fixtures/intent-holdout.json";

type Case = {
  q: string;
  lang: string;
  tool: string;
  filters: Filters;
  brands?: string[];
};

const names = brands.map((brand) => brand.name);
const sameFilters = (a: Filters, b: Filters) => {
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  return [...keys].every((key) => a[key] === b[key]);
};

export function score(cases: Case[]) {
  const languages = new Map<string, { total: number; tool: number; exact: number }>();
  const fields = new Map<string, { expected: number; produced: number; right: number }>();
  const failures: string[] = [];
  let tools = 0;
  let exact = 0;
  for (const item of cases) {
    const result = parseIntent(item.q, { brands: names });
    const toolRight = result.tool === item.tool;
    const filtersRight = sameFilters(item.filters, result.filters);
    const brandsRight =
      item.brands == null ||
      (item.brands.length === result.brands.length &&
        item.brands.every((name) => result.brands.includes(name)));
    const allRight = toolRight && filtersRight && brandsRight;
    if (toolRight) tools++;
    if (allRight) exact++;
    const language = languages.get(item.lang) ?? { total: 0, tool: 0, exact: 0 };
    language.total++;
    if (toolRight) language.tool++;
    if (allRight) language.exact++;
    languages.set(item.lang, language);
    for (const key of new Set([
      ...Object.keys(item.filters),
      ...Object.keys(result.filters),
    ])) {
      const field = fields.get(key) ?? { expected: 0, produced: 0, right: 0 };
      if (item.filters[key] != null) field.expected++;
      if (result.filters[key] != null) field.produced++;
      if (item.filters[key] === result.filters[key]) field.right++;
      fields.set(key, field);
    }
    if (!allRight)
      failures.push(
        [
          item.q,
          "  tool    " + (toolRight ? "ok" : item.tool + " -> " + result.tool),
          "  filters " +
            (filtersRight
              ? "ok"
              : JSON.stringify(item.filters) + " -> " + JSON.stringify(result.filters)),
          "  brands  " +
            (brandsRight
              ? "ok"
              : JSON.stringify(item.brands) + " -> " + JSON.stringify(result.brands)),
          "  escalates to a model: " + result.needsModel,
        ].join("\n"),
      );
  }
  return { total: cases.length, tools, exact, languages, fields, failures };
}

function report(title: string, cases: Case[]) {
  const result = score(cases);
  const share = (part: number) =>
    (((part / result.total) * 100).toFixed(1) + "%").padStart(6);
  console.log(title);
  console.log("  cases              " + String(result.total).padStart(6));
  console.log("  correct tool       " + share(result.tools));
  console.log("  fully correct      " + share(result.exact));
  console.log("\n  language        cases    tool   exact");
  for (const [language, counts] of [...result.languages].sort())
    console.log(
      "  " +
        language.padEnd(14) +
        String(counts.total).padStart(5) +
        ((counts.tool / counts.total) * 100).toFixed(0).padStart(7) +
        "%" +
        ((counts.exact / counts.total) * 100).toFixed(0).padStart(6) +
        "%",
    );
  console.log("\n  filter        expected  produced  correct");
  for (const [field, counts] of [...result.fields].sort())
    console.log(
      "  " +
        field.padEnd(12) +
        String(counts.expected).padStart(8) +
        String(counts.produced).padStart(10) +
        String(counts.right).padStart(9),
    );
  if (process.argv.includes("--failures") && result.failures.length) {
    console.log("\n" + result.failures.length + " cases not fully correct\n");
    console.log(result.failures.join("\n\n"));
  }
  console.log("");
}

if (process.argv[1]?.endsWith("bench-intent.ts")) {
  // The development corpus was written alongside the lexicon, so it measures
  // coverage of the forms already known. The holdout set was written against
  // the product, not the parser, and is the number worth acting on.
  report("Development corpus, no model calls", corpus as Case[]);
  report("Holdout set, no model calls", holdout as Case[]);
}
