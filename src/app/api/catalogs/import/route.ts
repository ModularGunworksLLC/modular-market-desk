/**
 * POST /api/catalogs/import  (multipart/form-data)
 *   fields: file, vendor, delimiter?, replace? ("1"), dealerId? (admin)
 *
 * Accepts the CSV quickly, runs import in the background, returns { jobId }.
 * Poll GET /api/catalogs/import/status?jobId=
 */

import { createWriteStream } from "node:fs";
import { mkdir, unlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createReadStream } from "node:fs";
import { pipeline } from "node:stream/promises";
import { Readable } from "node:stream";
import type { ReadableStream as WebReadableStream } from "node:stream/web";

import { and, eq } from "drizzle-orm";
import { cookies, headers } from "next/headers";
import { NextResponse } from "next/server";
import { DESK_AUTH_COOKIE, DESK_USER_COOKIE, getDeskAuthContext } from "@/lib/desk-auth";

import { importCatalogCsv } from "@/lib/csv/importer";
import { getPresetForVendor } from "@/lib/catalog-queries";
import { errorMessage } from "@/lib/api-error";
import { db } from "@/lib/db";
import { catalogItems } from "@/lib/db/schema";
import {
  createImportJob,
  hasActiveImport,
  markImportDone,
  markImportError,
  markImportRunning,
  normalizeVendorKey,
  pruneOldImportJobs,
} from "@/lib/catalog-import-jobs";

export const runtime = "nodejs";
export const maxDuration = 300;

export async function POST(request: Request): Promise<NextResponse> {
  pruneOldImportJobs();

  const c = await cookies(), h = await headers();
  const ctx = await getDeskAuthContext({
    cookieToken: c.get(DESK_AUTH_COOKIE)?.value,
    userCookie: c.get(DESK_USER_COOKIE)?.value,
    authorizationHeader: h.get("authorization"),
  });
  if (!ctx.ok) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const isAdmin = ctx.role === "admin";
  const sessionDealerId = typeof ctx.user?.dealerId === "string" ? ctx.user.dealerId.trim() : "";
  const isDealerAdmin = Boolean(sessionDealerId) && ctx.user?.orgRole === "dealer_admin";
  if (!isAdmin && !isDealerAdmin) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  if (hasActiveImport(sessionDealerId || "")) {
    return NextResponse.json(
      { error: "An import is already running on this server. Wait for it to finish, then try again." },
      { status: 409 },
    );
  }

  const contentType = request.headers.get("content-type") ?? "";
  if (!contentType.toLowerCase().includes("multipart/form-data")) {
    return NextResponse.json(
      { error: `Expected multipart/form-data (got ${contentType || "no Content-Type"}).` },
      { status: 400 },
    );
  }

  let form: FormData;
  try {
    form = await request.formData();
  } catch (err) {
    return NextResponse.json(
      { error: `Failed to parse upload as multipart/form-data: ${errorMessage(err)}.` },
      { status: 400 },
    );
  }

  const file = form.get("file");
  const vendorRaw = String(form.get("vendor") ?? "").trim();
  const delimiterOverride = String(form.get("delimiter") ?? "").trim();
  const replace = String(form.get("replace") ?? "") === "1" || String(form.get("replace") ?? "") === "true";

  if (!(file instanceof File)) {
    return NextResponse.json({ error: "Missing 'file' upload." }, { status: 400 });
  }

  let dealerId = "";
  let vendor = "";
  if (isDealerAdmin && !isAdmin) {
    dealerId = sessionDealerId;
    vendor = normalizeVendorKey(vendorRaw);
    if (!vendor) {
      return NextResponse.json(
        { error: "Type a vendor / distributor name for this CSV (e.g. lipseys, chattanooga)." },
        { status: 400 },
      );
    }
  } else {
    vendor = normalizeVendorKey(vendorRaw) || vendorRaw.toLowerCase();
    if (!vendor) {
      return NextResponse.json({ error: "Missing 'vendor'." }, { status: 400 });
    }
    dealerId = String(form.get("dealerId") ?? "").trim();
  }

  const preset =
    (await getPresetForVendor(vendor)) ??
    (await getPresetForVendor("store_catalog"));
  if (!preset) {
    return NextResponse.json(
      { error: `No CSV preset for "${vendor}". Seed presets or add a mapping first.` },
      { status: 409 },
    );
  }

  const dir = join(tmpdir(), "mgw-catalog-imports");
  await mkdir(dir, { recursive: true });
  const safeName = file.name.replace(/[^a-zA-Z0-9._-]+/g, "_").slice(0, 80) || "upload.csv";
  const tmpPath = join(dir, `${Date.now()}_${safeName}`);

  try {
    const nodeIn = Readable.fromWeb(file.stream() as unknown as WebReadableStream<Uint8Array>);
    await pipeline(nodeIn, createWriteStream(tmpPath));
  } catch (err) {
    return NextResponse.json({ error: `Failed to save upload: ${errorMessage(err)}` }, { status: 500 });
  }

  const job = createImportJob({
    dealerId,
    vendorName: vendor,
    sourceFile: file.name,
    replace,
  });

  // Fire-and-forget background import (keeps HTTP under Cloudflare's ~100s limit).
  void (async () => {
    markImportRunning(job);
    try {
      if (replace) {
        await db
          .delete(catalogItems)
          .where(and(eq(catalogItems.dealerId, dealerId), eq(catalogItems.vendorName, vendor)));
      }
      const result = await importCatalogCsv(createReadStream(tmpPath), {
        dealerId,
        vendorName: vendor,
        columnMap: preset.columnMap,
        delimiter: delimiterOverride || undefined,
        sourceFile: file.name,
      });
      markImportDone(job, result);
    } catch (err) {
      markImportError(job, errorMessage(err));
    } finally {
      unlink(tmpPath).catch(() => {});
    }
  })();

  return NextResponse.json({
    ok: true,
    accepted: true,
    jobId: job.id,
    vendorName: vendor,
    replace,
    message: "Import accepted. Poll status until done.",
  });
}
