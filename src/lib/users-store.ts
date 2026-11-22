
import { createHash, randomBytes, randomUUID, scryptSync, timingSafeEqual } from "node:crypto";

import { createClient } from "@libsql/client";

import type { DeskRole } from "@/lib/desk-auth";

export type UserStatus = "pending" | "active" | "disabled";

export function isMasterOwner(email?: string | null): boolean { const m = (process.env.MASTER_ADMIN_EMAIL ?? "").trim().toLowerCase(); return Boolean(m && email && email.trim().toLowerCase() === m); }
export interface DeskUserRow { isOwner?: boolean; id: string; email: string; name: string; firstName: string; lastName: string; phone: string; company: string; notes: string; role: DeskRole; status: UserStatus; created_at: string; updated_at: string; }

function db() { return createClient({ url: process.env.DATABASE_URL ?? "file:./data/desk.db" }); }

export function hashPassword(pw: string): string { const s = randomBytes(16).toString("hex"); return `${s}:${scryptSync(pw, s, 64).toString("hex")}`; }

export function verifyPassword(pw: string, stored: string): boolean { const [s, h] = stored.split(":"); if (!s || !h) return false; const a = Buffer.from(h, "hex"), b = scryptSync(pw, s, 64); return a.length === b.length && timingSafeEqual(a, b); }

export function hashToken(t: string): string { return createHash("sha256").update(t).digest("hex"); }

function splitName(full: string): [string, string] { const p = full.trim().split(/\s+/); return [p[0] ?? "", p.slice(1).join(" ")]; }

export async function ensureUsersTables(): Promise<void> {

  const c = db();

  try {

    await c.execute(`CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE, name TEXT NOT NULL, first_name TEXT NOT NULL DEFAULT '', last_name TEXT NOT NULL DEFAULT '', phone TEXT NOT NULL DEFAULT '', company TEXT NOT NULL DEFAULT '', notes TEXT NOT NULL DEFAULT '', role TEXT NOT NULL DEFAULT 'user', status TEXT NOT NULL DEFAULT 'pending', password_hash TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL)`);

    await c.execute(`CREATE TABLE IF NOT EXISTS user_sessions (token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL, role TEXT NOT NULL, expires_at TEXT NOT NULL, created_at TEXT NOT NULL)`);

    for (const col of ["first_name", "last_name", "company", "notes"]) { try { await c.execute(`ALTER TABLE users ADD COLUMN ${col} TEXT NOT NULL DEFAULT ''`); } catch {} }

  } finally { c.close(); }

}


function rowToUser(r: Record<string, unknown>): DeskUserRow {

  const name = String(r.name ?? ""), [df, dl] = splitName(name);

  const firstName = String(r.first_name ?? "").trim() || df, lastName = String(r.last_name ?? "").trim() || dl;

  return { id: String(r.id), email: String(r.email), name: `${firstName} ${lastName}`.trim() || name, firstName, lastName, phone: String(r.phone ?? ""), company: String(r.company ?? ""), notes: String(r.notes ?? ""), isOwner: isMasterOwner(String(r.email)), role: isMasterOwner(String(r.email))?"admin":r.role==="admin"?"admin":r.role==="pro"?"pro":"user", status: isMasterOwner(String(r.email)) ? "active" : ((r.status as UserStatus) || "pending"), created_at: String(r.created_at), updated_at: String(r.updated_at) };

}

export async function requestCustomerAccess(d: { email: string; firstName?: string; lastName?: string; name?: string; phone?: string; company?: string; password: string }): Promise<DeskUserRow> {

  await ensureUsersTables(); const c = db(), now = new Date().toISOString(), email = d.email.trim().toLowerCase(), id = randomUUID();

  const [df, dl] = splitName(d.name ?? ""), fn = (d.firstName ?? df).trim(), ln = (d.lastName ?? dl).trim(), full = `${fn} ${ln}`.trim();

  try {

    const ex = await c.execute({ sql: "SELECT id FROM users WHERE lower(email) = ?", args: [email] });

    if (ex.rows.length > 0) throw new Error("An account with this email already exists.");

    await c.execute({ sql: "INSERT INTO users (id,email,name,first_name,last_name,phone,company,notes,role,status,password_hash,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)", args: [id, email, full, fn, ln, (d.phone ?? "").trim(), (d.company ?? "").trim(), "", "user", "pending", hashPassword(d.password), now, now] });

    return { id, email, name: full, firstName: fn, lastName: ln, phone: (d.phone ?? "").trim(), company: (d.company ?? "").trim(), notes: "", role: "user", status: "pending", created_at: now, updated_at: now };

  } finally { c.close(); }

}

