import {
  BookOpen,
  BriefcaseBusiness,
  ChevronRight,
  Ellipsis,
  HeartPulse,
  IndianRupee,
  MapPin,
  ShoppingBag,
  Utensils,
  BookOpenCheck,
  BadgeCheck,
  CalendarDays,
} from "lucide-react";
import { CoverImage } from "./cover-image";
import { brandCover, defaultCover } from "@/lib/covers";
import Link from "next/link";
import {
  categories,
  investment,
  displayDate,
  slugify,
  type Brand,
  type CardBrand,
} from "@/lib/catalog";
import { CompareButton } from "./compare";
export const catIcons = [
  Utensils,
  ShoppingBag,
  BookOpen,
  HeartPulse,
  BriefcaseBusiness,
  Ellipsis,
];
export function CategoryTiles() {
  return (
    <div className="category-grid">
      {categories.map((c, i) => {
        const Icon = catIcons[i];
        return (
          <Link
            className={"cat-tile cat-" + i}
            key={c}
            href={"/directory?category=" + encodeURIComponent(c)}
          >
            <span className="tile-icon">
              <Icon size={23} strokeWidth={1.8} />
            </span>
            <strong>{c}</strong>
            <ChevronRight className="cat-chevron" size={15} />
          </Link>
        );
      })}
    </div>
  );
}
export function SourceLabel({ b }: { b: CardBrand }) {
  return (
    <span className="source-label">
      {b.confirmation ? <BadgeCheck size={14} /> : <BookOpenCheck size={14} />}{" "}
      {b.confirmation
        ? "Brand verified"
        : b.reviewed
          ? "Official source checked"
          : "First-party sources"}
    </span>
  );
}
export function BrandCard({ b }: { b: CardBrand }) {
  const i = categories.indexOf(b.category),
    Icon = catIcons[i],
    m = b.models.find(
      (m) => m.minInvestment != null || m.maxInvestment != null,
    );
  return (
    <article className={"brand-card cat-" + i}>
      <div className="brand-art">
        <Link
          href={"/brands/" + b.slug}
          aria-label={"View " + b.name + " profile"}
        >
          <CoverImage
            cover={brandCover(b)}
            fallback={defaultCover(b)}
            sizes="(max-width:700px) 95vw, 33vw"
          />
        </Link>
        <Link
          className="photo-label"
          href={"/categories/" + slugify(b.category)}
        >
          <Icon size={13} />
          {b.category}
        </Link>
        <CompareButton slug={b.slug} compact />
      </div>
      <div className="card-body">
        <span className="card-kicker">{b.subcategory || b.category}</span>
        <h3>
          <Link href={"/brands/" + b.slug}>{b.name}</Link>
        </h3>
        <div className="card-meta">
          <MapPin size={15} />
          {b.origin || "Origin unconfirmed"}
        </div>
        <div className="card-invest">
          <IndianRupee size={15} />
          {m ? investment(m) : "Investment undisclosed"}
        </div>
        <div className="card-foot">
          <SourceLabel b={b} />
          <Link aria-label={"View " + b.name} href={"/brands/" + b.slug}>
            <ChevronRight size={17} />
          </Link>
        </div>
      </div>
    </article>
  );
}
export function Recent({ brands }: { brands: Brand[] }) {
  return (
    <div className="recent-list">
      {brands.map((b) => (
        <Link href={"/brands/" + b.slug} key={b.slug}>
          <span className={"small-mark cat-" + categories.indexOf(b.category)}>
            <CoverImage
              cover={brandCover(b)}
              fallback={defaultCover(b)}
              sizes="36px"
            />
          </span>
          <span className="recent-title">
            <b>{b.name}</b>
            <small>{b.subcategory || b.category}</small>
          </span>
          <span className="recent-date">
            <CalendarDays size={15} />
            {displayDate(b.updated)}
          </span>
          <ChevronRight size={16} />
        </Link>
      ))}
    </div>
  );
}

export function PreviewCard({
  b,
}: {
  b: Pick<Brand, "slug" | "name" | "category">;
}) {
  const cover = defaultCover(b);
  const href = "/brands/" + b.slug;
  return (
    <article className={"brand-card cat-" + categories.indexOf(b.category)}>
      <div className="brand-art">
        <Link href={href} aria-label={"View " + b.name + " preview"}>
          <CoverImage
            cover={cover}
            fallback={cover}
            sizes="(max-width:700px) 95vw, 33vw"
          />
        </Link>
      </div>
      <div className="card-body">
        <span className="card-kicker">{b.category}</span>
        <h3>
          <Link href={href}>{b.name}</Link>
        </h3>
        <div className="card-foot">
          <span>Research preview</span>
          <Link href={href} aria-label={"View " + b.name}>
            <ChevronRight size={17} />
          </Link>
        </div>
      </div>
    </article>
  );
}
