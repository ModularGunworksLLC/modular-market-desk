import { cookies, headers } from "next/headers";
import { NextResponse } from "next/server";
import { DESK_AUTH_COOKIE, DESK_USER_COOKIE, getDeskAuthContext } from "@/lib/desk-auth";
import { setupDealerOrgForBilling } from "@/lib/users-store";

export const runtime = "nodejs";

export async function POST(req: Request) {
  const c = await cookies();
  const h = await headers();
  const ctx = await getDeskAuthContext({
    cookieToken: c.get(DESK_AUTH_COOKIE)?.value,
    userCookie: c.get(DESK_USER_COOKIE)?.value,
    authorizationHeader: h.get("authorization"),
  });
  if (!ctx.ok || !ctx.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (ctx.user.dealerId) {
    return NextResponse.json({ error: "You already belong to a dealer store." }, { status: 400 });
  }
  if (ctx.role === "admin") {
    return NextResponse.json({ error: "Platform admin is not billed through Dealer checkout." }, { status: 400 });
  }

  const b = (await req.json().catch(() => ({}))) as {
    name?: string;
    fflNumber?: string;
    contactEmail?: string;
    phone?: string;
    address?: string;
  };

  try {
    const org = await setupDealerOrgForBilling({
      name: b.name,
      fflNumber: b.fflNumber,
      contactEmail: b.contactEmail || ctx.user.email,
      phone: b.phone,
      address: b.address,
    });
    return NextResponse.json({
      ok: true,
      orgId: org.id,
      org: {
        id: org.id,
        name: org.name,
        fflNumber: org.fflNumber,
        contactEmail: org.contactEmail,
        phone: org.phone,
        address: org.address,
        status: org.status,
      },
    });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 400 });
  }
}
