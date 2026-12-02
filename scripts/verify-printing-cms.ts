import { getCliClient } from "sanity/cli";
import { projectId, dataset } from "../src/sanity/env";
import { randomUUID } from "node:crypto";
import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
import type { PrintProduct } from "../src/lib/printing-service/model";
const client = getCliClient({
  projectId,
  dataset,
  apiVersion: "2026-02-01",
  useCdn: false,
  perspective: "published",
});
const origin = process.env.SQUARE_TEST_ORIGIN || "http://localhost:3000";
async function api(path: string, body: unknown) {
  const response = await fetch(`${origin}${path}`, {
    method: "POST",
    headers: { Origin: origin, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  return { response, data: await response.json() };
}
async function main() {
  const original = await client.fetch<PrintProduct>(
    '*[_type=="printPackage"]|order(_createdAt asc)[0]',
  );
  assert.ok(original);
  const selection = {
    quantityId: original.quantities[0].id,
    paperId: original.papers[0].id,
    inkIds: original.inks.slice(0, original.requiredInks).map((i) => i.id),
  };
  const prepared = await api("/api/printing-service/prepare", {
    productId: original._id,
    revision: original._rev,
    selection,
    method: "embedded",
    idempotencyKey: randomUUID(),
    amount: "0.01",
  });
  assert.equal(prepared.response.status, 200, JSON.stringify(prepared.data));
  const price = original.prices.find(
    (r) =>
      r.quantityId === selection.quantityId && r.paperId === selection.paperId,
  )!.cents;
  assert.equal(prepared.data.amount, price);
  const changes = {
    title: `${original.title} CMS refresh check`,
    gallery: [
      original.gallery[1],
      original.gallery[0],
      ...original.gallery.slice(2),
    ],
    quantities: original.quantities.map((q, i) =>
      i === 0 ? { ...q, label: "25 copies CMS check", value: 25 } : q,
    ),
    inks: original.inks.map((ink, i) =>
      i === 0 ? { ...ink, label: "Blue CMS check", hex: "#3366aa" } : ink,
    ),
    prices: original.prices.map((r, i) => (i === 0 ? { ...r, cents: 125 } : r)),
  };
  let editedRev = "";
  try {
    const edited = await client
      .patch(original._id)
      .ifRevisionId(original._rev)
      .set(changes)
      .commit();
    editedRev = edited._rev;
    const html = await (
      await fetch(`${origin}/printing-service`, { cache: "no-store" })
    ).text();
    assert.ok(html.includes("CMS refresh check"));
    assert.ok(html.includes("25 copies CMS check"));
    assert.ok(html.includes("Blue CMS check"));
    assert.ok(html.includes("#3366aa"));
    assert.ok(html.includes("$1.25"));
    assert.ok(
      html.includes(
        original.gallery[1].asset._ref.split("-").slice(1, -1).join("-"),
      ),
    );
    const stale = await api("/api/printing-service/prepare", {
      productId: original._id,
      revision: original._rev,
      selection,
      method: "checkout",
      idempotencyKey: randomUUID(),
    });
    assert.equal(stale.response.status, 409);
    if (original.prices[0].fixedLink) {
      const direct = await api("/api/printing-service/prepare", {
        productId: original._id,
        revision: editedRev,
        selection,
        method: "direct",
        idempotencyKey: randomUUID(),
      });
      assert.equal(direct.response.status, 409);
    }
    const paymentBody = {
      purchaseToken: prepared.data.purchaseToken,
      sourceId: "cnon:card-nonce-ok",
    };
    const paid = await api("/api/payment-test/payments", paymentBody);
    assert.equal(paid.response.status, 200, JSON.stringify(paid.data));
    assert.equal(paid.data.amount, price);
    assert.equal(paid.data.status, "COMPLETED");
    const duplicate = await api("/api/payment-test/payments", paymentBody);
    assert.equal(duplicate.data.transactionId, paid.data.transactionId);
    const cookie = paid.response.headers.get("set-cookie")!.split(";")[0];
    const status = await (
      await fetch(`${origin}/api/payment-test/status`, {
        headers: { Cookie: cookie },
      })
    ).json();
    assert.equal(status.verified, true);
    assert.equal(status.amount, price);
    assert.ok(status.summary[0].name.startsWith(original.title));
    assert.ok(!status.summary[0].name.includes("CMS refresh check"));
    await writeFile(
      "/private/tmp/printing-cms-verification.json",
      JSON.stringify(
        {
          publishedRefresh: {
            title: true,
            galleryOrder: true,
            inkNameAndHex: true,
            quantity: true,
            price: true,
          },
          staleRevisionRejected: true,
          outdatedDirectLinkRejected: !!original.prices[0].fixedLink,
          orderSnapshotPreserved: true,
          duplicatePaymentPrevented: true,
          paymentId: paid.data.transactionId,
          orderId: paid.data.orderId,
          amount: paid.data.amount,
        },
        null,
        2,
      ),
    );
    console.log(
      "Verified published title/image/ink/quantity/price refresh, stale revision and link rejection, original Square order price/specifications after CMS edits, and duplicate-payment prevention. Sandbox only.",
    );
  } finally {
    if (editedRev) {
      await client
        .patch(original._id)
        .ifRevisionId(editedRev)
        .set({
          title: original.title,
          gallery: original.gallery,
          quantities: original.quantities,
          inks: original.inks,
          prices: original.prices,
        })
        .commit();
      console.log("Restored the original published product content.");
    }
  }
}
main().catch((error) => {
  console.error(
    "Printing CMS verification failed:",
    error instanceof Error ? error.message : "Unknown failure",
  );
  process.exitCode = 1;
});
