// @ts-nocheck — recovered from webpack cache after accidental truncate; types above are the public contract.
import { createHash, randomBytes, randomUUID, scryptSync, timingSafeEqual } from "node:crypto";
import { createClient } from "@libsql/client";
import type { DeskRole, OrgRole } from "@/lib/desk-auth";

export interface DealerOrgRow {
  id: string;
  name: string;
  slug: string;
  fflNumber: string;
  contactEmail: string;
  phone: string;
  address: string;
  planTier: string;
  maxSeats: number;
  status: string;
  created_at: string;
}

export type UserStatus = "pending" | "active" | "disabled";

export interface DeskUserRow {
  isOwner?: boolean;
  id: string;
  email: string;
  name: string;
  firstName: string;
  lastName: string;
  phone: string;
  company: string;
  orgName: string;
  notes: string;
  role: DeskRole;
  dealerId: string;
  orgRole: OrgRole;
  status: UserStatus;
  created_at: string;
  updated_at: string;
  paidUntil?: string;
  paypalSubscriptionId?: string;
  paypalPlan?: string;
}

export interface DealerCatalogVendorSummary {
  vendorName: string;
  rows: number;
}

export interface DealerCatalogSummary {
  dealerId: string;
  catalogRows: number;
  catalogSummary: DealerCatalogVendorSummary[];
}

