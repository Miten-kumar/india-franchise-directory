import type { CheerioAPI } from "cheerio";
import type { Profile } from "../../lib/catalog";
type Model = Profile["models"][number];
// Read amounts only when the publisher explicitly labels a rupee amount and its model.
export function rupees(value: string) {
  const m =
    /^(?:₹|INR|Rs\.?)\s*(\d[\d,]*(?:\.\d+)?)\s*(lakh[s]?|crore[s]?)?$/i.exec(
      value.trim(),
    );
  if (!m) return undefined;
  const n =
    Number(m[1].replaceAll(",", "")) *
    (/^lakh/i.test(m[2]) ? 1e5 : /^crore/i.test(m[2]) ? 1e7 : 1);
  return Number.isSafeInteger(n) && n >= 0 ? n : undefined;
}
export function modelTables($: CheerioAPI, url: string): Model[] {
  const models: Model[] = [];
  $("table").each((_, table) => {
    const fields = new Map<string, string>();
    let repeated = false;
    $(table)
      .find("tr")
      .each((_, tr) => {
        const cells = $(tr).children("td,th");
        if (cells.length !== 2) return;
        const label = cells.eq(0).text().toLowerCase().trim().replace(/:$/, "");
        if (fields.has(label)) repeated = true;
        fields.set(label, cells.eq(1).text().trim());
      });
    const name = fields.get("franchise model");
    if (repeated || !name || name.length > 120) return;
    const m: Model = { name, source: url };
    for (const [label, value] of fields) {
      if (label === "minimum total setup investment")
        m.minInvestment = rupees(value);
      if (label === "maximum total setup investment")
        m.maxInvestment = rupees(value);
      if (label === "franchise fee") m.fee = rupees(value);
      if (
        label === "royalty" &&
        /^\d+(\.\d+)?% of (net|gross) sales$/i.test(value)
      )
        m.royalty = value;
      if (
        label === "property size" &&
        /^[\d, –-]+\s*(sq\.?\s*ft\.?|square feet)$/i.test(value)
      )
        m.area = value;
      if (label === "staff required" && /^[\d –-]+$/.test(value))
        m.staff = value;
    }
    models.push(m);
  });
  return models;
}

/*
 * Figures a publisher stated in its own words.
 *
 * `modelTables` above reads one shape: a table whose rows name a franchise model
 * and then its figures under the exact labels this project writes. Most Indian
 * franchise pages do not publish that table. They write "Investment: ₹2.36 Lakh"
 * in a paragraph, or "An investment of Rs 12-27 Lakhs", or put the label in one
 * element and the amount in the next. The reader below covers those, under the
 * same discipline: a figure is read only where the publisher wrote both an
 * explicit label and an amount carrying a currency or an Indian unit of it, and
 * only where the page says one thing. A page that gives the same label two
 * different amounts has not told us which one applies, so that field is dropped
 * rather than guessed at.
 */
export type Figures = Pick<
  Model,
  "minInvestment" | "maxInvestment" | "fee" | "royalty" | "area" | "staff"
>;

const CURRENCY = "(?:₹|rs\\.?|inr)";
const UNIT = "(?:lakhs?|lacs?|crores?|cr\\b)";
const AMOUNT = "\\d[\\d,]*(?:\\.\\d+)?";
const MARKER = new RegExp(CURRENCY + "|" + UNIT, "i");

// Below this an amount is not a franchise outlay but some other number that
// happened to sit beside the label — a year, a count of outlets, a floor area.
// Above it, a misread unit has multiplied a figure out of all recognition.
const FLOOR = 10_000;
const CEILING = 1e10;
const amount = (digits: string, unit?: string) => {
  const n =
    Number(digits.replaceAll(",", "")) *
    (unit ? (/^cr/i.test(unit) ? 1e7 : 1e5) : 1);
  return Number.isFinite(n) && n >= FLOOR && n <= CEILING
    ? Math.round(n)
    : undefined;
};

