import { z } from "zod";
import { categories } from "./catalog";

export const contactEmail = "mitup7869@gmail.com";
export const submissionImageTypes = ["image/png", "image/jpeg", "image/webp"];
export const submissionImageMaxBytes = 1_572_864;
export const contactTopics = {
  general: "General enquiries",
  correction: "Incorrect franchise information",
  listing: "Brand listing requests",
  partnership: "Business partnerships",
  franchise: "Franchise enquiries",
  technical: "Technical issues",
  feedback: "Feedback and suggestions",
};
export const waitlistTopics = {
  list: "List a franchise brand",
  book: "Book a franchise",
  buy: "Buy a franchise",
  sell: "Sell an existing franchise",
  owner: "Brand owner registration",
  marketplace: "Marketplace access",
};

const field = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((value) => value || undefined)
    .optional();
const common = {
  name: z.string().trim().min(1).max(160),
  email: z.string().trim().toLowerCase().pipe(z.email().max(254)),
};
export const contactSchema = z.object({
  ...common,
  category: z.enum(Object.keys(contactTopics)),
  message: z.string().trim().min(10).max(4000),
});
export const waitlistSchema = z.object({
  ...common,
  category: z.enum(Object.keys(waitlistTopics)),
  phone: z
    .string()
    .trim()
    .regex(/^$|^\+?[0-9 ()-]{7,24}$/)
    .optional()
    .transform((value) => value || undefined),
  brand: field(160),
  city: field(120),
  reason: field(1000),
  budget: z
    .string()
    .trim()
    .regex(/^\d{0,12}$/)
    .optional()
    .transform((value) => (value ? Number(value) : undefined))
    .pipe(z.number().int().nonnegative().max(100_000_000_000).optional()),
});

const money = z
  .string()
  .trim()
  .regex(/^$|^\d{1,12}$/)
  .optional()
  .transform((value) => (value ? Number(value) : undefined))
  .pipe(z.number().int().nonnegative().max(100_000_000_000).optional());
const count = z
  .string()
  .trim()
  .regex(/^$|^\d{1,7}$/)
  .optional()
  .transform((value) => (value ? Number(value) : undefined))
  .pipe(z.number().int().nonnegative().max(1_000_000).optional());
export const brandListingSchema = z.object({
  ...common,
  phone: z
    .string()
    .trim()
    .regex(/^$|^\+?[0-9 ()-]{7,24}$/)
    .optional()
    .transform((value) => value || undefined),
  brand: z.string().trim().min(1).max(160),
  website: z
    .string()
    .trim()
    .max(300)
    .regex(/^$|^https?:\/\/.+/)
    .optional()
    .transform((value) => value || undefined),
  category: z.enum(categories),
  originCity: field(120),
  originState: field(120),
  minInvestment: money,
  maxInvestment: money,
  franchiseFee: money,
  area: field(120),
  outletsCount: count,
  message: field(2000),
});
