"use client";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import TransactionLog, { recordTransaction } from "../transaction-log";
import styles from "../payment-test.module.css";
export default function CheckoutStatus() {
  const [busy, setBusy] = useState(true);
  const [message, setMessage] = useState("Checking the payment with Square Sandbox…");
  const [verified, setVerified] = useState(false);
  const check = useCallback(async (signal?: AbortSignal) => {
    try {
      const response = await fetch("/api/payment-test/status", { cache: "no-store", signal: signal ?? AbortSignal.timeout(30000) });
      const result = await response.json();
      if (signal?.aborted) return;
      recordTransaction("Hosted checkout verification", result);
      setVerified(result.verified === true);
      setMessage(!response.ok ? result.error : result.verified ? `Sandbox payment confirmed by Square. Order: ${result.orderId}` : `Payment is not confirmed. Square order status: ${result.orderStatus}. A redirect or checkout preview is not proof of payment. If you just paid, check again shortly.`);
    } catch { if (!signal?.aborted) { setVerified(false); setMessage("Unable to verify with Square. Check your connection and try again."); } }
    finally { if (!signal?.aborted) setBusy(false); }
  }, []);
  useEffect(() => { const controller = new AbortController(); void Promise.resolve().then(() => { if (!controller.signal.aborted) return check(controller.signal); }); return () => controller.abort(); }, [check]);
  return <main className={styles.page}><span className={styles.badge}>Square Sandbox only</span><header className={styles.header}><h1>{verified ? "Test payment confirmed" : "Verify checkout"}</h1><p role="status">{message}</p></header><button disabled={busy} onClick={() => { setBusy(true); void check(); }}>{busy ? "Verifying…" : "Check Square again"}</button><p><Link className={styles.back} href="/payment-test">← Back to payment tests</Link></p><TransactionLog /></main>;
}