// A publisher who will not commit to a figure has not stated one.
const hedged =
  /\bvar(?:y|ies|iable)\b|\bdepend|negotiab|\btba\b|\bn\/?a\b|on request|contact (?:us|our)/i;

/** The amounts a value states: a range, a floor, a ceiling, or one exact figure. */
export function figureRange(
  raw: string,
): { min?: number; max?: number } | undefined {
  const value = raw.replace(/\s+/g, " ").trim();
  // A percentage is a royalty, never an outlay.
  if (!value || value.length > 80 || /%/.test(value)) return undefined;
  if (hedged.test(value) || !MARKER.test(value)) return undefined;
  const range = new RegExp(
    CURRENCY +
      "?\\s*(" +
      AMOUNT +
      ")\\s*(" +
      UNIT +
      ")?\\s*(?:-|–|—|to|until)\\s*" +
      CURRENCY +
      "?\\s*(" +
      AMOUNT +
      ")\\s*(" +
      UNIT +
      ")?",
    "i",
  ).exec(value);
  if (range && MARKER.test(range[0])) {
    // "₹12-27 lakh" names the unit once, at the end, for both ends of the range.
    const unit = range[4] ?? range[2];
    const min = amount(range[1], range[2] ?? unit);
    const max = amount(range[3], unit);
    return min === undefined || max === undefined || min > max
      ? undefined
      : { min, max };
  }
  // One figure, read only where it touches the currency or the unit that scales it.
  const single = new RegExp(
    "(?:" +
      CURRENCY +
      "\\s*(" +
      AMOUNT +
      ")\\s*(" +
      UNIT +
      ")?|(" +
      AMOUNT +
      ")\\s*(" +
      UNIT +
      "))",
    "i",
  ).exec(value);
  if (!single) return undefined;
  const n = amount(single[1] ?? single[3], single[2] ?? single[4]);
  if (n === undefined) return undefined;
  if (/\b(?:onwards?|above|upwards?|minimum|starting|start|from|plus)\b|\+/i.test(value))
    return { min: n };
  if (/\b(?:up\s?to|upto|under|below|within|maximum|max)\b/i.test(value))
    return { max: n };
  return { min: n, max: n };
}

type Field = {
  key: "investment" | "fee" | "royalty" | "area" | "staff";
  // Set where the label itself names one end of a range: "minimum investment"
  // states a floor, not a figure, so it may not stand in for both.
  bound?: "min" | "max";
};

// Anchored, so a sentence that merely mentions investment is never read as a label.
const labels: [RegExp, Field][] = [
  [/^min(?:imum)?\s+(?:total\s+)?(?:setup\s+)?investment$/, { key: "investment", bound: "min" }],
  [/^max(?:imum)?\s+(?:total\s+)?(?:setup\s+)?investment$/, { key: "investment", bound: "max" }],
  [
    /^(?:total|initial|overall|estimated|approximate|required|franchise)?\s*investment(?:\s+(?:required|range|needed|amount|capacity|size))?$/,
    { key: "investment" },
  ],
  [/^(?:total|setup|set-?up|start-?up|project|initial)\s+(?:cost|outlay|capital)$/, { key: "investment" }],
  [/^capital\s+(?:required|requirement)$/, { key: "investment" }],
  [/^investment\s+(?:per|for)\s+(?:outlet|store|unit|centre|center)$/, { key: "investment" }],
  [/^(?:one[-\s]?time\s+)?(?:franchise|franchisee|brand|licen[cs]e)\s+fee$/, { key: "fee" }],
  [/^royalt(?:y|ies)(?:\s+(?:fee|rate|percentage|share))?$/, { key: "royalty" }],
  [/^revenue\s+share$/, { key: "royalty" }],
  [
    /^(?:carpet|built[-\s]?up|total|shop|store|outlet|space|property|floor|minimum)?\s*(?:area|size|space)(?:\s+(?:required|requirement|needed|range))?$/,
    { key: "area" },
  ],
  [
    /^(?:staff|manpower|employees?|team)(?:\s+(?:required|requirement|strength|needed|count|size))?$/,
    { key: "staff" },
  ],
];

