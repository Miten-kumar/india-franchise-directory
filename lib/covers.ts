import manifest from "@/data/covers.json";
import type { Brand } from "./catalog";

/**
 * A profile shows a picture only when the brand itself published it and we can
 * cite the page it came from — a researched photograph on file, or the image the
 * brand offers to anyone sharing one of its own pages. Everything else gets a
 * monogram placeholder that cannot be mistaken for the brand's own premises.
 * Generic category photographs are never used as a brand cover: an unlabelled
 * storefront under a brand name reads as a documented outlet, which is a claim
 * the sources do not support. The distinction is who published the picture, not
 * how good it looks.
 */
export type Photo = {
  kind: "photo";
  src: string;
  alt: string;
  source?: string;
  credit?: string;
};
export type Placeholder = {
  kind: "placeholder";
  monogram: string;
  label: string;
  /** Parent category, used only to pick the decorative illustration behind the
   * monogram. The artwork is generic FranchiseDekho illustration, never a
   * photograph, and the placeholder keeps saying so. */
  category?: string;
};
export type Cover = Photo | Placeholder;

const sourced: Record<string, Omit<Photo, "kind" | "src">> = manifest;

export function monogram(name: string) {
  const all = name
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()
    .split(" ")
    .filter(Boolean);
  // A stray single letter is usually a possessive — Giani’s, Domino’s — not a
  // second word, so it should not become the second initial.
  const words = all.filter((w) => w.length > 1);
  const parts = words.length ? words : all;
  if (!parts.length) return "—";
  const letters =
    parts.length > 1 ? parts[0][0] + parts[1][0] : parts[0].slice(0, 2);
  return letters.toLocaleUpperCase("en-IN");
}

export function placeholderCover(
  b: Pick<Brand, "name"> & { category?: string },
): Placeholder {
  return {
    kind: "placeholder",
    monogram: monogram(b.name),
    label: "No brand image on file",
    ...(b.category ? { category: b.category } : {}),
  };
}

export function brandCover(
  b: Pick<Brand, "slug" | "name"> & {
    cover?: Brand["cover"];
    category?: string;
  },
): Cover {
  if (b.cover?.src) return { kind: "photo", ...b.cover };
  if (Object.hasOwn(sourced, b.slug))
    return {
      kind: "photo",
      ...sourced[b.slug],
      src: "/images/brands/" + b.slug + ".webp",
    };
  return placeholderCover(b);
}

/** The absolute URL of a brand's own photograph, for social cards. Absent when
 * we hold no photograph: a generic image would misrepresent the brand. */
export function coverImageUrl(
  b: Pick<Brand, "slug" | "name"> & { cover?: Brand["cover"] },
) {
  const cover = brandCover(b);
  return cover.kind === "photo" ? cover : null;
}
