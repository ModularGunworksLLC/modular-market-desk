
import { NextResponse, type NextRequest } from "next/server";

import { DESK_AUTH_COOKIE, DESK_USER_COOKIE, deskAuthEnabled, getDeskAuthContext } from "@/lib/desk-auth";

const PUB = ["/login","/trade-in","/api/auth","/api/trade-in/estimate","/api/trade-in/identify","/api/trade-in/submit","/vendor","/manifest.webmanifest","/sw.js","/icon-192","/icon-512","/apple-icon"];

const USER_OK = ["/evaluate","/profile","/trade-in/batch","/api/evaluate","/api/catalogs","/api/identify","/api/oa","/api/upc","/api/stolen-check","/api/trade-in/batch"];

export async function middleware(req: NextRequest) {

  if (!deskAuthEnabled()) return NextResponse.next();

  const { pathname: p } = req.nextUrl;

  if (p.startsWith("/_next") || p.startsWith("/favicon") || /\.(ico|png|svg)$/.test(p)) return NextResponse.next();

  if (p !== "/trade-in/inbox" && p !== "/trade-in/batch" && PUB.some((x) => p === x || p.startsWith(x + "/"))) return NextResponse.next();

  const ctx = await getDeskAuthContext({ cookieToken: req.cookies.get(DESK_AUTH_COOKIE)?.value, userCookie: req.cookies.get(DESK_USER_COOKIE)?.value, authorizationHeader: req.headers.get("authorization") });

  if (!ctx.ok) return p.startsWith("/api/") ? NextResponse.json({ error: "Unauthorized" }, { status: 401 }) : NextResponse.redirect(new URL(`/login?next=${encodeURIComponent(p)}`, req.url));

  if (((ctx.role==="user"&&!USER_OK.some(x=>p===x||p.startsWith(x+"/")))||(ctx.role==="pro"&&![...USER_OK,"/","/batch","/api/batch","/api/markets","/api/historical-comps","/api/web-comps"].some(x=>p===x||p.startsWith(x+"/"))))) {

    return p.startsWith("/api/") ? NextResponse.json({ error: "Forbidden" }, { status: 403 }) : NextResponse.redirect(new URL("/evaluate", req.url));

  }

  return NextResponse.next();

}

export const config = { matcher: ["/((?!_next/static|_next/image).*)"] };

