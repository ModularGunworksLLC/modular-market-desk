
import { cookies, headers } from "next/headers";

import { NextResponse } from "next/server";

import { errorMessage } from "@/lib/api-error";

import { DESK_AUTH_COOKIE, DESK_USER_COOKIE, getDeskAuthContext } from "@/lib/desk-auth";

import { EvaluationError, runEvaluation } from "@/lib/evaluate-pipeline";

import { evaluateSchema } from "@/lib/validation";



export const runtime = "nodejs";

export const maxDuration = 300;

const GUEST_COOKIE = "gvd_guest_runs";

const GUEST_LIMIT = 3;



export async function POST(request: Request): Promise<NextResponse> {

  const json = await request.json().catch(() => null);

  const parsed = evaluateSchema.safeParse(json);

  if (!parsed.success) return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });


  try {

    const c = await cookies(), h = await headers();

    const ctx = await getDeskAuthContext({ cookieToken: c.get(DESK_AUTH_COOKIE)?.value, userCookie: c.get(DESK_USER_COOKIE)?.value, authorizationHeader: h.get("authorization") });

    const isGuest = !ctx.ok, today = new Date().toISOString().slice(0, 10);

    let guestCount = 0;

    if (isGuest) {

      const [d, n] = (c.get(GUEST_COOKIE)?.value || "").split(":");

      guestCount = d === today ? Math.max(0, Number.parseInt(n || "0", 10) || 0) : 0;

      if (guestCount >= GUEST_LIMIT) return NextResponse.json({ error: "You have used all 3 free guest lookups today. Create a free Tier 1 account to continue.", code: "GUEST_LIMIT_REACHED", remaining: 0 }, { status: 429 });

    }


    const out = await runEvaluation(parsed.data, { dealerId: ctx.user?.dealerId ?? "" });

    const role = isGuest ? "user" : ctx.role;

    if (role !== "admin") {

      const m = (out.wholesale?.firearmMatches ?? []).map((x) => x.isPrivate ? x : { ...x, dealerPrice: 0, cheaperThanTarget: false });

      const w = { ...out.wholesale, firearmMatches: m, matches: m, cheapestInStockFirearm: null, suggestedHammerCeiling: null, cheaperThanTarget: false, warning: null };

      const res = NextResponse.json({ ...out, guestRemaining: isGuest ? Math.max(0, GUEST_LIMIT - guestCount - 1) : undefined, wholesale: w, result: { ...out.result, exits: role === "user" ? { local: { ...out.result.exits.local, netProfit: 0, marginPct: 0, maxBid: 0 }, gunbroker: { ...out.result.exits.gunbroker, netProfit: 0, marginPct: 0, maxBid: 0 } } : out.result.exits } });

      if (isGuest) res.cookies.set(GUEST_COOKIE, `${today}:${guestCount + 1}`, { httpOnly: true, sameSite: "lax", path: "/", maxAge: 86400 });

      return res;

    }

    return NextResponse.json(out);

  } catch (err) {

    if (err instanceof EvaluationError) return NextResponse.json({ error: err.message }, { status: err.status });

    return NextResponse.json({ error: errorMessage(err) }, { status: 500 });

  }

}