const normalise = (text: string) =>
  text
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^[-•*\u2022.)\s]+/, "")
    .replace(/[\s:\-–—*]+$/, "")
    .trim()
    .toLowerCase();

function fieldFor(label: string): Field | undefined {
  const text = normalise(label);
  if (!text || text.length > 48) return undefined;
  return labels.find(([pattern]) => pattern.test(text))?.[1];
}

const royaltyValue = (raw: string) => {
  const value = raw.replace(/\s+/g, " ").trim();
  if (!value || value.length > 60 || hedged.test(value)) return undefined;
  const tail = "(?:\\s*(?:of\\s+)?(?:net\\s+|gross\\s+)?(?:sales|revenue|turnover|billing))?";
  return new RegExp(
    "^\\d+(?:\\.\\d+)?\\s*(?:(?:-|–|to)\\s*\\d+(?:\\.\\d+)?\\s*)?%" + tail + "$",
    "i",
  ).test(value)
    ? value
    : undefined;
};

const areaValue = (raw: string) => {
  const value = raw.replace(/\s+/g, " ").trim();
  if (!value || value.length > 60 || hedged.test(value)) return undefined;
  return /^[\d,]+(?:\s*(?:-|–|to)\s*[\d,]+)?\s*\+?\s*(?:sq\.?\s*ft\.?|sqft|square\s*feet|sq\.?\s*m(?:tr?s?)?\.?|square\s*met(?:er|re)s?)$/i.test(
    value,
  )
    ? value
    : undefined;
};

const staffValue = (raw: string) => {
  const value = raw.replace(/\s+/g, " ").trim();
  if (!value || value.length > 40 || hedged.test(value)) return undefined;
  const m = /^(\d{1,3})(?:\s*(?:-|–|to)\s*(\d{1,3}))?\s*\+?\s*(?:staff|people|persons?|employees|members)?$/i.exec(
    value,
  );
  if (!m) return undefined;
  const low = Number(m[1]);
  const high = m[2] === undefined ? low : Number(m[2]);
  return low >= 1 && low <= high ? value : undefined;
};

// A page that states a figure in a sentence rather than against a label. These
// readings name the phrasing exactly, because "investment" in a sentence is as
// often the company's own spending as it is what it asks of a franchisee.
const phrases: [RegExp, Field][] = [
  [/\b(?:total\s+|initial\s+|minimum\s+)?investment(?:\s+capacity|\s+required|\s+needed)?\s+(?:of|is|starts?\s+(?:at|from)|begins?\s+at)\s+(.{2,40})/i, { key: "investment" }],
  [/\brequires?\s+(?:an?\s+)?investment\s+of\s+(.{2,40})/i, { key: "investment" }],
  [/\b(?:ready|prepared|willing)\s+to\s+invest\s+(.{2,40})/i, { key: "investment" }],
  [/\binvest(?:ment)?\s+(?:between|from)\s+(.{2,40})/i, { key: "investment" }],
  [/\bfranchise\s+fee\s+(?:of|is)\s+(.{2,40})/i, { key: "fee" }],
  [/\broyalty\s+(?:of|is|at)\s+(.{2,40})/i, { key: "royalty" }],
];
// The company's own spending, its fundraising and its takings are not what it asks
// of a franchisee, and a recurring charge is not a one-off outlay.
const notTheOutlay =
  /\b(?:we|they|it|company|brand|founders?)\s+(?:have\s+|has\s+|had\s+)?invest|\b(?:has|have|had)\s+invested|\braised\b|\bfunding\b|\bvaluation\b|\bturnover\b|\brevenue\s+of\b|\bgrants?\b|\bper\s+(?:month|annum|year|day|sq|square)\b|\bmonthly\b/i;

/**
 * Every figure a page states under a label this project recognises. A field whose
 * label the page answers two different ways is left out: the page has not said
 * which answer belongs to the model being described.
 */
