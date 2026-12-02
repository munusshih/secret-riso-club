"use client";
import { useEffect, useState } from "react";
import styles from "./payment-test.module.css";
export type LogEntry = { time: string; method: string; response: Record<string, unknown> };
const KEY = "src-square-sandbox-log-v1";
// These fields are the entire public log schema. Never record source tokens or buyer input.
const FIELDS = ["status", "error", "codes", "transactionId", "orderId", "orderStatus", "linkId", "amount", "currency", "verified", "payments"];
export function recordTransaction(method: string, data: Record<string, unknown>) {
  const response = Object.fromEntries(FIELDS.filter(key => key in data).map(key => [key, data[key]]));
  const entry = { time: new Date().toISOString(), method, response };
  try {
    const previous = JSON.parse(sessionStorage.getItem(KEY) || "[]");
    sessionStorage.setItem(KEY, JSON.stringify([entry, ...(Array.isArray(previous) ? previous : [])].slice(0, 30)));
    window.dispatchEvent(new Event("square-test-log"));
  } catch { /* Storage may be disabled; payment results still appear beside the form. */ }
}
export default function TransactionLog() {
  const [entries, setEntries] = useState<LogEntry[]>([]);
  useEffect(() => {
    const read = () => { try { const data = JSON.parse(sessionStorage.getItem(KEY) || "[]"); setEntries(Array.isArray(data) ? data : []); } catch { setEntries([]); } };
    read(); window.addEventListener("square-test-log", read);
    return () => window.removeEventListener("square-test-log", read);
  }, []);
  return <section className={styles.log} aria-labelledby="transaction-log"><div className={styles.logHeading}><h2 id="transaction-log">Transaction log</h2><button type="button" onClick={() => { try { sessionStorage.removeItem(KEY); } catch {} setEntries([]); }}>Clear log</button></div><p>Filtered API responses for this browser tab. Card data and payment tokens are never logged.</p>{entries.length === 0 ? <p>No test transactions yet.</p> : <ol>{entries.map((entry, index) => <li key={`${entry.time}-${index}`}><strong>{entry.method}</strong> <time dateTime={entry.time}>{entry.time}</time><pre>{JSON.stringify(entry.response, null, 2)}</pre></li>)}</ol>}</section>;
}
