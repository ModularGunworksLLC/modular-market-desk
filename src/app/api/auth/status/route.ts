
import { cookies, headers } from "next/headers";

import { NextResponse } from "next/server";

import { DESK_AUTH_COOKIE, DESK_USER_COOKIE, deskAuthEnabled, getDeskAuthContext } from "@/lib/desk-auth";

export async function GET() {

  const c = await cookies(), h = await headers();

  const ctx = await getDeskAuthContext({ cookieToken: c.get(DESK_AUTH_COOKIE)?.value, userCookie: c.get(DESK_USER_COOKIE)?.value, authorizationHeader: h.get("authorization") });

  return NextResponse.json({ ok: ctx.ok, authRequired: deskAuthEnabled(), authenticated: ctx.ok, role: ctx.role, user: ctx.user });

}

