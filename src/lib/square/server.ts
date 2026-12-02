import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { PaymentError } from "./validation";

export { PaymentError } from "./validation";
const BASE = "https://connect.squareupsandbox.com";
const VERSION = "2026-11-18";
export const COOKIE = "square-sandbox-checkout";
export type Money = { amount: number; currency: string };
export type Payment = {
  id: string;
  status: string;
  order_id?: string;
  location_id: string;
  amount_money: Money;
};
export type Order = {
  id: string;
  location_id: string;
  state: string;
  total_money: Money;
  tenders?: { id?: string; payment_id?: string }[];
  metadata?: Record<string, string>;
  line_items?: {
    quantity?: string;
    base_price_money?: Money;
    name?: string;
    note?: string;
    variation_name?: string;
    metadata?: Record<string, string>;
    catalog_object_id?: string;
  }[];
};
export type PaymentLink = { id: string; order_id: string; url: string };
export type CheckoutSession = {
  orderId: string;
  amount: number;
  startedAt: number;
  expires: number;
  method: string;
};

export function config() {
  const applicationId = process.env.SQUARE_APPLICATION_ID ?? "";
  const token = process.env.SQUARE_ACCESS_TOKEN ?? "";
  const locationId = process.env.SQUARE_LOCATION_ID ?? "";
  if (!applicationId.startsWith("sandbox-sq0idb-") || !token || !locationId) {
    throw new PaymentError(
      "Configure the Square Sandbox environment variables and restart the server.",
      503,
    );
  }
  const origin = new URL(
    process.env.SQUARE_TEST_ORIGIN || "http://localhost:3000",
  );
  if (
    origin.protocol !== "https:" &&
    !(
      origin.protocol === "http:" &&
      ["localhost", "127.0.0.1"].includes(origin.hostname)
    )
  ) {
    throw new PaymentError(
      "Use HTTPS or localhost for SQUARE_TEST_ORIGIN.",
      503,
    );
  }
  return { applicationId, token, locationId, origin: origin.origin };
}

export function sandboxUrl(value: string) {
  const url = new URL(value);
  if (
    url.protocol !== "https:" ||
    ![
      "sandbox.square.link",
      "connect.squareupsandbox.com",
      "sandbox.checkout.square.site",
    ].includes(url.hostname) ||
    url.username ||
    url.password
  ) {
    throw new PaymentError(
      "Square returned a checkout URL outside the Sandbox allowlist.",
      502,
    );
  }
  return url.href;
}

export async function square<T>(path: string, body?: unknown): Promise<T> {
  const { token } = config();
  let response: Response;
  try {
    response = await fetch(`${BASE}/v2${path}`, {
      method: body === undefined ? "GET" : "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Square-Version": VERSION,
        "Content-Type": "application/json",
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      cache: "no-store",
      signal: AbortSignal.timeout(20000),
    });
  } catch {
    throw new PaymentError(
      "Square could not be reached. Retry the same request to safely check the result.",
      503,
    );
  }
  const data = await response.json().catch(() => null);
  if (!response.ok || !data || data.errors?.length) {
    // Only error codes cross the server boundary; Square details can contain submitted data.
    const codes: string[] = (data?.errors ?? [])
      .map((e: { code?: string }) => e.code)
      .filter(
        (code: unknown): code is string =>
          typeof code === "string" && /^[A-Z_]+$/.test(code),
      );
    throw new PaymentError(
      "Square Sandbox rejected the request. Check the error codes and Sandbox setup.",
      response.status >= 500 ? 503 : 422,
      codes,
    );
  }
  return data as T;
}

export function paymentSummary(payment: Payment) {
  return {
    transactionId: payment.id,
    status: payment.status,
    orderId: payment.order_id,
    amount: payment.amount_money?.amount,
    currency: payment.amount_money?.currency,
  };
}

export function json(data: unknown, status = 200) {
  return Response.json(data, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}
export function failure(error: unknown) {
  const known = error instanceof PaymentError;
  console.error("square_request_failed", {
    status: known ? error.status : 500,
    codes: known ? error.codes : ["INTERNAL_ERROR"],
  });
  return json(
    {
      status: "ERROR",
      error: known ? error.message : "The request could not be completed.",
      codes: known ? error.codes : [],
    },
    known ? error.status : 500,
  );
}
export async function requestBody(
  request: Request,
): Promise<Record<string, unknown>> {
  const { origin } = config();
  if (request.headers.get("origin") !== origin)
    throw new PaymentError("Request origin is not allowed.", 403);
  if (!request.headers.get("content-type")?.startsWith("application/json"))
    throw new PaymentError("Send JSON.", 415);
  const text = await request.text();
  if (text.length > 32768) throw new PaymentError("Request is too large.", 413);
  try {
    const body = JSON.parse(text);
    if (!body || Array.isArray(body) || typeof body !== "object")
      throw new Error();
    return body;
  } catch {
    throw new PaymentError("Invalid JSON request.");
  }
}
function signature(payload: string) {
  return createHmac("sha256", config().token)
    .update(`square-test:${payload}`)
    .digest("base64url");
}
export async function rememberCheckout(order: Order, method: string) {
  const now = Date.now();
  const session: CheckoutSession = {
    orderId: order.id,
    amount: order.total_money.amount,
    method,
    startedAt: now,
    expires: now + 3600000,
  };
  const payload = Buffer.from(JSON.stringify(session)).toString("base64url");
  (await cookies()).set(COOKIE, `${payload}.${signature(payload)}`, {
    httpOnly: true,
    secure: config().origin.startsWith("https:"),
    sameSite: "lax",
    path: "/",
    maxAge: 3600,
  });
}
export async function checkoutSession(): Promise<CheckoutSession> {
  const value = (await cookies()).get(COOKIE)?.value || "";
  const [payload, signed] = value.split(".");
  const expected = payload ? signature(payload) : "";
  if (
    !signed ||
    signed.length !== expected.length ||
    !timingSafeEqual(Buffer.from(signed), Buffer.from(expected))
  )
    throw new PaymentError(
      "No valid checkout session. Start a checkout on the payment test page.",
      401,
    );
  try {
    const session: CheckoutSession = JSON.parse(
      Buffer.from(payload, "base64url").toString(),
    );
    if (session.expires < Date.now()) throw new Error();
    return session;
  } catch {
    throw new PaymentError("Checkout session expired. Start a new test.", 401);
  }
}