export function isMasterOwner(email) {
    const m = (process.env.MASTER_ADMIN_EMAIL ?? "").trim().toLowerCase();
    return Boolean(m && email && email.trim().toLowerCase() === m);
}
function db() {
    return createClient({
        url: process.env.DATABASE_URL ?? "file:./data/desk.db"
    });
}
export function hashPassword(pw) {
    const s = randomBytes(16).toString("hex");
    return `${s}:${scryptSync(pw, s, 64).toString("hex")}`;
}
export function verifyPassword(pw, stored) {
    const [s, h] = stored.split(":");
    if (!s || !h) return false;
    const a = Buffer.from(h, "hex"), b = scryptSync(pw, s, 64);
    return a.length === b.length && timingSafeEqual(a, b);
}
export function hashToken(t) {
    return createHash("sha256").update(t).digest("hex");
}
function splitName(full) {
    const p = full.trim().split(/\s+/);
    return [
        p[0] ?? "",
        p.slice(1).join(" ")
    ];
}
export async function ensureUsersTables() {
    const c = db();
    try {
        await c.execute(`CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE, name TEXT NOT NULL, first_name TEXT NOT NULL DEFAULT '', last_name TEXT NOT NULL DEFAULT '', phone TEXT NOT NULL DEFAULT '', company TEXT NOT NULL DEFAULT '', notes TEXT NOT NULL DEFAULT '', role TEXT NOT NULL DEFAULT 'user', status TEXT NOT NULL DEFAULT 'pending', password_hash TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL)`);
        await c.execute(`CREATE TABLE IF NOT EXISTS user_sessions (token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL, role TEXT NOT NULL, expires_at TEXT NOT NULL, created_at TEXT NOT NULL)`);
        for (const col of [
            "first_name",
            "last_name",
            "company",
            "notes"
        ]){
            try {
                await c.execute(`ALTER TABLE users ADD COLUMN ${col} TEXT NOT NULL DEFAULT ''`);
            } catch  {}
        }
        await c.execute(`CREATE TABLE IF NOT EXISTS dealer_orgs (id TEXT PRIMARY KEY, name TEXT NOT NULL, slug TEXT NOT NULL UNIQUE, status TEXT NOT NULL DEFAULT 'active', created_at TEXT NOT NULL)`);
        for (const [col, def] of [
            [
                "ffl_number",
                "TEXT NOT NULL DEFAULT ''"
            ],
            [
                "contact_email",
                "TEXT NOT NULL DEFAULT ''"
            ],
            [
                "phone",
                "TEXT NOT NULL DEFAULT ''"
            ],
            [
                "address",
                "TEXT NOT NULL DEFAULT ''"
            ],
            [
                "plan_tier",
                "TEXT NOT NULL DEFAULT 'dealer_starter'"
            ],
            [
                "max_seats",
                "INTEGER NOT NULL DEFAULT 3"
            ]
        ]){
            try {
                await c.execute(`ALTER TABLE dealer_orgs ADD COLUMN ${col} ${def}`);
            } catch  {}
        }
        try {
            await c.execute(`ALTER TABLE users ADD COLUMN dealer_id TEXT NOT NULL DEFAULT ''`);
        } catch  {}
        try {
            await c.execute(`ALTER TABLE users ADD COLUMN org_role TEXT NOT NULL DEFAULT 'dealer_staff'`);
        } catch  {}
        try {
            await c.execute(`ALTER TABLE users ADD COLUMN paid_until TEXT NOT NULL DEFAULT ''`);
        } catch  {}
        try {
            await c.execute(`ALTER TABLE users ADD COLUMN paypal_subscription_id TEXT NOT NULL DEFAULT ''`);
        } catch  {}
        try {
            await c.execute(`ALTER TABLE users ADD COLUMN paypal_plan TEXT NOT NULL DEFAULT ''`);
        } catch  {}
        // Platform owner must not sit on a dealer org roster.
        const master = (process.env.MASTER_ADMIN_EMAIL ?? "").trim().toLowerCase();
        if (master) {
            try {
                await c.execute({
                    sql: "UPDATE users SET dealer_id = '', company = '', org_role = 'super_admin', role = 'admin', updated_at = ? WHERE lower(email) = ? AND (dealer_id != '' OR org_role != 'super_admin' OR role != 'admin')",
                    args: [
                        new Date().toISOString(),
                        master
                    ]
                });
            } catch  {}
        }
    } finally{
        c.close();
    }
}
function rowToUser(r, orgMap) {
    const email = String(r.email ?? "");
    const name = String(r.name ?? ""), [df, dl] = splitName(name);
    const firstName = String(r.first_name ?? "").trim() || df;
    const lastName = String(r.last_name ?? "").trim() || dl;
    const dealerId = String(r.dealer_id ?? "").trim();
    const joinedOrgName = dealerId ? orgMap?.get(dealerId) ?? "" : "";
    const rawCompany = String(r.company ?? "").trim();
    const cleanCompany = rawCompany.toLowerCase() === email.toLowerCase() ? "" : rawCompany;
    const isOwner = isMasterOwner(email);
    // Dealer org roles only apply when the user is attached to an org.
    const orgRole = isOwner || r.role === "admin"
        ? "super_admin"
        : dealerId && r.org_role === "dealer_admin"
            ? "dealer_admin"
            : dealerId && r.org_role === "super_admin"
                ? "super_admin"
                : "dealer_staff";
    const role = isOwner ? "admin" : r.role === "admin" ? "admin" : dealerId || r.role === "pro" ? "pro" : "user";
    return {
        id: String(r.id),
        email,
        name: `${firstName} ${lastName}`.trim() || name,
        firstName,
        lastName,
        phone: String(r.phone ?? ""),
        company: dealerId ? joinedOrgName : cleanCompany,
        orgName: joinedOrgName,
        notes: String(r.notes ?? ""),
        isOwner,
        dealerId,
        orgRole,
        role,
        status: isOwner ? "active" : r.status || "pending",
        created_at: String(r.created_at),
        updated_at: String(r.updated_at),
        paidUntil: String(r.paid_until ?? "").trim() || undefined,
        paypalSubscriptionId: String(r.paypal_subscription_id ?? "").trim() || undefined,
        paypalPlan: String(r.paypal_plan ?? "").trim() || undefined
    };
}
export async function requestCustomerAccess(d) {
    await ensureUsersTables();
    const c = db(), now = new Date().toISOString(), email = d.email.trim().toLowerCase(), id = randomUUID();
    const [df, dl] = splitName(d.name ?? ""), fn = (d.firstName ?? df).trim(), ln = (d.lastName ?? dl).trim(), full = `${fn} ${ln}`.trim();
    try {
        const ex = await c.execute({
            sql: "SELECT id FROM users WHERE lower(email) = ?",
            args: [
                email
            ]
        });
        if (ex.rows.length > 0) throw new Error("An account with this email already exists.");
        await c.execute({
            sql: "INSERT INTO users (id,email,name,first_name,last_name,phone,company,notes,role,dealer_id,org_role,status,password_hash,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
            args: [
                id,
                email,
                full,
                fn,
                ln,
                (d.phone ?? "").trim(),
                (d.company ?? "").trim(),
                "",
                "user",
                "",
                "dealer_staff",
                "active",
                hashPassword(d.password),
                now,
                now
            ]
        });
        return {
            id,
            email,
            name: full,
            firstName: fn,
            lastName: ln,
            phone: (d.phone ?? "").trim(),
            company: (d.company ?? "").trim(),
            orgName: "",
            notes: "",
            role: "user",
            dealerId: "",
            orgRole: "dealer_staff",
            status: "active",
            created_at: now,
            updated_at: now
        };
    } finally{
        c.close();
    }
}
export async function authenticateUser(emailRaw, password) {
    await ensureUsersTables();
    const c = db(), email = emailRaw.trim().toLowerCase();
    try {
        const res = await c.execute({
            sql: "SELECT * FROM users WHERE lower(email)=? LIMIT 1",
            args: [
                email
            ]
        });
        const r = res.rows[0];
        if (!r || !verifyPassword(password, String(r.password_hash ?? ""))) return {
            ok: false,
            error: "Invalid email or password."
        };
        if (r.status === "pending") return {
            ok: false,
            error: "Your access request is pending approval by Modular Gunworks."
        };
        if (r.status === "disabled") return {
            ok: false,
            error: "This account has been disabled."
        };
        const orgs = await listDealerOrgs();
        const orgMap = new Map(orgs.map((o)=>[
                o.id,
                o.name
            ]));
        return {
            ok: true,
            user: rowToUser(r, orgMap)
        };
    } finally{
        c.close();
    }
}
export async function listUsers() {
    await ensureUsersTables();
    const c = db();
    try {
        const orgsRes = await c.execute("SELECT id, name FROM dealer_orgs");
        const orgMap = new Map(orgsRes.rows.map((o)=>[
                String(o.id),
                String(o.name)
            ]));
        const res = await c.execute("SELECT * FROM users ORDER BY created_at DESC");
        return res.rows.map((r)=>rowToUser(r, orgMap));
    } finally{
        c.close();
    }
}
async function enforceDealerSeatLimit(_c, _dealerId, _excludeUserId) {
    return;
}
async function getDealerOrg(c, dealerId) {
    const res = await c.execute({
        sql: "SELECT * FROM dealer_orgs WHERE id = ? LIMIT 1",
        args: [
            dealerId
        ]
    });
    return res.rows[0] ?? null;
}
export function dealerStoreDetailsComplete(org) {
    if (!org) return false;
    const ffl = String(org.ffl_number ?? org.fflNumber ?? "").trim();
    return Boolean(
        String(org.name ?? "").trim() &&
        ffl &&
        /\d/.test(ffl) &&
        String(org.contact_email ?? org.contactEmail ?? "").trim() &&
        String(org.phone ?? "").trim() &&
        String(org.address ?? "").trim(),
    );
}

