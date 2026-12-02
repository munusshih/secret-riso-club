"use client";

import { defineConfig, defineSingleton } from "sanity";
import { structureTool } from "sanity/structure";
import { dataset, projectId } from "./src/sanity/env";
import { schemaTypes } from "./src/sanity/schemaTypes";

export default defineConfig({
  name: "src-test",
  title: "Secret Riso Club",
  basePath: "/studio",
  projectId,
  dataset,
  plugins: [structureTool({
    title: "Website content",
    structure: S => S.list().title("Secret Riso Club").items([
      S.listItem().title("Website pages").child(
        S.list().title("Website pages").items([
          S.listItem().title("Homepage").singleton("homepage"),
        ]),
      ),
      S.documentTypeListItem("printPackage").title("Printing services"),
      S.documentTypeListItem("workshop").title("Workshops & calendar"),
    ]),
  })],
  schema: {
    types: schemaTypes,
    // Keep the legacy demo schema/data, but remove it from new-content menus.
    templates: templates => templates.filter(template => template.schemaType !== "sampleNote"),
  },
  document: {
    singletons: [defineSingleton({ documentId: "homepage", schemaType: "homepage" })],
  },
});
