import Link from "next/link";
import { ArrowUpRight, ChevronRight, Globe } from "lucide-react";
import { categories, slugify } from "@/lib/catalog";
import { placeholderCover } from "@/lib/covers";
import type { BrandPreview } from "@/lib/db";
import { CoverImage } from "./cover-image";

export function PreviewProfile({ brand }: { brand: BrandPreview }) {
  const cover = placeholderCover(brand);
  const categoryPath = "/categories/" + slugify(brand.category);
  return (
    <div className="container page">
      <div className="crumb">
        <Link href="/directory">Directory</Link>
        <ChevronRight size={14} />
        <Link href={categoryPath}>{brand.category}</Link>
      </div>
      <section className="profile-header">
        <div className="detail-intro">
          <span className="pill">Research preview</span>
          <h1>{brand.name}</h1>
          <p className="page-intro">
            We’re checking whether {brand.name} operates a franchise programme
            in India. Investment, fees and open territories are unconfirmed.
          </p>
          {brand.website && (
            <a
              className="btn"
              href={brand.website}
              target="_blank"
              rel="noreferrer"
            >
              <Globe size={16} /> Visit listed website{" "}
              <ArrowUpRight size={16} />
            </a>
          )}
        </div>
        <div
          className={"profile-cover cat-" + categories.indexOf(brand.category)}
        >
          <CoverImage
            cover={cover}
            fallback={cover}
            sizes="(max-width:700px) 95vw, 40vw"
            showCredit
          />
        </div>
      </section>
      <div className="panel stack">
        <h2>Represent {brand.name}?</h2>
        <p>
          Share the official franchise details, suggest a correction or request
          removal.
        </p>
        <div className="row">
          <Link
            className="btn secondary"
            href={"/brands/" + brand.slug + "/review"}
          >
            Review this listing
          </Link>
          <Link className="text-link" href={categoryPath}>
            Explore {brand.category}
          </Link>
        </div>
      </div>
    </div>
  );
}
