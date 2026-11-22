
import { randomUUID } from "node:crypto";

import { NextResponse } from "next/server";

import { db } from "@/lib/db";

import { tradeInRequests } from "@/lib/db/schema";

import { ensureTradeInTables } from "@/lib/trade-in/ensure";

import { estimateTradeInInterest } from "@/lib/trade-in/estimate";

export async function POST(req: Request) {

  const b = (await req.json().catch(() => ({}))) as { customerName?: string; customerEmail?: string; customerPhone?: string; notes?: string; items?: { manufacturer: string; model: string; caliber?: string; serialNumber?: string }[] };

  if (!b.customerName?.trim() || !b.customerEmail?.includes("@") || !Array.isArray(b.items) || !b.items.length) return NextResponse.json({ error: "Customer name, email, and at least 1 firearm required." }, { status: 400 });

  await ensureTradeInTables();

  const ids: string[] = [], tag = `BATCH-${randomUUID().slice(0, 6).toUpperCase()}`;

  for (const it of b.items) {

    const est = await estimateTradeInInterest({ manufacturer: it.manufacturer, model: it.model, caliber: it.caliber });

    const id = randomUUID(); ids.push(id);

    await db.insert(tradeInRequests).values({ id, status: "submitted", manufacturer: it.manufacturer.trim(), model: it.model.trim(), caliber: it.caliber?.trim() || null, serialNumber: (it.serialNumber || "BATCH-PENDING").trim(), customerName: b.customerName.trim(), customerEmail: b.customerEmail.trim(), customerPhone: (b.customerPhone || "N/A").trim(), notes: `[${tag} · ${b.items.length} guns] ${b.notes || ""}`.trim(), estimateP25: est.estimateP25, estimateLabel: est.label, createdAt: new Date() });

  }

  return NextResponse.json({ ok: true, count: ids.length, batchTag: tag });

}

