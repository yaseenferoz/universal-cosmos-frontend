import { basename } from "node:path";
import type { Plugin } from "vite";
import { bootScreenHtml } from "../src/brand/bootMarkup.ts";
import { BRAND_MARK, markMarkup } from "../src/brand/markGeometry.ts";
import { sitePages } from "./site-seo.ts";

/** Placeholders in the HTML pages, filled from the mark's geometry (src/brand/markGeometry.ts): the brand's bold mark, and index.html's loading screen. */
export const MARK_MARKER = "<!-- lagrange-mark -->";
export const BOOT_MARKER = "<!-- boot-screen -->";

export function fillBrandMarkers(html: string): string {
  return html.replaceAll(MARK_MARKER, markMarkup(BRAND_MARK)).replace(BOOT_MARKER, bootScreenHtml());
}

/** Draws the mark into each page's brand and index.html's loading screen, in dev and at build. */
export function siteBrand(): Plugin {
  return {
    name: "universal-cosmos-brand",
    transformIndexHtml(html, context) {
      if (!sitePages.some((page) => basename(context.filename) === page)) return;
      return fillBrandMarkers(html);
    },
  };
}
