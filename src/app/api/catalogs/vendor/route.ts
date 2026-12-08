/**
 * DELETE /api/catalogs/vendor?vendor=chattanooga
 * Removes all catalog_items for that vendor under the caller's dealer_id.
 */

import { and, count, eq } from "drizzle-orm";
import { cookies, headers } from "next/headers";
import { NextResponse } from "next/server";
import { DESK_AUTH_COOKIE, DESK_USER_COOKIE, getDeskAuthContext } from "@/lib/desk-auth";
import { normalizeVendorKey } from "@/lib/catalog-import-jobs";
import { db } from "@/lib/db";
import { catalogItems } from "@/lib/db/schema";

export const runtime = "nodejs";

export async function DELETE(request: Request): Promise<NextResponse> {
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

  const url = new URL(request.url);
  const vendor = normalizeVendorKey(url.searchParams.get("vendor") ?? "");
  if (!vendor) {
    return NextResponse.json({ error: "Missing vendor" }, { status: 400 });
  }

  let dealerId = sessionDealerId;
  if (isAdmin) {
    const override = (url.searchParams.get("dealerId") ?? "").trim();
    if (override) dealerId = override;
    // Admin wiping platform wholesale: dealerId may be ""
    if (!override && !sessionDealerId) dealerId = "";
  }
  if (!isAdmin && !dealerId) {
    return NextResponse.json({ error: "No dealer scope" }, { status: 400 });
  }

  const before = await db
    .select({ n: count() })
    .from(catalogItems)
    .where(and(eq(catalogItems.dealerId, dealerId), eq(catalogItems.vendorName, vendor)));
  const deleted = Number(before[0]?.n ?? 0);

  await db
    .delete(catalogItems)
    .where(and(eq(catalogItems.dealerId, dealerId), eq(catalogItems.vendorName, vendor)));

  return NextResponse.json({ ok: true, vendorName: vendor, deleted });
}
