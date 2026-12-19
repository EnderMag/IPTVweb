"use client";

import { useState, type ReactNode } from "react";

interface MediaPosterProps {
  src?: string | null;
  alt: string;
  className?: string;
  fallback: ReactNode;
}

export function resolveImageSrc(src?: string | null): string | null {
  if (!src) return null;
  const trimmed = src.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith("/") || trimmed.startsWith("data:")) {
    return trimmed;
  }
  if (/^http:\/\//i.test(trimmed)) {
    return `/api/image?url=${encodeURIComponent(trimmed)}`;
  }
  return trimmed;
}

export function MediaPoster({
  src,
  alt,
  className = "h-full w-full object-cover",
  fallback,
}: MediaPosterProps) {
  const [failed, setFailed] = useState(false);
  const [usedProxyFallback, setUsedProxyFallback] = useState(false);

  const initialSrc = resolveImageSrc(src);
  const finalSrc =
    usedProxyFallback && src && /^https?:\/\//i.test(src.trim())
      ? `/api/image?url=${encodeURIComponent(src.trim())}`
      : initialSrc;

  if (!finalSrc || failed) {
    return <>{fallback}</>;
  }

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={finalSrc}
      alt={alt}
      loading="lazy"
      referrerPolicy="no-referrer"
      className={className}
      onError={() => {
        if (
          !usedProxyFallback &&
          src &&
          /^https:\/\//i.test(src.trim())
        ) {
          setUsedProxyFallback(true);
        } else {
          setFailed(true);
        }
      }}
    />
  );
}
