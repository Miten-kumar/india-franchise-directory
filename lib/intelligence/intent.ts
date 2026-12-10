/** Deterministic intent parsing. Turns a visitor's sentence, in English, Hindi
 * or Gujarati and in either script, into the filters the existing directory
 * already understands. No model call, no network, no provider key.
 *
 * What this module may decide: which tool answers the question, and which
 * catalogue filter values the sentence named. What it may never decide: any
 * fact about a brand. Facts stay in the database behind these filters. */
import { states, type Filters } from "../catalog";
import { investmentBands } from "../investment";
import { fuzzyNameMatch, searchText } from "../search";
import cityData from "../../data/geography/india-cities.json";
import {
  asciiDigits,
  availabilityTerms,
  capCues,
  categoryTerms,
  cityAliases,
  floorCues,
  functionWords,
  modelTerms,
  moneyUnits,
  placeCues,
  searchCues,
  stateAliases,
  toolCues,
  type ToolId,
} from "./lexicon";

export type ParsedIntent = {
  tool: ToolId;
  filters: Filters;
  /** Rupee figures the sentence named. Used by the calculators, which label
   * their output as the visitor's own assumption rather than a documented fact. */
  amount?: { cap?: number; floor?: number };
  brands: string[];
  /** Which cues fired, so the interface can show the visitor how its reading
   * was reached and let them correct it. */
  matched: string[];
  confidence: number;
  /** True when the sentence resolved to too little to act on. An optional
   * language provider, where one is configured, is asked only for these. */
  needsModel: boolean;
};

const norm = (value: string) => searchText(asciiDigits(value));
/** Padded so a term matches whole words only. */
const pad = (value: string) => " " + norm(value) + " ";

const cities: Record<string, string[]> = cityData;
type Place = { city: string; state: string };
let placeIndex: Map<string, Place[]> | undefined;
function places() {
  if (placeIndex) return placeIndex;
  const index = new Map<string, Place[]>();
  for (const [state, list] of Object.entries(cities))
    for (const city of list) {
      const key = norm(city);
      index.set(key, [...(index.get(key) ?? []), { city, state }]);
    }
  for (const [alias, city] of Object.entries(cityAliases)) {
    const resolved = Object.entries(cities).find(([, list]) =>
      list.includes(city),
    );
    if (resolved) index.set(norm(alias), [{ city, state: resolved[0] }]);
  }
  placeIndex = index;
  return index;
}

/** Vocabulary that must not be read as a place name on its own. A stray match
 * would silently narrow the visitor's results to one village. */
const vocabulary = new Set(
  [
    ...capCues,
    ...floorCues,
    ...searchCues,
    ...placeCues,
    ...categoryTerms.flatMap((entry) => entry.terms),
    ...toolCues.flatMap((entry) => entry.terms),
    ...availabilityTerms.flatMap((entry) => entry.terms),
    ...moneyUnits.flatMap((entry) => entry.terms),
  ].flatMap((term) => norm(term).split(" ")),
);
const blocked = (token: string) =>
  functionWords.has(token) || vocabulary.has(token);

