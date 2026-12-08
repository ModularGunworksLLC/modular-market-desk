"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

type Role = "admin" | "pro" | "user" | null;

const PLANS = [
  {
    id: "free",
    name: "Free",
    price: "$0",
    blurb: "Fair-market value checks and trade-in batch for one person.",
    features: ["Valuation Desk (FMV)", "Trade-In Batch", "3 guest lookups/day without an account"],
    cta: "Create free account",
    href: "/login?tab=request&next=/profile",
  },
  {
    id: "individual",
    name: "Individual Pro",
    price: "$19.99/mo",
    blurb: "Max bid, profit, margin, auction batch, and markets for one person.",
    features: ["Full evaluate economics", "Auction Batch", "Markets dashboard", "Trade-In Batch"],
    cta: "Get Individual Pro",
    href: "/login?tab=request&next=/profile",
  },
  {
    id: "dealer",
    name: "Dealer Shop Pro",
    price: "$59.99/mo",
    blurb: "One store admin, staff seats, and shop catalog tools. FFL details required before checkout.",
    features: ["Everything in Individual Pro", "Store catalog upload/search", "Staff accounts", "Store details on Profile"],
    cta: "Start Dealer setup",
    href: "/login?tab=request&next=/profile?upgrade=dealer",
  },
] as const;

export default function PricingPage() {
  const [role, setRole] = useState<Role>(null);
  const [dealerId, setDealerId] = useState("");
  const [ready, setReady] = useState(false);

  useEffect(() => {
    fetch("/api/auth/status")
      .then((r) => r.json())
      .then((d) => {
        if (d?.authenticated && (d.role === "admin" || d.role === "pro" || d.role === "user")) {
          setRole(d.role);
          setDealerId(typeof d?.user?.dealerId === "string" ? d.user.dealerId : "");
        } else {
          setRole(null);
          setDealerId("");
        }
      })
      .catch(() => {})
      .finally(() => setReady(true));
  }, []);

  function hrefFor(planId: string): string {
    if (!ready) return "/login";
    if (dealerId) return "/profile";
    if (role === "user") {
      if (planId === "free") return "/evaluate";
      if (planId === "individual") return "/profile";
      return "/profile?upgrade=dealer";
    }
    if (role === "pro") {
      if (planId === "dealer") return "/profile?upgrade=dealer";
      return "/profile";
    }
    if (role === "admin") return "/markets";
    return PLANS.find((p) => p.id === planId)?.href ?? "/login";
  }

  function labelFor(planId: string): string {
    if (dealerId && planId === "dealer") return "You’re on Dealer";
    if (role === "pro" && planId === "individual") return "You’re on Individual Pro";
    if (role === "user" && planId === "free") return "Current plan";
    return PLANS.find((p) => p.id === planId)?.cta ?? "Continue";
  }

  return (
    <main className="mx-auto max-w-5xl px-4 py-10">
      <div className="mb-8 text-center">
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">Plans</h1>
        <p className="mt-2 text-sm text-slate-600">
          Free FMV, Individual Pro for one person, Dealer Shop Pro for your FFL store.
        </p>
      </div>
      <div className="grid gap-4 md:grid-cols-3">
        {PLANS.map((plan) => (
          <section key={plan.id} className="flex flex-col rounded-lg border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="text-lg font-semibold text-slate-900">{plan.name}</h2>
            <p className="mt-1 text-2xl font-bold text-[#9E1B1B]">{plan.price}</p>
            <p className="mt-2 text-sm text-slate-600">{plan.blurb}</p>
            <ul className="mt-4 flex-1 space-y-1.5 text-sm text-slate-700">
              {plan.features.map((f) => (
                <li key={f}>• {f}</li>
              ))}
            </ul>
            <Link
              href={hrefFor(plan.id)}
              className="mt-5 inline-flex items-center justify-center rounded bg-[#9E1B1B] px-4 py-2 text-sm font-semibold text-white hover:bg-[#b52222]"
            >
              {labelFor(plan.id)}
            </Link>
          </section>
        ))}
      </div>
      <p className="mt-8 text-center text-xs text-slate-500">
        Dealer checkout requires store name, FFL number, contact email, phone, and address before PayPal.
      </p>
    </main>
  );
}
