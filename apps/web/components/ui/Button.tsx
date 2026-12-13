"use client";

import type { ButtonHTMLAttributes, ReactNode } from "react";
import { useLoadingIndicator } from "@/hooks/use-loading-indicator";
import { Spinner } from "./Spinner";

export type ButtonVariant = "primary" | "secondary" | "ghost" | "danger";
export type ButtonSize = "sm" | "md" | "lg";

const variants: Record<ButtonVariant, string> = {
  primary: "bg-gold text-ink border-gold hover:bg-gold-dim",
  secondary: "bg-transparent text-paper border-ink-line hover:bg-ink3",
  ghost: "bg-transparent text-gold border-transparent hover:bg-ink3",
  danger: "bg-[#9e3f27] text-paper border-[#9e3f27] hover:bg-[#83321f]",
};

const sizes: Record<ButtonSize, string> = {
  sm: "min-h-9 px-3 text-[13px] rounded-[10px]",
  md: "min-h-12 px-5 text-[15px] rounded-[14px]",
  lg: "min-h-14 px-6 text-[17px] rounded-[14px]",
};

export type ButtonProps = Omit<ButtonHTMLAttributes<HTMLButtonElement>, "children"> & {
  children: ReactNode;
  variant?: ButtonVariant;
  size?: ButtonSize;
  /** Work started by this button is in flight. The label keeps its width; a spinner appears after 150 ms. */
  busy?: boolean;
  /** Screen-reader text while busy, e.g. "Publishing". */
  busyLabel?: string;
};

/**
 * Pressable feedback (scale 0.97), keyboard focus ring, and a busy state that
 * never changes the button's size. Disabled while busy so it cannot double-submit.
 */
export function Button({ children, variant = "primary", size = "md", busy = false, busyLabel, className = "", disabled, type = "button", ...rest }: ButtonProps) {
  const { visible } = useLoadingIndicator(busy);
  return (
    <button
      {...rest}
      type={type}
      disabled={disabled || busy}
      aria-busy={visible || undefined}
      className={`mf-press mf-busy inline-flex items-center justify-center border font-medium ${sizes[size]} ${variants[variant]} ${className}`}
    >
      <span className="mf-busy-label inline-flex items-center gap-2">{children}</span>
      <span className="mf-busy-spinner" aria-hidden={!visible}>
        <Spinner size={size === "sm" ? 14 : 16} {...(visible && busyLabel ? { label: busyLabel } : {})} />
      </span>
    </button>
  );
}
