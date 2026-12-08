
import { NextResponse } from "next/server";

import { DESK_USER_COOKIE, signUserSession } from "@/lib/desk-auth";

import { recordUserSession, requestCustomerAccess } from "@/lib/users-store";



export async function POST(req: Request) {

  const b = (await req.json().catch(() => ({}))) as Record<string, string>;

  const hasName = Boolean((b.firstName?.trim() && b.lastName?.trim()) || b.name?.trim());

  if (!hasName || !b.email?.includes("@") || (b.password ?? "").length < 6) {

    return NextResponse.json({ error: "First name, last name, email, and 6+ char password required." }, { status: 400 });

  }

  try {

    const user = await requestCustomerAccess({ firstName: b.firstName, lastName: b.lastName, name: b.name, email: b.email, phone: b.phone, company: b.company, password: b.password ?? "" });

    const tok = await signUserSession({ uid: user.id, email: user.email, name: user.name, role: user.role, dealerId: user.dealerId, orgRole: user.orgRole });

    await recordUserSession(tok, user.id, user.role);

    const res = NextResponse.json({ ok: true, role: user.role, user });

    res.cookies.set(DESK_USER_COOKIE, tok, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 1209600 });

    return res;

  } catch (e) {

    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 400 });

  }

}

