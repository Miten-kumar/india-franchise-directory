"use client";
import Image from "next/image";
import { useState } from "react";

export function BrandLogo({
  src,
  size,
  alt = "",
}: {
  src: string;
  size: number;
  alt?: string;
}) {
  const [failed, setFailed] = useState("");
  if (src === failed) return null;
  return (
    <Image
      className="brand-logo"
      src={src}
      alt={alt}
      width={size}
      height={size}
      unoptimized
      referrerPolicy="no-referrer"
      onError={() => setFailed(src)}
    />
  );
}
