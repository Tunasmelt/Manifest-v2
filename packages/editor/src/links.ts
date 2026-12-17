// FEAT-046: link marks accept only web and mail addresses.
const SAFE_PROTOCOLS = new Set(["http:", "https:", "mailto:"]);

/** True for an absolute `http:`, `https:` or `mailto:` address. */
export function isSafeLinkHref(href: string): boolean {
  const value = String(href ?? "").trim();
  if (!value || /[\u0000-\u001f\u007f]/.test(value)) return false;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  return SAFE_PROTOCOLS.has(url.protocol);
}