export async function authenticateUser(emailRaw: string, password: string): Promise<{ ok: true; user: DeskUserRow } | { ok: false; error: string }> {

  await ensureUsersTables(); const c = db(), email = emailRaw.trim().toLowerCase();

  try {

    const res = await c.execute({ sql: "SELECT * FROM users WHERE lower(email)=? LIMIT 1", args: [email] });

    const r = res.rows[0] as Record<string, unknown> | undefined;

    if (!r || !verifyPassword(password, String(r.password_hash ?? ""))) return { ok: false, error: "Invalid email or password." };

    if (r.status === "pending") return { ok: false, error: "Your access request is pending approval by Modular Gunworks." };

    if (r.status === "disabled") return { ok: false, error: "This account has been disabled." };

    return { ok: true, user: rowToUser(r) };

  } finally { c.close(); }

}

export async function listUsers(): Promise<DeskUserRow[]> {

  await ensureUsersTables(); const c = db();

  try { const res = await c.execute("SELECT * FROM users ORDER BY created_at DESC"); return res.rows.map((r) => rowToUser(r as Record<string, unknown>)); } finally { c.close(); }

}

export async function createUserByAdmin(d: { email: string; firstName?: string; lastName?: string; name?: string; phone?: string; company?: string; notes?: string; role: DeskRole; status?: UserStatus; password: string }): Promise<DeskUserRow> {

  await ensureUsersTables(); const c = db(), now = new Date().toISOString(), email = d.email.trim().toLowerCase(), id = randomUUID(), status = d.status ?? "active";

  const [df, dl] = splitName(d.name ?? ""), fn = (d.firstName ?? df).trim(), ln = (d.lastName ?? dl).trim(), full = `${fn} ${ln}`.trim();

  try {

    await c.execute({ sql: "INSERT INTO users (id,email,name,first_name,last_name,phone,company,notes,role,status,password_hash,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)", args: [id, email, full, fn, ln, (d.phone ?? "").trim(), (d.company ?? "").trim(), (d.notes ?? "").trim(), d.role, status, hashPassword(d.password), now, now] });

    return { id, email, name: full, firstName: fn, lastName: ln, phone: (d.phone ?? "").trim(), company: (d.company ?? "").trim(), notes: (d.notes ?? "").trim(), role: d.role, status, created_at: now, updated_at: now };

  } finally { c.close(); }

}

export async function updateUserByAdmin(id: string, patch: { allowOwnerSelf?: boolean; role?: DeskRole; status?: UserStatus; password?: string; firstName?: string; lastName?: string; email?: string; phone?: string; company?: string; notes?: string }): Promise<void> {

  await ensureUsersTables(); const c = db(), now = new Date().toISOString();

  try {

    if (patch.role) await c.execute({ sql: "UPDATE users SET role=?, updated_at=? WHERE id=?", args: [patch.role, now, id] });

    if (patch.status) await c.execute({ sql: "UPDATE users SET status=?, updated_at=? WHERE id=?", args: [patch.status, now, id] });

    if (patch.password && patch.password.trim().length >= 6) await c.execute({ sql: "UPDATE users SET password_hash=?, updated_at=? WHERE id=?", args: [hashPassword(patch.password.trim()), now, id] });

    if (patch.firstName !== undefined || patch.lastName !== undefined || patch.email !== undefined || patch.phone !== undefined || patch.company !== undefined || patch.notes !== undefined) {

      const cur = await c.execute({ sql: "SELECT * FROM users WHERE id=?", args: [id] }); const r = cur.rows[0] as Record<string, unknown> | undefined;

      if (r) {

        const fn = (patch.firstName ?? String(r.first_name ?? "")).trim(), ln = (patch.lastName ?? String(r.last_name ?? "")).trim();

        const em = (patch.email ?? String(r.email ?? "")).trim().toLowerCase(), ph = (patch.phone ?? String(r.phone ?? "")).trim();

        const co = (patch.company ?? String(r.company ?? "")).trim(), no = (patch.notes ?? String(r.notes ?? "")).trim();

        await c.execute({ sql: "UPDATE users SET first_name=?, last_name=?, name=?, email=?, phone=?, company=?, notes=?, updated_at=? WHERE id=?", args: [fn, ln, `${fn} ${ln}`.trim() || String(r.name ?? ""), em, ph, co, no, now, id] });

      }

    }

  } finally { c.close(); }

}

export async function recordUserSession(rawToken: string, userId: string, role: DeskRole): Promise<void> {

  await ensureUsersTables(); const c = db(), now = new Date(), exp = new Date(now.getTime() + 14 * 86400_000);

  try { await c.execute({ sql: "INSERT OR REPLACE INTO user_sessions (token_hash,user_id,role,expires_at,created_at) VALUES (?,?,?,?,?)", args: [hashToken(rawToken), userId, role, exp.toISOString(), now.toISOString()] }); } finally { c.close(); }

}