const unitPattern = moneyUnits
  .flatMap((entry) => entry.terms)
  .sort((a, b) => b.length - a.length)
  .map((term) => term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
  .join("|");
const moneyExpression = new RegExp(
  "(\\d+(?:\\.\\d+)?)\\s*(" + unitPattern + ")?(?![a-z\\u0900-\\u0aff])",
  "gi",
);
const multiplier = (unit: string | undefined) =>
  unit
    ? moneyUnits.find((entry) => entry.terms.includes(unit.toLowerCase()))
        ?.multiplier
    : undefined;

/** Reads "10 lakh", "₹10,00,000", "૧૦ લાખ", "50k", "10 to 20 lakh". A bare
 * number only counts as money at a thousand or more, so "3 outlets" is left
 * alone. In a range the first figure inherits the second figure's unit. */
function readMoney(query: string) {
  const text = asciiDigits(query)
    .replace(/(\d),(?=\d)/g, "$1")
    .toLowerCase();
  const found = [...text.matchAll(moneyExpression)].map((match) => ({
    value: Number(match[1]),
    unit: multiplier(match[2]),
    at: match.index ?? 0,
    end: (match.index ?? 0) + match[0].length,
  }));
  const figures = found.map((item, position) => {
    const inherited = item.unit ?? found[position + 1]?.unit;
    if (item.unit) return item.value * item.unit;
    const between = found[position + 1]
      ? text.slice(item.end, found[position + 1].at)
      : "";
    const ranged = /^\s*(-|–|to|thi|se|sudhi|tak|से|થી)?\s*$/.test(between);
    if (inherited && ranged) return item.value * inherited;
    return item.value >= 1000 ? item.value : undefined;
  });
  const amounts = figures.filter((value): value is number => value != null);
  if (!amounts.length) return undefined;
  const padded = pad(query);
  const floor = floorCues.some((cue) => padded.includes(pad(cue)));
  if (amounts.length > 1)
    return { floor: Math.min(...amounts), cap: Math.max(...amounts) };
  return floor ? { floor: amounts[0] } : { cap: amounts[0] };
}

/** A named range becomes the matching investment band; a ceiling becomes the
 * existing numeric budget filter, which the directory already applies. */
function moneyFilters(amount: { cap?: number; floor?: number }): Filters {
  const band = investmentBands.find(
    (entry) =>
      amount.floor != null &&
      amount.cap != null &&
      entry.min === amount.floor &&
      entry.max === amount.cap,
  );
  if (band) return { investment: band.value };
  if (amount.cap != null) return { budget: String(amount.cap) };
  const starting = investmentBands.find((entry) => entry.min === amount.floor);
  return starting ? { investment: starting.value } : {};
}

/** State first, then the longest city name in the sentence. A one-word city is
 * only accepted when it is distinctive or when a place cue stands before it, so
 * ordinary words are not read as towns. */
function readPlace(tokens: string[]): {
  filters: Filters;
  matched: string[];
  count: number;
} {
  const padded = " " + tokens.join(" ") + " ";
  const named = [...states, ...Object.keys(stateAliases)]
    .filter((name) => padded.includes(pad(name)))
    .sort((a, b) => b.length - a.length)[0];
  const state = named
    ? states.includes(named as (typeof states)[number])
      ? named
      : stateAliases[named]
    : undefined;

  const index = places();
  const seen = new Set<string>();
  let place: Place | undefined;
  let name = "";
  for (let start = 0; start < tokens.length; start++)
    for (let length = Math.min(4, tokens.length - start); length > 0; length--) {
      const key = tokens.slice(start, start + length).join(" ");
      const entries = index.get(key);
      if (!entries) continue;
      const cued = placeCues.some((cue) => norm(cue) === tokens[start - 1]);
      if (length === 1 && !cued && (key.length < 4 || blocked(key))) continue;
      if (length === 1 && cued && functionWords.has(key)) continue;
      seen.add(key);
      if (key.length <= name.length) continue;
      place = entries.find((entry) => entry.state === state) ?? entries[0];
      name = key;
    }

  const filters: Filters = {};
  const matched: string[] = [];
  // "franchise in Delhi" names a state that is also a city name. The wider
  // reading is the one the visitor meant.
  const sameName = place && norm(place.city) === norm(place.state);
  if (place && !sameName && (!state || place.state === state)) {
    filters.city = place.city;
    filters.state = place.state;
    matched.push("city:" + place.city);
  } else if (state || sameName) {
    filters.state = state ?? place!.state;
  }
  if (filters.state) matched.push("state:" + filters.state);
  return { filters, matched, count: seen.size + (state ? 1 : 0) };
}

/** Resolves catalogue brand names, then takes their words out of the sentence.
 * A brand is the subject of the query, so its own words must not also act as
 * cues: "Tea Time vs Chai Sutta Bar" compares two brands rather than searching
 * for tea. The second pass uses the directory's own fuzzy name match, so
 * "chai suta bar" and "lenscart" still reach the right profile. */
function resolveBrands(tokens: string[], names: string[]) {
  const found: string[] = [];
  const used = tokens.map(() => false);
  const ordered = [...names]
    .filter((name) => norm(name).length > 2)
    .sort((a, b) => norm(b).length - norm(a).length);
  for (const exact of [true, false])
    for (const name of ordered) {
      if (found.includes(name)) continue;
      const words = norm(name).split(" ");
      for (let start = 0; start + words.length <= tokens.length; start++) {
        const window = tokens.slice(start, start + words.length);
        if (window.some((_, offset) => used[start + offset])) continue;
        const text = window.join(" ");
        if (exact) {
          if (text !== words.join(" ")) continue;
        } else if (
          // Without this, "dry clean" reached UClean and took the category
          // vocabulary with it.
          text.length < 6 ||
          (window.length === 1 && blocked(text)) ||
          !fuzzyNameMatch(norm(name), text)
        )
          continue;
        found.push(name);
        for (let offset = 0; offset < words.length; offset++)
          used[start + offset] = true;
        break;
      }
    }
  return { brands: found, rest: tokens.filter((_, index) => !used[index]) };
}

export type ParseOptions = {
  /** Catalogue brand names, for comparison and alternative queries. Supplied by
   * the caller so this module never reaches for the database itself. */
  brands?: string[];
};

export function parseIntent(
  query: string,
  options: ParseOptions = {},
): ParsedIntent {
  const whole = pad(query.slice(0, 200));
  const matched: string[] = [];
  const filters: Filters = {};

  // A named brand is the subject of the sentence, so its own words are removed
  // before any cue is read: "Tea Time vs Chai Sutta Bar" is a comparison of two
  // brands, not a search for tea.
  const resolved = resolveBrands(
    whole.trim().split(/\s+/).filter(Boolean),
    options.brands ?? [],
  );
  const brands = resolved.brands;
  const tokens = resolved.rest;
  const padded = " " + tokens.join(" ") + " ";
  if (brands.length) matched.push(...brands.map((name) => "brand:" + name));

  // The most specific reading wins: a term carrying a subcategory beats a bare
  // category term, so "dawa ni dukan" is read as a pharmacy, not as retail.
  const category = categoryTerms
    .map((entry) => ({
      entry,
      term: entry.terms
        .filter((term) => padded.includes(pad(term)))
        .sort((a, b) => b.length - a.length)[0],
    }))
    .filter((item) => item.term)
    .sort(
      (a, b) =>
        Number(Boolean(b.entry.subcategory)) -
          Number(Boolean(a.entry.subcategory)) ||
        b.term!.length - a.term!.length,
    )[0];
  const model = modelTerms.find((entry) =>
    entry.terms.some((term) => padded.includes(pad(term))),
  );
  if (model) {
    filters.model = model.model;
    matched.push("model:" + model.model);
  }

  const availability = availabilityTerms.find((entry) =>
    entry.terms.some((term) => padded.includes(pad(term))),
  );
  if (availability) {
    filters.availability = availability.availability;
    matched.push("availability:" + availability.availability);
  }

  const place = readPlace(tokens);
  const amount = readMoney(query);
  const cue = toolCues.find((entry) =>
    entry.terms.some((term) => padded.includes(pad(term))),
  );
  let tool: ToolId = cue?.tool ?? "search";
  if (cue) matched.push("intent:" + cue.tool);
  // Two named brands are a comparison whatever else the sentence says.
  if (brands.length > 1 && (!cue || cue.tool === "compare" || cue.tool === "recommend"))
    tool = "compare";
  // "Ahmedabad vs Surat for a laundry franchise" compares places, not brands.
  if (tool === "compare" && brands.length < 2 && place.count > 1)
    tool = "location";
  if (tool === "alternatives" && !brands.length && !category) tool = "recommend";
  const signalled = Boolean(
    category || model || availability || amount || place.count,
  );
  if (!cue && !signalled && !brands.length)
    tool = searchCues.some((term) => padded.includes(pad(term)))
      ? "search"
      : "unknown";

  // A named brand is specific enough on its own; a category read off the rest
  // of the sentence would only narrow the visitor away from it. Alternatives
  // are the exception, where the category is the bridge to other brands.
  if (category && (!brands.length || tool === "alternatives")) {
    filters.category = category.entry.category;
    matched.push("category:" + category.entry.category);
    if (category.entry.subcategory) {
      filters.q = category.entry.subcategory;
      matched.push("subject:" + category.entry.subcategory);
    }
  }
  // Where several places are the question, they are candidates to rank, not a
  // filter to apply.
  if (!(tool === "location" && place.count > 1)) {
    Object.assign(filters, place.filters);
    matched.push(...place.matched);
  }
  if (amount) {
    Object.assign(filters, moneyFilters(amount));
    matched.push(
      amount.cap != null ? "cap:" + amount.cap : "floor:" + amount.floor,
    );
  }

  const signals = Object.keys(filters).length + brands.length;
  const confidence = Math.min(
    0.95,
    (cue ? 0.35 : 0) + signals * 0.2 + (tool === "unknown" ? 0 : 0.1),
  );
  // A comparison needs two subjects. Asking which brands, or asking a model to
  // resolve a transliterated name, is honest; quietly answering something else
  // is not.
  const shortOfSubjects = tool === "compare" && brands.length < 2;
  return {
    tool,
    filters,
    amount,
    brands,
    matched,
    confidence,
    needsModel: tool === "unknown" || shortOfSubjects || confidence < 0.4,
  };
}
