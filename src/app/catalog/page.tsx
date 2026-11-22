
import { cookies, headers } from "next/headers";

import { redirect } from "next/navigation";

import { DESK_AUTH_COOKIE, DESK_USER_COOKIE, getDeskAuthContext } from "@/lib/desk-auth";

import { CatalogSearchClient } from "./CatalogSearchClient";



export const dynamic = "force-dynamic";



export default async function CatalogPage() {

  const c = await cookies(), h = await headers();

  const ctx = await getDeskAuthContext({ cookieToken: c.get(DESK_AUTH_COOKIE)?.value, userCookie: c.get(DESK_USER_COOKIE)?.value, authorizationHeader: h.get("authorization") });

  if (!ctx.ok || ctx.role !== "admin") redirect("/evaluate");

  return (

    <main className="mx-auto max-w-[1800px] px-4 py-6">

      <div className="mb-6">

        <h1 className="text-lg font-semibold tracking-tight">Master catalog</h1>

        <p className="text-xs text-desk-muted">

          Search all imported distributors for the best dealer price — firearms and parts.

          Keeps Evaluate&apos;s firearm-only wholesale filters out of this path.

        </p>

      </div>

      <CatalogSearchClient />

    </main>

  );

}

