import { randomUUID } from "node:crypto";
import { createClient } from "@libsql/client";
const db = createClient({ url: "file:/opt/market-desk-v2/data/desk.db" });
const columnMap = {
  sku: ["SKU", "Item Number", "Item #", "Item No", "Product SKU", "MPN"],
  upc: ["UPC", "UPC Code", "UPC #", "Barcode", "GTIN"],
  manufacturer: ["Manufacturer", "Mfr", "Brand", "Make", "Vendor"],
  model: ["Model", "Model Number", "Model #", "Product", "Title"],
  description: ["Description", "Product Description", "Item Description", "Name", "Title"],
  caliber: ["Caliber", "Caliber/Gauge", "Gauge"],
  category: ["Category", "Type", "Product Type", "Department"],
  dealerPrice: ["Price", "Cost", "Dealer Price", "Your Price", "Wholesale", "Unit Price"],
  msrp: ["MSRP", "Retail", "Retail Price", "List Price"],
  mapPrice: ["MAP", "MAP Price", "Minimum Advertised Price"],
  qty: ["Qty", "Quantity", "Stock", "On Hand", "QOH", "Available"],
  onSale: ["On Sale", "Sale"],
  salePrice: ["Sale Price", "Special Price"],
};
const now = Math.floor(Date.now() / 1000);
const existing = await db.execute("SELECT id FROM csv_presets WHERE vendor_name='store_catalog' LIMIT 1");
if (existing.rows.length) {
  await db.execute({
    sql: `UPDATE csv_presets SET label=?, delimiter=?, encoding=?, column_map=?, updated_at=? WHERE vendor_name=?`,
    args: ["Store catalog", ",", "utf-8", JSON.stringify(columnMap), now, "store_catalog"],
  });
} else {
  await db.execute({
    sql: `INSERT INTO csv_presets (id, vendor_name, label, delimiter, encoding, column_map, category_rules, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    args: [randomUUID(), "store_catalog", "Store catalog", ",", "utf-8", JSON.stringify(columnMap), "{}", now, now],
  });
}
console.log("preset:", (await db.execute("SELECT vendor_name, label FROM csv_presets WHERE vendor_name='store_catalog'")).rows);

const dealer = "verify-dealer-scope-tmp";
await db.execute({
  sql: `INSERT INTO catalog_items (
    id, dealer_id, vendor_name, dedupe_key, sku, upc, manufacturer, model, caliber, category, description,
    dealer_price, sale_price, on_sale, qty, in_stock, currency, source_file, imported_at, updated_at
  ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  ON CONFLICT(dealer_id, vendor_name, dedupe_key) DO UPDATE SET dealer_price=excluded.dealer_price, updated_at=excluded.updated_at`,
  args: [randomUUID(), dealer, "store_catalog", "upc:TESTSCOPE001", "SKU1", "TESTSCOPE001", "TestMfr", "TestModel", null, "Test", "scope row", 99.5, null, 0, 3, 1, "USD", "verify.csv", now, now],
});
const plat = await db.execute({ sql: "SELECT COUNT(*) AS n FROM catalog_items WHERE dealer_id = ?", args: [""] });
const store = await db.execute({ sql: "SELECT COUNT(*) AS n FROM catalog_items WHERE dealer_id = ?", args: [dealer] });
const leak = await db.execute({ sql: "SELECT COUNT(*) AS n FROM catalog_items WHERE dealer_id = ? AND upc = ?", args: ["", "TESTSCOPE001"] });
console.log({ platform: plat.rows[0], store: store.rows[0], platformHasTestUpc: leak.rows[0] });
await db.execute({ sql: "DELETE FROM catalog_items WHERE dealer_id = ? AND upc = ?", args: [dealer, "TESTSCOPE001"] });
console.log("cleaned");
