import { NextResponse } from "next/server";

export const runtime = "nodejs";

/** Retired debug sink — kept as no-op so old clients do not 404 loudly. */
export async function POST() {
  return new NextResponse(null, { status: 204 });
}
