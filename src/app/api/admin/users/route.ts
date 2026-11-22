
import { cookies, headers } from "next/headers";

import { NextResponse } from "next/server";

import { DESK_AUTH_COOKIE, DESK_USER_COOKIE, getDeskAuthContext } from "@/lib/desk-auth";

import { createUserByAdmin, isMasterOwner, listUsers, updateUserByAdmin } from "@/lib/users-store";

async function adminCtx() {

  const c = await cookies(), h = await headers();

  const ctx = await getDeskAuthContext({ cookieToken: c.get(DESK_AUTH_COOKIE)?.value, userCookie: c.get(DESK_USER_COOKIE)?.value, authorizationHeader: h.get("authorization") });

  return ctx.ok && ctx.role === "admin" ? ctx : null;

}

export async function GET() { if (!(await adminCtx())) return NextResponse.json({ error: "Forbidden" }, { status: 403 }); return NextResponse.json({ users: await listUsers() }); }

export async function POST(req: Request) {

  const ctx = await adminCtx(); if (!ctx) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const b = (await req.json().catch(() => ({}))) as Record<string, string>;

  try {

    if (b.action === "create") await createUserByAdmin({ ...b, role: b.role==="admin"?"admin":b.role==="pro"?"pro":"user", email: b.email ?? "", password: b.password ?? "" });

    else if (b.id) await updateUserByAdmin(b.id, { ...b, allowOwnerSelf: !ctx.user || isMasterOwner(ctx.user.email), role: b.role==="admin"?"admin":b.role==="pro"?"pro":b.role==="user"?"user":undefined, status: b.status as "pending"|"active"|"disabled"|undefined });

    return NextResponse.json({ ok: true, users: await listUsers() });

  } catch (e) { return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 400 }); }

}

