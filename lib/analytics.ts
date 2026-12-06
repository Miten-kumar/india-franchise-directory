import { z } from "zod";
import { categories, states } from "./catalog";
import { investmentBands } from "./investment";
import { searchText } from "./search";

export function safeSearchTerm(input: string) {
  if (
    input.length > 100 ||
    /[@<>]|https?:|www\.|\b[0-9]{5,}\b|(?:\d[ ().+-]*){7,}/iu.test(input)
  )
    return undefined;
  const clean = searchText(input);
  return clean.length >= 2 ? clean : undefined;
}
const brandSlug = z
  .string()
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
  .max(100);
const optionalTerm = z.string().max(120).optional();
export const analyticsEvent = z.discriminatedUnion("kind", [
  z.object({
    kind: z.enum(["search", "zero_results"]),
    q: optionalTerm,
    category: z.enum(categories).optional(),
    state: z.enum(states).optional(),
    city: optionalTerm,
    district: optionalTerm,
    brand: brandSlug.optional(),
    budget: z
      .string()
      .regex(/^\d{1,10}$/)
      .optional(),
    investment: z.enum(investmentBands.map(({ value }) => value)).optional(),
    model: z.enum(["fofo", "foco", "cofo", "coco"]).optional(),
    availability: z.enum(["open", "closed", "unknown"]).optional(),
  }),
  z.object({
    kind: z.enum([
      "profile_view",
      "compare",
      "application_click",
      "website_click",
    ]),
    brand: brandSlug.optional(),
  }),
]);
export type AnalyticsEvent = z.infer<typeof analyticsEvent>;
export function analyticsDimensions(event: AnalyticsEvent) {
  if (event.kind === "search" || event.kind === "zero_results") {
    const { q, city, ...filters } = event;
    const filter = Object.keys(filters)
      .filter(
        (field) =>
          field !== "kind" &&
          field !== "brand" &&
          filters[field as keyof typeof filters],
      )
      .sort()
      .join(",");
    return {
      category: filters.category,
      state: filters.state,
      budget: filters.budget,
      investment: filters.investment,
      model: filters.model,
      availability: filters.availability,
      brand: filters.brand,
      keyword: safeSearchTerm(q || ""),
      city: safeSearchTerm(city || ""),
      district: safeSearchTerm(filters.district || ""),
      filter: filter.length <= 100 ? filter : undefined,
    };
  }
  return event.brand ? { brand: event.brand } : {};
}
