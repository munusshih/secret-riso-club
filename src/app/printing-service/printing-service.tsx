"use client";
import Image from "next/image";
import Link from "next/link";
import Script from "next/script";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  formatPrice,
  selectSnapshot,
  type PrintProduct,
  type PrintSelection,
} from "@/lib/printing-service/model";
import styles from "./printing-service.module.css";
type Method = "direct" | "checkout" | "embedded";
type Card = {
  attach(selector: string): Promise<void>;
  destroy(): Promise<void>;
  tokenize(
    details: Record<string, unknown>,
  ): Promise<{ status: string; token?: string }>;
};
type Attempt = {
  key: string;
  selection: PrintSelection;
  purchaseToken?: string;
  sourceId?: string;
  stage: "prepare" | "pay";
};
export default function PrintingService({
  product: p,
  method: initialMethod,
  applicationId,
  locationId,
}: {
  product: PrintProduct;
  method: Method;
  applicationId: string;
  locationId: string;
}) {
  const router = useRouter();
  const [method, setMethod] = useState<Method>(initialMethod);
  const sandbox = p.demoPricing && applicationId.startsWith("sandbox-sq0idb-");
  const quantities = p.quantities.filter(o => o.available !== false);
  const papers = p.papers.filter(o => o.available !== false);
  const inks = p.inks.filter(o => o.available !== false);
  const preset =
    method === "direct" ? p.prices.find((r) => r.fixedLink) : undefined;
  const [selection, setSelection] = useState<PrintSelection>({
    quantityId: preset?.quantityId || quantities[0]?.id || "",
    paperId: preset?.paperId || papers[0]?.id || "",
    inkIds:
      preset?.fixedLink?.inkIds ||
      inks.slice(0, p.requiredInks).map((i) => i.id),
  });
  const [image, setImage] = useState(0),
    [sdkLoaded, setSdkLoaded] = useState(false),
    [cardReady, setCardReady] = useState(false),
    [sdkError, setSdkError] = useState("");
  const [busy, setBusy] = useState(false),
    [uncertain, setUncertain] = useState(false),
    [message, setMessage] = useState("");
  const card = useRef<Card | null>(null),
    attempt = useRef<Attempt | null>(null),
    locked = useRef(false);
  const row = p.prices.find(
    (r) =>
      r.quantityId === selection.quantityId && r.paperId === selection.paperId,
  );
  const fixedMatches = Boolean(
    row?.fixedLink &&
    JSON.stringify(row.fixedLink.inkIds) === JSON.stringify(selection.inkIds),
  );
  let snapshot;
  try { snapshot = selectSnapshot(p, selection); } catch { /* No purchasable selection. */ }
  const available = p.available && Boolean(snapshot) && (method !== "direct" || fixedMatches);
  const disabled = busy || uncertain;
  const amount = snapshot?.cents || 0;
  const quantity = p.quantities.find((o) => o.id === selection.quantityId)!,
    paper = p.papers.find((o) => o.id === selection.paperId)!;
  const selectedImage = p.gallery[image] || p.gallery[0];
  useEffect(() => {
    if (method !== "embedded" || !sdkLoaded) return;
    let disposed = false,
      instance: Card | undefined;
    async function mount() {
      try {
        if (!window.Square) throw Error();
        instance = await window.Square.payments(
          applicationId,
          locationId,
        ).card();
        if (disposed) {
          await instance.destroy();
          return;
        }
        await instance.attach("#printing-square-card");
        if (disposed) {
          await instance.destroy();
          return;
        }
        card.current = instance;
        setCardReady(true);
      } catch {
        if (!disposed)
          setSdkError(
            "The card form could not load. Please refresh the page to try again.",
          );
      }
    }
    void mount();
    return () => {
      disposed = true;
      card.current = null;
      if (instance) void instance.destroy().catch(() => {});
    };
  }, [method, sdkLoaded, applicationId, locationId]);
  function update(next: PrintSelection) {
    setSelection(next);
    setMessage("");
  }
  function chooseMethod(next: Method) {
    if (locked.current || disabled || next === method) return;
    attempt.current = null;
    setMessage("");
    setSdkError("");
    setCardReady(false);
    setMethod(next);
    const url = new URL(window.location.href);
    url.searchParams.set("method", next);
    window.history.replaceState(null, "", url);
  }
  async function request(path: string, body: unknown) {
    const response = await fetch(path, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(30000),
    });
    const data = await response.json();
    if (!response.ok) {
      if (response.status < 500) {
        attempt.current = null;
        setUncertain(false);
      }
      throw new Error(
        response.status >= 500
          ? "We couldn’t confirm your checkout. Please retry below."
          : data.error || "Please check your selection and try again.",
      );
    }
    return data;
  }
  async function submit(event?: FormEvent<HTMLFormElement>) {
    event?.preventDefault();
    if (locked.current || !available) return;
    const contact = event ? new FormData(event.currentTarget) : null;
    locked.current = true;
    setBusy(true);
    setMessage("");
    try {
      attempt.current ??= {
        key: crypto.randomUUID(),
        selection: structuredClone(selection),
        stage: "prepare",
      };
      const current = attempt.current;
      if (!current.purchaseToken) {
        const prepared = await request("/api/printing-service/prepare", {
          productId: p._id,
          revision: p._rev,
          selection: current.selection,
          method,
          idempotencyKey: current.key,
        });
        current.purchaseToken = prepared.purchaseToken;
        if (prepared.amount !== amount)
          throw Error(
            "This package was updated. Refresh to see its current price.",
          );
      }
      if (method === "embedded" && !current.sourceId) {
        if (!card.current)
          throw Error("Please wait for the card form to load.");
        const result = await card.current.tokenize({
          amount: (amount / 100).toFixed(2),
          currencyCode: "USD",
          intent: "CHARGE",
          customerInitiated: true,
          sellerKeyedIn: false,
          billingContact: {
            givenName: String(contact?.get("givenName") || ""),
            familyName: String(contact?.get("familyName") || ""),
            email: String(contact?.get("email") || ""),
            countryCode: "US",
          },
        });
        if (result.status !== "OK" || !result.token) {
          attempt.current = null;
          throw Error("Please check your card details and try again.");
        }
        current.sourceId = result.token;
      }
      current.stage = "pay";
      const data = await request(
        `/api/payment-test/${method === "embedded" ? "payments" : method}`,
        {
          purchaseToken: current.purchaseToken,
          ...(current.sourceId ? { sourceId: current.sourceId } : {}),
        },
      );
      if (data.url) {
        window.location.assign(data.url);
        return;
      }
      router.push("/printing-service/success");
    } catch (error) {
      setUncertain(Boolean(attempt.current));
      setMessage(
        error instanceof Error
          ? error.message
          : "We couldn’t confirm your checkout. Please retry below.",
      );
    } finally {
      locked.current = false;
      setBusy(false);
    }
  }
  return (
    <div className={styles.page}>
      {method === "embedded" && (
        <Script
          src="https://sandbox.web.squarecdn.com/v1/square.js"
          onReady={() => setSdkLoaded(true)}
          onError={() =>
            setSdkError(
              "The card form could not load. Please refresh the page.",
            )
          }
        />
      )}
      <header className={styles.navigation}>
        <Link href="/" className={styles.wordmark}>
          SECRET RISO CLUB
        </Link>
        <span>PRINTING SERVICES</span>
        <span className={styles.sandbox}>Sandbox preview · no real orders</span>
      </header>
      <main className={styles.main}>
        <div className={styles.eyebrow}>ART, DESIGN & PUBLISHING</div>
        <h1 className={styles.title}>
          {p.title}
          <span aria-hidden="true">↗</span>
        </h1>
        <div className={styles.product}>
          <div className={styles.gallery}>
            <figure className={styles.mainImage}>
              <Image
                src={selectedImage.url!}
                alt={selectedImage.alt}
                width={selectedImage.width || 1200}
                height={selectedImage.height || 1200}
                priority
                sizes="(max-width: 800px) 100vw, 55vw"
              />
              <figcaption>
                {selectedImage.caption || p.title}
                <span>
                  {String(image + 1).padStart(2, "0")} /{" "}
                  {String(p.gallery.length).padStart(2, "0")}
                </span>
              </figcaption>
            </figure>
            {p.gallery.length > 1 && (
              <div className={styles.thumbnails} aria-label="Product images">
                {p.gallery.map((img, index) => (
                  <button
                    key={img._key}
                    type="button"
                    aria-label={`View ${img.alt}`}
                    aria-pressed={image === index}
                    onClick={() => setImage(index)}
                  >
                    <Image
                      src={img.url!}
                      alt=""
                      width={160}
                      height={160}
                      sizes="80px"
                    />
                  </button>
                ))}
              </div>
            )}
            <div className={styles.description}>
              <p className={styles.productDescription}>{p.description}</p>
              <details>
                <summary>Artwork requirements</summary>
                <p>{p.artwork}</p>
              </details>
              <details>
                <summary>Turnaround</summary>
                <p>{p.turnaround}</p>
              </details>
              <details>
                <summary>Shipping</summary>
                <p>{p.shipping}</p>
              </details>
            </div>
          </div>
          <div className={styles.configuration}>
            <p className={styles.intro}>{p.subtitle}</p>
            <fieldset
              disabled={disabled || !p.available}
              className={styles.options}
            >
              <legend>BUILD YOUR PACK</legend>
              <div className={styles.option}>
                <span id="quantity-label">Quantity</span>
                <div
                  className={styles.choices}
                  role="group"
                  aria-labelledby="quantity-label"
                >
                  {quantities.map((o) => (
                    <button
                      key={o.id}
                      type="button"
                      aria-pressed={selection.quantityId === o.id}
                      onClick={() => update({ ...selection, quantityId: o.id })}
                    >
                      {o.label}{o.additionalCents ? ` (+${formatPrice(o.additionalCents)})` : ""}
                    </button>
                  ))}
                </div>
              </div>
              <div className={styles.option}>
                <span id="paper-label">Paper size</span>
                <div
                  className={styles.choices}
                  role="group"
                  aria-labelledby="paper-label"
                >
                  {papers.map((o) => (
                    <button
                      key={o.id}
                      type="button"
                      aria-pressed={selection.paperId === o.id}
                      onClick={() => update({ ...selection, paperId: o.id })}
                    >
                      {o.label}{o.additionalCents ? ` (+${formatPrice(o.additionalCents)})` : ""}
                    </button>
                  ))}
                </div>
              </div>
              <div className={styles.inks}>
                {selection.inkIds.map((id, index) => (
                  <label key={index}>
                    Ink {index + 1}
                    <div className={styles.inkSelect}>
                      <span
                        style={{
                          background: p.inks.find((o) => o.id === id)?.hex,
                        }}
                        aria-hidden="true"
                      />
                      <select
                        aria-label={`Ink ${index + 1}`}
                        value={id}
                        onChange={(event) => {
                          const inkIds = [...selection.inkIds];
                          inkIds[index] = event.target.value;
                          update({ ...selection, inkIds });
                        }}
                      >
                        {inks.map((o) => (
                          <option
                            key={o.id}
                            value={o.id}
                            disabled={selection.inkIds.some(
                              (selected, i) => i !== index && selected === o.id,
                            )}
                          >
                            {o.label}{o.additionalCents ? ` (+${formatPrice(o.additionalCents)})` : ""}
                          </option>
                        ))}
                      </select>
                    </div>
                  </label>
                ))}
              </div>
            </fieldset>
            <section className={styles.summary} aria-labelledby="order-summary">
              <h2 id="order-summary">Your pack</h2>
              <dl>
                <div>
                  <dt>Posters</dt>
                  <dd>
                    {quantity?.label || "Unavailable"} / {paper?.label || "Unavailable"}
                  </dd>
                </div>
                <div>
                  <dt>Inks</dt>
                  <dd>
                    {selection.inkIds
                      .map((id) => p.inks.find((o) => o.id === id)?.label)
                      .join(" + ")}
                  </dd>
                </div>
              </dl>
              <p className={styles.note}>{p.shipping}</p>
              <div className={styles.total} aria-live="polite">
                <span>
                  Total <small>USD · demo price</small>
                </span>
                <strong>{formatPrice(amount)}</strong>
              </div>
            </section>
            <section
              className={styles.payment}
              aria-labelledby="payment-method"
            >
              <h2 id="payment-method">Payment method</h2>
              <div
                className={styles.methods}
                role="group"
                aria-labelledby="payment-method"
              >
                {(
                  [
                    ["direct", "Direct Payment Link"],
                    ["checkout", "Checkout API"],
                    ["embedded", "Web Payments SDK"],
                  ] as const
                ).map(([value, label], index) => (
                  <button
                    key={value}
                    type="button"
                    aria-pressed={method === value}
                    disabled={disabled}
                    onClick={() => chooseMethod(value)}
                  >
                    <span>0{index + 1}</span>
                    {label}
                    <span aria-hidden="true">
                      {method === value ? "●" : "○"}
                    </span>
                  </button>
                ))}
              </div>
              <p className={styles.methodDetail}>
                {method === "embedded"
                  ? "Pay securely on this page."
                  : "Continue to Square’s secure checkout."}
              </p>
            </section>
            {!available && (
              <p role="status">
                {!p.available
                  ? "This package is currently unavailable."
                  : method === "direct" && row
                    ? "No matching fixed link is available for this selection. Choose another payment method or package."
                    : "This combination is currently unavailable. Please choose another selection."}
              </p>
            )}
            {method === "direct" && available && (
              <p className={styles.note}>
                This package is offered with the inks shown. Changes to this
                preset cannot be added during checkout.
              </p>
            )}
            {method === "embedded" && (
              <form
                id="printing-card-payment"
                onSubmit={(event) => void submit(event)}
              >
                <fieldset disabled={disabled}>
                  <div className={styles.contact}>
                    <label>
                      First name
                      <input
                        name="givenName"
                        autoComplete="given-name"
                        required
                        maxLength={100}
                      />
                    </label>
                    <label>
                      Last name
                      <input
                        name="familyName"
                        autoComplete="family-name"
                        required
                        maxLength={100}
                      />
                    </label>
                  </div>
                  <label className={styles.email}>
                    Email
                    <input
                      name="email"
                      type="email"
                      autoComplete="email"
                      required
                      maxLength={254}
                    />
                  </label>
                </fieldset>
                <div
                  id="printing-square-card"
                  className={styles.cardForm}
                  aria-label="Secure card details"
                />
                {!cardReady && !sdkError && (
                  <p role="status">Loading card form…</p>
                )}
                {sdkError && <p role="alert">{sdkError}</p>}
                {sandbox && (
                  <p className={styles.note}>
                    Sandbox test card: 4111 1111 1111 1111<br />
                    CVV: 111 · Expiry: any future date · ZIP: 10001
                  </p>
                )}
              </form>
            )}
            {message && (
              <p className={styles.feedback} role="status">
                {message}
              </p>
            )}
            {uncertain ? (
              <button
                className={styles.pay}
                type="button"
                disabled={busy}
                onClick={() => void submit()}
              >
                {busy ? "Checking…" : "Retry checkout"}
              </button>
            ) : (
              <button
                key="checkout"
                className={styles.pay}
                type={method === "embedded" ? "submit" : "button"}
                form={
                  method === "embedded" ? "printing-card-payment" : undefined
                }
                disabled={
                  busy || !available || (method === "embedded" && !cardReady)
                }
                onClick={
                  method === "embedded" ? undefined : () => void submit()
                }
              >
                {busy
                  ? "Preparing your order…"
                  : `${method === "embedded" ? "Pay" : "Checkout"} ${formatPrice(amount)} ${method === "embedded" ? "→" : "↗"}`}
              </button>
            )}
          </div>
        </div>
        <footer className={styles.footer}>
          <span>SECRET RISO CLUB</span>
          <a href="mailto:printing@secretrisoclub.com">Contact the studio ↗</a>
        </footer>
      </main>
    </div>
  );
}
