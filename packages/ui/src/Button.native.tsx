import { Pressable, Text, ActivityIndicator } from "react-native";
import type { ButtonProps } from "./Button";

const variantClasses: Record<NonNullable<ButtonProps["variant"]>, string> = {
  primary: "bg-accent",
  secondary: "bg-transparent border border-border",
  ghost: "bg-transparent",
  danger: "bg-error",
};

const labelClasses: Record<NonNullable<ButtonProps["variant"]>, string> = {
  primary: "text-paper",
  secondary: "text-ink",
  ghost: "text-muted",
  danger: "text-paper",
};

const sizeClasses: Record<NonNullable<ButtonProps["size"]>, string> = {
  sm: "px-3 py-1.5",
  md: "px-4 py-2",
  lg: "px-6 py-3",
};

export function Button({
  label,
  onPress,
  variant = "primary",
  size = "md",
  disabled = false,
  loading = false,
}: ButtonProps) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled || loading}
      className={[
        "items-center justify-center rounded-lg min-w-11 min-h-11",
        variantClasses[variant],
        sizeClasses[size],
        disabled || loading ? "opacity-40" : "",
      ].join(" ")}
    >
      {loading ? (
        <ActivityIndicator color={variant === "secondary" || variant === "ghost" ? "#1A1A1A" : "#FAFAF8"} />
      ) : (
        <Text className={["font-medium text-base", labelClasses[variant]].join(" ")}>
          {label}
        </Text>
      )}
    </Pressable>
  );
}
