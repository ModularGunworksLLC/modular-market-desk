
import { NextResponse } from "next/server";

import { requestCustomerAccess } from "@/lib/users-store";



export async function POST(req: Request) {

  const b = (await req.json().catch(() => ({}))) as Record<string, string>;

  const hasName = Boolean((b.firstName?.trim() && b.lastName?.trim()) || b.name?.trim());

  if (!hasName || !b.email?.includes("@") || (b.password ?? "").length < 6) {

    return NextResponse.json({ error: "First name, last name, email, and 6+ char password required." }, { status: 400 });

  }

  try {

    await requestCustomerAccess({ firstName: b.firstName, lastName: b.lastName, name: b.name, email: b.email, phone: b.phone, company: b.company, password: b.password ?? "" });

    return NextResponse.json({ ok: true });

  } catch (e) {

    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 400 });

  }

}

