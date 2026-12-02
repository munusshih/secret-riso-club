import { getCliClient } from "sanity/cli";
import { projectId, dataset } from "../src/sanity/env";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";
import {
  selectSnapshot,
  type PrintProduct,
} from "../src/lib/printing-service/model";
import {
  matchesSquareSnapshot,
  squareOrderData,
} from "../src/lib/printing-service/order-data";
const client = getCliClient({
  projectId,
  dataset,
  apiVersion: "2026-02-01",
  perspective: "published",
  useCdn: false,
});
const origin = process.env.SQUARE_TEST_ORIGIN || "http://localhost:3000";
async function square(path: string, body?: unknown) {
  const response = await fetch(
    `https://connect.squareupsandbox.com/v2${path}`,
    {
      method: body ? "POST" : "GET",
      headers: {
        Authorization: `Bearer ${process.env.SQUARE_ACCESS_TOKEN}`,
        "Square-Version": "2026-11-18",
        "Content-Type": "application/json",
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    },
  );
  assert.equal(response.ok, true, `Sandbox API failed: ${response.status}`);
  return response.json();
}
async function main() {
  assert.ok(process.env.SQUARE_APPLICATION_ID?.startsWith("sandbox-sq0idb-"));
  const p = await client.fetch<PrintProduct>(
    '*[_type=="printPackage"]|order(_createdAt asc)[0]',
  );
  const selection = {
    quantityId: p.quantities[0].id,
    paperId: p.papers[0].id,
    inkIds: p.inks.slice(0, p.requiredInks).map((i) => i.id),
  };
  const snapshot = selectSnapshot(p, selection);
  for (const method of ["direct", "checkout", "embedded"]) {
    const response = await fetch(`${origin}/api/printing-service/prepare`, {
      method: "POST",
      headers: { Origin: origin, "Content-Type": "application/json" },
      body: JSON.stringify({
        productId: p._id,
        revision: p._rev,
        selection,
        method,
        idempotencyKey: randomUUID(),
        amount: "0.01",
      }),
    });
    const data = await response.json();
    assert.equal(
      response.status,
      200,
      `${method}: ${data.error || "prepare failed"}`,
    );
    assert.equal(data.amount, snapshot.cents);
    const tokenData = JSON.parse(
      Buffer.from(data.purchaseToken.split(".")[0], "base64url").toString(),
    );
    const { order } = await square(`/orders/${tokenData.orderId}`);
    assert.equal(
      matchesSquareSnapshot(order, snapshot),
      true,
      `${method} order details differ`,
    );
    if (method !== "embedded") {
      const result = await fetch(`${origin}/api/payment-test/${method}`, {
        method: "POST",
        headers: { Origin: origin, "Content-Type": "application/json" },
        body: JSON.stringify({ purchaseToken: data.purchaseToken }),
      });
      const finished = await result.json();
      assert.equal(result.status, 200);
      assert.equal(finished.amount, snapshot.cents);
      assert.ok(finished.url.startsWith("https://sandbox.square.link/"));
    }
  }
  const fixture = await readFile(
    "/private/tmp/src-square-catalog-investigation.json",
    "utf8",
  )
    .then(JSON.parse)
    .catch(() => null);
  if (fixture) {
    const { object: variation } = await square(
      `/catalog/object/${fixture.variationId}`,
    );
    const withCatalog = {
      ...snapshot,
      catalogVariationId: fixture.variationId,
    };
    const { order } = await square("/orders", {
      idempotency_key: randomUUID(),
      order: squareOrderData(
        withCatalog,
        process.env.SQUARE_LOCATION_ID!,
        randomUUID(),
        undefined,
        variation.version,
      ),
    });
    assert.equal(
      matchesSquareSnapshot(order, withCatalog),
      true,
      "Catalog order did not preserve CMS specifications",
    );
    console.log(
      "Verified optional Sandbox Catalog variation preserves the supplied name, notes, package price and metadata.",
    );
  }
  console.log(
    "Verified fresh fixed link and both dynamic order methods against live Square line items. Browser amount ignored. No payments taken; fixed link remains unused.",
  );
}
main().catch((error) => {
  console.error(
    error instanceof Error ? error.message : "Order verification failed",
  );
  process.exitCode = 1;
});
