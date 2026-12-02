import type { Metadata } from "next";
import PaymentLab from "./payment-lab";
import { config } from "@/lib/square/server";
export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Square Sandbox payment test | SRC", robots: { index: false, follow: false } };
export default function PaymentTestPage() {
  let applicationId = "", locationId = "", setupError = "";
  try { ({ applicationId, locationId } = config()); }
  catch { setupError = "Set the Square Sandbox variables in .env.local and restart Next.js to enable payments."; }
  return <PaymentLab applicationId={applicationId} locationId={locationId} setupError={setupError} />;
}
