import type { Metadata } from "next";
import PrintingStatus from "./status";
export const metadata: Metadata = {
  title: "Order confirmation — Secret Riso Club",
  robots: { index: false, follow: false },
};
export default function PrintingSuccessPage() {
  return <PrintingStatus />;
}
