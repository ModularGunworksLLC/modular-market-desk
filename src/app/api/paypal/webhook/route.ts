import { NextResponse } from "next/server";
import {
  decodeCustomId,
  getPaypalSubscription,
  paidUntilFromSubscription,
  paypalConfigured,
  planKindFromPlanId,
  verifyPaypalWebhook,
} from "@/lib/paypal";
import { applyPaypalPlan, revokePaypalPlan, touchPaypalPaidUntil } from "@/lib/users-store";

export const runtime = "nodejs";

export async function POST(req: Request) {
  const body = await req.text();

  if (!paypalConfigured()) {
    return NextResponse.json({ error: "PayPal not configured" }, { status: 503 });
  }

  let event: {
    event_type?: string;
    resource?: {
      id?: string;
      billing_agreement_id?: string;
      custom_id?: string;
      custom?: string;
      plan_id?: string;
      status?: string;
    };
  };
  try {
    event = JSON.parse(body) as typeof event;
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const verified = await verifyPaypalWebhook({ headers: req.headers, body });
  if (!verified) {
    return NextResponse.json({ error: "Invalid signature" }, { status: 400 });
  }

  const type = String(event.event_type ?? "");
  const resource = event.resource ?? {};
  try {
    if (type === "BILLING.SUBSCRIPTION.ACTIVATED" || type === "BILLING.SUBSCRIPTION.UPDATED") {
      const subscriptionId = String(resource.id ?? "").trim();
      if (!subscriptionId) return NextResponse.json({ ok: true });
      const sub = await getPaypalSubscription(subscriptionId);
      const custom = decodeCustomId(sub.custom_id || resource.custom_id);
      const plan = custom?.plan ?? planKindFromPlanId(String(sub.plan_id ?? resource.plan_id ?? ""));
      if (custom && plan) {
        if (plan === "dealer" && !custom.orgId) {
          return NextResponse.json({ error: "Dealer subscription missing store id" }, { status: 400 });
        }
        await applyPaypalPlan({
          userId: custom.userId,
          plan,
          subscriptionId,
          paidUntil: paidUntilFromSubscription(sub),
          orgId: custom.orgId,
        });
      }
    } else if (type === "PAYMENT.SALE.COMPLETED") {
      const subscriptionId = String(resource.billing_agreement_id ?? "").trim();
      if (subscriptionId) {
        const sub = await getPaypalSubscription(subscriptionId);
        await touchPaypalPaidUntil(subscriptionId, paidUntilFromSubscription(sub));
        const custom = decodeCustomId(sub.custom_id || resource.custom || resource.custom_id);
        const plan = custom?.plan ?? planKindFromPlanId(String(sub.plan_id ?? ""));
        if (custom && plan) {
          if (plan === "dealer" && !custom.orgId) {
            return NextResponse.json({ error: "Dealer subscription missing store id" }, { status: 400 });
          }
          await applyPaypalPlan({
            userId: custom.userId,
            plan,
            subscriptionId,
            paidUntil: paidUntilFromSubscription(sub),
            orgId: custom.orgId,
          });
        }
      }
    } else if (
      type === "BILLING.SUBSCRIPTION.CANCELLED" ||
      type === "BILLING.SUBSCRIPTION.SUSPENDED" ||
      type === "BILLING.SUBSCRIPTION.EXPIRED"
    ) {
      const subscriptionId = String(resource.id ?? "").trim();
      if (subscriptionId) await revokePaypalPlan(subscriptionId);
    }
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}
