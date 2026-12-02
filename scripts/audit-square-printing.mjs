import nextEnv from "@next/env";
import { readFile, writeFile } from "node:fs/promises";
nextEnv.loadEnvConfig(process.cwd());
if (!process.env.SQUARE_APPLICATION_ID?.startsWith("sandbox-sq0idb-"))
  throw Error("Sandbox required");
async function get(path) {
  const r = await fetch("https://connect.squareupsandbox.com/v2" + path, {
    headers: {
      Authorization: `Bearer ${process.env.SQUARE_ACCESS_TOKEN}`,
      "Square-Version": "2026-11-18",
    },
    signal: AbortSignal.timeout(20000),
  });
  if (!r.ok) throw Error(`Square ${r.status}`);
  return r.json();
}
const cms = JSON.parse(
  await readFile("/private/tmp/printing-cms-verification.json", "utf8"),
);
const fixture = JSON.parse(
  await readFile("/private/tmp/src-square-catalog-investigation.json", "utf8"),
);
const { payment } = await get("/payments/" + cms.paymentId),
  { order } = await get("/orders/" + cms.orderId);
const { object: item } = await get("/catalog/object/" + fixture.itemId),
  { object: variation } = await get("/catalog/object/" + fixture.variationId);
const report = {
  payment: {
    id: payment.id,
    status: payment.status,
    amount: payment.amount_money,
    orderId: payment.order_id,
    note: payment.note,
    receiptUrl: payment.receipt_url,
  },
  order: {
    id: order.id,
    total: order.total_money,
    metadata: order.metadata,
    lineItems: order.line_items.map((i) => ({
      name: i.name,
      quantity: i.quantity,
      note: i.note,
      metadata: i.metadata,
      price: i.base_price_money,
      catalogId: i.catalog_object_id,
    })),
  },
  catalog: {
    itemImages: item.item_data.image_ids,
    variationImages: variation.item_variation_data.image_ids,
    variationId: variation.id,
  },
};
await writeFile(
  "/private/tmp/square-printing-record-audit.json",
  JSON.stringify(report, null, 2),
);
console.log(JSON.stringify(report, null, 2));
