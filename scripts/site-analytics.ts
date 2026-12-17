import { basename } from "node:path";
import type { Plugin } from "vite";
import { sitePages } from "./site-seo.ts";

/**
 * GoatCounter's versioned script. Versioned files never change, so it is pinned with
 * Subresource Integrity: the browser refuses it if the served file differs.
 */
const SCRIPT = "https://gc.zgo.at/count.v5.js";
const INTEGRITY = "sha384-atnOLvQb9t+jTSipvd75X2yginT4PjVbqDdlJAmxMm+wYElFmeR6EmLP5bYeoRVQ";

/** Placeholder in about.html for the visit-counting notice; removed when counting is off. */
const NOTICE_MARKER = "<!-- visit-counting -->";
const NOTICE = "<p>Visits are counted with <a href=\"https://www.goatcounter.com\">GoatCounter</a>, which sets no cookies and does not store IP addresses or other personal data. It records the page, the referring site, the browser, the screen size and the country.</p>";

/** The count endpoint for a GoatCounter site code ("universalcosmos" → universalcosmos.goatcounter.com). */
export function goatCounterEndpoint(code: string | undefined): string | undefined {
  const value = code?.trim().toLowerCase();
  if (!value) return;
  if (!/^[a-z0-9][a-z0-9-]{0,48}[a-z0-9]$/.test(value)) {
    throw new Error("GOATCOUNTER_CODE must be a GoatCounter site code, such as universalcosmos.");
  }
  return `https://${value}.goatcounter.com/count`;
}

/**
 * Page-view counting with GoatCounter in production builds when GOATCOUNTER_CODE is set.
 * Without it, no script is added and the site makes no analytics requests. GoatCounter's
 * script also skips localhost and private network addresses.
 */
export function siteAnalytics(code: string | undefined): Plugin {
  const endpoint = goatCounterEndpoint(code);
  return {
    name: "universal-cosmos-analytics",
    apply: "build",
    transformIndexHtml(html, context) {
      if (!sitePages.some((page) => basename(context.filename) === page)) return;
      const page = html.replace(NOTICE_MARKER, endpoint ? NOTICE : "");
      if (!endpoint) return page;
      return {
        html: page,
        tags: [{
          tag: "script",
          attrs: { "data-goatcounter": endpoint, async: true, src: SCRIPT, integrity: INTEGRITY, crossorigin: "anonymous" },
          injectTo: "body",
        }],
      };
    },
  };
}
