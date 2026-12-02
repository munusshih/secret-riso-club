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
  paymentSummary,
  PaymentError,
  requestBody,
  square,
  type Payment,
} from "@/lib/square/server";
export const runtime = "nodejs";
export async function POST(request: Request) {
  let printing = false;
  try {
    const body = await requestBody(request);
    printing = body.purchaseToken !== undefined;
    if (printing) return await finishPrinting(body, "embedded");
    const purchase = resolvePurchase(body);
    const { amount } = purchase;
    const key = idempotencyKey(body.idempotencyKey);
    if (
      typeof body.sourceId !== "string" ||
      !body.sourceId.startsWith("cnon:") ||
      body.sourceId.length > 512
    )
      throw new PaymentError("A Sandbox card token is required.");
    const { payment } = await square<{ payment: Payment }>("/payments", {
      source_id: body.sourceId,
      idempotency_key: key,
      amount_money: { amount, currency: "USD" },
      location_id: config().locationId,
      autocomplete: true,
      note: purchase.printing
        ? purchase.name
        : "SRC Sandbox Web Payments SDK test",
    });
    return json({
      ...paymentSummary(payment),
      success: payment.status === "COMPLETED",
    });
  } catch (error) {
    return printing ? printingFailure(error) : failure(error);
  }
}
