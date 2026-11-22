
import { NextResponse } from "next/server";

import { errorMessage } from "@/lib/api-error";

import { importHistoricalCompsPayload } from "@/lib/import/historical-comps";

import type { HistoricalSource } from "@/lib/historical-warehouse";



export const runtime = "nodejs";

export const maxDuration = 300;



const VALID_SOURCES = new Set<HistoricalSource>([

  "outdoor_analytics",

  "gunbroker_csv",

  "truegunvalue",

  "dealer_closed",

  "web_ask",

]);



function parseSource(raw: unknown): HistoricalSource | null {

  const s = String(raw ?? "").trim() as HistoricalSource;

  return VALID_SOURCES.has(s) ? s : null;

}




export async function POST(request: Request): Promise<NextResponse> {

  try {

    const ct = (request.headers.get("content-type") ?? "").toLowerCase();

    let rawText = "";

    let source: HistoricalSource | null = null;

    let defaultCondition: "new" | "used" | "any" | undefined;

    if (ct.includes("multipart/form-data")) {

      const form = await request.formData();

      const file = form.get("file");

      if (!(file instanceof File)) return NextResponse.json({ error: "Missing 'file'" }, { status: 400 });

      source = parseSource(form.get("source"));

      const cond = String(form.get("defaultCondition") ?? "").trim();

      if (cond === "new" || cond === "used" || cond === "any") defaultCondition = cond;

      rawText = await file.text();

    } else {

      const body = await request.json();

      source = parseSource(body?.source);

      if (body?.defaultCondition === "new" || body?.defaultCondition === "used" || body?.defaultCondition === "any") {

        defaultCondition = body.defaultCondition;

      }

      rawText = typeof body?.rawText === "string" ? body.rawText : JSON.stringify(body?.rows ?? []);

    }

    if (!source) return NextResponse.json({ error: "Invalid or missing 'source'" }, { status: 400 });

    const result = await importHistoricalCompsPayload({ rawText, source, defaultCondition });

    return NextResponse.json({ ok: true, ...result });

  } catch (err) {

    return NextResponse.json({ error: errorMessage(err) }, { status: 500 });

  }

}

