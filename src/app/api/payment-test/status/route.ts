import {
  checkoutSession,
  config,
  failure,
  json,
  paymentSummary,
  PaymentError,
  square,
  type Order,
  type Payment,
} from "@/lib/square/server";
export const runtime = "nodejs";
export async function GET() {
  try {
    // Redirect query parameters are intentionally ignored. Verify only the signed session's order.
    const session = await checkoutSession();
    const { order } = await square<{ order: Order }>(
      `/orders/${encodeURIComponent(session.orderId)}`,
    );
    if (
      order.id !== session.orderId ||
      order.location_id !== config().locationId ||
      order.total_money.amount !== session.amount ||
      order.total_money.currency !== "USD"
    )
      throw new PaymentError(
        "Order verification did not match this checkout.",
        409,
      );
    const ids = [
      ...new Set(
        (order.tenders ?? [])
          .map((t) => t.payment_id || t.id)
          .filter((id): id is string => Boolean(id)),
      ),
    ];
    const payments = await Promise.all(
      ids.map(async (id) => {
        const { payment } = await square<{ payment: Payment }>(
          `/payments/${encodeURIComponent(id)}`,
        );
        if (
          payment.order_id !== order.id ||
          payment.location_id !== config().locationId ||
          payment.amount_money.currency !== "USD"
        )
          throw new PaymentError(
            "Payment verification did not match this order.",
            409,
          );
        return payment;
      }),
    );
    const paid = payments
      .filter((p) => p.status === "COMPLETED")
      .reduce((sum, p) => sum + p.amount_money.amount, 0);
    const verified = paid === session.amount && payments.length > 0;
    return json({
      status: verified ? "COMPLETED" : "NOT_CONFIRMED",
      verified,
      method: session.method,
      orderId: order.id,
      orderStatus: order.state,
      amount: session.amount,
      currency: "USD",
      payments: payments.map(paymentSummary),
      summary: order.line_items?.map((line) => ({
        name: line.name,
        quantity: line.metadata?.copies,
        paper: line.metadata?.paper_label,
        inks: line.metadata?.ink_names,
      })),
    });
  } catch (error) {
    return failure(error);
  }
}
