
import { cookies, headers } from "next/headers";

import { NextResponse } from "next/server";

import { DESK_AUTH_COOKIE, DESK_USER_COOKIE, effectiveOrgRole, getDeskAuthContext, type OrgRole } from "@/lib/desk-auth";

import { createUserByAdmin, deleteUserByAdmin, isMasterOwner, listAllDealerCatalogSummaries, listDealerOrgs, listUsers, updateUserByAdmin } from "@/lib/users-store";




function dealerVisibleUsers(all: Awaited<ReturnType<typeof listUsers>>, myOrg: string) {
  if (!myOrg) return [];
  return all.filter(
    (u) =>
      u.dealerId === myOrg &&
      !u.isOwner &&
      u.orgRole !== "super_admin" &&
      u.role !== "admin",
  );
}

async function adminCtx() {

  const c = await cookies(), h = await headers();

  const ctx = await getDeskAuthContext({

    cookieToken: c.get(DESK_AUTH_COOKIE)?.value,

    userCookie: c.get(DESK_USER_COOKIE)?.value,

    authorizationHeader: h.get("authorization"),

  });

  if (!ctx.ok) return null;

  const orgRole = effectiveOrgRole(ctx.user, ctx.role === "admin" && !ctx.user);

  return orgRole === "super_admin" || orgRole === "dealer_admin" ? { ...ctx, orgRole } : null;

}



export async function GET() {

  const ctx = await adminCtx();

  if (!ctx) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const all = await listUsers(), orgs = await listDealerOrgs(), myOrg = ctx.user?.dealerId ?? "";

  const users = ctx.orgRole === "super_admin" ? all : dealerVisibleUsers(all, myOrg);

  const visibleOrgs = ctx.orgRole === "super_admin" ? orgs : orgs.filter((o) => o.id === myOrg && myOrg !== "");
  const summaries = await listAllDealerCatalogSummaries(visibleOrgs.map((o) => o.id));
  const orgsWithCatalog = visibleOrgs.map((o) => {
    const s = summaries.get(o.id);
    return {
      ...o,
      catalogRows: s?.catalogRows ?? 0,
      catalogSummary: s?.catalogSummary ?? [],
    };
  });

  return NextResponse.json({

    users,

    orgs: orgsWithCatalog,

    orgRole: ctx.orgRole,

    dealerId: myOrg,

  });

}



export async function POST(req: Request) {

  const ctx = await adminCtx();

  if (!ctx) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const b = (await req.json().catch(() => ({}))) as Record<string, string>;

  const isSuper = ctx.orgRole === "super_admin", myOrg = ctx.user?.dealerId ?? "";



  const parseOrgRole = (v?: string): OrgRole => {

    if (!isSuper) return "dealer_staff";

    if (v === "super_admin") return "super_admin";

    if (v === "dealer_admin") return "dealer_admin";

    return "dealer_staff";

  };



  try {

    if (b.action === "create") {

      const dealerId = isSuper ? (b.dealerId ?? "").trim() : myOrg;

      if (!isSuper && !dealerId) return NextResponse.json({ error: "No dealer organization assigned." }, { status: 400 });

      const role = dealerId ? "pro" : isSuper && b.role === "admin" ? "admin" : isSuper && b.role === "pro" ? "pro" : "user";

      await createUserByAdmin({

        ...b,

        dealerId,

        orgRole: parseOrgRole(b.orgRole),

        role,

        email: b.email ?? "",

        password: b.password ?? "",

      });

    } else if (b.action === "delete" && b.id) {
      if (!isSuper) return NextResponse.json({ error: "Super Admin required to delete accounts." }, { status: 403 });
      await deleteUserByAdmin(b.id);
    } else if (b.id) {

      const target = (await listUsers()).find((u) => u.id === b.id);

      if (!target) return NextResponse.json({ error: "User not found" }, { status: 404 });

      if (!isSuper && (!myOrg || target.dealerId !== myOrg || target.isOwner || target.orgRole === "super_admin" || target.role === "admin")) {
        return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      }

      if (!isSuper && target.orgRole !== "dealer_staff" && target.id !== ctx.user?.uid) {

        return NextResponse.json({ error: "Only platform admin can modify Dealer Admin accounts." }, { status: 403 });

      }



      const nextOrgRole = !isSuper ? target.orgRole : b.orgRole ? parseOrgRole(b.orgRole) : undefined;

      const nextRole = !isSuper

        ? undefined

        : b.role === "admin"

          ? "admin"

          : b.role === "pro"

            ? "pro"

            : b.role === "user"

              ? "user"

              : undefined;



      await updateUserByAdmin(b.id, {

        ...b,

        dealerId: isSuper ? b.dealerId : myOrg,

        orgRole: nextOrgRole,

        allowOwnerSelf: !ctx.user || isMasterOwner(ctx.user.email),

        role: nextRole,

        status: b.status as "pending" | "active" | "disabled" | undefined,

      });

    }



    const all = await listUsers();

    return NextResponse.json({ ok: true, users: isSuper ? all : dealerVisibleUsers(all, myOrg) });

  } catch (e) {

    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 400 });

  }

}

