
import { NextResponse } from "next/server";

import { DESK_AUTH_COOKIE, DESK_USER_COOKIE, deskAuthEnabled, deskAuthSecret, mintDeskSessionToken, signUserSession } from "@/lib/desk-auth";

import { authenticateUser, recordUserSession } from "@/lib/users-store";

export const runtime = "nodejs";

export async function POST(req: Request): Promise<NextResponse> {

  const b = (await req.json().catch(() => ({}))) as { secret?: string; email?: string; password?: string };

  const opts = { httpOnly: true, sameSite: "lax" as const, secure: process.env.NODE_ENV === "production", path: "/" };

  if (b.email && b.password) {

    const auth = await authenticateUser(b.email, b.password);

    if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: 401 });

    const tok = await signUserSession({ uid: auth.user.id, email: auth.user.email, name: auth.user.name, role: auth.user.role, dealerId: auth.user.dealerId, orgRole: auth.user.orgRole });

    await recordUserSession(tok, auth.user.id, auth.user.role);

    const res = NextResponse.json({ ok: true, role: auth.user.role, user: auth.user });

    res.cookies.set(DESK_USER_COOKIE, tok, { ...opts, maxAge: 1209600 });

    return res;

  }

  if (!deskAuthEnabled()) return NextResponse.json({ ok: true, role: "admin" });

  const exp = deskAuthSecret()!, pres = (b.secret ?? b.password ?? "").trim();

  if (!pres || pres !== exp) return NextResponse.json({ error: "Invalid credentials." }, { status: 401 });

  const out = NextResponse.json({ ok: true, role: "admin" });

  out.cookies.set(DESK_AUTH_COOKIE, await mintDeskSessionToken(exp), { ...opts, maxAge: 2592000 });

  return out;

}

