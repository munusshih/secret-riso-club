export type PrintOption = {
  _key: string;
  id: string;
  label: string;
  value?: number;
  hex?: string;
  available?: boolean | null;
  additionalCents?: number | null;
};
export type FixedLink = {
  id: string;
  url: string;
  inkIds: string[];
  fingerprint: string;
};
export type PrintPrice = {
  _key: string;
  quantityId: string;
  paperId: string;
  cents: number;
  catalogVariationId?: string;
  fixedLink?: FixedLink;
};
export type PrintProduct = {
  _id: string;
  _rev: string;
  title: string;
  subtitle: string;
  description: string;
  slug: { current: string };
  gallery: {
    _key: string;
    alt: string;
    caption?: string;
    asset: { _ref: string };
    url?: string;
    width?: number;
    height?: number;
  }[];
  quantities: PrintOption[];
  papers: PrintOption[];
  inks: PrintOption[];
  requiredInks: number;
  prices: PrintPrice[];
  artwork: string;
  turnaround: string;
  shipping: string;
  available: boolean;
  checkoutName?: string;
  demoPricing: boolean;
};
export type PrintSelection = {
  quantityId: string;
  paperId: string;
  inkIds: string[];
};
export type PrintSnapshot = {
  productId: string;
  revision: string;
  title: string;
  checkoutName: string;
  description: string;
  quantityId: string;
  quantityLabel: string;
  copies: number;
  paperId: string;
  paperLabel: string;
  inkIds: string[];
  inkNames: string[];
  cents: number;
  shipping: string;
  artwork: string;
  turnaround: string;
  catalogVariationId?: string;
};
export function modelErrors(doc: Partial<PrintProduct>): string[] {
  const errors: string[] = [];
  for (const key of [
    "title",
    "subtitle",
    "description",
    "artwork",
    "turnaround",
    "shipping",
  ] as const)
    if (!doc[key]?.trim()) errors.push(`Add ${key}.`);
  if (!doc.slug?.current) errors.push("Choose a page address.");
  for (const field of ["quantities", "papers", "inks"] as const) {
    const options = doc[field] || [];
    if (!options.length) errors.push(`Add ${field}.`);
    const ids = new Set<string>();
    for (const o of options) {
      if (!o.id || !/^[a-z0-9-]{1,40}$/.test(o.id) || ids.has(o.id))
        errors.push(
          `${field}: an option reference is missing or duplicated. Recreate that choice and update its package prices.`,
        );
      ids.add(o.id);
      if (o.additionalCents != null && (!Number.isSafeInteger(o.additionalCents) || o.additionalCents < 0 || o.additionalCents > 9900))
        errors.push("Additional prices must be between $0 and $99, with at most two decimal places.");
      if (!o.label?.trim() || o.label.length > 80)
        errors.push(`${field}: labels need 1–80 characters.`);
      if (
        field === "quantities" &&
        (!Number.isSafeInteger(o.value) || Number(o.value) <= 0)
      )
        errors.push("Copy quantities must be positive integers.");
      if (field === "inks" && !/^#[0-9a-f]{6}$/i.test(o.hex || ""))
        errors.push("Choose a color for each ink.");
    }
  }
  if (
    !Number.isSafeInteger(doc.requiredInks) ||
    Number(doc.requiredInks) < 1 ||
    Number(doc.requiredInks) > Math.min(6, doc.inks?.length || 0)
  )
    errors.push("Required ink count must be 1–6 and fit the available inks.");
  if (
    !doc.gallery?.length ||
    doc.gallery.some((i) => !i.alt?.trim() || !i.asset?._ref)
  )
    errors.push("Add at least one image with an asset and alt text.");
  const combinations = new Set<string>();
  for (const p of doc.prices || []) {
    const key = `${p.quantityId}/${p.paperId}`;
    if (combinations.has(key))
      errors.push("Remove duplicate quantity/paper pricing combinations.");
    combinations.add(key);
    if (
      !doc.quantities?.some((o) => o.id === p.quantityId) ||
      !doc.papers?.some((o) => o.id === p.paperId)
    )
      errors.push("Choose an existing copy quantity and paper size for every price.");
    if (!Number.isSafeInteger(p.cents) || p.cents < 100 || p.cents > 10000)
      errors.push(
        "Package prices must be between $1 and $100, with at most two decimal places.",
      );
    // Old presets may reference retired choices or a different ink count. Keep
    // them intact: publicProduct/preparePrinting disable any mismatching preset.
    if (p.fixedLink) {
      const f = p.fixedLink;
      if (
        !f.id?.trim() ||
        !/^https:\/\/sandbox\.square\.link\/u\/[A-Za-z0-9_-]+$/.test(
          f.url || "",
        ) ||
        !/^[a-f0-9]{64}$/.test(f.fingerprint || "")
      )
        errors.push(
          "A saved checkout preset needs maintenance. Contact site support.",
        );
      if (
        !Array.isArray(f.inkIds) ||
        f.inkIds.length < 1 ||
        new Set(f.inkIds).size !== f.inkIds.length
      )
        errors.push(
          "A saved checkout preset needs maintenance. Contact site support.",
        );
    }
  }
  for (const q of (doc.quantities || []).filter(o => o.available !== false))
    for (const p of (doc.papers || []).filter(o => o.available !== false))
      if (!combinations.has(`${q.id}/${p.id}`))
        errors.push("Price every available quantity/paper combination.");
  if (doc.available !== false) {
    const activeInks = (doc.inks || []).filter(o => o.available !== false);
    if (activeInks.length < Number(doc.requiredInks)) errors.push("Make enough ink colors available for the number of colors per order.");
    const inkExtra = activeInks.map(o => o.additionalCents || 0).sort((a, b) => b - a).slice(0, Number(doc.requiredInks)).reduce((a, b) => a + b, 0);
    for (const row of doc.prices || []) {
      const q = doc.quantities?.find(o => o.id === row.quantityId && o.available !== false);
      const p = doc.papers?.find(o => o.id === row.paperId && o.available !== false);
      if (q && p && row.cents + (q.additionalCents || 0) + (p.additionalCents || 0) + inkExtra > 10000)
        errors.push("Package price plus option extras must stay within the current $100 order limit.");
    }
  }
  return [...new Set(errors)];
}
export function selectSnapshot(
  product: PrintProduct,
  value: unknown,
): PrintSnapshot {
  const s = value as PrintSelection | undefined;
  const q = product.quantities.find((o) => o.id === s?.quantityId);
  const paper = product.papers.find((o) => o.id === s?.paperId);
  if (
    !q || q.available === false ||
    !paper || paper.available === false ||
    !Array.isArray(s?.inkIds) ||
    s.inkIds.length !== product.requiredInks ||
    new Set(s.inkIds).size !== s.inkIds.length ||
    s.inkIds.some((id) => !product.inks.some((o) => o.id === id && o.available !== false))
  )
    throw new Error(
      "Choose the available quantity, paper, and required distinct inks.",
    );
  const price = product.prices.find(
    (p) => p.quantityId === q.id && p.paperId === paper.id,
  );
  if (
    !price ||
    !Number.isSafeInteger(price.cents) ||
    price.cents < 100 ||
    price.cents > 10000
  )
    throw new Error("This package is not currently available.");
  const extras = [q, paper, ...s.inkIds.map(id => product.inks.find(o => o.id === id)!)];
  if (extras.some(o => o.additionalCents != null && (!Number.isSafeInteger(o.additionalCents) || o.additionalCents < 0 || o.additionalCents > 9900)))
    throw new Error("This package price needs review.");
  const total = price.cents + extras.reduce((sum, o) => sum + (o.additionalCents || 0), 0);
  if (total > 10000) throw new Error("The selected package exceeds the current $100 order limit.");
  return {
    productId: product._id,
    revision: product._rev,
    title: product.title,
    checkoutName: product.checkoutName || product.title,
    description: product.description,
    quantityId: q.id,
    quantityLabel: q.label,
    copies: q.value!,
    paperId: paper.id,
    paperLabel: paper.label,
    inkIds: [...s.inkIds],
    inkNames: s.inkIds.map(
      (id) => product.inks.find((o) => o.id === id)!.label,
    ),
    cents: total,
    shipping: product.shipping,
    artwork: product.artwork,
    turnaround: product.turnaround,
    ...(price.catalogVariationId
      ? { catalogVariationId: price.catalogVariationId }
      : {}),
  };
}
export async function snapshotFingerprint(snapshot: PrintSnapshot) {
  // Revision is deliberately excluded: unrelated gallery edits need not invalidate a fixed link.
  const { revision: _revision, ...fields } = snapshot;
  void _revision;
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(JSON.stringify(fields)),
  );
  return Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
}
export function formatPrice(cents: number) {
  return `$${(cents / 100).toFixed(2)}`;
}
