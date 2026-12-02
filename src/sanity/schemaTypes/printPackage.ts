import { defineArrayMember, defineField, defineType } from "sanity";
import { DocumentTextIcon } from "@sanity/icons/DocumentText";
import {
  modelErrors,
  type PrintProduct,
} from "../../lib/printing-service/model";
import { PrintOptionInput, DollarInput, InkColorInput, PrintPricePreview } from "./print-package-option-input";
const stableId = defineField({
  name: "id",
  title: "Option reference",
  hidden: true,
  readOnly: true,
  type: "string",
  validation: (r) => r.required().regex(/^[a-z0-9-]{1,40}$/),
});
const label = defineField({
  name: "label",
  title: "Option name",
  type: "string",
  validation: (r) => r.required().max(80),
});
const optionAvailability = defineField({
  name: "available", title: "Available to order", type: "boolean", initialValue: true,
  description: "Turn off to temporarily remove this choice from the website.",
});
const extraPrice = defineField({
  name: "additionalCents", title: "Additional price ($)", type: "number", initialValue: 0,
  components: { input: DollarInput },
  description: "Added once per package when this choice is selected. Leave at $0 for no extra charge.",
  validation: r => r.integer().min(0).max(9900).error("Enter an additional price from $0 to $99, using at most two decimal places."),
});
const optionPreview = {
  select: { title: "label", available: "available", extra: "additionalCents" },
  prepare: (v: { title?: string; available?: boolean; extra?: number }) => ({
    title: v.title || "New option",
    subtitle: v.available === false ? "Unavailable" : v.extra ? `+$${(v.extra / 100).toFixed(2)} per package` : "Included",
  }),
};
const newOption = () => ({ id: crypto.randomUUID(), available: true, additionalCents: 0 });
export const printPackage = defineType({
  name: "printPackage",
  title: "Printing service",
  type: "document",
  icon: DocumentTextIcon,
  groups: [
    { name: "content", title: "Product", default: true },
    { name: "options", title: "Customization & prices" },
    { name: "details", title: "Customer instructions" },
  ],
  fields: [
    defineField({
      name: "title",
      title: "Service name",
      type: "string",
      group: "content",
      validation: (r) => r.required().max(120),
    }),
    defineField({
      name: "subtitle",
      title: "Short introduction",
      type: "text",
      rows: 2,
      group: "content",
      validation: (r) => r.required().max(200),
    }),
    defineField({
      name: "slug",
      title: "Page address",
      type: "slug",
      description: "Choose Generate to create an address from the service name. Keep it unchanged once shared.",
      options: { source: "title" },
      group: "content",
      validation: (r) => r.required(),
    }),
    defineField({
      name: "description",
      title: "Description",
      type: "text",
      rows: 5,
      group: "content",
      validation: (r) => r.required().max(1500),
    }),
    defineField({
      name: "gallery",
      title: "Photos",
      type: "array",
      group: "content",
      description: "Drag images to reorder. The first image is the cover.",
      of: [
        defineArrayMember({
          type: "image",
          options: { hotspot: true },
          fields: [
            defineField({
              name: "alt",
              title: "Image description",
              description: "Describe the image for visitors who cannot see it.",
              type: "string",
              validation: (r) => r.required(),
            }),
            defineField({ name: "caption", type: "string" }),
          ],
        }),
      ],
      validation: (r) => r.required().min(1),
    }),
    defineField({
      name: "available",
      title: "Available to order",
      type: "boolean",
      initialValue: true,
      group: "content",
      validation: (r) => r.required(),
    }),
    defineField({
      name: "demoPricing",
      title: "Test pricing",
      hidden: true,
      readOnly: true,
      type: "boolean",
      initialValue: true,
      group: "options",
      description: "Prices are demonstration prices, never retail prices.",
      validation: (r) =>
        r.custom(
          (v) =>
            v === true || "This integration only accepts Sandbox demo pricing.",
        ),
    }),
    defineField({
      name: "quantities",
      title: "Copy quantities",
      type: "array",
      group: "options",
      description: "Drag choices to change their display order.",
      of: [
        defineArrayMember({
          type: "object",
          name: "printQuantity",
          initialValue: newOption,
          fields: [
            stableId,
            label,
            optionAvailability,
            extraPrice,
            defineField({
              name: "value",
              title: "Number of copies",
              type: "number",
              validation: (r) => r.required().integer().min(1),
            }),
          ],
          preview: optionPreview,
        }),
      ],
      validation: (r) => r.required().min(1),
    }),
    defineField({
      name: "papers",
      title: "Paper sizes",
      type: "array",
      group: "options",
      description: "Drag choices to change their display order.",
      of: [
        defineArrayMember({
          type: "object",
          name: "printPaper",
          initialValue: newOption,
          fields: [stableId, label, optionAvailability, extraPrice],
          preview: optionPreview,
        }),
      ],
      validation: (r) => r.required().min(1),
    }),
    defineField({
      name: "inks",
      title: "Ink colors",
      type: "array",
      group: "options",
      description: "Drag choices to change their display order.",
      of: [
        defineArrayMember({
          type: "object",
          name: "printInk",
          initialValue: () => ({ ...newOption(), hex: "#000000" }),
          fields: [
            stableId,
            label,
            optionAvailability,
            extraPrice,
            defineField({
              name: "hex",
              title: "Ink color",
              components: { input: InkColorInput },
              type: "string",
              validation: (r) => r.required().regex(/^#[0-9a-f]{6}$/i),
            }),
          ],
          preview: optionPreview,
        }),
      ],
      validation: (r) => r.required().min(1),
    }),
    defineField({
      name: "requiredInks",
      title: "Number of ink colors per order",
      type: "number",
      initialValue: 2,
      group: "options",
      validation: (r) => r.required().integer().min(1).max(6),
    }),
    defineField({
      name: "prices",
      title: "Package prices",
      type: "array",
      group: "options",
      description: "Add a price for each available copy quantity and paper size. Option extras are added to this price.",
      of: [
        defineArrayMember({
          type: "object",
          name: "printPrice",
          components: { preview: PrintPricePreview },
          fields: [
            defineField({
              name: "quantityId",
              title: "Quantity",
              type: "string",
              components: { input: PrintOptionInput },
              validation: (r) => r.required(),
            }),
            defineField({
              name: "paperId",
              title: "Paper size",
              type: "string",
              components: { input: PrintOptionInput },
              validation: (r) => r.required(),
            }),
            defineField({
              name: "cents",
              title: "Package price ($)",
              components: { input: DollarInput },
              type: "number",
              description:
                "Price for this copy quantity and paper size, before any option extras. Enter dollars, for example 65.00.",
              validation: (r) => r.required().integer().min(100).max(10000).error("Enter a package price from $1 to $100, using at most two decimal places."),
            }),
            defineField({
              name: "catalogVariationId",
              title: "Catalog reference",
              hidden: true,
              readOnly: true,
              type: "string",
              validation: (r) => r.max(192),
            }),
            defineField({
              name: "fixedLink",
              title: "Saved payment link",
              hidden: true,
              readOnly: true,
              type: "object",
              description:
                "Use the printing:link command to create/revalidate a link for this exact preset. A changed package invalidates the stored fingerprint and disables direct checkout.",
              fields: [
                defineField({
                  name: "id",
                  title: "Square payment link ID",
                  type: "string",
                  validation: (r) => r.required(),
                }),
                defineField({
                  name: "url",
                  type: "url",
                  validation: (r) => r.required().uri({ scheme: ["https"] }),
                }),
                defineField({
                  name: "inkIds",
                  title: "Fixed ink IDs (in order)",
                  type: "array",
                  of: [defineArrayMember({ type: "string" })],
                  validation: (r) => r.required().min(1),
                }),
                defineField({
                  name: "fingerprint",
                  title: "Verified configuration fingerprint",
                  type: "string",
                  description:
                    "Generated by printing:link. Regenerate after changing package specifications or price.",
                  validation: (r) => r.required().regex(/^[a-f0-9]{64}$/),
                }),
              ],
            }),
          ],
          preview: {
            select: { cents: "cents", quantityId: "quantityId", paperId: "paperId" },
            prepare: (v) => ({
              title: "Package price",
              quantityId: v.quantityId,
              paperId: v.paperId,
              subtitle: `$${(Number(v.cents) / 100).toFixed(2)}`,
            }),
          },
        }),
      ],
      validation: (r) => r.required().min(1),
    }),
    defineField({
      name: "checkoutName",
      title: "Checkout name",
      hidden: true,
      readOnly: true,
      type: "string",
      group: "details",
      validation: (r) => r.max(120),
    }),
    ...(["artwork", "turnaround", "shipping"] as const).map((name) =>
      defineField({
        name,
        title: { artwork: "Artwork requirements", turnaround: "Production time", shipping: "Shipping and collection" }[name],
        type: "text",
        rows: 3,
        group: "details",
        validation: (r) => r.required().max(1500),
      }),
    ),
  ],
  validation: (r) => [
    r.custom((doc) => {
      const errors = modelErrors(
        (doc || {}) as unknown as Partial<PrintProduct>,
      );
      return errors.length ? errors.join(" ") : true;
    }),
  ],
  preview: {
    select: { title: "title", media: "gallery.0", available: "available" },
    prepare: (v) => ({
      title: v.title,
      media: v.media,
      subtitle: v.available ? "Available to order" : "Unavailable",
    }),
  },
});
