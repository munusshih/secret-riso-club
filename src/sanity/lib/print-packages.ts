import "server-only";
import { defineQuery } from "next-sanity";
import { client } from "./client";
import { matchesSquareSnapshot } from "../../lib/printing-service/order-data";
import {
  modelErrors,
  selectSnapshot,
  snapshotFingerprint,
  type PrintProduct,
} from "../../lib/printing-service/model";
export const PRINT_PACKAGE_QUERY =
  defineQuery(`*[_type == "printPackage" && ($id == "" || _id == $id) && ($slug == "" || slug.current == $slug)] | order(_createdAt asc)[0]{
 _id,_rev,title,subtitle,description,slug,available,demoPricing,checkoutName,requiredInks,artwork,turnaround,shipping,
 gallery[]{_key,alt,caption,asset,"url":asset->url,"width":asset->metadata.dimensions.width,"height":asset->metadata.dimensions.height},
 quantities[]{_key,id,label,value,available,additionalCents},papers[]{_key,id,label,available,additionalCents},inks[]{_key,id,label,hex,available,additionalCents},
 prices[]{_key,quantityId,paperId,cents,catalogVariationId,fixedLink{id,url,inkIds,fingerprint}}
}`);
export async function getPrintProduct({
  id = "",
  slug = "",
}: { id?: string; slug?: string } = {}) {
  const doc = await client.fetch<PrintProduct | null>(
    PRINT_PACKAGE_QUERY,
    { id, slug },
    { cache: "no-store" },
  );
  if (!doc) return null;
  const errors = modelErrors(doc);
  if (errors.length || doc.demoPricing !== true) {
    console.error("print_package_invalid", { productId: doc._id, errors });
    throw new Error("Published print package configuration is invalid.");
  }
  return doc;
}
export async function publicProduct(
  product: PrintProduct,
  verifyFixedLinks = false,
) {
  // An old fingerprint disables the link, while all other published changes remain visible.
  const prices = await Promise.all(
    product.prices.map(async (row) => {
      if (!row.fixedLink) return row;
      try {
        const snap = selectSnapshot(product, {
          quantityId: row.quantityId,
          paperId: row.paperId,
          inkIds: row.fixedLink.inkIds,
        });
        if ((await snapshotFingerprint(snap)) === row.fixedLink.fingerprint) {
          if (verifyFixedLinks) {
            const { square, config } = await import("../../lib/square/server");
            const { payment_link: link } = await square<{
              payment_link: { url: string; order_id: string };
            }>(
              `/online-checkout/payment-links/${encodeURIComponent(row.fixedLink.id)}`,
            );
            const { order } = await square<{
              order: import("../../lib/square/server").Order;
            }>(`/orders/${encodeURIComponent(link.order_id)}`);
            if (
              link.url !== row.fixedLink.url ||
              order.location_id !== config().locationId ||
              order.total_money.amount !== snap.cents ||
              order.total_money.currency !== "USD" ||
              order.metadata?.config_fingerprint !==
                row.fixedLink.fingerprint ||
              order.tenders?.some((t) => t.payment_id || t.id) ||
              !matchesSquareSnapshot(order, snap)
            )
              throw Error("Fixed link unavailable");
          }
          return row;
        }
      } catch {}
      return { ...row, fixedLink: undefined };
    }),
  );
  return { ...product, prices };
}
