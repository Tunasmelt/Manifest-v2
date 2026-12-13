import type { CSSProperties } from "react";

type Size = number | string;

/** Placeholder shaped like the content it stands in for. Hidden from assistive tech. */
export function Skeleton({ width = "100%", height = 14, radius = 6, className = "", style }: {
  width?: Size;
  height?: Size;
  radius?: number;
  className?: string;
  style?: CSSProperties;
}) {
  return <span aria-hidden className={`mf-skeleton block ${className}`} style={{ width, height, borderRadius: radius, ...style }} />;
}

/** Lines of body text; the last line is shorter, like a real paragraph. */
export function SkeletonText({ lines = 3, lineHeight = 12, gap = 10 }: { lines?: number; lineHeight?: number; gap?: number }) {
  return (
    <span aria-hidden className="flex flex-col" style={{ gap }}>
      {Array.from({ length: lines }, (_, i) => (
        <Skeleton key={i} height={lineHeight} width={i === lines - 1 && lines > 1 ? "62%" : "100%"} />
      ))}
    </span>
  );
}

/** Document card placeholder: kicker, title, meta. Matches DocCard proportions. */
export function SkeletonCard() {
  return (
    <div aria-hidden className="flex flex-col gap-3 rounded-[14px] border border-ink4 bg-ink2 p-4">
      <Skeleton width={72} height={10} />
      <Skeleton width="80%" height={20} />
      <Skeleton width="55%" height={12} />
    </div>
  );
}

/** A labelled region of placeholders, announced once as loading. */
export function SkeletonList({ count = 4, label = "Loading" }: { count?: number; label?: string }) {
  return (
    <div role="status" aria-live="polite" aria-label={label} className="flex flex-col gap-3">
      {Array.from({ length: count }, (_, i) => (
        <SkeletonCard key={i} />
      ))}
    </div>
  );
}
