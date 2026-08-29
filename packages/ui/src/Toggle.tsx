// Three-state toggle for the content pipeline
// Resolved to Toggle.web.tsx or Toggle.native.tsx by bundler
export type ContentState = "private" | "draft" | "public";

export type ToggleProps = {
  value: ContentState;
  onChange: (state: ContentState) => void;
  disabled?: boolean;
};
