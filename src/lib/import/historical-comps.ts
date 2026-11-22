
import { parse } from "csv-parse/sync";

import { detectDelimiter } from "@/lib/csv/delimiter";

import {

  appendHistoricalComps,

  type HistoricalCompInput,

  type HistoricalSource,

} from "@/lib/historical-warehouse";



export interface HistoricalImportResult {

  source: HistoricalSource;

  parsed: number;

  inserted: number;

  skippedDuplicates: number;

  skippedInvalid: number;

}



function normKey(k: string): string {

  return k.toLowerCase().replace(/[^a-z0-9]+/g, "");

}



function parsePrice(raw: unknown): number {

  if (typeof raw === "number") return Number.isFinite(raw) ? raw : 0;

  const cleaned = String(raw ?? "").replace(/[^0-9.-]+/g, "");

  const n = Number.parseFloat(cleaned);

  return Number.isFinite(n) ? n : 0;

}




function parseCondition(raw: unknown): "new" | "used" | "any" {

  const s = String(raw ?? "").trim().toLowerCase();

  if (!s) return "used";

  if (s.includes("new") || s === "nib" || s === "bnib" || s === "factory new") return "new";

  if (s.includes("used") || s.includes("preowned") || s.includes("pre-owned") || s.includes("exc")) return "used";

  return "any";

}



function pick(row: Record<string, unknown>, aliases: string[]): string {

  const byNorm = new Map<string, unknown>();

  for (const [k, v] of Object.entries(row)) byNorm.set(normKey(k), v);

  for (const a of aliases) {

    const val = byNorm.get(normKey(a));

    if (val !== undefined && val !== null && String(val).trim() !== "") return String(val).trim();

  }

  return "";

}




const ALIASES = {

  manufacturer: ["manufacturer", "make", "brand", "mfr", "mfg"],

  model: ["model", "modelname", "itemmodel", "firearmmodel"],

  caliber: ["caliber", "gauge", "cartridge", "chamber"],

  condition: ["condition", "cond", "itemcondition", "state"],

  upc: ["upc", "upccode", "barcode", "ean"],

  mpn: ["mpn", "sku", "partnumber", "itemnumber", "mfgpart"],

  price: ["price", "soldprice", "finalprice", "winningbid", "saleprice", "amount", "closedprice"],

  salesDate: ["salesdate", "solddate", "enddate", "date", "closeddate", "ended"],

  listingType: ["listingtype", "type", "saletype", "auctiontype"],

  title: ["title", "itemtitle", "description", "name", "listingtitle"],

  url: ["url", "link", "itemurl", "listingurl"],

};




export function normalizeHistoricalRows(

  rows: Record<string, unknown>[],

  source: HistoricalSource,

  defaultCondition?: "new" | "used" | "any",

): { valid: HistoricalCompInput[]; skippedInvalid: number } {

  const valid: HistoricalCompInput[] = [];

  let skippedInvalid = 0;

  for (const r of rows) {

    const manufacturer = pick(r, ALIASES.manufacturer);

    const model = pick(r, ALIASES.model);

    const price = parsePrice(pick(r, ALIASES.price));

    if (!manufacturer || !model || price <= 0) { skippedInvalid++; continue; }

    const rawCond = pick(r, ALIASES.condition);

    valid.push({

      source, manufacturer, model, price,

      caliber: pick(r, ALIASES.caliber) || undefined,

      condition: rawCond ? parseCondition(rawCond) : (defaultCondition ?? "used"),

      upc: pick(r, ALIASES.upc) || undefined,

      mpn: pick(r, ALIASES.mpn) || undefined,

      isSold: source !== "web_ask",

      salesDate: pick(r, ALIASES.salesDate) || undefined,

      listingType: pick(r, ALIASES.listingType) || source,

      title: pick(r, ALIASES.title) || `${manufacturer} ${model}`,

      url: pick(r, ALIASES.url) || undefined,

    });

  }

  return { valid, skippedInvalid };

}




export async function importHistoricalCompsPayload(args: {

  rawText: string;

  format?: "csv" | "json";

  source: HistoricalSource;

  defaultCondition?: "new" | "used" | "any";

}): Promise<HistoricalImportResult> {

  const trimmed = args.rawText.trim();

  if (!trimmed) {

    return { source: args.source, parsed: 0, inserted: 0, skippedDuplicates: 0, skippedInvalid: 0 };

  }

  const isJson = args.format === "json" || trimmed.startsWith("[") || trimmed.startsWith("{");

  let rows: Record<string, unknown>[] = [];

  if (isJson) {

    const parsed = JSON.parse(trimmed);

    rows = Array.isArray(parsed) ? parsed : Array.isArray(parsed.rows) ? parsed.rows : [parsed];

  } else {

    const firstLine = trimmed.split(/\r?\n/, 1)[0] ?? "";

    const delimiter = detectDelimiter(firstLine);

    rows = parse(trimmed, { columns: true, skip_empty_lines: true, relax_column_count: true, delimiter }) as Record<string, unknown>[];

  }

  const { valid, skippedInvalid } = normalizeHistoricalRows(rows, args.source, args.defaultCondition);

  const { inserted, skippedDuplicates } = await appendHistoricalComps(valid);

  return { source: args.source, parsed: rows.length, inserted, skippedDuplicates, skippedInvalid };

}

