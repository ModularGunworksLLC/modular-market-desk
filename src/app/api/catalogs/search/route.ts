import { cookies, headers } from "next/headers";
import { DESK_AUTH_COOKIE, DESK_USER_COOKIE, getDeskAuthContext } from "@/lib/desk-auth";
/**
 * GET /api/catalogs/search?q=&vendor=&category=&inStockOnly=1&limit=
 * Master / store catalog search — includes parts (no firearm filter).
 * Admin sees platform wholesale (dealer_id = ""); dealers see only their store rows.
 */

import { NextResponse } from "next/server";

import { PARTS_KEYWORD_FACETS, parseCatalogSearchParams } from "@/lib/catalog-search";
import { searchCatalogItems } from "@/lib/catalog-search-query";

export const runtime = "nodejs";

export async function GET(request: Request): Promise<NextResponse> {
  const __c = await cookies(), __h = await headers();
  const __ctx = await getDeskAuthContext({
    cookieToken: __c.get(DESK_AUTH_COOKIE)?.value,
    userCookie: __c.get(DESK_USER_COOKIE)?.value,
    authorizationHeader: __h.get("authorization"),
  });

  if (!__ctx.ok) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  const dealerId = typeof __ctx.user?.dealerId === "string" ? __ctx.user.dealerId.trim() : "";
  const isAdmin = __ctx.role === "admin";
  if (!isAdmin && !dealerId) {
    return NextResponse.json({ ok: false, error: "Forbidden" }, { status: 403 });
  }

  const parsed = parseCatalogSearchParams(new URL(request.url));
  const scopeDealerId = isAdmin ? "" : dealerId;

  try {
    const result = await searchCatalogItems({ ...parsed, dealerId: scopeDealerId });
    const showDealerPrice = isAdmin || Boolean(dealerId);
    return NextResponse.json({
      ok: true,
      ...(showDealerPrice
        ? result
        : JSON.parse(JSON.stringify(result, (k, v) => (k === "dealerPrice" ? null : v)))),
      partsFacets: PARTS_KEYWORD_FACETS,
      scope: isAdmin ? "platform" : "store",
    });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: (err as Error).message || "Catalog search failed" },
      { status: 500 },
    );
  }
}
