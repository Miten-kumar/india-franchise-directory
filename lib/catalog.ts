import { startingInvestmentBand } from "./investment";
import { z } from "zod";
import { fuzzyNameMatch, searchText } from "./search";
export const categories = [
  "Food & Beverage",
  "Retail",
  "Education",
  "Health & Wellness",
  "Services",
  "Other",
] as const;
export const states = [
  "Andaman and Nicobar Islands",
  "Andhra Pradesh",
  "Arunachal Pradesh",
  "Assam",
  "Bihar",
  "Chandigarh",
  "Chhattisgarh",
  "Dadra and Nagar Haveli and Daman and Diu",
  "Delhi",
  "Goa",
  "Gujarat",
  "Haryana",
  "Himachal Pradesh",
  "Jammu and Kashmir",
  "Jharkhand",
  "Karnataka",
  "Kerala",
  "Ladakh",
  "Lakshadweep",
  "Madhya Pradesh",
  "Maharashtra",
  "Manipur",
  "Meghalaya",
  "Mizoram",
  "Nagaland",
  "Odisha",
  "Puducherry",
  "Punjab",
  "Rajasthan",
  "Sikkim",
  "Tamil Nadu",
  "Telangana",
  "Tripura",
  "Uttar Pradesh",
  "Uttarakhand",
  "West Bengal",
] as const;
export const slugify = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
export const httpUrl = z.url({ protocol: /^https?$/ });
const words = z.string().trim().min(1).max(4000);
export const dateOnly = z.iso
  .date()
  .refine(
    (d) => d <= new Date().toISOString().slice(0, 10),
    "Date must be today or earlier",
  );
export const brandSchema = z
  .object({
    slug: z
      .string()
      .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/)
      .max(100),
    name: words.max(160),
    category: z.enum(categories),
    subcategory: words.optional(),
    aliases: z.array(z.object({ name: words.max(160), source: httpUrl })).max(20).optional(),
    application: httpUrl.optional(),
    trainingSupport: words.optional(),
    trainingSource: httpUrl.optional(),
    description: words,
    website: httpUrl,
    cover: z
      .object({
        src: z.url({ protocol: /^https$/ }),
        alt: words,
        source: httpUrl,
      })
      .optional(),
    logo: z.object({
      src: z.url({ protocol: /^https$/ }),
      source: httpUrl,
      alt: words.max(160),
    }).optional(),
    origin: words.optional(),
    outletSummary: words.optional(),
    featured: z.boolean().optional(),
    locations: z.array(
      z.object({ state: z.enum(states), city: words, source: httpUrl }),
    ),
    territories: z.array(
      z.object({
        state: z.enum(states),
        city: words.optional(),
        status: z.enum(["open", "closed", "unknown"]),
        source: httpUrl,
      }),
    ),
    models: z.array(
      z
        .object({
          name: words,
          minInvestment: z.number().nonnegative().optional(),
          maxInvestment: z.number().nonnegative().optional(),
          fee: z.number().nonnegative().optional(),
          royalty: words.optional(),
          area: words.optional(),
          staff: words.optional(),
          source: httpUrl,
          type: z.enum(["fofo", "foco", "coco", "cofo"]).optional(),
          setupInteriors: z.number().nonnegative().optional(),
          equipment: z.number().nonnegative().optional(),
          inventory: z.number().nonnegative().optional(),
          workingCapital: z.number().nonnegative().optional(),
          securityDeposit: z.number().nonnegative().optional(),
          marketingFees: words.optional(),
          recurringCharges: words.optional(),
        })
        .refine(
          (m) =>
            m.minInvestment == null ||
            m.maxInvestment == null ||
            m.minInvestment <= m.maxInvestment,
          "Inverted investment range",
        ),
    ),
    sources: z.array(
      z.object({ label: words, url: httpUrl, checked: dateOnly }),
    ),
  })
  .superRefine((b, ctx) => {
    const urls = new Set(b.sources.map((s) => s.url));
    if (b.trainingSupport && (!b.trainingSource || !urls.has(b.trainingSource)))
      ctx.addIssue({ code: "custom", message: "Training and support needs an entry in sources." });
    if (b.logo && !urls.has(b.logo.source))
      ctx.addIssue({ code: "custom", message: "The authorized logo needs an entry in sources." });
    if (b.application && !urls.has(b.application))
      ctx.addIssue({ code: "custom", message: "The official application link needs an entry in sources." });
    for (const row of [...b.models, ...b.locations, ...b.territories, ...(b.aliases ?? [])])
      if (!urls.has(row.source))
        ctx.addIssue({
          code: "custom",
          message: "Each model and location needs a matching entry in sources.",
        });
  });
