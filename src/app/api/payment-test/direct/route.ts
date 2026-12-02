import {
  finishPrinting,
  printingFailure,
} from "@/lib/printing-service/payments";
import {
  config,
  failure,
  json,
  PaymentError,
  rememberCheckout,
  requestBody,
  sandboxUrl,
  square,
  type Order,
  type PaymentLink,
} from "@/lib/square/server";
import { resolveFixedPurchase } from "@/lib/square/purchase";
export const runtime = "nodejs";
export async function POST(request: Request) {
  let printing = false;
  try {
    const body = await requestBody(request);
    printing = body.purchaseToken !== undefined;
    if (printing) return await finishPrinting(body, "direct");
    const purchase = resolveFixedPurchase(body);
    const id = process.env.SQUARE_SANDBOX_PAYMENT_LINK_ID;
    if (!id)
      throw new PaymentError(
        "Generate the direct Sandbox link with npm run square:link first.",
        503,
      );
    const { payment_link: link } = await square<{ payment_link: PaymentLink }>(
      `/online-checkout/payment-links/${encodeURIComponent(id)}`,
    );
    const { order } = await square<{ order: Order }>(
      `/orders/${encodeURIComponent(link.order_id)}`,
    );
    if (
      order.location_id !== config().locationId ||
      order.total_money.currency !== "USD" ||
      order.total_money.amount < 100 ||
      order.total_money.amount > 10000
    )
      throw new PaymentError(
        "The configured link is not a supported Sandbox test order.",
        422,
      );
    if (purchase && order.total_money.amount !== purchase.amount)
      throw new PaymentError(
        "The fixed Sandbox link price differs from the displayed package. Do not pay; regenerate the $1.00 test link.",
        409,
      );
    if (order.tenders?.some((tender) => tender.payment_id))
      throw new PaymentError(
        "This fixed test link already has a payment. Run npm run square:link for a fresh test link.",
        409,
      );
    const url = sandboxUrl(link.url);
    await rememberCheckout(order, "Direct Payment Link");
    return json({
      status: "CHECKOUT_READY",
      linkId: link.id,
      orderId: order.id,
      amount: order.total_money.amount,
      currency: "USD",
      url,
    });
  } catch (error) {
    return printing ? printingFailure(error) : failure(error);
  }
}
