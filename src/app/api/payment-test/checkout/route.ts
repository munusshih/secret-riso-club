import {
  finishPrinting,
  printingFailure,
} from "@/lib/printing-service/payments";
import { resolvePurchase } from "@/lib/square/purchase";
import { idempotencyKey } from "@/lib/square/validation";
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
export const runtime = "nodejs";
export async function POST(request: Request) {
  let printing = false;
  try {
    const body = await requestBody(request);
    printing = body.purchaseToken !== undefined;
    if (printing) return await finishPrinting(body, "checkout");
    const purchase = resolvePurchase(body);
    const { amount } = purchase;
    const key = idempotencyKey(body.idempotencyKey);
    const { origin, locationId } = config();
    const data = await square<{ payment_link: PaymentLink }>(
      "/online-checkout/payment-links",
      {
        idempotency_key: key,
        quick_pay: {
          name: purchase.name,
          price_money: { amount, currency: "USD" },
          location_id: locationId,
        },
        checkout_options: {
          redirect_url: `${origin}/${purchase.printing ? "printing-service" : "payment-test"}/success`,
          allow_tipping: false,
        },
      },
    );
    const link = data.payment_link;
    if (!link?.order_id)
      throw new PaymentError("Square did not return a checkout order.", 502);
    const { order } = await square<{ order: Order }>(
      `/orders/${encodeURIComponent(link.order_id)}`,
    );
    if (
      order.location_id !== locationId ||
      order.total_money.amount !== amount ||
      order.total_money.currency !== "USD"
    )
      throw new PaymentError("Checkout order did not match the request.", 502);
    const url = sandboxUrl(link.url);
    await rememberCheckout(order, "Checkout API");
    return json({
      status: "CHECKOUT_CREATED",
      linkId: link.id,
      orderId: order.id,
      amount,
      currency: "USD",
      url,
    });
  } catch (error) {
    return printing ? printingFailure(error) : failure(error);
  }
}
