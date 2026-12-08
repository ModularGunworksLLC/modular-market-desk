import { cookies, headers } from "next/headers";
import { NextResponse } from "next/server";
import { DESK_AUTH_COOKIE, DESK_USER_COOKIE, getDeskAuthContext, signUserSession } from "@/lib/desk-auth";
import {
  decodeCustomId,
  getPaypalSubscription,
  paidUntilFromSubscription,
  paypalConfigured,
  planKindFromPlanId,
} from "@/lib/paypal";
import { applyPaypalPlan, recordUserSession } from "@/lib/users-store";

export const runtime = "nodejs";

export async function POST(req: Request) {
  const c = await cookies(), h = await headers();
  const ctx = await getDeskAuthContext({
    cookieToken: c.get(DESK_AUTH_COOKIE)?.value,
    userCookie: c.get(DESK_USER_COOKIE)?.value,
    authorizationHeader: h.get("authorization"),
  });
  if (!ctx.ok || !ctx.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!paypalConfigured()) {
    return NextResponse.json({ error: "PayPal secret is not configured on this desk yet." }, { status: 503 });
  }

  const b = (await req.json().catch(() => ({}))) as { subscriptionId?: string };
  const subscriptionId = String(b.subscriptionId ?? "").trim();
  if (!subscriptionId) return NextResponse.json({ error: "subscriptionId required" }, { status: 400 });

  try {
    const sub = await getPaypalSubscription(subscriptionId);
    const status = String(sub.status ?? "").toUpperCase();
    if (status !== "ACTIVE" && status !== "APPROVED") {
      return NextResponse.json({ error: `Subscription status is ${status || "unknown"}` }, { status: 400 });
    }
    const custom = decodeCustomId(sub.custom_id);
    const plan = custom?.plan ?? planKindFromPlanId(String(sub.plan_id ?? ""));
    if (!plan) return NextResponse.json({ error: "Unknown PayPal plan" }, { status: 400 });
    if (custom && custom.userId !== ctx.user.uid) {
      return NextResponse.json({ error: "Subscription does not belong to this account" }, { status: 403 });
    }
    if (plan === "dealer" && !custom?.orgId) {
      return NextResponse.json(
        { error: "Dealer checkout requires completed store details before payment." },
        { status: 400 },
      );
    }

    const user = await applyPaypalPlan({
      userId: ctx.user.uid,
      plan,
      subscriptionId,
      paidUntil: paidUntilFromSubscription(sub),
      orgId: custom?.orgId,
    });

    const tok = await signUserSession({
      uid: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
      dealerId: user.dealerId,
      orgRole: user.orgRole,
    });
    await recordUserSession(tok, user.id, user.role);
    const res = NextResponse.json({ ok: true, user, plan });
    res.cookies.set(DESK_USER_COOKIE, tok, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 1209600,
    });
    return res;
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 400 });
  }
}
