/** Gold progress strip. Pass `value` (0–1) when progress is known; omit it for an indeterminate sweep. */
export function ProgressBar({ value, label, height = 2, className = "" }: {
  value?: number;
  label: string;
  height?: number;
  className?: string;
}) {
  const known = typeof value === "number" && Number.isFinite(value);
  const clamped = known ? Math.min(1, Math.max(0, value)) : 0;
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      {...(known ? { "aria-valuenow": Math.round(clamped * 100) } : {})}
      data-indeterminate={known ? undefined : "true"}
      className={`mf-progress ${className}`}
      style={{ ["--mf-progress" as string]: clamped, ["--mf-progress-height" as string]: `${height}px` }}
    >
      <span />
    </div>
  );
}
