import { budgets, categories, states, type Filters } from "./catalog";
import { investmentBands } from "./investment";
import { pageHref } from "./pagination";

export const models = [
  { value: "fofo", label: "FOFO" },
  { value: "foco", label: "FOCO" },
  { value: "cofo", label: "COFO" },
  { value: "coco", label: "COCO" },
];
export const availabilityOptions = [
  { value: "open", label: "Open territories" },
  { value: "closed", label: "Closed territories" },
  { value: "unknown", label: "Availability unknown" },
];
/** Both kinds stay in the catalogue; this only narrows what is shown. There is
 * no separate directory for unverified brands. */
export const verificationOptions = [
  { value: "verified", label: "Verified brands" },
  { value: "unverified", label: "Unverified brands" },
];
export const sortOptions = [
  { value: "relevance", label: "Relevance" },
  { value: "name", label: "Brand name" },
  { value: "updated", label: "Recently updated" },
];

export function discoveryFilters(
  params: Record<string, string | string[] | undefined>,
): Filters {
  const pick = (key: string, length = 120) => {
    const value = params[key];
    return (
      (Array.isArray(value) ? value[0] : value)?.trim().slice(0, length) ||
      undefined
    );
  };
  const select = (key: string, options: readonly string[]) => {
    const value = pick(key);
    return value && options.includes(value) ? value : undefined;
  };
  const cap = pick("budget");
  const sort = select(
    "sort",
    sortOptions.map(({ value }) => value),
  );
  const filters = {
    q: pick("q"),
    state: select("state", states),
    city: pick("city"),
    budget: cap && /^\d{1,15}$/.test(cap) ? cap : undefined,
    category: select("category", categories),
    investment: select(
      "investment",
      investmentBands.map(({ value }) => value),
    ),
    availability: select(
      "availability",
      availabilityOptions.map(({ value }) => value),
    ),
    district: pick("district"),
    model: select(
      "model",
      models.map(({ value }) => value),
    ),
    verification: select(
      "verification",
      verificationOptions.map(({ value }) => value),
    ),
    published: select("published", ["1"]),
    unknown: select("unknown", ["1"]),
    sort: sort === "relevance" ? undefined : sort,
    group: select("group", ["category"]),
    page: pick("page", 10),
  };
  return Object.fromEntries(
    Object.entries(filters).filter(([, value]) => value),
  );
}

export const discoveryHref = (filters: Filters = {}) =>
  pageHref("/directory", 1, discoveryFilters(filters));

export function filterLabels(f: Filters) {
  const named = (
    value: string | undefined,
    choices: readonly { value: string; label: string }[],
  ) => choices.find((option) => option.value === value)?.label;
  return Object.entries({
    q: f.q,
    state: f.state,
    city: f.city,
    category: f.category,
    budget:
      named(f.budget, budgets) ??
      (f.budget && "Budget ≤ ₹" + Number(f.budget).toLocaleString("en-IN")),
    investment: named(f.investment, investmentBands),
    district: f.district,
    model: named(f.model, models),
    availability: named(f.availability, availabilityOptions),
    verification: named(f.verification, verificationOptions),
    published: f.published && "Published only",
    unknown: f.unknown && "Include undocumented values",
  }).flatMap(([key, label]) => (label ? [{ key, label }] : []));
}
