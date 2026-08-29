import type { InputProps } from "./Input";

export function Input({
  value,
  onChange,
  placeholder,
  label,
  error,
  type = "text",
  disabled = false,
}: InputProps) {
  return (
    <div className="flex flex-col gap-1.5">
      {label && (
        <label className="text-sm font-medium text-ink">{label}</label>
      )}
      <input
        type={type}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        disabled={disabled}
        className={[
          "w-full rounded-lg border px-3.5 py-2.5 text-base text-ink bg-paper",
          "placeholder:text-muted/60 outline-none transition-colors",
          "focus:ring-2 focus:ring-accent focus:border-accent",
          "disabled:opacity-40 disabled:cursor-not-allowed",
          error ? "border-error" : "border-border",
        ].join(" ")}
      />
      {error && (
        <p className="text-xs text-error">{error}</p>
      )}
    </div>
  );
}
