import "server-only";
import { amountInCents, PaymentError } from "./validation";
export function resolvePurchase(body: Record<string, unknown>) {
  if (body.product !== undefined)
    throw new PaymentError(
      "Prepare the published print package before checking out.",
      409,
    );
  return {
    amount: amountInCents(body.amount),
    name: "SRC Sandbox payment test",
    printing: false,
  };
}
export function resolveFixedPurchase(
  body: Record<string, unknown>,
): { amount: number } | null {
  if (body.product !== undefined)
    throw new PaymentError(
      "Prepare the published print package before checking out.",
      409,
    );
  return null;
}
