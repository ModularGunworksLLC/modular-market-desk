
import { createHash, randomBytes, randomUUID, scryptSync, timingSafeEqual } from "node:crypto";

import { createClient } from "@libsql/client";

import type { DeskRole } from "@/lib/desk-auth";

export type UserStatus = "pending" | "active" | "disabled";

export interface DeskUserRow { id: string; email: string; name: string; phone: string; role: DeskRole; status: UserStatus; created_at: string; updated_at: string; }

function db() { return createClient({ url: process.env.DATABASE_URL ?? "file:./data/desk.db" }); }

export function hashPassword(pw: string): string { const s = randomBytes(16).toString("hex"); return `${s}:${scryptSync(pw, s, 64).toString("hex")}`; }

export function verifyPassword(pw: string, stored: string): boolean { const [s, h] = stored.split(":"); if (!s || !h) return false; const a = Buffer.from(h, "hex"), b = scryptSync(pw, s, 64); return a.length === b.length && timingSafeEqual(a, b); }

export function hashToken(t: string): string { return createHash("sha256").update(t).digest("hex"); }

export async function ensureUsersTables(): Promise<void> {

  const c = db();

  try {

    await c.execute(`CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE, name TEXT NOT NULL, phone TEXT NOT NULL DEFAULT '', role TEXT NOT NULL DEFAULT 'user', status TEXT NOT NULL DEFAULT 'pending', password_hash TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL)`);

    await c.execute(`CREATE TABLE IF NOT EXISTS user_sessions (token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL, role TEXT NOT NULL, expires_at TEXT NOT NULL, created_at TEXT NOT NULL)`);

  } finally { c.close(); }

}


function rowToUser(r: Record<string, unknown>): DeskUserRow { return { id: String(r.id), email: String(r.email), name: String(r.name), phone: String(r.phone ?? ""), role: r.role==="admin"?"admin":r.role==="pro"?"pro":"user", status: (r.status as UserStatus) || "pending", created_at: String(r.created_at), updated_at: String(r.updated_at) }; }

export async function requestCustomerAccess(d: { email: string; name: string; phone?: string; password: string }): Promise<DeskUserRow> {

  await ensureUsersTables(); const c = db(), now = new Date().toISOString(), email = d.email.trim().toLowerCase(), id = randomUUID();

  try {

    const ex = await c.execute({ sql: "SELECT id FROM users WHERE email = ?", args:[email,email] });

    if (ex.rows.length > 0) throw new Error("An account with this email already exists.");

    await c.execute({ sql: "INSERT INTO users (id,email,name,phone,role,status,password_hash,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?)", args: [id, email, d.name.trim(), (d.phone ?? "").trim(), "user", "pending", hashPassword(d.password), now, now] });

    return { id, email, name: d.name.trim(), phone: (d.phone ?? "").trim(), role: "user", status: "pending", created_at: now, updated_at: now };

  } finally { c.close(); }

}

export async function authenticateUser(emailRaw: string, password: string): Promise<{ ok: true; user: DeskUserRow } | { ok: false; error: string }> {

  await ensureUsersTables(); const c = db(), email = emailRaw.trim().toLowerCase();

  try {

    const res = await c.execute({ sql: "SELECT * FROM users WHERE lower(email)=? OR lower(name)=? LIMIT 1", args: [email] });

    const r = res.rows[0] as Record<string, unknown> | undefined;

    if (!r || !verifyPassword(password, String(r.password_hash ?? ""))) return { ok: false, error: "Invalid email or password." };

    if (r.status === "pending") return { ok: false, error: "Your access request is pending approval by Modular Gunworks." };

    if (r.status === "disabled") return { ok: false, error: "This account has been disabled." };

    return { ok: true, user: rowToUser(r) };

  } finally { c.close(); }

}


export async function listUsers(): Promise<DeskUserRow[]> {

  await ensureUsersTables(); const c = db();

  try { const res = await c.execute("SELECT id,email,name,phone,role,status,created_at,updated_at FROM users ORDER BY created_at DESC"); return res.rows.map((r) => rowToUser(r as Record<string, unknown>)); } finally { c.close(); }

}

export async function createUserByAdmin(d: { email: string; name: string; phone?: string; role: DeskRole; status?: UserStatus; password: string }): Promise<DeskUserRow> {

  await ensureUsersTables(); const c = db(), now = new Date().toISOString(), email = d.email.trim().toLowerCase(), id = randomUUID(), status = d.status ?? "active";

  try {

    await c.execute({ sql: "INSERT INTO users (id,email,name,phone,role,status,password_hash,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?)", args: [id, email, d.name.trim(), (d.phone ?? "").trim(), d.role, status, hashPassword(d.password), now, now] });

    return { id, email, name: d.name.trim(), phone: (d.phone ?? "").trim(), role: d.role, status, created_at: now, updated_at: now };

  } finally { c.close(); }

}

export async function updateUserByAdmin(id: string, patch: { role?: DeskRole; status?: UserStatus; password?: string }): Promise<void> {

  await ensureUsersTables(); const c = db(), now = new Date().toISOString();

  try {

    if (patch.role) await c.execute({ sql: "UPDATE users SET role=?, updated_at=? WHERE id=?", args: [patch.role, now, id] });

    if (patch.status) await c.execute({ sql: "UPDATE users SET status=?, updated_at=? WHERE id=?", args: [patch.status, now, id] });

    if (patch.password && patch.password.trim().length >= 6) await c.execute({ sql: "UPDATE users SET password_hash=?, updated_at=? WHERE id=?", args: [hashPassword(patch.password.trim()), now, id] });

  } finally { c.close(); }

}

export async function recordUserSession(rawToken: string, userId: string, role: DeskRole): Promise<void> {

  await ensureUsersTables(); const c = db(), now = new Date(), exp = new Date(now.getTime() + 14 * 86400_000);

  try { await c.execute({ sql: "INSERT OR REPLACE INTO user_sessions (token_hash,user_id,role,expires_at,created_at) VALUES (?,?,?,?,?)", args: [hashToken(rawToken), userId, role, exp.toISOString(), now.toISOString()] }); } finally { c.close(); }

}

