import type { Metadata } from "next";
import Link from "next/link";
import { config } from "@/lib/square/server";
import { getPrintProduct, publicProduct } from "@/sanity/lib/print-packages";
import PrintingService from "./printing-service";
import styles from "./printing-service.module.css";
export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Printing — Secret Riso Club",
  robots: { index: false, follow: false },
};
export default async function PrintingServicePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const query = await searchParams;
  let productData, squareConfig;
  const method =
    query.method === "direct"
      ? "direct"
      : query.method === "embedded"
        ? "embedded"
        : "checkout";
  try {
    const product = await getPrintProduct({
      slug: typeof query.product === "string" ? query.product : "",
    });
    if (!product) throw Error("Missing product");
    squareConfig = config();
    productData = await publicProduct(product, true);
  } catch {
    console.error("printing_page_unavailable", {
      code: "CMS_OR_PAYMENT_CONFIGURATION",
    });
  }
  if (!productData || !squareConfig)
    return (
      <main className={`${styles.page} ${styles.main}`}>
        <Link className={styles.wordmark} href="/">
          SECRET RISO CLUB
        </Link>
        <section className={styles.status}>
          <span className={styles.sandbox}>
            Sandbox preview · no real orders
          </span>
          <h1>Printing services</h1>
          <p>
            This print package isn’t available right now. Please check back
            soon.
          </p>
        </section>
      </main>
    );
  return (
    <PrintingService
      key={`${productData._rev}-${method}`}
      product={productData}
      method={method}
      applicationId={squareConfig.applicationId}
      locationId={squareConfig.locationId}
    />
  );
}
