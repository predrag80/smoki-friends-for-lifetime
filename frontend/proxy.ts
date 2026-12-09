import { NextResponse, type NextRequest } from "next/server";

import { getApiBaseUrl } from "./app/lib/api-base-url";
import { contentSecurityPolicy, createNonce } from "./app/lib/csp";
import { SESSION_COOKIE_NAME } from "./app/lib/session-cookie";

/** Screens of a signed-in user; visitors without a session cookie go to the login page. The API still checks. */
const SIGNED_IN = ["/account", "/story", "/people", "/films", "/gallery", "/news", "/admin"];

/** Every page: the Content-Security-Policy with a new nonce, and the login redirect for signed-in screens. */
export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const signedInScreen = SIGNED_IN.some((path) => pathname === path || pathname.startsWith(`${path}/`));
  if (signedInScreen && !request.cookies.get(SESSION_COOKIE_NAME)) {
    const loginUrl = new URL("/login", request.url);
    // With the query string: /story/result?story=… must open the same story after signing in.
    loginUrl.searchParams.set("redirect", `${pathname}${search}`);
    return NextResponse.redirect(loginUrl);
  }

  const nonce = createNonce();
  const policy = contentSecurityPolicy(nonce, {
    apiOrigin: new URL(getApiBaseUrl()).origin,
    dev: process.env.NODE_ENV === "development"
  });
  // Next.js reads the nonce from the request's policy and puts it on its scripts.
  const headers = new Headers(request.headers);
  headers.set("x-nonce", nonce);
  headers.set("Content-Security-Policy", policy);
  const response = NextResponse.next({ request: { headers } });
  response.headers.set("Content-Security-Policy", policy);
  return response;
}

export const config = {
  // Pages only: not Next's static files or the files in public/ (images, the email logo, the share preview).
  matcher: ["/((?!_next/static|_next/image|favicon\\.ico|.*\\.(?:png|jpe?g|webp|svg|ico|txt|xml|woff2?)$).*)"]
};
