import { createClient } from "@libsql/client";
const db = createClient({ url: "file:/opt/market-desk-v2/data/desk.db" });
const total = await db.execute("SELECT COUNT(*) AS n FROM catalog_items WHERE dealer_id != ''");
const by = await db.execute("SELECT vendor_name, COUNT(*) AS n, MAX(updated_at) AS last_upd, MAX(source_file) AS src FROM catalog_items WHERE dealer_id != '' GROUP BY vendor_name ORDER BY n DESC");
console.log(JSON.stringify({ total: total.rows[0], byVendor: by.rows }, null, 2));
