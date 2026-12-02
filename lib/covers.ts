import manifest from "@/data/covers.json";
import type { Brand } from "./catalog";

export type Cover = {
  src: string;
  alt: string;
  source?: string;
  credit?: string;
};
const sourced: Record<string, Omit<Cover, "src">> = manifest;

export function defaultCover(
  b: Pick<Brand, "category" | "subcategory">,
): Cover {
  if (b.category === "Education")
    return {
      src: "/images/education.webp",
      alt: "Editorial illustration of a classroom",
    };
  if (b.category === "Food & Beverage")
    return {
      src: "/images/cafe.webp",
      alt: "Editorial illustration of a café",
    };
  if (/eyewear/i.test(b.subcategory || ""))
    return {
      src: "/images/eyewear.webp",
      alt: "Editorial illustration of an eyewear shop",
    };
  return {
    src: "/images/hero.webp",
    alt: "Editorial illustration of an Indian shopping street",
  };
}

export function brandCover(
  b: Pick<Brand, "slug" | "cover" | "category" | "subcategory">,
): Cover {
  if (b.cover) return b.cover;
  if (Object.hasOwn(sourced, b.slug))
    return { ...sourced[b.slug], src: "/images/brands/" + b.slug + ".webp" };
  return defaultCover(b);
}
