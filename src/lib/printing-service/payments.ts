import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { getPrintProduct } from "@/sanity/lib/print-packages";
import {
  config,
  square,
  PaymentError,
  rememberCheckout,
  json,
  paymentSummary,
  type Order,
  type Payment,
  type PaymentLink,
} from "@/lib/square/server";
import { idempotencyKey } from "@/lib/square/validation";
import {
  selectSnapshot,
  snapshotFingerprint,
  type PrintSnapshot,
} from "./model";
import { squareOrderData, matchesSquareSnapshot } from "./order-data";
type Prepared = {
  key: string;
  method: "checkout" | "embedded" | "direct";
  snapshot: PrintSnapshot;
  fingerprint: string;
  orderId: string;
  url?: string;
  expires: number;
};
function signature(payload: string) {
  return createHmac("sha256", config().token)
    .update(`printing-order:${payload}`)
    .digest("base64url");
}
function seal(p: Prepared) {
  const payload = Buffer.from(JSON.stringify(p)).toString("base64url");
  return `${payload}.${signature(payload)}`;
}
function open(token: unknown): Prepared {
  if (typeof token !== "string" || token.length > 30000)
    throw new PaymentError("Please review your package and try again.", 400);
  const [payload, signed] = token.split("."),
    expected = signature(payload || "");
  if (
    !signed ||
    signed.length !== expected.length ||
    !timingSafeEqual(Buffer.from(signed), Buffer.from(expected))
  )
    throw new PaymentError("Please review your package and try again.", 400);
  try {
    const p = JSON.parse(
      Buffer.from(payload, "base64url").toString(),
    ) as Prepared;
    if (p.expires < Date.now()) throw Error();
    return p;
  } catch {
    throw new PaymentError(
      "Your checkout has expired. Please refresh the page.",
      409,
    );
  }
}
async function checkOrder(p: Prepared) {
  const { order } = await square<{ order: Order }>(
    `/orders/${encodeURIComponent(p.orderId)}`,
  );
  if (
    order.id !== p.orderId ||
    order.location_id !== config().locationId ||
    order.total_money?.amount !== p.snapshot.cents ||
    order.total_money.currency !== "USD" ||
    order.metadata?.config_fingerprint !== p.fingerprint ||
    !matchesSquareSnapshot(order, p.snapshot)
  )
    throw new PaymentError(
      "This checkout no longer matches your package. Please contact the studio.",
      409,
    );
  return order;
}
async function catalogVersion(s: PrintSnapshot) {
  if (!s.catalogVariationId) return undefined;
  const { object } = await square<{
    object: {
      type: string;
      version: number;
      is_deleted?: boolean;
      item_variation_data?: {
        item_id: string;
        price_money?: { currency: string };
      };
    };
  }>(`/catalog/object/${encodeURIComponent(s.catalogVariationId)}`);
  if (
    object.type !== "ITEM_VARIATION" ||
    object.is_deleted ||
    (object.item_variation_data?.price_money?.currency &&
      object.item_variation_data.price_money.currency !== "USD")
  )
    throw new PaymentError("This package is temporarily unavailable.", 409);
  return object.version;
}
export async function preparePrinting(body: Record<string, unknown>) {
  const method = body.method;
  if (method !== "checkout" && method !== "embedded" && method !== "direct")
    throw new PaymentError("Choose a valid checkout method.");
  const key = idempotencyKey(body.idempotencyKey);
  const product =
    typeof body.productId === "string"
      ? await getPrintProduct({ id: body.productId })
      : null;
  if (!product?.available)
    throw new PaymentError("This print package is currently unavailable.", 409);
  if (body.revision !== product._rev)
    throw new PaymentError(
      "This package was updated. Refresh to see the latest options and price.",
      409,
    );
  let snapshot: PrintSnapshot;
  try {
    snapshot = selectSnapshot(product, body.selection);
  } catch {
    throw new PaymentError(
      "Please choose the available quantity, paper, and required inks.",
    );
  }
  const fingerprint = await snapshotFingerprint(snapshot);
  const version = await catalogVersion(snapshot);
  const orderData = squareOrderData(
    snapshot,
    config().locationId,
    key,
    fingerprint,
    version,
  );
  let order: Order, url: string | undefined;
  if (method === "direct") {
    const row = product.prices.find(
        (r) =>
          r.quantityId === snapshot.quantityId &&
          r.paperId === snapshot.paperId,
      ),
      fixed = row?.fixedLink;
    if (
      !fixed ||
      fixed.fingerprint !== fingerprint ||
      JSON.stringify(fixed.inkIds) !== JSON.stringify(snapshot.inkIds)
    )
      throw new PaymentError(
        "A checkout link is not available for this selection. Please choose another package.",
        409,
      );
    const { payment_link: link } = await square<{ payment_link: PaymentLink }>(
      `/online-checkout/payment-links/${encodeURIComponent(fixed.id)}`,
    );
    if (link.url !== fixed.url)
      throw new PaymentError(
        "The checkout link has changed. Please contact the studio.",
        409,
      );
    url = link.url;
    ({ order } = await square<{ order: Order }>(
      `/orders/${encodeURIComponent(link.order_id)}`,
    ));
    if (
      order.metadata?.config_fingerprint !== fingerprint ||
      order.tenders?.some((t) => t.payment_id || t.id)
    )
      throw new PaymentError(
        "This preset checkout is no longer available. Please contact the studio.",
        409,
      );
  } else if (method === "checkout") {
    const { payment_link: link } = await square<{ payment_link: PaymentLink }>(
      "/online-checkout/payment-links",
      {
        idempotency_key: key,
        order: orderData,
        checkout_options: {
          redirect_url: `${config().origin}/printing-service/success`,
          allow_tipping: false,
        },
        payment_note:
          `${snapshot.checkoutName}: ${snapshot.quantityLabel}, ${snapshot.paperLabel}, ${snapshot.inkNames.join(" + ")}. Sandbox prototype.`.slice(
            0,
            500,
          ),
      },
    );
    ({ order } = await square<{ order: Order }>(
      `/orders/${encodeURIComponent(link.order_id)}`,
    ));
    url = link.url;
  } else {
    ({ order } = await square<{ order: Order }>("/orders", {
      idempotency_key: key,
      order: orderData,
    }));
  }
  const p: Prepared = {
    key,
    method,
    snapshot,
    fingerprint,
    orderId: order.id,
    url,
    expires: Date.now() + 3600000,
  };
  if (url) {
    const { sandboxUrl } = await import("@/lib/square/server");
    p.url = sandboxUrl(url);
  }
  await checkOrder(p);
  await rememberCheckout(order, `Printing / ${method}`);
  return json({
    purchaseToken: seal(p),
    amount: snapshot.cents,
    currency: "USD",
    summary: {
      title: snapshot.title,
      quantity: snapshot.quantityLabel,
      paper: snapshot.paperLabel,
      inks: snapshot.inkNames,
    },
  });
}
export async function finishPrinting(
  body: Record<string, unknown>,
  method: "checkout" | "embedded" | "direct",
) {
  const p = open(body.purchaseToken);
  if (p.method !== method)
    throw new PaymentError(
      "This checkout method does not match your order.",
      409,
    );
  const order = await checkOrder(p);
  if (method !== "embedded") {
    if (method === "direct" && order.tenders?.some((t) => t.payment_id || t.id))
      throw new PaymentError(
        "This preset checkout has already been used.",
        409,
      );
    await rememberCheckout(order, `Printing / ${method}`);
    return json({
      status: "CHECKOUT_READY",
      url: p.url,
      amount: p.snapshot.cents,
      currency: "USD",
      orderId: order.id,
    });
  }
  if (
    typeof body.sourceId !== "string" ||
    !body.sourceId.startsWith("cnon:") ||
    body.sourceId.length > 512
  )
    throw new PaymentError("Please check your card details and try again.");
  const { payment } = await square<{ payment: Payment }>("/payments", {
    idempotency_key: p.key,
    source_id: body.sourceId,
    order_id: order.id,
    location_id: config().locationId,
    amount_money: { amount: p.snapshot.cents, currency: "USD" },
    autocomplete: true,
    note: `${p.snapshot.title}: ${p.snapshot.quantityLabel}, ${p.snapshot.paperLabel}, ${p.snapshot.inkNames.join(" + ")}`.slice(
      0,
      500,
    ),
  });
  await rememberCheckout(order, "Printing / embedded");
  return json({
    ...paymentSummary(payment),
    success: payment.status === "COMPLETED",
  });
}
export function printingFailure(error: unknown) {
  const known = error instanceof PaymentError;
  console.error("printing_checkout_failed", {
    status: known ? error.status : 500,
    codes: known ? error.codes : ["INTERNAL_ERROR"],
  });
  const status = known ? error.status : 500;
  const message =
    known && error.codes.length === 0 && status < 500
      ? error.message
      : status >= 500
        ? "Checkout is temporarily unavailable. Please try again."
        : "Your payment could not be processed. Please check the card details and try again.";
  return json({ error: message }, status);
}
