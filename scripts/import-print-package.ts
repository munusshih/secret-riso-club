import { projectId, dataset } from "../src/sanity/env";
import { getCliClient } from "sanity/cli";
import { readFile } from "node:fs/promises";
import seed from "../migration/printing-package-seed.json";
import {
  modelErrors,
  type PrintProduct,
} from "../src/lib/printing-service/model";
const client = getCliClient({
  projectId,
  dataset,
  apiVersion: "2026-02-01",
}).withConfig({ useCdn: false, perspective: "published" });
async function main() {
  const existing = await client.fetch(
    '*[_type=="printPackage" && slug.current=="poster-printing-pack"][0]._id',
  );
  if (existing) {
    console.log("Print package already exists; preserving editorial content.");
    return;
  }
  const gallery = [];
  for (const [index, [file, alt, caption]] of [
    [
      "poster-pack.jpg",
      "SRC Poster Printing Pack artwork in violet and orange",
      "Two colors. Endless possibilities.",
    ],
    [
      "color-separation.png",
      "Original artwork, a two-color risograph version, and separated ink layers",
      "From full color to two ink layers.",
    ],
    [
      "print-example.png",
      "SRC example showing separate risograph ink layers",
      "A closer look at color separation.",
    ],
  ].entries()) {
    const asset = await client.assets.upload(
      "image",
      await readFile(`public/printing-service/${file}`),
      { filename: file },
    );
    gallery.push({
      _type: "image",
      _key: `image-${index}`,
      alt,
      caption,
      asset: { _type: "reference", _ref: asset._id },
    });
  }
  const preferred = ["blue", "fluorescent-pink"];
  const inks = [...seed.inks].sort(
    (a, b) =>
      (preferred.indexOf(a.id) < 0 ? 99 : preferred.indexOf(a.id)) -
      (preferred.indexOf(b.id) < 0 ? 99 : preferred.indexOf(b.id)),
  );
  const doc = {
    _type: "printPackage",
    title: "Poster Printing Pack",
    subtitle: "Your artwork.\nTwo inks. One good stack.",
    slug: { _type: "slug", current: "poster-printing-pack" },
    description:
      "A two-color poster run for your artwork, event, or next big idea. The pack includes paper, optional file setup, and shipping within the continental US. Choose your print run, paper size, and inks; riso’s texture and unexpected overlaps make each print its own.",
    available: true,
    demoPricing: true,
    requiredInks: 2,
    gallery,
    quantities: [
      { _key: "copies20", id: "copies-20", label: "20 copies", value: 20 },
      { _key: "copies50", id: "copies-50", label: "50 copies", value: 50 },
    ],
    papers: [
      { _key: "letter", id: "letter", label: '8.5 × 11"' },
      { _key: "tabloid", id: "tabloid", label: '11 × 17"' },
    ],
    inks: inks.map((i) => ({
      _key: i.id,
      id: i.id,
      label: i.name,
      hex: i.hex,
    })),
    prices: [
      {
        _key: "20letter",
        quantityId: "copies-20",
        paperId: "letter",
        cents: 100,
      },
      {
        _key: "20tabloid",
        quantityId: "copies-20",
        paperId: "tabloid",
        cents: 200,
      },
      {
        _key: "50letter",
        quantityId: "copies-50",
        paperId: "letter",
        cents: 300,
      },
      {
        _key: "50tabloid",
        quantityId: "copies-50",
        paperId: "tabloid",
        cents: 400,
      },
    ],
    artwork:
      "Prepare one PDF per ink, named for its color, and a full-color reference. The original service receives artwork at printing@secretrisoclub.com. No artwork is collected for this Sandbox prototype.",
    turnaround:
      "Usual production time: 7–10 business days. Riso prints naturally differ from a digital preview.",
    shipping:
      "Paper, optional file setup, and continental US shipping included.",
    checkoutName: "Poster Printing Pack",
  };
  const errors = modelErrors(doc as unknown as PrintProduct);
  if (errors.length) throw new Error(errors.join(" "));
  const created = await client.create(doc);
  console.log(
    `Published ${created._id}: ${gallery.length} images, ${inks.length} inks, four Sandbox prices. No unrelated content changed.`,
  );
}
main().catch(() => {
  console.error(
    "Print package import failed. Check Sanity authentication and asset access.",
  );
  process.exitCode = 1;
});
