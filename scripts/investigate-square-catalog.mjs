import nextEnv from "@next/env";
import { readFile, writeFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
nextEnv.loadEnvConfig(process.cwd());
if (!process.env.SQUARE_APPLICATION_ID?.startsWith("sandbox-sq0idb-"))
  throw new Error("Sandbox required");
const headers = {
  Authorization: `Bearer ${process.env.SQUARE_ACCESS_TOKEN}`,
  "Square-Version": "2026-11-18",
};
async function post(path, body, multipart = false) {
  const r = await fetch("https://connect.squareupsandbox.com/v2" + path, {
    method: "POST",
    headers: multipart
      ? headers
      : { ...headers, "Content-Type": "application/json" },
    body: multipart ? body : JSON.stringify(body),
    signal: AbortSignal.timeout(30000),
  });
  const d = await r.json();
  if (!r.ok)
    throw Error(
      `Square ${r.status}: ${(d.errors || []).map((e) => e.code).join(",")}`,
    );
  return d;
}
const form = new FormData();
form.set(
  "request",
  JSON.stringify({
    idempotency_key: randomUUID(),
    image: {
      type: "IMAGE",
      id: "#src-prototype-image",
      image_data: { name: "SRC Sandbox poster prototype" },
    },
  }),
);
form.set(
  "file",
  new Blob([await readFile("public/printing-service/poster-pack.jpg")], {
    type: "image/jpeg",
  }),
  "src-poster-sandbox.jpg",
);
const { image } = await post("/catalog/images", form, true);
const { catalog_object: item } = await post("/catalog/object", {
  idempotency_key: randomUUID(),
  object: {
    type: "ITEM",
    id: "#src-prototype-item",
    present_at_all_locations: true,
    item_data: {
      name: "SRC Sandbox Poster Printing Pack",
      description: "Sandbox-only Catalog image investigation. No real product.",
      image_ids: [image.id],
      variations: [
        {
          type: "ITEM_VARIATION",
          id: "#src-prototype-letter20",
          present_at_all_locations: true,
          item_variation_data: {
            name: "20 letter posters",
            pricing_type: "FIXED_PRICING",
            price_money: { amount: 100, currency: "USD" },
            image_ids: [image.id],
          },
        },
      ],
    },
  },
});
const variation = item.item_data.variations[0];
const { payment_link: link } = await post("/online-checkout/payment-links", {
  idempotency_key: randomUUID(),
  order: {
    location_id: process.env.SQUARE_LOCATION_ID,
    line_items: [
      {
        catalog_object_id: variation.id,
        catalog_version: variation.version,
        name: 'Poster Printing Pack — 20 copies / 8.5 × 11" / Blue + Fluorescent pink',
        quantity: "1",
        base_price_money: { amount: 100, currency: "USD" },
        note: "20 copies; 8.5 × 11 inches; Blue + Fluorescent pink. Product image attached to both Catalog item and variation.",
      },
    ],
  },
});
await writeFile(
  "/private/tmp/src-square-catalog-investigation.json",
  JSON.stringify(
    {
      itemId: item.id,
      variationId: variation.id,
      imageId: image.id,
      imageUrl: image.image_data.url,
      linkId: link.id,
      url: link.url,
      orderId: link.order_id,
    },
    null,
    2,
  ),
);
console.log(
  "Created Sandbox-only Catalog image/item/variation and a checkout preview link. IDs saved to /private/tmp/src-square-catalog-investigation.json. No payment or production Catalog mutation.",
);
