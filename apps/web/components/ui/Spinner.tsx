/** Small gold arc for short, unknown waits. Decorative unless `label` is given. */
export function Spinner({ size = 16, label, className = "" }: { size?: number; label?: string; className?: string }) {
  return (
    <span
      className={`mf-spinner text-gold ${className}`}
      style={{ ["--mf-spinner-size" as string]: `${size}px` }}
      {...(label ? { role: "status", "aria-label": label } : { "aria-hidden": true })}
    />
  );
}
