"use client";
import Image from "next/image";
import { useState } from "react";
import type { Cover } from "@/lib/covers";

export function CoverImage({
  cover,
  fallback,
  sizes,
  showCredit = false,
}: {
  cover: Cover;
  fallback: Cover;
  sizes: string;
  showCredit?: boolean;
}) {
  const [failed, setFailed] = useState("");
  const image = cover.src === failed ? fallback : cover;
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
        onError={image === cover ? () => setFailed(cover.src) : undefined}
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
          <span className="cover-credit">Editorial illustration</span>
        ))}
    </>
  );
}
