import { createClient } from "@libsql/client";
const db = createClient({ url: "file:/opt/market-desk-v2/data/desk.db" });
const dealer = "org_611b8960";
const summary = await db.execute({
  sql: `SELECT COUNT(*) AS n,
               SUM(CASE WHEN sku IS NOT NULL AND trim(sku) != '' THEN 1 ELSE 0 END) AS with_sku,
               SUM(CASE WHEN upc IS NOT NULL AND trim(upc) != '' THEN 1 ELSE 0 END) AS with_upc,
               SUM(CASE WHEN qty IS NOT NULL THEN 1 ELSE 0 END) AS with_qty,
               SUM(CASE WHEN in_stock = 1 THEN 1 ELSE 0 END) AS in_stock,
               COUNT(DISTINCT category) AS categories,
               COUNT(DISTINCT manufacturer) AS mfrs,
               MIN(dealer_price) AS min_price,
               MAX(dealer_price) AS max_price,
               MAX(source_file) AS source_file
        FROM catalog_items WHERE dealer_id = ?`,
  args: [dealer],
});
console.log("summary", summary.rows[0]);
const cats = await db.execute({
  sql: `SELECT category, COUNT(*) AS n FROM catalog_items WHERE dealer_id = ? GROUP BY category ORDER BY n DESC LIMIT 12`,
  args: [dealer],
});
console.log("top categories", cats.rows);
const sample = await db.execute({
  sql: `SELECT sku, upc, manufacturer, model, category, dealer_price, qty, in_stock, source_file
        FROM catalog_items WHERE dealer_id = ? ORDER BY dealer_price ASC LIMIT 3`,
  args: [dealer],
});
console.log("cheapest", sample.rows);
const guns = await db.execute({
  sql: `SELECT COUNT(*) AS n FROM catalog_items
        WHERE dealer_id = ? AND (
          category LIKE '%Handguns%' OR category LIKE '%Rifles%' OR category LIKE '%Shotguns%'
          OR category = 'Handguns' OR category = 'Rifles' OR category = 'Shotguns'
        )`,
  args: [dealer],
});
console.log("firearm-ish categories", guns.rows[0]);
