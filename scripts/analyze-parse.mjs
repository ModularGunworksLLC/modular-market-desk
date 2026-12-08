import { createClient } from "@libsql/client";
const db = createClient({ url: "file:/opt/market-desk-v2/data/desk.db" });
const dealer = "org_611b8960";

for (const vendor of ["lipseys", "chattanooga", "store_catalog"]) {
  const s = await db.execute({
    sql: `SELECT COUNT(*) AS n,
      SUM(CASE WHEN sku IS NOT NULL AND trim(sku) != '' THEN 1 ELSE 0 END) AS with_sku,
      SUM(CASE WHEN upc IS NOT NULL AND trim(upc) != '' THEN 1 ELSE 0 END) AS with_upc,
      SUM(CASE WHEN qty IS NOT NULL THEN 1 ELSE 0 END) AS with_qty,
      SUM(CASE WHEN msrp IS NOT NULL THEN 1 ELSE 0 END) AS with_msrp,
      SUM(CASE WHEN map_price IS NOT NULL THEN 1 ELSE 0 END) AS with_map,
      SUM(CASE WHEN dealer_price IS NULL OR dealer_price <= 0 THEN 1 ELSE 0 END) AS bad_price,
      SUM(CASE WHEN in_stock = 1 THEN 1 ELSE 0 END) AS in_stock,
      MIN(dealer_price) AS min_p, MAX(dealer_price) AS max_p,
      COUNT(DISTINCT upc) AS distinct_upc,
      COUNT(DISTINCT dedupe_key) AS distinct_dedupe,
      SUM(CASE WHEN manufacturer = 'Unknown' THEN 1 ELSE 0 END) AS unknown_mfr
    FROM catalog_items WHERE dealer_id = ? AND vendor_name = ?`,
    args: [dealer, vendor],
  });
  console.log("\n==", vendor, "==");
  console.log(s.rows[0]);
  const samples = await db.execute({
    sql: `SELECT sku, upc, manufacturer, substr(model,1,60) AS model, category, dealer_price, map_price, msrp, qty, in_stock
          FROM catalog_items WHERE dealer_id = ? AND vendor_name = ?
          ORDER BY dealer_price DESC LIMIT 3`,
    args: [dealer, vendor],
  });
  console.log("expensive", samples.rows);
  const noUpc = await db.execute({
    sql: `SELECT COUNT(*) AS n FROM catalog_items WHERE dealer_id = ? AND vendor_name = ? AND (upc IS NULL OR trim(upc)='')`,
    args: [dealer, vendor],
  });
  console.log("no upc", noUpc.rows[0]);
}

const presets = await db.execute(
  `SELECT vendor_name, label, column_map FROM csv_presets WHERE vendor_name IN ('lipseys','chattanooga','store_catalog')`,
);
for (const r of presets.rows) {
  const map = typeof r.column_map === "string" ? JSON.parse(r.column_map) : r.column_map;
  console.log("\npreset", r.vendor_name);
  for (const k of ["sku","upc","manufacturer","model","dealerPrice","msrp","mapPrice","qty","category"]) {
    console.log(" ", k, "->", map[k]);
  }
}

// Cross-vendor overlap on same UPC
const overlap = await db.execute({
  sql: `SELECT COUNT(*) AS upc_in_both FROM (
    SELECT upc FROM catalog_items WHERE dealer_id=? AND vendor_name='lipseys' AND upc IS NOT NULL
    INTERSECT
    SELECT upc FROM catalog_items WHERE dealer_id=? AND vendor_name='chattanooga' AND upc IS NOT NULL
  )`,
  args: [dealer, dealer],
});
console.log("\nUPCs in both lipseys+chattanooga", overlap.rows[0]);

const onlyL = await db.execute({
  sql: `SELECT COUNT(*) AS n FROM catalog_items WHERE dealer_id=? AND vendor_name='lipseys'
        AND upc IS NOT NULL AND upc NOT IN (
          SELECT upc FROM catalog_items WHERE dealer_id=? AND vendor_name='chattanooga' AND upc IS NOT NULL
        )`,
  args: [dealer, dealer],
});
console.log("lipseys UPCs not in chattanooga", onlyL.rows[0]);
