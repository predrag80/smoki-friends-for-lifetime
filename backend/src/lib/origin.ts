const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

/**
 * CSRF guard for the cookie session: a request that changes something and comes from a browser page (it has an Origin
 * header) must come from the app. SameSite=Lax already stops other sites, but not other subdomains of the same site,
 * and a form can post without a CORS preflight. Requests without Origin (mail clients' one-click unsubscribe, servers)
 * are allowed; with no configured origins (local runs without CORS_ORIGINS) nothing is checked.
 */
export function isAllowedOrigin(method: string, origin: string | undefined, allowed: ReadonlySet<string>): boolean {
  if (SAFE_METHODS.has(method.toUpperCase()) || origin === undefined || allowed.size === 0) return true;
  return allowed.has(origin);
}
