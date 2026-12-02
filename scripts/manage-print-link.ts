import { projectId, dataset } from "../src/sanity/env";
import { getCliClient } from "sanity/cli";
import { randomUUID } from "node:crypto";
import {
  selectSnapshot,
  snapshotFingerprint,
  modelErrors,
  type PrintProduct,
} from "../src/lib/printing-service/model";
import { squareOrderData } from "../src/lib/printing-service/order-data";
const client = getCliClient({
  projectId,
  dataset,
  apiVersion: "2026-02-01",
}).withConfig({ useCdn: false, perspective: "published" });
async function main() {
  const p = await client.fetch<PrintProduct>(
    '*[_type=="printPackage" && slug.current==$slug][0]',
    { slug: process.env.PRINT_SLUG || "poster-printing-pack" },
  );
  if (!p || modelErrors(p).length)
    throw new Error("Invalid published package.");
  const row = p.prices.find(
    (r) =>
      r.quantityId === (process.env.PRINT_QUANTITY_ID || p.quantities[0].id) &&
      r.paperId === (process.env.PRINT_PAPER_ID || p.papers[0].id),
  );
  if (!row) throw new Error("Missing variant.");
  const inkIds =
    process.env.PRINT_INK_IDS?.split(",") ||
    p.inks.slice(0, p.requiredInks).map((i) => i.id);
  const s = selectSnapshot(p, {
    quantityId: row.quantityId,
    paperId: row.paperId,
    inkIds,
  });
  const fingerprint = await snapshotFingerprint(s);
  const app = process.env.SQUARE_APPLICATION_ID,
    token = process.env.SQUARE_ACCESS_TOKEN,
    location = process.env.SQUARE_LOCATION_ID;
  if (!app?.startsWith("sandbox-sq0idb-") || !token || !location)
    throw new Error("Configure Sandbox credentials.");
  let catalogVersion: number | undefined;
  if (s.catalogVariationId) {
    const r = await fetch(
      `https://connect.squareupsandbox.com/v2/catalog/object/${encodeURIComponent(s.catalogVariationId)}`,
      {
        headers: {
          Authorization: `Bearer ${token}`,
          "Square-Version": "2026-11-18",
        },
      },
    );
    const data = await r.json();
    if (
      !r.ok ||
      data.object?.type !== "ITEM_VARIATION" ||
      data.object?.is_deleted
    )
      throw new Error("Invalid Sandbox Catalog variation.");
    catalogVersion = data.object.version;
  }
  const origin = new URL(
    process.env.SQUARE_TEST_ORIGIN || "http://localhost:3000",
  ).origin;
  const response = await fetch(
    "https://connect.squareupsandbox.com/v2/online-checkout/payment-links",
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
        "Square-Version": "2026-11-18",
      },
      body: JSON.stringify({
        idempotency_key: randomUUID(),
        order: squareOrderData(
          s,
          location,
          randomUUID(),
          fingerprint,
          catalogVersion,
        ),
        checkout_options: {
          redirect_url: `${origin}/printing-service/success`,
          allow_tipping: false,
        },
        payment_note:
          `${s.checkoutName}: ${s.quantityLabel}, ${s.paperLabel}, ${s.inkNames.join(" + ")}. Sandbox prototype.`.slice(
            0,
            500,
          ),
      }),
      signal: AbortSignal.timeout(20000),
    },
  );
  const data = await response.json();
  if (!response.ok || !data.payment_link)
    throw new Error(`Square ${response.status}`);
  const link = data.payment_link;
  if (new URL(link.url).hostname !== "sandbox.square.link")
    throw new Error("Non-Sandbox link.");
  await client
    .patch(p._id)
    .ifRevisionId(p._rev)
    .set({
      [`prices[_key=="${row._key}"].fixedLink`]: {
        id: link.id,
        url: link.url,
        inkIds,
        fingerprint,
      },
    })
    .commit();
  console.log(
    "Created one pre-generated Sandbox package link and saved its preset and fingerprint to Sanity. No payment was taken.",
  );
}
main().catch((error) => {
  console.error(
    "Fixed-link setup failed:",
    error instanceof Error ? error.message : "Unknown error",
  );
  process.exitCode = 1;
});
