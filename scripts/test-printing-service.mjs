import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";
import ts from "typescript";
const encode = (source) =>
  `data:text/javascript;base64,${Buffer.from(ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.ESNext } }).outputText).toString("base64")}`;
const modelUrl = encode(
  await readFile("src/lib/printing-service/model.ts", "utf8"),
);
const { modelErrors, selectSnapshot, snapshotFingerprint } = await import(
  modelUrl
);
const { squareOrderData, matchesSquareSnapshot } = await import(
  encode(await readFile("src/lib/printing-service/order-data.ts", "utf8"))
);
const p = {
  _id: "test-product",
  _rev: "revision-1",
  title: "Poster pack",
  subtitle: "Two inks",
  description: "Description",
  slug: { current: "poster" },
  available: true,
  demoPricing: true,
  gallery: [{ _key: "a", alt: "Artwork", asset: { _ref: "image-a" } }],
  quantities: [
    { _key: "q", id: "run20", label: "20 copies", value: 20 },
    { _key: "q2", id: "run50", label: "50 copies", value: 50 },
  ],
  papers: [
    { _key: "p", id: "letter", label: "Letter" },
    { _key: "p2", id: "tabloid", label: "Tabloid" },
  ],
  inks: [
    { _key: "i", id: "blue", label: "Blue", hex: "#123456" },
    { _key: "i2", id: "pink", label: "Pink", hex: "#ff00ff" },
  ],
  requiredInks: 2,
  prices: [
    { _key: "a", quantityId: "run20", paperId: "letter", cents: 100 },
    { _key: "b", quantityId: "run20", paperId: "tabloid", cents: 200 },
    { _key: "c", quantityId: "run50", paperId: "letter", cents: 300 },
    { _key: "d", quantityId: "run50", paperId: "tabloid", cents: 400 },
  ],
  artwork: "PDFs",
  turnaround: "7 days",
  shipping: "Included",
};
assert.deepEqual(modelErrors(p), []);
const selection = {
  quantityId: "run50",
  paperId: "tabloid",
  inkIds: ["blue", "pink"],
};
const snapshot = selectSnapshot(p, selection);
assert.equal(snapshot.cents, 400);
for (const [q, paper, cents] of [
  ["run20", "letter", 100],
  ["run20", "tabloid", 200],
  ["run50", "letter", 300],
  ["run50", "tabloid", 400],
])
  assert.equal(
    selectSnapshot(p, { ...selection, quantityId: q, paperId: paper }).cents,
    cents,
  );
for (const malformed of [
  { ...p, prices: [...p.prices, p.prices[0]] },
  { ...p, prices: p.prices.slice(1) },
  { ...p, prices: [{ ...p.prices[0], cents: 100.1 }, ...p.prices.slice(1)] },
  { ...p, requiredInks: 3 },
  { ...p, inks: [{ ...p.inks[0], hex: "blue" }, p.inks[1]] },
  { ...p, quantities: [{ ...p.quantities[0], value: 0 }, p.quantities[1]] },
  {
    ...p,
    prices: [
      {
        ...p.prices[0],
        fixedLink: {
          id: "x",
          url: "https://square.link/u/live",
          inkIds: ["blue", "pink"],
          fingerprint: "bad",
        },
      },
      ...p.prices.slice(1),
    ],
  },
])
  assert.ok(modelErrors(malformed).length);
for (const invalid of [
  { ...selection, inkIds: ["blue", "blue"] },
  { ...selection, quantityId: "obsolete" },
  { ...selection, inkIds: ["gold", "pink"] },
])
  assert.throws(() => selectSnapshot(p, invalid));
const hash = await snapshotFingerprint(snapshot);
assert.equal(
  await snapshotFingerprint({ ...snapshot, revision: "revision-2" }),
  hash,
);
assert.notEqual(await snapshotFingerprint({ ...snapshot, cents: 401 }), hash);
assert.notEqual(
  await snapshotFingerprint({ ...snapshot, inkNames: ["Renamed", "Pink"] }),
  hash,
);
const order = squareOrderData(
  snapshot,
  "sandbox-location",
  "request-uuid",
  hash,
);
assert.equal(order.line_items[0].quantity, "1");
assert.equal(order.line_items[0].base_price_money.amount, 400);
assert.equal(order.metadata.copies, "50");
assert.equal(order.metadata.paper_label, "Tabloid");
assert.match(order.line_items[0].name, /Blue \+ Pink/);
assert.match(order.line_items[0].note, /Copies: 50/);
const edited = structuredClone(p);
edited.title = "Changed product";
edited.prices[3].cents = 900;
assert.equal(snapshot.cents, 400);
assert.equal(order.line_items[0].base_price_money.amount, 400);
assert.match(order.line_items[0].name, /Poster pack/);
console.log(
  "Passed: CMS model completeness, duplicate combinations, cents, stable option IDs, ink counts, stale-link fingerprints, Square order snapshots and immutable original price/specifications.",
);

