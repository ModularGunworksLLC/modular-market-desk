/** PayPal Subscriptions helpers for MGW Market Desk SaaS billing. Never log secrets. */

const LIVE_PLAN_INDIVIDUAL = "P-0TH32445XH538921ANMJSX5I";
const LIVE_PLAN_DEALER = "P-4RS710137K282612MNMJS4CQ";

export const PAYPAL_PLAN_INDIVIDUAL = (process.env.PAYPAL_PLAN_INDIVIDUAL ?? LIVE_PLAN_INDIVIDUAL).trim() || LIVE_PLAN_INDIVIDUAL;
export const PAYPAL_PLAN_DEALER = (process.env.PAYPAL_PLAN_DEALER ?? LIVE_PLAN_DEALER).trim() || LIVE_PLAN_DEALER;

export type PaypalPlanKind = "individual" | "dealer";

export function paypalApiBase(): string {
  const mode = (process.env.PAYPAL_MODE ?? "live").trim().toLowerCase();
  return mode === "sandbox" ? "https://api-m.sandbox.paypal.com" : "https://api-m.paypal.com";
}

export function paypalClientId(): string {
  return (process.env.PAYPAL_CLIENT_ID ?? "").trim();
}

export function paypalClientSecret(): string {
  return (process.env.PAYPAL_CLIENT_SECRET ?? "").trim();
}

export function paypalWebhookId(): string {
  return (process.env.PAYPAL_WEBHOOK_ID ?? "").trim();
}

export function paypalConfigured(): boolean {
  return Boolean(paypalClientId() && paypalClientSecret());
}

export function planKindFromPlanId(planId: string): PaypalPlanKind | null {
  const id = planId.trim();
  if (id === PAYPAL_PLAN_INDIVIDUAL) return "individual";
  if (id === PAYPAL_PLAN_DEALER) return "dealer";
  return null;
}

export function encodeCustomId(userId: string, plan: PaypalPlanKind, orgId?: string): string {
  const base = `desk:${userId}:${plan}`;
  const org = String(orgId ?? "").trim();
  if (plan === "dealer") {
    if (!org) throw new Error("Dealer checkout requires a completed store setup.");
    return `${base}:${org}`;
  }
  return org ? `${base}:${org}` : base;
}

export function decodeCustomId(
  raw: string | null | undefined,
): { userId: string; plan: PaypalPlanKind; orgId?: string } | null {
  const s = String(raw ?? "").trim();
  const m = /^desk:([^:]+):(individual|dealer)(?::([^:]+))?$/.exec(s);
  if (!m?.[1] || !m[2]) return null;
  const orgId = String(m[3] ?? "").trim();
  return {
    userId: m[1],
    plan: m[2] as PaypalPlanKind,
    ...(orgId ? { orgId } : {}),
  };
}

let cachedToken: { value: string; exp: number } | null = null;

export async function paypalAccessToken(): Promise<string> {
  const id = paypalClientId();
  const secret = paypalClientSecret();
  if (!id || !secret) throw new Error("PayPal is not configured on this desk.");
  if (cachedToken && cachedToken.exp > Date.now() + 30_000) return cachedToken.value;
  const auth = Buffer.from(`${id}:${secret}`).toString("base64");
  const r = await fetch(`${paypalApiBase()}/v1/oauth2/token`, {
    method: "POST",
    headers: {
      Authorization: `Basic ${auth}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: "grant_type=client_credentials",
  });
  const d = (await r.json().catch(() => ({}))) as { access_token?: string; expires_in?: number; error?: string };
  if (!r.ok || !d.access_token) throw new Error(d.error || "PayPal token request failed");
  cachedToken = { value: d.access_token, exp: Date.now() + Math.max(60, Number(d.expires_in ?? 300)) * 1000 };
  return d.access_token;
}

export type PaypalSubscription = {
  id: string;
  status?: string;
  plan_id?: string;
  custom_id?: string;
  billing_info?: { next_billing_time?: string; last_payment?: { time?: string } };
};

export async function getPaypalSubscription(subscriptionId: string): Promise<PaypalSubscription> {
  const token = await paypalAccessToken();
  const r = await fetch(`${paypalApiBase()}/v1/billing/subscriptions/${encodeURIComponent(subscriptionId)}`, {
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
  });
  const d = (await r.json().catch(() => ({}))) as PaypalSubscription & { message?: string; name?: string };
  if (!r.ok) throw new Error(d.message || d.name || "Subscription lookup failed");
  return d;
}

export async function verifyPaypalWebhook(opts: {
  headers: Headers;
  body: string;
}): Promise<boolean> {
  const webhookId = paypalWebhookId();
  if (!webhookId) return false;
  const token = await paypalAccessToken();
  const transmissionId = opts.headers.get("paypal-transmission-id") ?? "";
  const transmissionTime = opts.headers.get("paypal-transmission-time") ?? "";
  const certUrl = opts.headers.get("paypal-cert-url") ?? "";
  const authAlgo = opts.headers.get("paypal-auth-algo") ?? "";
  const transmissionSig = opts.headers.get("paypal-transmission-sig") ?? "";
  if (!transmissionId || !transmissionTime || !certUrl || !authAlgo || !transmissionSig) return false;
  let event: unknown;
  try {
    event = JSON.parse(opts.body);
  } catch {
    return false;
  }
  const r = await fetch(`${paypalApiBase()}/v1/notifications/verify-webhook-signature`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      transmission_id: transmissionId,
      transmission_time: transmissionTime,
      cert_url: certUrl,
      auth_algo: authAlgo,
      transmission_sig: transmissionSig,
      webhook_id: webhookId,
      webhook_event: event,
    }),
  });
  const d = (await r.json().catch(() => ({}))) as { verification_status?: string };
  return r.ok && d.verification_status === "SUCCESS";
}

export function paidUntilFromSubscription(sub: PaypalSubscription): string {
  const next = sub.billing_info?.next_billing_time;
  if (next) {
    const t = Date.parse(next);
    if (!Number.isNaN(t)) return new Date(t + 2 * 86400_000).toISOString();
  }
  return new Date(Date.now() + 35 * 86400_000).toISOString();
}
