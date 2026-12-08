import { createClient } from "@libsql/client";
const db = createClient({ url: "file:/opt/market-desk-v2/data/desk.db" });
const byDealer = await db.execute(`
  SELECT dealer_id, vendor_name, COUNT(*) AS n,
         MAX(imported_at) AS last_imported,
         MAX(updated_at) AS last_updated
  FROM catalog_items
  WHERE dealer_id != ''
  GROUP BY dealer_id, vendor_name
  ORDER BY last_updated DESC
  LIMIT 20
`);
console.log(JSON.stringify({ dealerCatalogs: byDealer.rows }, null, 2));
const recent = await db.execute(`
  SELECT dealer_id, vendor_name, source_file, COUNT(*) AS n,
         MIN(imported_at) AS first_imp, MAX(imported_at) AS last_imp,
         MAX(updated_at) AS last_upd
  FROM catalog_items
  WHERE vendor_name = 'store_catalog' OR dealer_id != ''
  GROUP BY dealer_id, vendor_name, source_file
  ORDER BY last_upd DESC
  LIMIT 15
`);
console.log(JSON.stringify({ storeSources: recent.rows }, null, 2));
const latestStore = await db.execute(`
  SELECT id, dealer_id, vendor_name, sku, upc, manufacturer, model, dealer_price, qty, source_file, imported_at, updated_at
  FROM catalog_items
  WHERE dealer_id != ''
  ORDER BY updated_at DESC
  LIMIT 5
`);
console.log(JSON.stringify({ latestStoreRows: latestStore.rows }, null, 2));
