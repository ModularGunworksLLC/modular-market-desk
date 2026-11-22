
import { NextResponse } from "next/server";

import { requestCustomerAccess } from "@/lib/users-store";

export async function POST(req: Request) {

  const b = (await req.json().catch(() => ({}))) as Record<string, string>;

  if (!b.name?.trim() || !b.email?.includes("@") || (b.password ?? "").length < 6) return NextResponse.json({ error: "Name, email, and 6+ char password required." }, { status: 400 });

  try { await requestCustomerAccess({ name: b.name, email: b.email, phone: b.phone, password: b.password ?? "" }); return NextResponse.json({ ok: true }); }

  catch (e) { return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 400 }); }

}

