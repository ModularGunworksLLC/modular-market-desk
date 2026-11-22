
import { createHash, randomUUID } from "node:crypto";

import { and, eq, like, or, sql } from "drizzle-orm";

import { db } from "@/lib/db";

import { historicalComps, oaSoldComps, tgvSoldComps } from "@/lib/db/schema";



export type HistoricalSource =

  | "outdoor_analytics"

  | "gunbroker_csv"

  | "truegunvalue"

  | "dealer_closed"

  | "web_ask";



function norm(s: string | null | undefined): string {

  return (s ?? "").trim().toLowerCase().replace(/\s+/g, " ");

}



export function oaCompHash(row: {

  condition: string;

  modelId: number;

  caliberId: number;

  price: number;

  salesDate?: string | null;

  title?: string | null;

}): string {

  const raw = [

    norm(row.condition),

    String(row.modelId),

    String(row.caliberId),

    norm(row.salesDate),

    Number(row.price).toFixed(2),

    norm(row.title).slice(0, 120),

  ].join("|");

  return createHash("sha256").update(raw).digest("hex").slice(0, 32);

}



export function historicalCompHash(row: {

  source: HistoricalSource;

  manufacturer: string;

  model: string;

  caliber?: string | null;

  condition?: string | null;

  price: number;

  isSold?: boolean;

  salesDate?: string | null;

  title?: string | null;

}): string {

  const raw = [

    norm(row.source),

    norm(row.manufacturer),

    norm(row.model),

    norm(row.caliber),

    norm(row.condition || "used"),

    row.isSold === false ? "ask" : "sold",

    norm(row.salesDate),

    Number(row.price).toFixed(2),

    norm(row.title).slice(0, 120),

  ].join("|");

  return createHash("sha256").update(raw).digest("hex").slice(0, 32);

}




export async function ensureHistoricalWarehouseTables(): Promise<void> {

  const cols = await db.$client.execute("PRAGMA table_info(oa_sold_comps)");

  const hasHash = cols.rows.some((r) => String(r.name) === "comp_hash");

  if (!hasHash) {

    await db.$client.execute("ALTER TABLE oa_sold_comps ADD COLUMN comp_hash text");

  }

  await db.$client.executeMultiple(`

    CREATE UNIQUE INDEX IF NOT EXISTS oa_sold_comps_hash_ux ON oa_sold_comps (comp_hash);

    CREATE TABLE IF NOT EXISTS historical_comps (

      id text PRIMARY KEY NOT NULL,

      dedupe_hash text NOT NULL,

      source text NOT NULL,

      manufacturer text NOT NULL,

      model text NOT NULL,

      caliber text DEFAULT '' NOT NULL,

      condition text DEFAULT 'used' NOT NULL,

      upc text,

      mpn text,

      price real NOT NULL,

      is_sold integer DEFAULT 1 NOT NULL,

      sales_date text DEFAULT '' NOT NULL,

      listing_type text DEFAULT '' NOT NULL,

      title text DEFAULT '' NOT NULL,

      url text,

      synced_at integer DEFAULT (unixepoch()) NOT NULL

    );

    CREATE UNIQUE INDEX IF NOT EXISTS historical_comps_dedupe_ux ON historical_comps (dedupe_hash);

    CREATE INDEX IF NOT EXISTS historical_comps_mfr_model_idx ON historical_comps (manufacturer, model);

    CREATE INDEX IF NOT EXISTS historical_comps_upc_idx ON historical_comps (upc);

    CREATE INDEX IF NOT EXISTS historical_comps_source_idx ON historical_comps (source);

    CREATE INDEX IF NOT EXISTS historical_comps_date_idx ON historical_comps (sales_date);

  `);

}



export async function appendOaSoldComps(

  leaf: { condition: string; modelId: number; caliberId: number },

  rows: Array<{ price: number; salesDate?: string; listingType?: string; title?: string }>,

  syncedAt = new Date(),

): Promise<number> {

  if (!rows.length) return 0;

  await ensureHistoricalWarehouseTables();

  let inserted = 0;

  const chunk = 200;

  for (let i = 0; i < rows.length; i += chunk) {

    const slice = rows.slice(i, i + chunk).filter((r) => Number.isFinite(r.price) && r.price > 0);

    if (!slice.length) continue;

    const res = await db

      .insert(oaSoldComps)

      .values(

        slice.map((r) => ({

          id: randomUUID(),

          compHash: oaCompHash({

            condition: leaf.condition,

            modelId: leaf.modelId,

            caliberId: leaf.caliberId,

            price: r.price,

            salesDate: r.salesDate,

            title: r.title,

          }),

          condition: leaf.condition,

          modelId: leaf.modelId,

          caliberId: leaf.caliberId,

          price: r.price,

          salesDate: r.salesDate ?? "",

          listingType: r.listingType ?? "",

          title: r.title ?? "",

          syncedAt,

        })),

      )

      .onConflictDoNothing({ target: oaSoldComps.compHash });

    inserted += Number(res.rowsAffected ?? 0);

  }

  return inserted;

}




