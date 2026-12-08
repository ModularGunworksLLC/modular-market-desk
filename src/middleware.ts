import { NextResponse, type NextRequest } from "next/server";

import { DESK_AUTH_COOKIE, DESK_USER_COOKIE, deskAuthEnabled, getDeskAuthContext } from "@/lib/desk-auth";

const PUB = [
  "/",
  "/pricing",
  "/api/evaluate",
  "/api/catalogs/lookup",
  "/api/identify",
  "/api/oa",
  "/login",
  "/trade-in",
  "/api/auth",
  "/api/paypal/webhook",
  "/api/trade-in/estimate",
  "/api/trade-in/identify",
  "/api/trade-in/submit",
  "/vendor",
  "/manifest.webmanifest",
  "/sw.js",
  "/icon-192",
  "/icon-512",
  "/apple-icon",
];

const USER_OK = [
  "/",
  "/evaluate",
  "/profile",
  "/pricing",
  "/trade-in/batch",
  "/api/evaluate",
  "/api/catalogs",
  "/api/identify",
  "/api/oa",
  "/api/stolen-check",
  "/api/trade-in/batch",
  "/api/paypal",
  "/api/account",
];

export async function middleware(req: NextRequest) {
  if (!deskAuthEnabled()) return NextResponse.next();

  const { pathname: p } = req.nextUrl;

  if (p.startsWith("/_next") || p.startsWith("/favicon") || /\.(ico|png|svg)$/.test(p)) return NextResponse.next();

  if (p !== "/trade-in/inbox" && p !== "/trade-in/batch" && PUB.some((x) => p === x || p.startsWith(x + "/"))) {
    return NextResponse.next();
  }

  const ctx = await getDeskAuthContext({
    cookieToken: req.cookies.get(DESK_AUTH_COOKIE)?.value,
    userCookie: req.cookies.get(DESK_USER_COOKIE)?.value,
    authorizationHeader: req.headers.get("authorization"),
  });

  if (!ctx.ok) {
    return p.startsWith("/api/")
      ? NextResponse.json({ error: "Unauthorized" }, { status: 401 })
      : NextResponse.redirect(new URL(`/login?tab=request&next=${encodeURIComponent(p)}`, req.url));
  }

  const dealerCatalogOk = ctx.user?.dealerId ? ["/catalog", "/api/catalogs/search"] : [];
  const dealerAdminOk =
    ctx.user?.dealerId && ctx.user?.orgRole === "dealer_admin"
      ? ["/admin/users", "/api/admin/users", "/api/admin/orgs", "/api/catalogs/import", "/api/catalogs/vendor"]
      : [];
  const dealerOk = [...dealerCatalogOk, ...dealerAdminOk];

  const userAllowed = USER_OK.some((x) => p === x || p.startsWith(x + "/"));
  const proAllowed = [
    ...USER_OK,
    "/",
    "/batch",
    "/api/batch",
    "/markets",
    "/api/markets",
    "/api/historical-comps",
    "/api/web-comps",
    ...dealerOk,
  ].some((x) => p === x || p.startsWith(x + "/"));

  if ((ctx.role === "user" && !userAllowed) || (ctx.role === "pro" && !proAllowed)) {
    return p.startsWith("/api/")
      ? NextResponse.json({ error: "Forbidden" }, { status: 403 })
      : NextResponse.redirect(new URL("/evaluate", req.url));
  }

  return NextResponse.next();
}

export const config = { matcher: ["/((?!_next/static|_next/image|api/catalogs/import).*)"] };
