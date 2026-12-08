/**
 * Desk access gate — shared-secret cookie / Authorization header.
 * When DESK_AUTH_SECRET is unset/empty, auth is disabled (local dev).
 *
 * Uses Web Crypto only so this module is safe in Edge middleware and Node.
 */

export const DESK_AUTH_COOKIE = "desk_session";
const SESSION_MSG = "modular-market-desk-v1";

export function deskAuthSecret(): string | null {
  const raw = process.env.DESK_AUTH_SECRET?.trim();
  return raw ? raw : null;
}

export function deskAuthEnabled(): boolean {
  return deskAuthSecret() != null;
}

function toHex(buf: ArrayBuffer): string {
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

async function hmacHex(secret: string, message: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(message));
  return toHex(sig);
}

/** HMAC session token derived from the shared secret (not the raw secret in the cookie). */
export async function mintDeskSessionToken(secret: string): Promise<string> {
  return hmacHex(secret, SESSION_MSG);
}

function timingSafeEqualHex(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export async function sessionTokenValid(
  token: string | undefined | null,
  secret: string,
): Promise<boolean> {
  if (!token) return false;
  const expected = await mintDeskSessionToken(secret);
  return timingSafeEqualHex(token, expected);
}

function secretsMatch(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

/** Accept cookie session OR `Authorization: Bearer <DESK_AUTH_SECRET>` (for scripts). */
export async function authorizeDeskRequest(opts: {
  cookieToken?: string | null;
  authorizationHeader?: string | null;
}): Promise<boolean> {
  const secret = deskAuthSecret();
  if (!secret) return true;

  if (await sessionTokenValid(opts.cookieToken, secret)) return true;

  const auth = opts.authorizationHeader?.trim() ?? "";
  if (auth.toLowerCase().startsWith("bearer ")) {
    const presented = auth.slice(7).trim();
    if (secretsMatch(presented, secret)) return true;
  }
  return false;
}

export const DESK_USER_COOKIE = "desk_user_session";
export type DeskRole = "admin" | "pro" | "user";
export type OrgRole = "super_admin" | "dealer_admin" | "dealer_staff";
export interface DeskSessionUser { uid: string; email: string; name: string; role: DeskRole; dealerId?: string; orgRole?: OrgRole; exp: number; }
export async function signUserSession(u: Omit<DeskSessionUser,"exp">, ttl = 1209600): Promise<string> { const sec = deskAuthSecret() ?? "dev"; const body: DeskSessionUser = { ...u, exp: Math.floor(Date.now()/1000)+ttl }; const b64 = btoa(JSON.stringify(body)); return b64 + "." + await hmacHex(sec, b64); }
export async function verifyUserSession(tok?: string | null): Promise<DeskSessionUser | null> { const raw = (tok ?? "").trim(); const dot = raw.lastIndexOf("."); if (dot <= 0) return null; const b64 = raw.slice(0,dot), sig = raw.slice(dot+1); if (!timingSafeEqualHex(sig, await hmacHex(deskAuthSecret() ?? "dev", b64))) return null; try { const u = JSON.parse(atob(b64)) as DeskSessionUser; return u?.uid && u?.role && u.exp > Math.floor(Date.now()/1000) ? u : null; } catch { return null; } }
export async function getDeskAuthContext(opts: { cookieToken?: string | null; userCookie?: string | null; authorizationHeader?: string | null }): Promise<{ ok: boolean; role: DeskRole; user: DeskSessionUser | null }> { const sec = deskAuthSecret(); if (!sec) return { ok: true, role: "admin", user: null }; const u = await verifyUserSession(opts.userCookie); if (u) return { ok: true, role: u.role, user: u }; if (await authorizeDeskRequest(opts)) return { ok: true, role: "admin", user: null }; return { ok: false, role: "user", user: null }; }

export function effectiveOrgRole(u: DeskSessionUser | null, isEnvAdmin: boolean): OrgRole {

  if (isEnvAdmin && !u) return "super_admin";

  if (u?.orgRole) return u.orgRole;

  return u?.role === "admin" ? "super_admin" : "dealer_staff";

}

