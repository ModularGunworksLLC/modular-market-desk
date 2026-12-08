"use client";

import { useEffect, useRef, useState } from "react";

type PlanKey = "individual" | "dealer";

type Config = {
  clientId: string;
  configured: boolean;
  userId: string;
  plans: Record<PlanKey, { id: string; label: string; price: string }>;
};

declare global {
  interface Window {
    paypal?: {
      Buttons: (cfg: Record<string, unknown>) => { render: (el: HTMLElement | string) => Promise<void> };
    };
  }
}

export function PayPalSubscribe({
  plan,
  orgId,
  onActivated,
}: {
  plan: PlanKey;
  /** Required for dealer — draft org from /api/account/dealer-setup */
  orgId?: string;
  onActivated?: (info: { plan: PlanKey }) => void;
}) {
  const [cfg, setCfg] = useState<Config | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const host = useRef<HTMLDivElement | null>(null);
  const rendered = useRef(false);

  useEffect(() => {
    rendered.current = false;
    setReady(false);
    setErr(null);
    fetch("/api/paypal/config")
      .then(async (r) => {
        const raw = await r.text();
        let d: Record<string, unknown> = {};
        try {
          d = raw ? JSON.parse(raw) : {};
        } catch {
          throw new Error(r.ok ? "Invalid PayPal config" : `PayPal config unavailable (${r.status})`);
        }
        if (!r.ok) throw new Error(typeof d.error === "string" ? d.error : `PayPal config unavailable (${r.status})`);
        return d;
      })
      .then((d) => {
        if (!d?.clientId) {
          setErr("PayPal client is not configured yet.");
          return;
        }
        setCfg(d as Config);
      })
      .catch((e) => setErr(e instanceof Error ? e.message : String(e)));
  }, [plan, orgId]);

  useEffect(() => {
    if (!cfg?.clientId || !host.current || rendered.current) return;
    if (plan === "dealer" && !String(orgId ?? "").trim()) {
      setErr("Complete store details before Dealer checkout.");
      return;
    }
    const planId = cfg.plans[plan]?.id;
    if (!planId) return;

    const scriptId = "paypal-sdk-subscriptions";
    const src = `https://www.paypal.com/sdk/js?client-id=${encodeURIComponent(cfg.clientId)}&vault=true&intent=subscription`;
    const customId =
      plan === "dealer"
        ? `desk:${cfg.userId}:dealer:${String(orgId).trim()}`
        : `desk:${cfg.userId}:individual`;

    function mount() {
      if (!window.paypal || !host.current || rendered.current) return;
      rendered.current = true;
      window.paypal
        .Buttons({
          style: { shape: "rect", color: "gold", layout: "vertical", label: "subscribe" },
          createSubscription: (_data: unknown, actions: { subscription: { create: (o: Record<string, string>) => Promise<string> } }) =>
            actions.subscription.create({
              plan_id: planId,
              custom_id: customId,
            }),
          onApprove: async (data: { subscriptionID?: string }) => {
            const subscriptionId = String(data.subscriptionID ?? "").trim();
            const r = await fetch("/api/paypal/confirm", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ subscriptionId }),
            });
            const d = await r.json().catch(() => ({}));
            if (!r.ok) {
              setErr(typeof d.error === "string" ? d.error : "Could not activate subscription");
              return;
            }
            onActivated?.({ plan });
            window.location.assign("/profile?subscribed=1");
          },
          onError: (e: unknown) => {
            setErr(e instanceof Error ? e.message : "PayPal button error");
          },
        })
        .render(host.current)
        .then(() => setReady(true))
        .catch((e: unknown) => setErr(e instanceof Error ? e.message : String(e)));
    }

    let script = document.getElementById(scriptId) as HTMLScriptElement | null;
    if (window.paypal) {
      mount();
    } else if (script) {
      script.addEventListener("load", mount);
    } else {
      script = document.createElement("script");
      script.id = scriptId;
      script.src = src;
      script.async = true;
      script.onload = () => mount();
      script.onerror = () => setErr("Failed to load PayPal");
      document.body.appendChild(script);
    }
  }, [cfg, plan, orgId, onActivated]);

  return (
    <div className="space-y-2">
      <div ref={host} />
      {!ready && !err && <p className="text-xs text-slate-600">Loading PayPal…</p>}
      {cfg && !cfg.configured && (
        <p className="rounded border border-amber-500/40 bg-amber-50 px-3 py-2 text-xs text-amber-800">
          PayPal buttons can open checkout, but server activation still needs the Activation_App secret in the desk env.
        </p>
      )}
      {err && <p className="text-xs text-red-700">{err}</p>}
    </div>
  );
}
