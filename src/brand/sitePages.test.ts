import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { BOOT_MARKER, fillBrandMarkers, MARK_MARKER } from "../../scripts/site-brand.ts";
import { sitePages } from "../../scripts/site-seo.ts";
import { BOOT_POINTS, bootContent, bootScreenHtml, turnOrigin } from "./bootMarkup";
import { BRAND_MARK, markCentre, markMarkup } from "./markGeometry";

const read = (file: string) => readFileSync(new URL(`../../${file}`, import.meta.url), "utf8");
const guides = sitePages.filter((page) => page !== "index.html");

describe("the site's pages", () => {
  it("all link the three icons", () => {
    for (const page of sitePages) {
      const html = read(page);
      expect(html, page).toContain('<link rel="icon" href="/favicon.ico" sizes="32x32" />');
      expect(html, page).toContain('<link rel="icon" type="image/svg+xml" href="/favicon.svg" />');
      expect(html, page).toContain('<link rel="apple-touch-icon" href="/apple-touch-icon.png" />');
    }
  });

  it("draw the mark in each guide's brand, and leave no placeholder behind", () => {
    for (const page of guides) {
      const html = read(page);
      expect(html, page).toContain(`<svg class="guide-brand-mark" viewBox="0 0 24 24" aria-hidden="true" focusable="false">${MARK_MARKER}</svg>`);
      const filled = fillBrandMarkers(html);
      expect(filled).toContain(markMarkup(BRAND_MARK));
      expect(filled).not.toContain("<!-- lagrange-mark");
    }
  });

  it("link the privacy policy, terms and credits from every guide's footer", () => {
    for (const page of guides) {
      const footer = read(page).split('<footer class="guide-footer">')[1] ?? "";
      for (const href of ["/about.html", "/privacy.html", "/terms.html", "/credits.html"]) {
        expect(footer, `${page} → ${href}`).toContain(`href="${href}"`);
      }
      // The footer marks the page you are on, when it is one of its own.
      const current = footer.match(/href="\/([^"]+)" aria-current="page"/)?.[1];
      expect(current, page).toBe(["about.html", "privacy.html", "terms.html", "credits.html"].includes(page) ? page : undefined);
    }
  });
});

describe("the loading screen", () => {
  it("is drawn at first paint from index.html", () => {
    const index = read("index.html");
    expect(index).toContain(BOOT_MARKER);
    const filled = fillBrandMarkers(index);
    expect(filled).toContain(bootScreenHtml());
    // Its styles are inline, for the first paint, and cover every animated part.
    for (const rule of [".boot {", ".boot.is-leaving", ".boot-spin {", ".boot-mark .lm-l5", "prefers-reduced-motion"]) {
      expect(index).toContain(rule);
    }
  });

  it("turns the frame about the large body", () => {
    const { x, y } = markCentre();
    expect(turnOrigin()).toBe(`${Number((x / 24 * 100).toFixed(3))}% ${Number((y / 24 * 100).toFixed(3))}%`);
    expect(bootContent()).toContain(`<div class="boot-spin" style="--lm-origin:${turnOrigin()}"`);
  });

  it("lights the five points in order, with their labels", () => {
    const content = bootContent();
    expect(BOOT_POINTS).toEqual(["L1", "L2", "L3", "L4", "L5"]);
    expect(content).toContain("<span>L1</span><span>L2</span><span>L3</span><span>L4</span><span>L5</span>");
    expect(content.indexOf("lm-l1")).toBeLessThan(content.indexOf("lm-l5"));
  });
});