async function enforceSingleDealerAdmin(c, dealerId, excludeUserId) {
    if (!dealerId) return;
    const res = await c.execute({
        sql: excludeUserId ? "SELECT COUNT(*) AS cnt FROM users WHERE dealer_id = ? AND org_role = 'dealer_admin' AND id != ?" : "SELECT COUNT(*) AS cnt FROM users WHERE dealer_id = ? AND org_role = 'dealer_admin'",
        args: excludeUserId ? [
            dealerId,
            excludeUserId
        ] : [
            dealerId
        ]
    });
    const cnt = Number(res.rows[0]?.cnt ?? 0);
    if (cnt > 0) throw new Error("This store already has a dealer admin. Assign additional users as dealer staff.");
}
export async function createUserByAdmin(d) {
    await ensureUsersTables();
    const c = db(), now = new Date().toISOString(), email = d.email.trim().toLowerCase(), id = randomUUID(), status = d.status ?? "active";
    const [df, dl] = splitName(d.name ?? ""), fn = (d.firstName ?? df).trim(), ln = (d.lastName ?? dl).trim(), full = `${fn} ${ln}`.trim();
    const dealerId = (d.dealerId ?? "").trim();
    const effectiveRole = dealerId ? "pro" : d.role;
    const effectiveOrgRole = d.orgRole ?? (effectiveRole === "admin" ? "super_admin" : "dealer_staff");
    try {
        let orgName = "";
        if (dealerId) {
            const org = await getDealerOrg(c, dealerId);
            if (!org) throw new Error("Dealer organization not found. It may have been deleted — pick an existing org or create a new one.");
            orgName = String(org.name ?? "").trim();
            if (effectiveOrgRole === "dealer_admin") {
                await enforceSingleDealerAdmin(c, dealerId);
            }
            if (effectiveOrgRole === "dealer_staff" && !dealerStoreDetailsComplete(org)) {
                throw new Error("Complete store details (FFL, contact email, phone, and address) before adding staff.");
            }
        }
        if (dealerId && status !== "disabled") await enforceDealerSeatLimit(c, dealerId);
        await c.execute({
            sql: "INSERT INTO users (id,email,name,first_name,last_name,phone,company,notes,role,dealer_id,org_role,status,password_hash,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
            args: [
                id,
                email,
                full,
                fn,
                ln,
                (d.phone ?? "").trim(),
                orgName,
                (d.notes ?? "").trim(),
                effectiveRole,
                dealerId,
                effectiveOrgRole,
                status,
                hashPassword(d.password),
                now,
                now
            ]
        });
        return {
            id,
            email,
            name: full,
            firstName: fn,
            lastName: ln,
            phone: (d.phone ?? "").trim(),
            company: orgName,
            orgName,
            notes: (d.notes ?? "").trim(),
            role: effectiveRole,
            dealerId,
            orgRole: effectiveOrgRole,
            status,
            created_at: now,
            updated_at: now
        };
    } finally{
        c.close();
    }
}
export async function updateUserByAdmin(id, patch) {
    await ensureUsersTables();
    const c = db(), now = new Date().toISOString();
    try {
        const cur = await c.execute({
            sql: "SELECT * FROM users WHERE id=?",
            args: [
                id
            ]
        });
        const r = cur.rows[0];
        if (!r) return;
        const nextDealerId = patch.dealerId !== undefined ? patch.dealerId.trim() : String(r.dealer_id ?? "").trim();
        const nextStatus = patch.status ?? String(r.status ?? "active");
        const nextOrgRole = (patch.orgRole ?? String(r.org_role ?? "dealer_staff")).trim();
        if (nextDealerId && nextStatus !== "disabled" && (String(r.dealer_id ?? "") !== nextDealerId || String(r.status ?? "") === "disabled")) {
            await enforceDealerSeatLimit(c, nextDealerId, id);
        }
        if (nextDealerId && nextOrgRole === "dealer_admin") {
            await enforceSingleDealerAdmin(c, nextDealerId, id);
        }
        let orgName = "";
        if (nextDealerId) {
            const org = await getDealerOrg(c, nextDealerId);
            if (!org) throw new Error("Dealer organization not found. It may have been deleted — pick an existing org or create a new one.");
            orgName = String(org.name ?? "").trim();
            if (nextOrgRole === "dealer_staff" && !dealerStoreDetailsComplete(org)) {
                throw new Error("Complete store details (FFL, contact email, phone, and address) before adding staff.");
            }
        }
        if (patch.role) {
            const safeRole = nextDealerId && patch.role === "user" ? "pro" : patch.role;
            await c.execute({
                sql: "UPDATE users SET role=?, updated_at=? WHERE id=?",
                args: [
                    safeRole,
                    now,
                    id
                ]
            });
        } else if (nextDealerId && String(r.role) === "user") {
            await c.execute({
                sql: "UPDATE users SET role='pro', updated_at=? WHERE id=?",
                args: [
                    now,
                    id
                ]
            });
        }
        if (patch.status) await c.execute({
            sql: "UPDATE users SET status=?, updated_at=? WHERE id=?",
            args: [
                patch.status,
                now,
                id
            ]
        });
        if (patch.password && patch.password.trim().length >= 6) {
            await c.execute({
                sql: "UPDATE users SET password_hash=?, updated_at=? WHERE id=?",
                args: [
                    hashPassword(patch.password.trim()),
                    now,
                    id
                ]
            });
        }
        const fn = (patch.firstName ?? String(r.first_name ?? "")).trim();
        const ln = (patch.lastName ?? String(r.last_name ?? "")).trim();
        const em = (patch.email ?? String(r.email ?? "")).trim().toLowerCase();
        const ph = (patch.phone ?? String(r.phone ?? "")).trim();
        const no = (patch.notes ?? String(r.notes ?? "")).trim();
        const nextCompany = nextDealerId ? orgName : (patch.company ?? String(r.company ?? "")).trim();
        await c.execute({
            sql: "UPDATE users SET first_name=?, last_name=?, name=?, email=?, phone=?, company=?, notes=?, dealer_id=?, org_role=?, updated_at=? WHERE id=?",
            args: [
                fn,
                ln,
                `${fn} ${ln}`.trim() || String(r.name ?? ""),
                em,
                ph,
                nextCompany,
                no,
                nextDealerId,
                nextOrgRole,
                now,
                id
            ]
        });
    } finally{
        c.close();
    }
}
export async function recordUserSession(rawToken, userId, role) {
    await ensureUsersTables();
    const c = db(), now = new Date(), exp = new Date(now.getTime() + 14 * 86400000);
    try {
        await c.execute({
            sql: "INSERT OR REPLACE INTO user_sessions (token_hash,user_id,role,expires_at,created_at) VALUES (?,?,?,?,?)",
            args: [
                hashToken(rawToken),
                userId,
                role,
                exp.toISOString(),
                now.toISOString()
            ]
        });
    } finally{
        c.close();
    }
}
export async function listDealerOrgs() {
    await ensureUsersTables();
    const c = db();
    try {
        const r = await c.execute("SELECT * FROM dealer_orgs ORDER BY name ASC");
        return r.rows.map((x)=>({
                id: String(x.id),
                name: String(x.name),
                slug: String(x.slug),
                fflNumber: String(x.ffl_number ?? ""),
                contactEmail: String(x.contact_email ?? ""),
                phone: String(x.phone ?? ""),
                address: String(x.address ?? ""),
                planTier: String(x.plan_tier ?? "dealer_starter"),
                maxSeats: Number(x.max_seats ?? 3),
                status: String(x.status ?? "active"),
                created_at: String(x.created_at ?? "")
            }));
    } finally{
        c.close();
    }
}
export async function createDealerOrg(d) {
    await ensureUsersTables();
    const c = db(), now = new Date().toISOString(), id = `org_${randomUUID().slice(0, 8)}`;
    const name = d.name.trim();
    const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "") || id;
    const maxSeats = Math.max(1, Number(d.maxSeats ?? 3));
    const planTier = (d.planTier ?? "dealer_starter").trim() || "dealer_starter";
    try {
        await c.execute({
            sql: "INSERT INTO dealer_orgs (id,name,slug,ffl_number,contact_email,phone,address,plan_tier,max_seats,status,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)",
            args: [
                id,
                name,
                slug,
                (d.fflNumber ?? "").trim(),
                (d.contactEmail ?? "").trim(),
                (d.phone ?? "").trim(),
                (d.address ?? "").trim(),
                planTier,
                maxSeats,
                "active",
                now
            ]
        });
        return {
            id,
            name,
            slug,
            fflNumber: (d.fflNumber ?? "").trim(),
            contactEmail: (d.contactEmail ?? "").trim(),
            phone: (d.phone ?? "").trim(),
            address: (d.address ?? "").trim(),
            planTier,
            maxSeats,
            status: "active",
            created_at: now
        };
    } finally{
        c.close();
    }
}
/** Draft org for Dealer PayPal — full FFL details; user attaches only after payment confirms. */
export async function setupDealerOrgForBilling(d) {
    const name = String(d.name ?? "").trim();
    const fflNumber = String(d.fflNumber ?? "").trim();
    const contactEmail = String(d.contactEmail ?? "").trim().toLowerCase();
    const phone = String(d.phone ?? "").trim();
    const address = String(d.address ?? "").trim();
    if (!name) throw new Error("Store name is required.");
    if (!fflNumber || !/\d/.test(fflNumber)) throw new Error("Enter a valid FFL number (must include digits).");
    if (!contactEmail || !contactEmail.includes("@")) throw new Error("Store contact email is required.");
    if (!phone) throw new Error("Store phone is required.");
    if (!address) throw new Error("Store address is required.");
    const org = await createDealerOrg({
        name,
        fflNumber,
        contactEmail,
        phone,
        address,
        planTier: "dealer_shop_pro",
        maxSeats: 9999,
    });
    const c = db();
    try {
        await c.execute({
            sql: "UPDATE dealer_orgs SET status = ? WHERE id = ?",
            args: ["pending_payment", org.id],
        });
    } finally {
        c.close();
    }
    return { ...org, status: "pending_payment" };
}
export async function updateDealerOrg(id, patch, isSuperAdmin) {
    await ensureUsersTables();
    const c = db();
    try {
        const res = await c.execute({
            sql: "SELECT * FROM dealer_orgs WHERE id = ?",
            args: [
                id
            ]
        });
        const cur = res.rows[0];
        if (!cur) throw new Error("Organization not found.");
        const name = (patch.name ?? String(cur.name ?? "")).trim() || String(cur.name);
        const fflNumber = (patch.fflNumber ?? String(cur.ffl_number ?? "")).trim();
        const contactEmail = (patch.contactEmail ?? String(cur.contact_email ?? "")).trim();
        const phone = (patch.phone ?? String(cur.phone ?? "")).trim();
        const address = (patch.address ?? String(cur.address ?? "")).trim();
        const planTier = isSuperAdmin && patch.planTier ? patch.planTier.trim() : String(cur.plan_tier ?? "dealer_starter");
        const maxSeats = isSuperAdmin && patch.maxSeats !== undefined ? Math.max(1, Number(patch.maxSeats)) : Number(cur.max_seats ?? 3);
        const status = isSuperAdmin && patch.status ? patch.status.trim() : String(cur.status ?? "active");
        await c.execute({
            sql: "UPDATE dealer_orgs SET name=?, ffl_number=?, contact_email=?, phone=?, address=?, plan_tier=?, max_seats=?, status=? WHERE id=?",
            args: [
                name,
                fflNumber,
                contactEmail,
                phone,
                address,
                planTier,
                maxSeats,
                status,
                id
            ]
        });
    } finally{
        c.close();
    }
}
export async function deleteUserByAdmin(id) {
    await ensureUsersTables();
    const c = db();
    try {
        const cur = await c.execute({
            sql: "SELECT email FROM users WHERE id = ?",
            args: [
                id
            ]
        });
        const r = cur.rows[0];
        if (!r) throw new Error("User not found.");
        if (isMasterOwner(String(r.email ?? ""))) throw new Error("Cannot delete the Master Owner account.");
        await c.execute({
            sql: "DELETE FROM user_sessions WHERE user_id = ?",
            args: [
                id
            ]
        });
        await c.execute({
            sql: "DELETE FROM users WHERE id = ?",
            args: [
                id
            ]
        });
    } finally{
        c.close();
    }
}
export async function getUserById(id) {
    await ensureUsersTables();
    const c = db();
    try {
        const orgs = await c.execute("SELECT id, name FROM dealer_orgs");
        const orgMap = new Map();
        for (const row of orgs.rows){
            const x = row;
            orgMap.set(String(x.id), String(x.name ?? ""));
        }
        const res = await c.execute({
            sql: "SELECT * FROM users WHERE id = ? LIMIT 1",
            args: [
                id
            ]
        });
        const r = res.rows[0];
        return r ? rowToUser(r, orgMap) : null;
    } finally{
        c.close();
    }
}
export async function getUserByPaypalSubscriptionId(subscriptionId) {
    await ensureUsersTables();
    const c = db();
    try {
        const orgs = await c.execute("SELECT id, name FROM dealer_orgs");
        const orgMap = new Map();
        for (const row of orgs.rows){
            const x = row;
            orgMap.set(String(x.id), String(x.name ?? ""));
        }
        const res = await c.execute({
            sql: "SELECT * FROM users WHERE paypal_subscription_id = ? LIMIT 1",
            args: [
                subscriptionId
            ]
        });
        const r = res.rows[0];
        return r ? rowToUser(r, orgMap) : null;
    } finally{
        c.close();
    }
}
/** Activate Individual Pro or Dealer Shop Pro from a verified PayPal subscription. */ export async function applyPaypalPlan(opts) {
    await ensureUsersTables();
    const c = db();
    const now = new Date().toISOString();
    try {
        const curRes = await c.execute({
            sql: "SELECT * FROM users WHERE id = ?",
            args: [
                opts.userId
            ]
        });
        const cur = curRes.rows[0];
        if (!cur) throw new Error("User not found.");
        if (isMasterOwner(String(cur.email ?? ""))) throw new Error("Owner account is not billed through PayPal.");
        let dealerId = String(cur.dealer_id ?? "").trim();
        let orgRole = String(cur.org_role ?? "dealer_staff").trim();
        let company = String(cur.company ?? "").trim();
        let role = "pro";
        if (opts.plan === "individual") {
            // Keep an existing dealer org if already assigned by admin; otherwise clear dealer flags.
            if (!dealerId) {
                orgRole = "dealer_staff";
            }
        } else {
            const requestedOrgId = String(opts.orgId ?? "").trim();
            if (!dealerId) {
                if (!requestedOrgId) {
                    throw new Error("Complete store details (FFL, contact, phone, address) before Dealer checkout.");
                }
                const org = await getDealerOrg(c, requestedOrgId);
                if (!org) throw new Error("Store setup not found. Complete the Dealer form again.");
                if (!dealerStoreDetailsComplete(org)) {
                    throw new Error("Store details are incomplete. FFL, contact email, phone, and address are required.");
                }
                dealerId = requestedOrgId;
                company = String(org.name ?? "").trim();
            } else if (requestedOrgId && requestedOrgId !== dealerId) {
                throw new Error("This subscription does not match your existing store.");
            }
            const org = await getDealerOrg(c, dealerId);
            if (!org) throw new Error("Dealer organization not found.");
            if (!dealerStoreDetailsComplete(org)) {
                throw new Error("Store details are incomplete. FFL, contact email, phone, and address are required.");
            }
            await c.execute({
                sql: "UPDATE dealer_orgs SET plan_tier = ?, max_seats = ?, status = 'active' WHERE id = ?",
                args: [
                    "dealer_shop_pro",
                    9999,
                    dealerId
                ]
            });
            company = String(org.name ?? company).trim();
            // Paying dealer becomes the single dealer admin when possible.
            try {
                await enforceSingleDealerAdmin(c, dealerId, opts.userId);
                orgRole = "dealer_admin";
            } catch  {
                orgRole = String(cur.org_role ?? "") === "dealer_admin" ? "dealer_admin" : "dealer_staff";
            }
        }
        await c.execute({
            sql: "UPDATE users SET role=?, dealer_id=?, org_role=?, company=?, paid_until=?, paypal_subscription_id=?, paypal_plan=?, updated_at=? WHERE id=?",
            args: [
                role,
                dealerId,
                orgRole,
                company,
                opts.paidUntil,
                opts.subscriptionId,
                opts.plan,
                now,
                opts.userId
            ]
        });
    } finally{
        c.close();
    }
    const user = await getUserById(opts.userId);
    if (!user) throw new Error("User missing after plan apply.");
    return user;
}
/** Drop paid access when PayPal cancels, suspends, or expires a subscription. */ export async function revokePaypalPlan(subscriptionId) {
    await ensureUsersTables();
    const existing = await getUserByPaypalSubscriptionId(subscriptionId);
    if (!existing) return null;
    if (existing.isOwner) return existing;
    const c = db();
    const now = new Date().toISOString();
    try {
        const dealerId = existing.dealerId;
        if (existing.paypalPlan === "dealer" && dealerId) {
            await c.execute({
                sql: "UPDATE dealer_orgs SET status = 'suspended' WHERE id = ?",
                args: [
                    dealerId
                ]
            });
            await c.execute({
                sql: "UPDATE users SET role = CASE WHEN role = 'admin' THEN role ELSE 'user' END, dealer_id = '', org_role = 'dealer_staff', company = '', paid_until = '', paypal_subscription_id = '', paypal_plan = '', updated_at = ? WHERE dealer_id = ?",
                args: [
                    now,
                    dealerId
                ]
            });
        } else {
            await c.execute({
                sql: "UPDATE users SET role = CASE WHEN role = 'admin' THEN role ELSE 'user' END, paid_until = '', paypal_subscription_id = '', paypal_plan = '', updated_at = ? WHERE id = ?",
                args: [
                    now,
                    existing.id
                ]
            });
        }
    } finally{
        c.close();
    }
    return getUserById(existing.id);
}
export async function touchPaypalPaidUntil(subscriptionId, paidUntil) {
    await ensureUsersTables();
    const c = db();
    const now = new Date().toISOString();
    try {
        await c.execute({
            sql: "UPDATE users SET paid_until = ?, updated_at = ? WHERE paypal_subscription_id = ?",
            args: [
                paidUntil,
                now,
                subscriptionId
            ]
        });
    } finally{
        c.close();
    }
}

