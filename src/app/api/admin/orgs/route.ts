import { cookies, headers } from "next/headers";
import { NextResponse } from "next/server";
import { DESK_AUTH_COOKIE, DESK_USER_COOKIE, effectiveOrgRole, getDeskAuthContext } from "@/lib/desk-auth";
import {
  clearDealerCatalogByAdmin,
  createDealerOrg,
  deleteDealerOrgByAdmin,
  listAllDealerCatalogSummaries,
  listDealerOrgs,
  listUsers,
  updateDealerOrg,
  type DealerOrgRow,
} from "@/lib/users-store";

async function ctx() {
  const c = await cookies(), h = await headers();
  const a = await getDeskAuthContext({
    cookieToken: c.get(DESK_AUTH_COOKIE)?.value,
    userCookie: c.get(DESK_USER_COOKIE)?.value,
    authorizationHeader: h.get("authorization"),
  });
  if (!a.ok) return null;
  const orgRole = effectiveOrgRole(a.user, a.role === "admin" && !a.user);
  return orgRole === "super_admin" || orgRole === "dealer_admin" ? { ...a, orgRole } : null;
}

async function orgsWithCatalog(orgs: DealerOrgRow[]) {
  const summaries = await listAllDealerCatalogSummaries(orgs.map((o) => o.id));
  return orgs.map((o) => {
    const s = summaries.get(o.id);
    return {
      ...o,
      catalogRows: s?.catalogRows ?? 0,
      catalogSummary: s?.catalogSummary ?? [],
    };
  });
}

export async function GET() {
  const a = await ctx();
  if (!a) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const all = await listDealerOrgs();
  const myOrg = a.user?.dealerId ?? "";
  const orgs = a.orgRole === "super_admin" ? all : all.filter((o) => o.id === myOrg && myOrg !== "");

  return NextResponse.json({
    orgs: await orgsWithCatalog(orgs),
  });
}

export async function POST(req: Request) {
  const a = await ctx();
  if (!a) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const b = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const isSuper = a.orgRole === "super_admin";
  const myOrg = a.user?.dealerId ?? "";

  try {
    if (b.action === "delete") {
      if (!isSuper) return NextResponse.json({ error: "Super Admin required" }, { status: 403 });
      const id = String(b.id ?? "").trim();
      if (!id) return NextResponse.json({ error: "Organization ID required" }, { status: 400 });
      const result = await deleteDealerOrgByAdmin(id);
      const orgs = await orgsWithCatalog(await listDealerOrgs());
      const users = await listUsers();
      return NextResponse.json({ ok: true, ...result, orgs, users });
    }

    if (b.action === "clearCatalog") {
      if (!isSuper) return NextResponse.json({ error: "Super Admin required" }, { status: 403 });
      const id = String(b.id ?? "").trim();
      if (!id) return NextResponse.json({ error: "Organization ID required" }, { status: 400 });
      const result = await clearDealerCatalogByAdmin(id);
      const orgs = await orgsWithCatalog(await listDealerOrgs());
      return NextResponse.json({ ok: true, ...result, orgs });
    }

    if (b.action === "update" || (b.id && b.action !== "create")) {
      const targetId = isSuper ? String(b.id ?? "").trim() : myOrg;
      if (!targetId) return NextResponse.json({ error: "Organization ID required" }, { status: 400 });
      if (!isSuper && targetId !== myOrg) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

      await updateDealerOrg(
        targetId,
        {
          name: typeof b.name === "string" ? b.name : undefined,
          fflNumber: typeof b.fflNumber === "string" ? b.fflNumber : undefined,
          contactEmail: typeof b.contactEmail === "string" ? b.contactEmail : undefined,
          phone: typeof b.phone === "string" ? b.phone : undefined,
          address: typeof b.address === "string" ? b.address : undefined,
          planTier: typeof b.planTier === "string" ? b.planTier : undefined,
          maxSeats: b.maxSeats !== undefined ? Number(b.maxSeats) : undefined,
          status: typeof b.status === "string" ? b.status : undefined,
        },
        isSuper,
      );
      const all = await listDealerOrgs();
      const filtered = isSuper ? all : all.filter((o) => o.id === myOrg);
      return NextResponse.json({
        ok: true,
        orgs: await orgsWithCatalog(filtered),
      });
    }

    if (!isSuper) return NextResponse.json({ error: "Super Admin required to create organizations" }, { status: 403 });
    const name = String(b.name ?? "").trim();
    if (!name) return NextResponse.json({ error: "Organization name required" }, { status: 400 });

    const org = await createDealerOrg({
      name,
      fflNumber: typeof b.fflNumber === "string" ? b.fflNumber : "",
      contactEmail: typeof b.contactEmail === "string" ? b.contactEmail : "",
      phone: typeof b.phone === "string" ? b.phone : "",
      address: typeof b.address === "string" ? b.address : "",
      planTier: typeof b.planTier === "string" ? b.planTier : "dealer_starter",
      maxSeats: b.maxSeats !== undefined ? Number(b.maxSeats) : 3,
    });
    return NextResponse.json({
      ok: true,
      org: { ...org, catalogRows: 0, catalogSummary: [] },
      orgs: await orgsWithCatalog(await listDealerOrgs()),
    });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 400 });
  }
}
