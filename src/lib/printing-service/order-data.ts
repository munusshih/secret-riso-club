import type { PrintSnapshot } from "./model";
import type { Order } from "../square/server";

export function matchesSquareSnapshot(order: Order, snapshot: PrintSnapshot) {
  const expected = squareOrderData(snapshot, order.location_id, "")
    .line_items[0];
  const actual = order.line_items?.[0];
  return (
    order.state !== "CANCELED" &&
    order.line_items?.length === 1 &&
    actual?.name === expected.name &&
    actual.quantity === "1" &&
    actual.note === expected.note &&
    actual.base_price_money?.amount === snapshot.cents &&
    actual.base_price_money?.currency === "USD" &&
    actual.catalog_object_id === snapshot.catalogVariationId &&
    Object.entries(expected.metadata).every(
      ([key, value]) => actual.metadata?.[key] === value,
    )
  );
}
export function squareOrderData(
  s: PrintSnapshot,
  locationId: string,
  key: string,
  fingerprint?: string,
  catalogVersion?: number,
) {
  const name = `${s.checkoutName} — ${s.quantityLabel} / ${s.paperLabel} / ${s.inkNames.join(" + ")}`;
  const note =
    `Copies: ${s.copies}; paper: ${s.paperLabel}; inks: ${s.inkNames.join(", ")}.\n${s.description}\n${s.shipping}\n${s.turnaround}\n${s.artwork}`.slice(
      0,
      2000,
    );
  return {
    location_id: locationId,
    reference_id: key,
    metadata: {
      product_id: s.productId,
      product_revision: s.revision,
      quantity_id: s.quantityId,
      paper_id: s.paperId,
      copies: String(s.copies),
      paper_label: s.paperLabel,
      ink_ids: s.inkIds.join(","),
      ink_names: s.inkNames.join(", ").slice(0, 255),
      ...(fingerprint ? { config_fingerprint: fingerprint } : {}),
    },
    pricing_options: { auto_apply_taxes: false, auto_apply_discounts: false },
    line_items: [
      {
        uid: "print-package",
        name: name.slice(0, 500),
        quantity: "1",
        variation_name: `${s.quantityLabel} / ${s.paperLabel}`.slice(0, 400),
        note,
        base_price_money: { amount: s.cents, currency: "USD" },
        ...(s.catalogVariationId
          ? {
              catalog_object_id: s.catalogVariationId,
              ...(catalogVersion ? { catalog_version: catalogVersion } : {}),
            }
          : {}),
        metadata: {
          product_id: s.productId,
          quantity_id: s.quantityId,
          paper_id: s.paperId,
          copies: String(s.copies),
          paper_label: s.paperLabel,
          ink_ids: s.inkIds.join(","),
          ink_names: s.inkNames.join(", ").slice(0, 255),
        },
      },
    ],
  };
}
