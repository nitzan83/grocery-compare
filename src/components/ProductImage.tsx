"use client";

import { useEffect, useState } from "react";
import { productImageUrls } from "@/lib/product-image";

const SIZE_PX = {
  sm: 48,
  md: 56,
} as const;

function PlaceholderIcon({ size }: { size: number }) {
  return (
    <svg
      width={Math.round(size * 0.55)}
      height={Math.round(size * 0.55)}
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className="text-[var(--muted)]"
    >
      <rect x="4" y="7" width="16" height="13" rx="2" stroke="currentColor" strokeWidth="1.6" />
      <path
        d="M8 7V6a4 4 0 0 1 8 0v1"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
      <path d="M8 12h8" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}

export default function ProductImage({
  barcode,
  name,
  size = "sm",
}: {
  barcode: string;
  name: string;
  size?: "sm" | "md";
}) {
  const px = SIZE_PX[size];
  const urls = productImageUrls(barcode);
  const [sourceIndex, setSourceIndex] = useState(0);

  useEffect(() => {
    setSourceIndex(0);
  }, [barcode]);

  const src = urls[sourceIndex];

  return (
    <span
      data-product-image={barcode}
      className="inline-flex shrink-0 items-center justify-center overflow-hidden rounded-lg border border-[var(--line)] bg-white"
      style={{ width: px, height: px }}
    >
      {src ? (
        // Remote grocery CDNs; next/image is unnecessary for barcode thumbnails.
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={src}
          alt={name}
          width={px}
          height={px}
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          className="h-full w-full object-contain p-1"
          onError={() => setSourceIndex((current) => current + 1)}
        />
      ) : (
        <PlaceholderIcon size={px} />
      )}
    </span>
  );
}
