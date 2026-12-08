import { cookies, headers } from "next/headers";
import { NextResponse } from "next/server";
import { DESK_AUTH_COOKIE, DESK_USER_COOKIE, getDeskAuthContext } from "@/lib/desk-auth";
import {
  PAYPAL_PLAN_DEALER,
  PAYPAL_PLAN_INDIVIDUAL,
  paypalClientId,
  paypalConfigured,
} from "@/lib/paypal";

export const runtime = "nodejs";

export async function GET() {
  const c = await cookies(), h = await headers();
  const ctx = await getDeskAuthContext({
    cookieToken: c.get(DESK_AUTH_COOKIE)?.value,
    userCookie: c.get(DESK_USER_COOKIE)?.value,
    authorizationHeader: h.get("authorization"),
  });
  if (!ctx.ok || !ctx.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  return NextResponse.json({
    ok: true,
    clientId: paypalClientId(),
    configured: paypalConfigured(),
    plans: {
      individual: { id: PAYPAL_PLAN_INDIVIDUAL, label: "Individual Pro", price: "$19.99/mo" },
      dealer: { id: PAYPAL_PLAN_DEALER, label: "Dealer Shop Pro", price: "$59.99/mo" },
    },
    userId: ctx.user.uid,
  });
}
