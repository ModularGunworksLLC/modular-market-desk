
import { cookies, headers } from "next/headers";

import { NextResponse } from "next/server";

import { errorMessage } from "@/lib/api-error";

import { DESK_AUTH_COOKIE, DESK_USER_COOKIE, getDeskAuthContext } from "@/lib/desk-auth";

import { EvaluationError, runEvaluation } from "@/lib/evaluate-pipeline";

import { evaluateSchema } from "@/lib/validation";

export const runtime = "nodejs";

export const maxDuration = 300;

export async function POST(request: Request): Promise<NextResponse> {

  const json = await request.json().catch(() => null);

  const parsed = evaluateSchema.safeParse(json);

  if (!parsed.success) return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });

  try {

    const c = await cookies(), h = await headers();

    const ctx = await getDeskAuthContext({ cookieToken: c.get(DESK_AUTH_COOKIE)?.value, userCookie: c.get(DESK_USER_COOKIE)?.value, authorizationHeader: h.get("authorization") });

    const out = await runEvaluation(parsed.data);

    if (ctx.role !== "admin") {

      const cleanMatches = (out.wholesale?.firearmMatches ?? []).map((m) => ({ ...m, dealerPrice: 0, cheaperThanTarget: false }));

      const w = { ...out.wholesale, firearmMatches: cleanMatches, matches: cleanMatches, cheapestInStockFirearm: null, suggestedHammerCeiling: null, cheaperThanTarget: false, warning: null };

      return NextResponse.json({ ...out, wholesale: w, result: { ...out.result, exits: ctx.role === "user" ? { local: { ...out.result.exits.local, netProfit: 0, marginPct: 0, maxBid: 0 }, gunbroker: { ...out.result.exits.gunbroker, netProfit: 0, marginPct: 0, maxBid: 0 } } : out.result.exits } });

    }

    return NextResponse.json(out);

  } catch (err) {

    if (err instanceof EvaluationError) return NextResponse.json({ error: err.message }, { status: err.status });

    return NextResponse.json({ error: errorMessage(err) }, { status: 500 });

  }

}

