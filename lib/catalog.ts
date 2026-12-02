import { z } from "zod";
import { searchText } from "./search";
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
    description: words,
    website: httpUrl,
    cover: z
      .object({
        src: z.url({ protocol: /^https$/ }),
        alt: words,
        source: httpUrl,
      })
      .optional(),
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
    for (const row of [...b.models, ...b.locations, ...b.territories])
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
  | "origin"
  | "cover"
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
export function investment(m: Profile["models"][number]) {
  if (m.minInvestment != null && m.maxInvestment != null)
    return m.minInvestment === m.maxInvestment
      ? money(m.minInvestment)
      : money(m.minInvestment) + " – " + money(m.maxInvestment);
  if (m.minInvestment != null) return "From " + money(m.minInvestment);
  if (m.maxInvestment != null) return "Up to " + money(m.maxInvestment);
  return "Undisclosed";
}
export const budgets = [
  { value: "500000", label: "Up to ₹5 lakh" },
  { value: "1000000", label: "Up to ₹10 lakh" },
  { value: "2500000", label: "Up to ₹25 lakh" },
  { value: "5000000", label: "Up to ₹50 lakh" },
  { value: "10000000", label: "Up to ₹1 crore" },
];
export function matches(b: Brand, f: Filters) {
  const q = searchText(f.q || "");
  if (
    q &&
    ![
      b.name,
      b.category,
      b.subcategory,
      b.description,
      b.origin,
      ...b.locations.map((l) => l.city),
    ].some((s) => s && searchText(s).includes(q))
  )
    return false;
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
  if (f.budget) {
    const known = b.models.some(
      (m) =>
        (m.minInvestment ?? m.maxInvestment ?? Infinity) <= Number(f.budget),
    );
    const unknown =
      !b.models.length ||
      b.models.some((m) => m.minInvestment == null && m.maxInvestment == null);
    if (!known && !(f.unknown === "1" && unknown)) return false;
  }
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
