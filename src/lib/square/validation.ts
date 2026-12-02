export class PaymentError extends Error {
  constructor(message: string, public status = 400, public codes: string[] = []) { super(message); }
}

export function amountInCents(value: unknown): number {
  if (typeof value !== "string" || !/^(?:0|[1-9]\d{0,3})(?:\.\d{1,2})?$/.test(value)) {
    throw new PaymentError("Enter a USD amount from $1.00 to $100.00, with at most two decimal places.");
  }
  const [dollars, cents = ""] = value.split(".");
  const amount = Number(dollars) * 100 + Number(cents.padEnd(2, "0"));
  if (amount < 100 || amount > 10000) throw new PaymentError("Sandbox amounts must be between $1.00 and $100.00.");
  return amount;
}

export function idempotencyKey(value: unknown): string {
  if (typeof value !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)) {
    throw new PaymentError("A valid unique request key is required.");
  }
  return value;
}
