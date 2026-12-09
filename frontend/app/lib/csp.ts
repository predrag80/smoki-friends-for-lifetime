/**
 * Content-Security-Policy of every page (set by proxy.ts with a new nonce per request; Next.js puts the nonce on its
 * own scripts). Scripts only from the app with that nonce, so an injected script does not run; photos, videos and API
 * calls only from the app and the API; no plugins, no framing, forms only to the app.
 * Styles allow inline `style` attributes (progress bars, the error page): they cannot run code.
 */
export function contentSecurityPolicy(nonce: string, options: { apiOrigin: string; dev: boolean }): string {
  const api = options.apiOrigin;
  const directives = [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${options.dev ? " 'unsafe-eval'" : ""}`,
    "style-src 'self' 'unsafe-inline'",
    `img-src 'self' blob: data: ${api}`,
    `media-src 'self' blob: ${api}`,
    `connect-src 'self' ${api}${options.dev ? " ws:" : ""}`,
    "font-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    ...(api.startsWith("https://") ? ["upgrade-insecure-requests"] : [])
  ];
  return directives.join("; ");
}

/** A fresh random nonce (base64) for one response. */
export function createNonce(): string {
  return btoa(crypto.randomUUID());
}
