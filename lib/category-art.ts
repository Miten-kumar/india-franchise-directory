import { categories } from "./catalog";

/**
 * Transparent FranchiseDekho illustrations, one per parent category. They are
 * drawn artwork, never photographs of a listed brand's premises, and they are
 * only ever used to label a category or to stand in for a missing brand photo
 * alongside the monogram that says no brand image is on file.
 */
const art: Record<string, string> = {
  "Food & Beverage": "/images/categories/food-beverage.webp",
  Retail: "/images/categories/retail.webp",
  Education: "/images/categories/education.webp",
  "Health & Wellness": "/images/categories/health-wellness.webp",
  Services: "/images/categories/services.webp",
  Other: "/images/categories/other.webp",
};

export const categoryArt = (category: string | undefined) =>
  category && Object.hasOwn(art, category) ? art[category] : undefined;

export const categoryArtwork = categories.map((category) => ({
  category,
  src: art[category],
}));
