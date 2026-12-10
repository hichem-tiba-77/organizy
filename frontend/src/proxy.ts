import { NextResponse, type NextRequest } from "next/server";

// Name of the httpOnly session cookie set by FastAPI (Settings.session_cookie_name).
const SESSION_COOKIE = "organizy_session";

/**
 * A fast first gate: no session cookie means "go to /login". It can't tell
 * whether the cookie is still valid; the API is the real gate (any 401 sends
 * the app to /login too).
 */
export function proxy(request: NextRequest) {
  if (request.cookies.has(SESSION_COOKIE)) return NextResponse.next();
  const url = request.nextUrl.clone();
  const next = request.nextUrl.pathname + request.nextUrl.search;
  url.pathname = "/login";
  url.search = next === "/" ? "" : `?next=${encodeURIComponent(next)}`;
  return NextResponse.redirect(url);
}

export const config = {
  // Everything except the login page, the API proxy, Next internals, PWA files
  // and the dev-only reference pages.
  matcher: [
    "/((?!(?:login|api|health|_next|icons|design|dev)(?:/|$)|favicon\\.ico|manifest\\.webmanifest|sw\\.js).*)",
  ],
};
