
import { rm } from "node:fs/promises";

import { asc, eq } from "drizzle-orm";

import { NextResponse } from "next/server";

import { db } from "@/lib/db";

import { tradeInPhotos, tradeInRequests } from "@/lib/db/schema";

import { appendHistoricalComps } from "@/lib/historical-warehouse";

import { ensureTradeInTables } from "@/lib/trade-in/ensure";

import { sendCustomerTradeInEmail } from "@/lib/trade-in/notify";

import { requestDir } from "@/lib/trade-in/storage";

export const runtime = "nodejs";

type Ctx = { params: Promise<{ id: string }> };


export async function GET(_request: Request, ctx: Ctx) {

  const { id } = await ctx.params;

  await ensureTradeInTables();

  const rows = await db.select().from(tradeInRequests).where(eq(tradeInRequests.id, id)).limit(1);

  if (!rows[0]) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const photos = await db.select().from(tradeInPhotos).where(eq(tradeInPhotos.requestId, id)).orderBy(asc(tradeInPhotos.sortOrder));

  return NextResponse.json({ ok: true, item: rows[0], photos });

}


export async function PATCH(request: Request, ctx: Ctx) {

  const { id } = await ctx.params;

  await ensureTradeInTables();

  const b = (await request.json().catch(() => null)) as Record<string, unknown> | null;

  if (!b) return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });

  const rows = await db.select().from(tradeInRequests).where(eq(tradeInRequests.id, id)).limit(1);

  const row = rows[0];

  if (!row) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const upd: Record<string, unknown> = { updatedAt: new Date() };

  for (const k of ["manufacturer", "model", "caliber", "serialNumber", "customerName", "customerEmail", "customerPhone", "notes", "rejectionReason"] as const) {

    if (typeof b[k] === "string") upd[k] = b[k].trim();

  }

  if (b.estimateP25 !== undefined) upd.estimateP25 = b.estimateP25 === null || b.estimateP25 === "" ? null : Number(b.estimateP25);

  if (b.dealerOffer !== undefined) upd.dealerOffer = b.dealerOffer === null || b.dealerOffer === "" ? null : Number(b.dealerOffer);

  if (b.status === "submitted" || b.status === "handled" || b.status === "rejected") {

    upd.status = b.status;

    upd.handledAt = b.status === "submitted" ? null : new Date();

  }

  let loggedComp = false;

  const price = Number(b.closedSalePrice);

  if (b.status === "handled" && Number.isFinite(price) && price > 0) {

    const res = await appendHistoricalComps([{ source: "dealer_closed", manufacturer: String(upd.manufacturer ?? row.manufacturer), model: String(upd.model ?? row.model), caliber: String(b.closedCaliber ?? upd.caliber ?? row.caliber ?? "").trim(), condition: b.closedCondition === "new" ? "new" : "used", price, isSold: true, salesDate: new Date().toISOString().slice(0, 10), listingType: "trade_in_closed", title: `${upd.manufacturer ?? row.manufacturer} ${upd.model ?? row.model} (closed #${id.slice(0, 8)})` }]);

    loggedComp = res.inserted > 0;

  }

  await db.update(tradeInRequests).set(upd).where(eq(tradeInRequests.id, id));

  const fresh = (await db.select().from(tradeInRequests).where(eq(tradeInRequests.id, id)).limit(1))[0];

  let emailSent = false, emailError: string | undefined;

  if (b.sendCustomerEmail && fresh) {

    const decision = fresh.status === "rejected" ? "rejected" : fresh.dealerOffer && fresh.dealerOffer > 0 ? "offered" : "handled";

    const mail = await sendCustomerTradeInEmail({ toEmail: fresh.customerEmail, customerName: fresh.customerName, manufacturer: fresh.manufacturer, model: fresh.model, decision, reasonOrNote: fresh.status === "rejected" ? fresh.rejectionReason : fresh.notes, offerAmount: fresh.dealerOffer });

    emailSent = mail.sent; emailError = mail.error;

  }

  return NextResponse.json({ ok: true, item: fresh, loggedComp, emailSent, emailError });

}


export async function DELETE(_request: Request, ctx: Ctx) {

  const { id } = await ctx.params;

  await ensureTradeInTables();

  await db.delete(tradeInRequests).where(eq(tradeInRequests.id, id));

  await rm(requestDir(id), { recursive: true, force: true }).catch(() => {});

  return NextResponse.json({ ok: true });

}

