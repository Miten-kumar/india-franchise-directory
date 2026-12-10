import Image from "next/image";
import { BrandLogo } from "@/components/brand-logo";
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
  CircleDashed,
} from "lucide-react";
import { CoverImage } from "./cover-image";
import { categoryArt } from "@/lib/category-art";
import { brandCover, placeholderCover } from "@/lib/covers";
import Link from "next/link";
import {
  categories,
  investment,
  displayDate,
  verification,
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
const brandCount = new Intl.NumberFormat("en-IN");
export function CategoryTiles({ counts }: { counts?: Record<string, number> }) {
  return (
    <div className="category-grid">
      {categories.map((c, i) => {
        const total = counts?.[c];
        const art = categoryArt(c);
        return (
          <Link
            className={"cat-tile cat-" + i}
            key={c}
            href={"/categories/" + slugify(c)}
          >
            <span className="tile-art">
              {art && (
                <Image
                  src={art}
                  alt=""
                  aria-hidden="true"
                  width={128}
                  height={128}
                  sizes="(max-width: 700px) 64px, 112px"
                />
              )}
            </span>
            <span className="tile-text">
              <strong>{c}</strong>
              {total !== undefined && (
                <small>
                  {brandCount.format(total)} {total === 1 ? "brand" : "brands"}
                </small>
              )}
            </span>
          </Link>
        );
      })}
    </div>
  );
}
export function SourceLabel({ b }: { b: CardBrand }) {
  const standing = verification(b);
  return (
    <span className={"source-label standing-" + standing}>
      {standing === "confirmed" ? (
        <BadgeCheck size={14} />
      ) : standing === "verified" ? (
        <BookOpenCheck size={14} />
      ) : (
        <CircleDashed size={14} />
      )}{" "}
      {standing === "confirmed"
        ? "Brand verified"
        : standing === "verified"
          ? "Official source checked"
          : "Unverified · identity only"}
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
            fallback={placeholderCover(b)}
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
      </div>
      <div className="card-body">
        <span className="card-kicker">{b.subcategory || b.category}</span>
        <h3 className="brand-card-title">
          {b.logo && <BrandLogo src={b.logo.src} size={36} />}
          <Link href={"/brands/" + b.slug}>{b.name}</Link>
        </h3>
        <div className="card-meta">
          <MapPin size={15} />
          {b.origin || "Origin not documented"}
        </div>
        <div className="card-invest">
          <IndianRupee size={15} />
          {m ? investment(m) : "Investment not documented"}
        </div>
        <div className="card-meta">
          <SourceLabel b={b} />
        </div>
        <hr className="card-divider" />
        <div className="card-foot">
          <Link
            className="card-explore"
            aria-label={"View " + b.name}
            href={"/brands/" + b.slug}
          >
            Explore opportunity <ChevronRight size={16} />
          </Link>
          <CompareButton slug={b.slug} inline />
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
              fallback={placeholderCover(b)}
              sizes="36px"
              compact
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
  const cover = placeholderCover(b);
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
        <p className="card-note">
          Identity confirmed from a listed source. Franchise terms, investment
          and territories are still being checked.
        </p>
        <hr className="card-divider" />
        <div className="card-foot">
          <span className="subtle">Research preview</span>
          <Link
            className="card-explore"
            href={href}
            aria-label={"View " + b.name}
          >
            View preview <ChevronRight size={16} />
          </Link>
        </div>
      </div>
    </article>
  );
}
