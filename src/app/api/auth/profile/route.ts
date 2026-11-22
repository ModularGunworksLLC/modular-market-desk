
import { cookies, headers } from "next/headers";

import { NextResponse } from "next/server";

import { DESK_AUTH_COOKIE, DESK_USER_COOKIE, getDeskAuthContext } from "@/lib/desk-auth";

import { listUsers, updateUserByAdmin } from "@/lib/users-store";

async function me() {

  const c = await cookies(), h = await headers();

  const ctx = await getDeskAuthContext({ cookieToken: c.get(DESK_AUTH_COOKIE)?.value, userCookie: c.get(DESK_USER_COOKIE)?.value, authorizationHeader: h.get("authorization") });

  if (!ctx.ok) return null;

  const all = await listUsers();

  const u = ctx.user ? (all.find((x) => x.id === ctx.user?.uid || x.email.toLowerCase() === ctx.user?.email.toLowerCase()) ?? null) : null;

  return { ctx, u };

}


export async function GET() {

  const m = await me(); if (!m) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  return NextResponse.json({ role: m.ctx.role, user: m.u });

}

export async function POST(req: Request) {

  const m = await me(); if (!m || !m.u) return NextResponse.json({ error: "Profile unavailable" }, { status: 400 });

  const b = (await req.json().catch(() => ({}))) as Record<string, string>;

  try { await updateUserByAdmin(m.u.id, { allowOwnerSelf: true, firstName: b.firstName, lastName: b.lastName, phone: b.phone, company: b.company, password: b.password }); return NextResponse.json({ ok: true, user: (await listUsers()).find((x) => x.id === m.u?.id) ?? m.u }); }

  catch (e) { return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 400 }); }

}

