
import { NextResponse } from "next/server";

import { z } from "zod";

import { errorMessage } from "@/lib/api-error";

import { IdentifyError, identifyFirearm } from "@/lib/identify";

import { clientIp, rateLimitOk } from "@/lib/trade-in/rate-limit";



export const runtime = "nodejs";

export const maxDuration = 60;



const bodySchema = z.object({

  images: z

    .array(

      z.object({

        mimeType: z.string().min(1).max(60),

        dataBase64: z.string().min(16).max(6_000_000),

      }),

    )

    .min(1)

    .max(2),

});




export async function POST(request: Request) {

  const ip = clientIp(request.headers);

  if (!rateLimitOk(`trade-in-identify:${ip}`, 12, 60_000)) {

    return NextResponse.json({ error: "Too many photo scans — try again shortly." }, { status: 429 });

  }

  const json = await request.json().catch(() => null);

  const parsed = bodySchema.safeParse(json);

  if (!parsed.success) {

    return NextResponse.json({ error: "Invalid image payload." }, { status: 400 });

  }

  try {

    const result = await identifyFirearm({ images: parsed.data.images });

    return NextResponse.json({ ok: true, identity: result.identity });

  } catch (err) {

    const status = err instanceof IdentifyError ? err.status : 500;

    return NextResponse.json({ error: errorMessage(err) }, { status });

  }

}

