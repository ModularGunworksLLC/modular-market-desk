/**
 * GET /api/catalogs/import/status?jobId=
 */

import { cookies, headers } from "next/headers";
import { NextResponse } from "next/server";
import { DESK_AUTH_COOKIE, DESK_USER_COOKIE, getDeskAuthContext } from "@/lib/desk-auth";
import { getImportJob } from "@/lib/catalog-import-jobs";

export const runtime = "nodejs";

export async function GET(request: Request): Promise<NextResponse> {
  const c = await cookies(), h = await headers();
  const ctx = await getDeskAuthContext({
    cookieToken: c.get(DESK_AUTH_COOKIE)?.value,
    userCookie: c.get(DESK_USER_COOKIE)?.value,
    authorizationHeader: h.get("authorization"),
  });
  if (!ctx.ok) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const jobId = new URL(request.url).searchParams.get("jobId")?.trim() ?? "";
  if (!jobId) {
    return NextResponse.json({ error: "Missing jobId" }, { status: 400 });
  }

  const job = getImportJob(jobId);
  if (!job) {
    return NextResponse.json({ error: "Job not found" }, { status: 404 });
  }

  const isAdmin = ctx.role === "admin";
  const sessionDealerId = typeof ctx.user?.dealerId === "string" ? ctx.user.dealerId.trim() : "";
  if (!isAdmin && job.dealerId && job.dealerId !== sessionDealerId) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  return NextResponse.json({
    ok: true,
    jobId: job.id,
    status: job.status,
    vendorName: job.vendorName,
    sourceFile: job.sourceFile,
    replace: job.replace,
    result: job.result ?? null,
    error: job.error ?? null,
  });
}
