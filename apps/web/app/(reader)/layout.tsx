/**
 * Reader layout — full-viewport, no AppNav chrome.
 * No auth requirement: public documents and draft-token links are accessible unauthenticated.
 */
export default function ReaderGroupLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
