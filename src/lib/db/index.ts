/**
 * Drizzle client over the @libsql/client driver against a local SQLite file.
 *
 * The database lives on the persistent Lightsail disk (DATABASE_URL, e.g.
 * `file:./data/desk.db`). Reads are in-process - no network hop, no cold starts.
 * A module-level singleton survives Next.js HMR in dev and keeps one libsql
 * connection for the lifetime of the long-lived Node process in production.
 */

import { existsSync, mkdirSync } from "node:fs";
import { dirname } from "node:path";

import { createClient, type Client } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";

import * as schema from "./schema";

const databaseUrl = process.env.DATABASE_URL ?? "file:./data/desk.db";

// For local file URLs, make sure the parent directory exists before libsql opens it.
if (databaseUrl.startsWith("file:")) {
  const filePath = databaseUrl.slice("file:".length);
  const dir = dirname(filePath);
  if (dir && dir !== "." && !existsSync(dir)) {
    mkdirSync(dir, { recursive: true });
  }
}

declare global {
  // eslint-disable-next-line no-var
  var __mmdLibsql: Client | undefined;
}

const client = globalThis.__mmdLibsql ?? createClient({ url: databaseUrl });

if (process.env.NODE_ENV !== "production") {
  globalThis.__mmdLibsql = client;
}

// Sync scripts + Next.js share the file DB — wait instead of failing on lock.
void client.execute("PRAGMA busy_timeout = 60000");
void client.execute("PRAGMA journal_mode = WAL");


void (async()=>{try{await client.execute("ALTER TABLE catalog_items ADD COLUMN dealer_id TEXT NOT NULL DEFAULT ''")}catch{}try{await client.execute("DROP INDEX IF EXISTS catalog_items_vendor_dedupe_ux");await client.execute("CREATE UNIQUE INDEX IF NOT EXISTS catalog_items_vendor_dedupe_ux ON catalog_items(dealer_id,vendor_name,dedupe_key)")}catch{}})();
export const db = drizzle(client, { schema });
export { schema };
