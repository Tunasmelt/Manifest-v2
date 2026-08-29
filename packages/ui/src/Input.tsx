// Resolved to Input.web.tsx or Input.native.tsx by bundler
export type InputProps = {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  label?: string;
  error?: string;
  type?: "text" | "email" | "password";
  disabled?: boolean;
};
