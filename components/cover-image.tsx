"use client";
import Image from "next/image";
import { useState } from "react";
import type { Cover, Placeholder } from "@/lib/covers";
import { categoryArt } from "@/lib/category-art";

export function CoverImage({
  cover,
  fallback,
  sizes,
  showCredit = false,
  compact = false,
}: {
  cover: Cover;
  fallback: Placeholder;
  sizes: string;
  showCredit?: boolean;
  compact?: boolean;
}) {
  const [failed, setFailed] = useState("");
  const image: Cover =
    cover.kind === "photo" && cover.src === failed ? fallback : cover;

  if (image.kind === "placeholder") {
    const art = compact ? undefined : categoryArt(image.category);
    return (
      <span className={"brand-mark" + (compact ? " compact" : "")}>
        {art && (
          <Image
            className="brand-mark-art"
            src={art}
            alt=""
            aria-hidden="true"
            width={160}
            height={160}
            sizes="120px"
          />
        )}
        <span className="brand-mark-letters" aria-hidden="true">
          {image.monogram}
        </span>
        {!compact && <span className="brand-mark-note">{image.label}</span>}
      </span>
    );
  }

  const remote = image.src.startsWith("https://");
  return (
    <>
      <Image
        fill
        sizes={sizes}
        src={image.src}
        alt={image.alt}
        style={{ objectFit: "cover" }}
        unoptimized={remote}
        referrerPolicy={remote ? "no-referrer" : undefined}
        onError={image === cover ? () => setFailed(image.src) : undefined}
      />
      {showCredit &&
        (image.source ? (
          <a
            className="cover-credit"
            target="_blank"
            rel="noreferrer"
            href={image.source}
          >
            {image.credit || "Image source"}
          </a>
        ) : (
          <span className="cover-credit">
            {image.credit || "Brand photograph"}
          </span>
        ))}
    </>
  );
}
