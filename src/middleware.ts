import { NextResponse, type NextRequest } from "next/server";

import {
  authorizeDeskRequest,
  DESK_AUTH_COOKIE,
  deskAuthEnabled,
} from "@/lib/desk-auth";

/** Public paths when desk auth is enabled. */
const PUBLIC_PATHS = [
  "/login",
  "/api/auth/login",
  "/api/auth/logout",
  "/api/auth/status",
  "/api/trade-in/estimate",
  "/api/trade-in/identify",
  "/api/trade-in/submit",
  "/manifest.webmanifest",
  "/sw.js",
  "/icon-192",
  "/icon-512",
  "/apple-icon",
];

export async function middleware(request: NextRequest) {
  if (!deskAuthEnabled()) {
    return NextResponse.next();
  }

  const { pathname } = request.nextUrl;

  // Public trade-in form only — inbox stays auth-gated.
  if (pathname === "/trade-in" || pathname === "/api/trade-in/estimate" || pathname === "/api/trade-in/identify" || pathname === "/api/trade-in/submit") {
    return NextResponse.next();
  }
  // HEIC→JPEG converter used by the public trade-in form (must not require desk login).
  if (pathname === "/vendor/heic2any.min.js" || pathname.startsWith("/vendor/")) {
    return NextResponse.next();
  }
  // Do not treat /trade-in/inbox as public via startsWith(/trade-in)
  if (PUBLIC_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`))) {
    return NextResponse.next();
  }

  // Static / Next internals
  if (
    pathname.startsWith("/_next") ||
    pathname.startsWith("/favicon") ||
    pathname.endsWith(".ico") ||
    pathname.endsWith(".png") ||
    pathname.endsWith(".svg")
  ) {
    return NextResponse.next();
  }

  const ok = await authorizeDeskRequest({
    cookieToken: request.cookies.get(DESK_AUTH_COOKIE)?.value,
    authorizationHeader: request.headers.get("authorization"),
  });

  if (ok) return NextResponse.next();

  if (pathname.startsWith("/api/")) {
    return NextResponse.json(
      { error: "Unauthorized — sign in at /login or send Authorization: Bearer <DESK_AUTH_SECRET>." },
      { status: 401 },
    );
  }

  const login = new URL("/login", request.url);
  login.searchParams.set("next", pathname);
  return NextResponse.redirect(login);
}

export const config = {
  matcher: ["/((?!_next/static|_next/image).*)"],
};
