
import { NextResponse } from "next/server";

import { DESK_AUTH_COOKIE, DESK_USER_COOKIE } from "@/lib/desk-auth";

export async function POST() {

  const res = NextResponse.json({ ok: true });

  const o = { httpOnly: true, sameSite: "lax" as const, secure: process.env.NODE_ENV === "production", path: "/", maxAge: 0 };

  res.cookies.set(DESK_AUTH_COOKIE, "", o); res.cookies.set(DESK_USER_COOKIE, "", o);

  return res;

}

