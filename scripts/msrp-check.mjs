import { createClient } from "@libsql/client";
const db = createClient({ url: "file:/opt/market-desk-v2/data/desk.db" });
const r = await db.execute({
  sql: `SELECT COUNT(*) AS n,
    SUM(CASE WHEN msrp IS NOT NULL THEN 1 ELSE 0 END) AS with_msrp,
    SUM(CASE WHEN map_price IS NOT NULL THEN 1 ELSE 0 END) AS with_map
  FROM catalog_items WHERE dealer_id = ?`,
  args: ["org_611b8960"],
});
console.log(r.rows[0]);
const s = await db.execute({
  sql: `SELECT manufacturer, model, dealer_price, map_price, msrp, vendor_name FROM catalog_items
        WHERE dealer_id = ? AND (msrp IS NOT NULL OR map_price IS NOT NULL) LIMIT 3`,
  args: ["org_611b8960"],
});
console.log("samples with msrp/map", s.rows);
