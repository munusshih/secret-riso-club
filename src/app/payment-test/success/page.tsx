import type { Metadata } from "next";
import CheckoutStatus from "./status";
export const metadata: Metadata = { title: "Verify Sandbox checkout | SRC", robots: { index: false, follow: false } };
export default function SuccessPage() { return <CheckoutStatus />; }
