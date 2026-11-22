
import { cookies, headers } from "next/headers";

import { eq, like, or } from "drizzle-orm";

import { NextResponse } from "next/server";

import { DESK_AUTH_COOKIE, DESK_USER_COOKIE, getDeskAuthContext } from "@/lib/desk-auth";

import { db } from "@/lib/db";

import { catalogItems } from "@/lib/db/schema";

export const runtime = "nodejs";


export async function GET(request: Request): Promise<NextResponse> {

  const c = await cookies(), h = await headers();

  const ctx = await getDeskAuthContext({ cookieToken: c.get(DESK_AUTH_COOKIE)?.value, userCookie: c.get(DESK_USER_COOKIE)?.value, authorizationHeader: h.get("authorization") });

  const q = (new URL(request.url).searchParams.get("upc") ?? "").trim().replace(/^#+|#+$/g, "");

  if (q.length < 4) return NextResponse.json({ error: "Enter at least 4 characters" }, { status: 400 });

  const rows = await db.select().from(catalogItems).where(or(eq(catalogItems.upc, q), eq(catalogItems.sku, q), like(catalogItems.sku, `%${q}`), like(catalogItems.description, `%${q}%`))).limit(10);

  if (!rows.length) return NextResponse.json({ found: false, upc: q });

  const row = rows.sort((a, b) => Number(a.dealerPrice) - Number(b.dealerPrice))[0]!;

  return NextResponse.json({ found: true, upc: row.upc || q, manufacturer: row.manufacturer, model: row.model, caliber: row.caliber ?? "", mpn: row.sku ?? q, dealerPrice: ctx.role === "admin" ? row.dealerPrice : null });

}

