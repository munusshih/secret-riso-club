"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { formatPrice } from "@/lib/printing-service/model";
import styles from "../printing-service.module.css";
type Confirmation = {
  verified: boolean;
  amount: number;
  summary?: {
    name?: string;
    quantity?: string;
    paper?: string;
    inks?: string;
  }[];
};
export default function PrintingStatus() {
  const [result, setResult] = useState<Confirmation | null>(null),
    [failed, setFailed] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    async function verify() {
      try {
        const r = await fetch("/api/payment-test/status", {
          cache: "no-store",
          signal: controller.signal,
        });
        const data = await r.json();
        if (!controller.signal.aborted) {
          if (r.ok) setResult(data);
          else setFailed(true);
        }
      } catch {
        if (!controller.signal.aborted) setFailed(true);
      }
    }
    void verify();
    return () => controller.abort();
  }, []);
  return (
    <div className={styles.page}>
      <main className={styles.main}>
        <header className={styles.navigation}>
          <Link className={styles.wordmark} href="/">
            SECRET RISO CLUB
          </Link>
          <span className={styles.sandbox}>
            Sandbox preview · no real orders
          </span>
        </header>
        <section className={styles.status}>
          <h1>
            {result?.verified
              ? "Thank you."
              : failed
                ? "We couldn’t confirm your payment."
                : result
                  ? "Your payment is still being confirmed."
                  : "Confirming your payment…"}
          </h1>
          <div role="status">
            {result?.verified ? (
              <>
                <p>Your payment was successful.</p>
                {result.summary?.map((item, index) => (
                  <div className={styles.confirmedPackage} key={index}>
                    <p>{item.name}</p>
                  </div>
                ))}
                <div className={styles.total}>
                  <span>
                    Amount paid <small>USD</small>
                  </span>
                  <strong>{formatPrice(result.amount)}</strong>
                </div>
              </>
            ) : (
              <p>
                {failed
                  ? "Please contact the studio if you need help."
                  : "Please wait a moment. You can refresh this page to check again."}
              </p>
            )}
          </div>
          <Link className={styles.shopButton} href="/printing-service">
            Return to shop →
          </Link>
        </section>
      </main>
    </div>
  );
}