export type Profile = z.infer<typeof brandSchema>;
export type Brand = Profile & {
  status: "draft" | "published";
  updated: string;
  reviewed: boolean;
  confirmation: { scope: string; date: string } | null;
  revision: number;
};
export type CardBrand = Pick<
  Brand,
  | "name"
  | "slug"
  | "category"
  | "subcategory"
  | "aliases"
  | "origin"
  | "cover"
  | "logo"
  | "models"
  | "confirmation"
  | "reviewed"
>;
export type Review = {
  id: string;
  brand_slug: string;
  kind: string;
  name: string;
  email: string;
  role: string;
  message: string;
  status: string;
  created_at: string;
};
export type Filters = Record<string, string | undefined>;
export function money(n: number) {
  if (n >= 10000000) return "₹" + Number((n / 10000000).toFixed(2)) + " crore";
  if (n >= 100000) return "₹" + Number((n / 100000).toFixed(2)) + " lakh";
  return "₹" + n.toLocaleString("en-IN");
}
/** Shown wherever a value is absent. The sources checked did not record it —
 * which is a different claim from the brand having declined to disclose it. */
export const NOT_DOCUMENTED = "Not documented";
export function investment(m: Profile["models"][number]) {
  if (m.minInvestment != null && m.maxInvestment != null)
    return m.minInvestment === m.maxInvestment
      ? money(m.minInvestment)
      : money(m.minInvestment) + " – " + money(m.maxInvestment);
  if (m.minInvestment != null) return "From " + money(m.minInvestment);
  if (m.maxInvestment != null) return "Up to " + money(m.maxInvestment);
  return NOT_DOCUMENTED;
}
/** Whether a format's source recorded any commercial figure at all. A format
 * with none is stated once rather than as five repeated blanks. */
export function documentsTerms(m: Profile["models"][number]) {
  return (
    m.minInvestment != null ||
    m.maxInvestment != null ||
    m.fee != null ||
    Boolean(m.royalty?.trim()) ||
    Boolean(m.area?.trim()) ||
    Boolean(m.staff?.trim()) ||
    m.setupInteriors != null || m.equipment != null || m.inventory != null ||
    m.workingCapital != null || m.securityDeposit != null ||
    Boolean(m.marketingFees?.trim()) || Boolean(m.recurringCharges?.trim())
  );
}
/** The facts a visitor cannot get from this profile, named plainly so the gap
 * is visible instead of being inferred from a page of blanks. */
export function undocumented(
  b: Pick<
    Profile,
    "models" | "origin" | "outletSummary" | "locations" | "territories" | "application" | "trainingSupport"
  >,
) {
  const onAnyModel = (f: "fee" | "royalty" | "area" | "staff") =>
    b.models.some((m) => m[f] != null && String(m[f]).trim() !== "");
  const gaps: string[] = [];
  if (!b.models.some((m) => m.minInvestment != null || m.maxInvestment != null))
    gaps.push("total setup investment");
  if (!onAnyModel("fee")) gaps.push("franchise fee");
  if (!onAnyModel("royalty")) gaps.push("royalty");
  if (!onAnyModel("area")) gaps.push("property size");
  if (!onAnyModel("staff")) gaps.push("staffing");
  if (!b.origin?.trim()) gaps.push("brand origin");
  if (!b.application) gaps.push("official franchise enquiry link");
  if (!b.trainingSupport) gaps.push("training and operating support");
  if (!b.outletSummary?.trim()) gaps.push("outlet count");
  if (!b.locations.length) gaps.push("outlet cities");
  if (!b.territories.length) gaps.push("open or closed territories");
  return gaps;
}
export function sentenceList(items: string[]) {
  if (items.length < 2) return items.join("");
  return items.slice(0, -1).join(", ") + " and " + items[items.length - 1];
}
export const budgets = [
  { value: "100000", label: "Up to ₹1 lakh" },
  { value: "500000", label: "Up to ₹5 lakh" },
  { value: "1000000", label: "Up to ₹10 lakh" },
  { value: "2000000", label: "Up to ₹20 lakh" },
  { value: "2500000", label: "Up to ₹25 lakh" },
  { value: "5000000", label: "Up to ₹50 lakh" },
  { value: "10000000", label: "Up to ₹1 crore" },
];
type SearchableBrand = Pick<Brand, "name" | "category"> &
  Partial<Pick<Brand, "aliases" | "subcategory" | "description" | "origin" | "locations">>;