/** Per-vendor row counts for one store catalog (`dealer_id`). */
export async function listDealerCatalogSummary(dealerId: string): Promise<DealerCatalogSummary> {
  const id = dealerId.trim();
  const empty: DealerCatalogSummary = { dealerId: id, catalogRows: 0, catalogSummary: [] };
  if (!id) return empty;

  const c = db();
  try {
    const r = await c.execute({
      sql: "SELECT vendor_name AS vendorName, COUNT(*) AS rows FROM catalog_items WHERE dealer_id = ? GROUP BY vendor_name ORDER BY rows DESC, vendor_name ASC",
      args: [id],
    });
    const catalogSummary: DealerCatalogVendorSummary[] = r.rows.map((row) => {
      const x = row as Record<string, unknown>;
      return {
        vendorName: String(x.vendorName ?? x.vendor_name ?? ""),
        rows: Number(x.rows ?? 0),
      };
    }).filter((v) => v.vendorName);
    const catalogRows = catalogSummary.reduce((n, v) => n + v.rows, 0);
    return { dealerId: id, catalogRows, catalogSummary };
  } finally {
    c.close();
  }
}

/** Batch catalog summaries for every dealer org (and any orphan dealer_id with rows). */
export async function listAllDealerCatalogSummaries(dealerIds?: string[]): Promise<Map<string, DealerCatalogSummary>> {
  const c = db();
  const map = new Map<string, DealerCatalogSummary>();
  try {
    const ids = (dealerIds ?? []).map((d) => d.trim()).filter(Boolean);
    for (const id of ids) {
      map.set(id, { dealerId: id, catalogRows: 0, catalogSummary: [] });
    }

    const r = await c.execute(
      "SELECT dealer_id AS dealerId, vendor_name AS vendorName, COUNT(*) AS rows FROM catalog_items WHERE dealer_id != '' GROUP BY dealer_id, vendor_name ORDER BY dealer_id ASC, rows DESC, vendor_name ASC",
    );
    for (const row of r.rows) {
      const x = row as Record<string, unknown>;
      const dealerId = String(x.dealerId ?? x.dealer_id ?? "").trim();
      const vendorName = String(x.vendorName ?? x.vendor_name ?? "");
      const rows = Number(x.rows ?? 0);
      if (!dealerId || !vendorName) continue;
      let cur = map.get(dealerId);
      if (!cur) {
        cur = { dealerId, catalogRows: 0, catalogSummary: [] };
        map.set(dealerId, cur);
      }
      cur.catalogSummary.push({ vendorName, rows });
      cur.catalogRows += rows;
    }
    return map;
  } finally {
    c.close();
  }
}

