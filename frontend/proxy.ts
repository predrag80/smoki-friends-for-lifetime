import { NextResponse, type NextRequest } from "next/server";

import { SESSION_COOKIE_NAME } from "./app/lib/session-cookie";

/** Sends visitors without a session cookie to the login page. The API still checks the session. */
export function proxy(request: NextRequest) {
  if (request.cookies.get(SESSION_COOKIE_NAME)) {
    return NextResponse.next();
  }

  const loginUrl = new URL("/login", request.url);
  // With the query string: /story/result?story=… must open the same story after signing in.
  loginUrl.searchParams.set("redirect", `${request.nextUrl.pathname}${request.nextUrl.search}`);
  return NextResponse.redirect(loginUrl);
}

export const config = {
  matcher: ["/account/:path*", "/story/:path*", "/people/:path*", "/films/:path*", "/gallery/:path*", "/news/:path*", "/admin/:path*"]
};
