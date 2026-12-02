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