const checkedOrder = {
  ...order,
  id: "test-order",
  state: "OPEN",
  total_money: { amount: 400, currency: "USD" },
};
assert.equal(matchesSquareSnapshot(checkedOrder, snapshot), true);
const altered = structuredClone(checkedOrder);
altered.line_items[0].name = "Different ink preset";
assert.equal(matchesSquareSnapshot(altered, snapshot), false);
const alteredNote = structuredClone(checkedOrder);
alteredNote.line_items[0].note = "Changed printing specifications";
assert.equal(matchesSquareSnapshot(alteredNote, snapshot), false);
console.log(
  "Passed: Square line-item changes are rejected even if the amount and fingerprint remain unchanged.",
);

// New editorial controls must affect the server snapshot and Square amount together.
const customized = structuredClone(p);
customized.quantities[1].additionalCents = 25;
customized.papers[1].additionalCents = 50;
customized.inks[0].additionalCents = 75;
assert.deepEqual(modelErrors(customized), []);
const customizedSnapshot = selectSnapshot(customized, selection);
assert.equal(customizedSnapshot.cents, 550);
const customizedOrder = squareOrderData(customizedSnapshot, "sandbox-location", "custom-order");
assert.equal(customizedOrder.line_items[0].base_price_money.amount, 550);
assert.equal(customizedOrder.metadata.copies, "50");
assert.match(customizedOrder.line_items[0].name, /Blue \+ Pink/);
assert.notEqual(await snapshotFingerprint(customizedSnapshot), hash);
for (const field of ["quantities", "papers", "inks"]) {
  const paused = structuredClone(p);
  const id = field === "quantities" ? selection.quantityId : field === "papers" ? selection.paperId : selection.inkIds[0];
  paused[field].find(o => o.id === id).available = false;
  assert.throws(() => selectSnapshot(paused, selection));
}
const reordered = structuredClone(p);
reordered.quantities.reverse();
reordered.papers.reverse();
reordered.inks.reverse();
assert.deepEqual(selectSnapshot(reordered, selection), snapshot);
const renamed = structuredClone(p);
renamed.quantities[1].label = "Fifty posters";
assert.equal(selectSnapshot(renamed, selection).copies, 50);
assert.equal(selectSnapshot(renamed, selection).quantityLabel, "Fifty posters");
for (const extra of [-1, 1.5, 9901, NaN]) {
  const invalid = structuredClone(p);
  invalid.inks[0].additionalCents = extra;
  assert.ok(modelErrors(invalid).length);
  assert.throws(() => selectSnapshot(invalid, selection));
}
const overLimit = structuredClone(p);
overLimit.inks[0].additionalCents = 9900;
assert.ok(modelErrors(overLimit).length);
assert.throws(() => selectSnapshot(overLimit, selection));
assert.equal(selectSnapshot(p, selection).cents, 400);
console.log("Passed: legacy defaults, option availability, additive pricing, order totals, surcharge validation, safe renaming/reordering, and preset fingerprint invalidation.");

// Hidden saved presets must not block merchants changing the available inks/count.
const retiredPreset = structuredClone(p);
retiredPreset.requiredInks = 1;
retiredPreset.prices[0].fixedLink = {
  id: "saved-preset", url: "https://sandbox.square.link/u/preset",
  inkIds: ["retired-ink", "pink"], fingerprint: hash,
};
assert.deepEqual(modelErrors(retiredPreset), []);
assert.throws(() => selectSnapshot(retiredPreset, {
  quantityId: "run20", paperId: "letter", inkIds: retiredPreset.prices[0].fixedLink.inkIds,
}));
console.log("Passed: retired saved presets do not block publishing new choices and cannot be selected for checkout.");

// GROQ projections return null (rather than undefined) for absent legacy fields.
const projectedLegacy = structuredClone(p);
for (const field of ["quantities", "papers", "inks"]) {
  for (const option of projectedLegacy[field]) {
    option.available = null;
    option.additionalCents = null;
  }
}
assert.deepEqual(modelErrors(projectedLegacy), []);
assert.deepEqual(selectSnapshot(projectedLegacy, selection), snapshot);
console.log("Passed: Sanity null projections preserve existing product availability and pricing.");
