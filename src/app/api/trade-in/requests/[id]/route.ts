
import { asc, eq } from "drizzle-orm";

import { NextResponse } from "next/server";



import { db } from "@/lib/db";

import { tradeInPhotos, tradeInRequests } from "@/lib/db/schema";

import { appendHistoricalComps } from "@/lib/historical-warehouse";

import { ensureTradeInTables } from "@/lib/trade-in/ensure";



export const runtime = "nodejs";

type Ctx = { params: Promise<{ id: string }> };



export async function GET(_request: Request, ctx: Ctx) {

  const { id } = await ctx.params;

  await ensureTradeInTables();

  const rows = await db.select().from(tradeInRequests).where(eq(tradeInRequests.id, id)).limit(1);

  const row = rows[0];

  if (!row) return NextResponse.json({ error: "Not found" }, { status: 404 });


  const photos = await db.select().from(tradeInPhotos).where(eq(tradeInPhotos.requestId, id)).orderBy(asc(tradeInPhotos.sortOrder));

  return NextResponse.json({ ok: true, item: row, photos });

}



export async function PATCH(request: Request, ctx: Ctx) {

  const { id } = await ctx.params;

  await ensureTradeInTables();

  let body: { status?: string; closedSalePrice?: number; closedCaliber?: string; closedCondition?: "new" | "used" };

  try { body = (await request.json()) as typeof body; } catch { return NextResponse.json({ error: "Invalid JSON" }, { status: 400 }); }

  if (body.status !== "handled" && body.status !== "submitted") return NextResponse.json({ error: "status must be submitted or handled" }, { status: 400 });

  const rows = await db.select().from(tradeInRequests).where(eq(tradeInRequests.id, id)).limit(1);

  const row = rows[0];

  if (!row) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const price = Number(body.closedSalePrice);

  let loggedComp = false;

  if (body.status === "handled" && Number.isFinite(price) && price > 0) {

    const res = await appendHistoricalComps([{

      source: "dealer_closed",

      manufacturer: row.manufacturer,

      model: row.model,

      caliber: (body.closedCaliber || "").trim(),

      condition: body.closedCondition === "new" ? "new" : "used",

      price,

      isSold: true,

      salesDate: new Date().toISOString().slice(0, 10),

      listingType: "trade_in_closed",

      title: `${row.manufacturer} ${row.model} (MGW closed deal #${id.slice(0, 8)})`,

    }]);

    loggedComp = res.inserted > 0;

  }

  const handledAt = body.status === "handled" ? new Date() : null;

  await db.update(tradeInRequests).set({ status: body.status, handledAt, updatedAt: new Date() }).where(eq(tradeInRequests.id, id));

  return NextResponse.json({ ok: true, loggedComp });

}

