import { cookies, headers } from "next/headers";
import { DESK_AUTH_COOKIE, DESK_USER_COOKIE, getDeskAuthContext } from "@/lib/desk-auth";
/**
 * GET /api/catalogs/search?q=&vendor=&category=&inStockOnly=1&limit=
 * Master catalog search across distributors — includes parts (no firearm filter).
 */

import { NextResponse } from "next/server";

import { PARTS_KEYWORD_FACETS, parseCatalogSearchParams } from "@/lib/catalog-search";
import { searchCatalogItems } from "@/lib/catalog-search-query";

export const runtime = "nodejs";

export async function GET(request: Request): Promise<NextResponse> { const __c=await cookies(),__h=await headers(),__ctx=await getDeskAuthContext({cookieToken:__c.get(DESK_AUTH_COOKIE)?.value,userCookie:__c.get(DESK_USER_COOKIE)?.value,authorizationHeader:__h.get("authorization")});
  const parsed = parseCatalogSearchParams(new URL(request.url));

  try {
    const result = await searchCatalogItems(parsed);
    return NextResponse.json({
      ok: true,
      ...( __ctx.role==="admin"?result:JSON.parse(JSON.stringify(result,(k,v)=>k==="dealerPrice"?null:v)) ),
      partsFacets: PARTS_KEYWORD_FACETS,
    });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: (err as Error).message || "Catalog search failed" },
      { status: 500 },
    );
  }
}