export function relevance(b: SearchableBrand, value: string) {
  const query = searchText(value.slice(0, 120));
  if (!query) return 0;
  const name = searchText(b.name);
  const aliases = b.aliases?.map((alias) => searchText(alias.name)) ?? [];
  if (name === query) return 1;
  if (aliases.includes(query)) return 2;
  if (name.startsWith(query)) return 3;
  if (name.includes(query) || aliases.some((alias) => alias.includes(query))) return 4;
  const terms = [b.category, b.subcategory, b.description, b.origin, ...(b.locations?.flatMap((l) => [l.city, l.state]) ?? [])];
  if (terms.some((term) => term && searchText(term).includes(query))) return 5;
  return fuzzyNameMatch(name, query) ? 6 : Infinity;
}
/** What the catalogue can say about a profile's standing, which is not the
 * same question as whether it is published.
 *
 * confirmed  an authorised representative confirmed it, with a dated scope.
 * verified   an editor or the collector read the brand's own page and the
 *            Indian franchise programme was stated there.
 * unverified the brand's identity is established and it is searchable, but no
 *            franchise programme has been confirmed on its own site yet. It is
 *            never presented as a confirmed franchise opportunity. */
export type Verification = "confirmed" | "verified" | "unverified";
export function verification(
  b: Pick<Brand, "reviewed" | "confirmation">,
): Verification {
  if (b.confirmation) return "confirmed";
  return b.reviewed ? "verified" : "unverified";
}
export const isVerified = (b: Pick<Brand, "reviewed" | "confirmation">) =>
  verification(b) !== "unverified";

export function matches(b: Brand, f: Filters) {
  if (f.district || (f.q && relevance(b, f.q) === Infinity)) return false;
  if (f.verification === "verified" && !isVerified(b)) return false;
  if (f.verification === "unverified" && isVerified(b)) return false;
  const maximum = f.budget && /^\d{1,15}$/.test(f.budget) ? Number(f.budget) : undefined;
  if (f.investment || f.model || maximum != null) {
    const matching = b.models.some((model) => {
      if (f.model && model.type !== f.model && !searchText(model.name).split(" ").includes(f.model)) return false;
      const starting = model.minInvestment ?? model.maxInvestment;
      if (f.investment && startingInvestmentBand(starting) !== f.investment) return false;
      return maximum == null || (starting == null ? f.unknown === "1" : starting <= maximum);
    });
    const undocumentedBudget = !f.investment && !f.model && f.unknown === "1" && !b.models.length;
    if (!matching && !undocumentedBudget) return false;
  }
  if (f.category && b.category !== f.category) return false;
  const area = (l: { state: string; city?: string }) =>
    (!f.state || l.state === f.state) &&
    (!f.city || l.city?.toLowerCase() === f.city.toLowerCase());
  const territory = b.territories.filter(
    (t) => area(t) || Boolean(f.city && f.state === t.state && !t.city),
  );
  if (f.availability) {
    const unknown =
      territory.length === 0 || territory.some((t) => t.status === "unknown");
    if (
      !territory.some((t) => t.status === f.availability) &&
      !(unknown && f.availability === "unknown") &&
      !(unknown && f.unknown === "1")
    )
      return false;
  } else if (
    (f.state || f.city) &&
    !b.locations.some(area) &&
    !territory.length
  )
    return false;
  return true;
}
export const displayDate = (value: string) =>
  new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Kolkata",
  }).format(new Date(value));
export const siteUrl = (
  process.env.NEXT_PUBLIC_SITE_URL ||
  (process.env.VERCEL_PROJECT_PRODUCTION_URL
    ? "https://" + process.env.VERCEL_PROJECT_PRODUCTION_URL
    : "http://localhost:3000")
).replace(/\/$/, "");