export type HistoricalCompInput = {

  source: HistoricalSource;

  manufacturer: string;

  model: string;

  caliber?: string;

  condition?: "new" | "used" | "any";

  upc?: string;

  mpn?: string;

  price: number;

  isSold?: boolean;

  salesDate?: string;

  listingType?: string;

  title?: string;

  url?: string;

};



export async function appendHistoricalComps(

  rows: HistoricalCompInput[],

  syncedAt = new Date(),

): Promise<{ inserted: number; skippedDuplicates: number }> {

  await ensureHistoricalWarehouseTables();

  const valid = rows.filter(

    (r) => r.manufacturer.trim() && r.model.trim() && Number.isFinite(r.price) && r.price > 0,

  );

  let inserted = 0;

  const chunk = 200;

  for (let i = 0; i < valid.length; i += chunk) {

    const slice = valid.slice(i, i + chunk);

    const res = await db

      .insert(historicalComps)

      .values(

        slice.map((r) => ({

          id: randomUUID(),

          dedupeHash: historicalCompHash(r),

          source: r.source,

          manufacturer: r.manufacturer.trim(),

          model: r.model.trim(),

          caliber: (r.caliber ?? "").trim(),

          condition: r.condition ?? "used",

          upc: r.upc?.trim() || null,

          mpn: r.mpn?.trim() || null,

          price: r.price,

          isSold: r.isSold !== false,

          salesDate: (r.salesDate ?? "").trim(),

          listingType: (r.listingType ?? "").trim(),

          title: (r.title ?? "").trim(),

          url: r.url?.trim() || null,

          syncedAt,

        })),

      )

      .onConflictDoNothing({ target: historicalComps.dedupeHash });

    inserted += Number(res.rowsAffected ?? 0);

  }

  return { inserted, skippedDuplicates: Math.max(0, valid.length - inserted) };

}



/** Pulls verified sold comps from historical_comps + tgv_sold_comps when OA is missing or thin. */

export async function querySupplementarySoldComps(args: {

  manufacturer: string;

  model: string;

  caliber?: string;

  upc?: string;

  condition?: "new" | "used" | "any";

}): Promise<Array<{ price: number; salesDate: string; listingType: string; title: string; source: string }>> {

  await ensureHistoricalWarehouseTables();

  const mfr = args.manufacturer.trim();

  const mdl = args.model.trim();

  if (!mfr || !mdl) return [];



  const condFilter =

    args.condition && args.condition !== "any"

      ? or(eq(historicalComps.condition, args.condition), eq(historicalComps.condition, "any"))

      : undefined;



  const whereClause = args.upc?.trim()

    ? and(eq(historicalComps.isSold, true), eq(historicalComps.upc, args.upc.trim()), condFilter)

    : and(

        eq(historicalComps.isSold, true),

        like(historicalComps.manufacturer, `%${mfr}%`),

        like(historicalComps.model, `%${mdl}%`),

        condFilter,

      );



  const histRows = await db.select().from(historicalComps).where(whereClause).limit(500);

  const out = histRows.map((r) => ({

    price: r.price,

    salesDate: r.salesDate,

    listingType: r.listingType || r.source,

    title: r.title || `${r.manufacturer} ${r.model}`,

    source: r.source,

  }));



  // Also pull individual sold rows from tgv_sold_comps if available

  const tgvCondition = args.condition === "new" ? "new" : "used";

  const tgvRows = await db

    .select({

      price: tgvSoldComps.price,

      soldDate: tgvSoldComps.salesDateText,

      title: tgvSoldComps.title,

    })

    .from(tgvSoldComps)

    .where(

      and(

        like(tgvSoldComps.condition, `%${tgvCondition}%`),

        like(tgvSoldComps.manufacturer, `%${mfr}%`),

        like(tgvSoldComps.model, `%${mdl}%`),

      ),

    )

    .limit(500);



  for (const r of tgvRows) {

    if (r.price > 0) {

      out.push({

        price: r.price,

        salesDate: r.soldDate ?? "",

        listingType: "truegunvalue",

        title: r.title || `${mfr} ${mdl}`,

        source: "truegunvalue",

      });

    }

  }

  return out;

}