/** Wipe all store catalog rows for a dealer org. Does not touch platform wholesale (`dealer_id = ''`). */
export async function clearDealerCatalogByAdmin(dealerId: string): Promise<{ deleted: number }> {
  const id = dealerId.trim();
  if (!id) throw new Error("Organization ID required.");

  const c = db();
  try {
    const org = await c.execute({ sql: "SELECT id FROM dealer_orgs WHERE id = ?", args: [id] });
    if (!org.rows[0]) throw new Error("Organization not found.");

    const before = await c.execute({
      sql: "SELECT COUNT(*) AS cnt FROM catalog_items WHERE dealer_id = ?",
      args: [id],
    });
    const deleted = Number((before.rows[0] as Record<string, unknown> | undefined)?.cnt ?? 0);
    await c.execute({ sql: "DELETE FROM catalog_items WHERE dealer_id = ?", args: [id] });
    return { deleted };
  } finally {
    c.close();
  }
}

/**
 * Super Admin cascade: wipe store catalogs, delete non-owner users + sessions, remove org row.
 * Master Owner (if somehow attached) is never deleted; their dealer_id is cleared instead.
 */
export async function deleteDealerOrgByAdmin(id: string): Promise<{ catalogRows: number; usersDeleted: number }> {
  const orgId = id.trim();
  if (!orgId) throw new Error("Organization ID required.");

  await ensureUsersTables();
  const c = db();
  try {
    const org = await c.execute({ sql: "SELECT id, name FROM dealer_orgs WHERE id = ?", args: [orgId] });
    if (!org.rows[0]) throw new Error("Organization not found.");

    const cat = await c.execute({
      sql: "SELECT COUNT(*) AS cnt FROM catalog_items WHERE dealer_id = ?",
      args: [orgId],
    });
    const catalogRows = Number((cat.rows[0] as Record<string, unknown> | undefined)?.cnt ?? 0);
    await c.execute({ sql: "DELETE FROM catalog_items WHERE dealer_id = ?", args: [orgId] });

    const members = await c.execute({
      sql: "SELECT id, email FROM users WHERE dealer_id = ?",
      args: [orgId],
    });
    let usersDeleted = 0;
    const now = new Date().toISOString();
    for (const row of members.rows) {
      const u = row as Record<string, unknown>;
      const userId = String(u.id ?? "");
      const email = String(u.email ?? "");
      if (!userId) continue;
      if (isMasterOwner(email)) {
        await c.execute({
          sql: "UPDATE users SET dealer_id = '', org_role = 'super_admin', role = 'admin', updated_at = ? WHERE id = ?",
          args: [now, userId],
        });
        continue;
      }
      await c.execute({ sql: "DELETE FROM user_sessions WHERE user_id = ?", args: [userId] });
      await c.execute({ sql: "DELETE FROM users WHERE id = ?", args: [userId] });
      usersDeleted += 1;
    }

    await c.execute({ sql: "DELETE FROM dealer_orgs WHERE id = ?", args: [orgId] });
    return { catalogRows, usersDeleted };
  } finally {
    c.close();
  }
}
