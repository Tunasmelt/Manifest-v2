// Resolved to Text.web.tsx or Text.native.tsx by bundler
export type TextVariant = "h1" | "h2" | "h3" | "body" | "label" | "caption";

export type TextProps = {
  children: React.ReactNode;
  variant?: TextVariant;
  muted?: boolean;
  className?: string;
};
