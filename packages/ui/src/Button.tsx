// Platform-agnostic Button — resolved to Button.web.tsx or Button.native.tsx by the bundler
// This file is the type-only contract; actual implementations are in platform files.

export type ButtonVariant = "primary" | "secondary" | "ghost" | "danger";
export type ButtonSize = "sm" | "md" | "lg";

export type ButtonProps = {
  label: string;
  onPress: () => void;
  variant?: ButtonVariant;
  size?: ButtonSize;
  disabled?: boolean;
  loading?: boolean;
};
