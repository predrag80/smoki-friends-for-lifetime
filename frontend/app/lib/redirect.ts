const BASE = "https://app.invalid";

/**
 * Only same-site paths are allowed as a post-login destination. Browsers read "/\evil.com" as "//evil.com", so the
 * path is resolved like a browser does and must stay on this site.
 */
export function safeRedirect(value: string | undefined | null, fallback = "/story"): string {
  if (!value || !value.startsWith("/") || value.startsWith("//") || /[\\\t\n\r]/.test(value)) return fallback;
  try {
    return new URL(value, BASE).origin === BASE ? value : fallback;
  } catch {
    return fallback;
  }
}