export function labelledFigures($: CheerioAPI): Figures {
  const mins = new Set<number>();
  const maxs = new Set<number>();
  const fees = new Set<number>();
  const words = { royalty: new Set<string>(), area: new Set<string>(), staff: new Set<string>() };
  const take = (rawLabel: string, rawValue: string) => {
    const field = fieldFor(rawLabel);
    if (!field) return;
    if (field.key === "royalty" || field.key === "area" || field.key === "staff") {
      const read =
        field.key === "royalty"
          ? royaltyValue(rawValue)
          : field.key === "area"
            ? areaValue(rawValue)
            : staffValue(rawValue);
      if (read) words[field.key].add(read);
      return;
    }
    const read = figureRange(rawValue);
    if (!read) return;
    if (field.key === "fee") {
      // A fee is one amount, so a range leaves it unsaid rather than halved.
      if (read.min !== undefined && read.min === read.max) fees.add(read.min);
      return;
    }
    if (field.bound === "min") {
      if (read.min !== undefined) mins.add(read.min);
      return;
    }
    if (field.bound === "max") {
      if (read.max !== undefined) maxs.add(read.max);
      return;
    }
    if (read.min !== undefined) mins.add(read.min);
    if (read.max !== undefined) maxs.add(read.max);
  };
  // A two-cell row, and a definition term with its description: the label and its
  // value as the page itself pairs them.
  $("tr").each((_, tr) => {
    const cells = $(tr).children("td,th");
    if (cells.length === 2) take(cells.eq(0).text(), cells.eq(1).text());
  });
  $("dt").each((_, dt) => take($(dt).text(), $(dt).next("dd").text()));
  // A label in one element and its amount in the next, which is how most pages lay
  // these out once they are not using a table.
  $("th,td,span,strong,b,h3,h4,h5,h6,p,li,div").each((_, el) => {
    const self = $(el);
    if (self.children().length > 2) return;
    const label = self.text();
    if (label.length > 48) return;
    const next = self.next();
    if (next.length) take(label, next.text());
  });
  // Both on one line, as "Investment: ₹2.36 Lakh" reads in a paragraph.
  $("p,li,td,div,span,h3,h4,h5,h6").each((_, el) => {
    const self = $(el);
    if (self.children().length > 2) return;
    for (const line of self.text().split(/[\n\r]|\u2022|·/)) {
      if (line.length > 120) continue;
      const split = /^([^:–—]{2,48}?)\s*[:–—]\s*(.{2,80})$/.exec(line.trim());
      if (split) take(split[1], split[2]);
    }
  });
  // A figure written into a sentence. Read last, and only from a sentence short
  // enough to be about one thing.
  for (const sentence of $("body").text().split(/[.!?\n\r]|\u2022|·/)) {
    const text = sentence.replace(/\s+/g, " ").trim();
    if (text.length < 8 || text.length > 220 || notTheOutlay.test(text)) continue;
    for (const [pattern, field] of phrases) {
      const said = pattern.exec(text);
      if (!said) continue;
      // Only as far as the clause the figure sits in, so a qualification further
      // along the sentence is not read as part of the amount. A comma inside an
      // Indian figure carries no space after it, so grouping survives the cut.
      const stated = said[1].split(/,\s|;|\(/)[0].trim();
      // The amount has to open the clause. A sentence that merely carries a figure
      // somewhere after the word "investment" has not stated one.
      if (!/^(?:₹|rs\.?|inr|\d)/i.test(stated)) continue;
      take(field.key === "fee" ? "franchise fee" : field.key, stated);
    }
  }
  const only = <T,>(set: Set<T>) => (set.size === 1 ? [...set][0] : undefined);
  const min = only(mins);
  const max = only(maxs);
  const fee = only(fees);
  const royalty = only(words.royalty);
  const area = only(words.area);
  const staff = only(words.staff);
  return {
    ...(min !== undefined && (max === undefined || min <= max) ? { minInvestment: min } : {}),
    ...(max !== undefined && (min === undefined || min <= max) ? { maxInvestment: max } : {}),
    ...(fee !== undefined ? { fee } : {}),
    ...(royalty ? { royalty } : {}),
    ...(area ? { area } : {}),
    ...(staff ? { staff } : {}),
  };
}
