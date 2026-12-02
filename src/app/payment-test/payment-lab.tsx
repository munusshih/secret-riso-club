"use client";
import Script from "next/script";
import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent } from "react";
import TransactionLog, { recordTransaction } from "./transaction-log";
import styles from "./payment-test.module.css";

type Card = { attach(selector: string): Promise<void>; destroy(): Promise<void>; tokenize(details: Record<string, unknown>): Promise<{ status: string; token?: string }> };
declare global { interface Window { Square?: { payments(applicationId: string, locationId: string): { card(): Promise<Card> } } } }
type Result = Record<string, unknown> & { status?: string; error?: string; url?: string; transactionId?: string };
type Attempt = { path: string; body: Record<string, unknown> };

export default function PaymentLab({ applicationId, locationId, setupError }: { applicationId: string; locationId: string; setupError: string }) {
  const [sdkLoaded, setSdkLoaded] = useState(false);
  const [cardReady, setCardReady] = useState(false);
  const [sdkError, setSdkError] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [retryMethod, setRetryMethod] = useState<string | null>(null);
  const [messages, setMessages] = useState<Record<string, string>>({});
  const [checkoutAmount, setCheckoutAmount] = useState("1.00");
  const [cardAmount, setCardAmount] = useState("1.00");
  const card = useRef<Card | null>(null);
  const pending = useRef<Attempt | null>(null);
  const locked = useRef(false);

  useEffect(() => {
    if (!sdkLoaded || !applicationId) return;
    let disposed = false;
    let instance: Card | undefined;
    async function initialize() {
      try {
        if (!window.Square) throw new Error();
        instance = await window.Square.payments(applicationId, locationId).card();
        if (disposed) { await instance.destroy(); return; }
        await instance.attach("#square-card");
        if (disposed) { await instance.destroy(); return; }
        card.current = instance; setCardReady(true);
      } catch { if (!disposed) setSdkError("The Sandbox card form could not load. Check your configuration and connection, then reload."); }
    }
    void initialize();
    return () => { disposed = true; card.current = null; if (instance) void instance.destroy().catch(() => {}); };
  }, [sdkLoaded, applicationId, locationId]);

  async function submit(method: string, makeAttempt: () => Promise<Attempt>) {
    if (locked.current) return;
    locked.current = true; setBusy(method); setMessages(previous => ({ ...previous, [method]: "" }));
    try {
      const attempt = pending.current ?? await makeAttempt();
      pending.current = attempt;
      let response: Response;
      try {
        response = await fetch(`/api/payment-test/${attempt.path}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(attempt.body), signal: AbortSignal.timeout(30000) });
      } catch { throw new Error("Connection interrupted. Retry this request to safely retrieve its result."); }
      const data: Result = await response.json();
      recordTransaction(method, data);
      if (response.status >= 500) throw new Error(data.error || "Square is unavailable. Retry the same request.");
      pending.current = null; setRetryMethod(null);
      if (!response.ok) { setMessages(previous => ({ ...previous, [method]: `${data.error || "Payment failed."}${Array.isArray(data.codes) && data.codes.length ? ` (${data.codes.join(", ")})` : ""}` })); return; }
      if (data.url) {
        setMessages(previous => ({ ...previous, [method]: "Opening Square Sandbox checkout…" }));
        window.location.assign(data.url); return;
      }
      setMessages(previous => ({ ...previous, [method]: data.status === "COMPLETED" ? `Sandbox payment completed. Transaction: ${data.transactionId}` : `Payment status: ${data.status}. Check the transaction log.` }));
    } catch (error) {
      const message = error instanceof Error ? error.message : "The test could not be completed.";
      recordTransaction(method, { status: "ERROR", error: message });
      if (pending.current) setRetryMethod(method);
      setMessages(previous => ({ ...previous, [method]: message }));
    } finally { locked.current = false; setBusy(null); }
  }
  const disabled = Boolean(busy || setupError || retryMethod);
  const feedback = (method: string) => <p className={styles.feedback} role="status">{messages[method]}</p>;
  const amountInput = (id: string, value: string, change: (value: string) => void) => <label className={styles.label} htmlFor={id}>Amount (USD)<input id={id} name="amount" type="number" inputMode="decimal" min="1" max="100" step="0.01" required value={value} disabled={disabled} onChange={event => change(event.target.value)} /></label>;
  const checkout = (event: FormEvent) => { event.preventDefault(); void submit("Checkout API", async () => ({ path: "checkout", body: { amount: checkoutAmount, idempotencyKey: crypto.randomUUID() } })); };
  const pay = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const contact = new FormData(event.currentTarget);
    void submit("Web Payments SDK", async () => {
      if (!card.current) throw new Error("Wait for the card form to load.");
      const result = await card.current.tokenize({ amount: Number(cardAmount).toFixed(2), currencyCode: "USD", intent: "CHARGE", customerInitiated: true, sellerKeyedIn: false, billingContact: { givenName: String(contact.get("givenName")), familyName: String(contact.get("familyName")), email: String(contact.get("email")), countryCode: "US" } });
      if (result.status !== "OK" || !result.token) throw new Error("Card verification failed or was canceled. Check the Sandbox card fields and try again.");
      return { path: "payments", body: { amount: cardAmount, sourceId: result.token, idempotencyKey: crypto.randomUUID() } };
    });
  };
  return <main className={styles.page}>
    {applicationId && <Script src="https://sandbox.web.squarecdn.com/v1/square.js" onReady={() => setSdkLoaded(true)} onError={() => setSdkError("Square Sandbox SDK could not load. Check your connection and reload.")} />}
    <Link href="/" className={styles.back}>← Secret Riso Club</Link>
    <header className={styles.header}><span className={styles.badge}>Square Sandbox only</span><h1>Payment test</h1><p>Try three ways to make a test payment. No real money moves.</p></header>
    {setupError && <p role="alert" className={styles.notice}>{setupError}</p>}
    <div className={styles.grid}>
      <section className={styles.card}><span className={styles.number}>01 / HOSTED</span><h2>Direct Payment Link</h2><p>Open the pre-generated Sandbox payment link. Its amount is fixed when the link is created (default $1.00).</p><button disabled={disabled} onClick={() => void submit("Direct Payment Link", async () => ({ path: "direct", body: {} }))}>{busy === "Direct Payment Link" ? "Opening checkout…" : "Open Sandbox payment link ↗"}</button>{feedback("Direct Payment Link")}</section>
      <section className={styles.card}><span className={styles.number}>02 / HOSTED</span><h2>Checkout API</h2><p>Choose an amount and create a new Square-hosted checkout.</p><form onSubmit={checkout}>{amountInput("checkout-amount", checkoutAmount, setCheckoutAmount)}<button disabled={disabled}>{busy === "Checkout API" ? "Creating checkout…" : "Create Sandbox checkout ↗"}</button></form>{feedback("Checkout API")}</section>
      <section className={`${styles.card} ${styles.wide}`}><span className={styles.number}>03 / EMBEDDED</span><h2>Web Payments SDK</h2><p>Pay inside this page using Square’s secure Sandbox card form.</p><p className={styles.hint}>Test Visa: 4111 1111 1111 1111 · CVV 111 · future expiry · US ZIP 10001. Use test details only.</p><form onSubmit={pay}><fieldset disabled={disabled}><div className={styles.fields}>{amountInput("card-amount", cardAmount, setCardAmount)}<label className={styles.label}>First name<input name="givenName" autoComplete="given-name" required defaultValue="Sandbox" maxLength={100} /></label><label className={styles.label}>Last name<input name="familyName" autoComplete="family-name" required defaultValue="Tester" maxLength={100} /></label><label className={styles.label}>Email<input name="email" autoComplete="email" type="email" required defaultValue="sandbox@example.com" maxLength={254} /></label></div></fieldset><div id="square-card" className={styles.cardForm} aria-label="Square Sandbox card form" />{!cardReady && !sdkError && <p role="status">{setupError ? "Card form requires Sandbox configuration." : "Loading secure card form…"}</p>}{sdkError && <p role="alert">{sdkError}</p>}<button disabled={disabled || !cardReady}>{busy === "Web Payments SDK" ? "Processing test payment…" : `Pay $${Number(cardAmount || 0).toFixed(2)} in Sandbox`}</button></form>{feedback("Web Payments SDK")}</section>
    </div>
    {retryMethod && <aside className={styles.notice} role="alert"><p>The last request has an uncertain result. Retry uses its original token, amount and idempotency key to prevent duplicate payments.</p><button disabled={Boolean(busy)} onClick={() => void submit(retryMethod, async () => { throw new Error("No pending request."); })}>{busy ? "Retrying…" : `Retry ${retryMethod}`}</button></aside>}
    <p className={styles.hint}>USD $1.00–$100.00 per test. Hosted returns are checked against Square’s API. If Sandbox checkout only offers a preview, return here to inspect the unconfirmed order.</p>
    <Link href="/payment-test/success" className={styles.back}>Check the latest hosted checkout status →</Link>
    <TransactionLog />
  </main>;
}
