/**
 * Writes the site icons from the mark's geometry (src/brand/markGeometry.ts):
 * - public/favicon.svg: the scalable favicon, for browsers that take SVG icons;
 * - public/favicon.ico: 16, 32 and 48 px, for the others (Safari among them);
 * - public/apple-touch-icon.png: 180 px and opaque, for iPhone and iPad home screens, which
 *   round the corners themselves.
 * Run with `node scripts/prepare-icons.ts` (Node 22.18 or later) after changing the mark.
 * A test checks that public/favicon.svg matches the geometry.
 */
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { encodeIco, encodePng } from "../src/brand/iconFiles.ts";
import { faviconSvg, ICON_COLOURS, ICON_CORNER, iconTier } from "../src/brand/markGeometry.ts";
import { rasterizeMark } from "../src/brand/markRaster.ts";

const publicFile = (name: string) => fileURLToPath(new URL(`../public/${name}`, import.meta.url));

/** The rounded-square icon at `size`, or with `opaque` a full square with room for the system's mask. */
function icon(size: number, opaque = false): Uint8Array {
  const pixels = rasterizeMark({
    size,
    tier: iconTier(size),
    background: ICON_COLOURS.background,
    corner: opaque ? 0 : ICON_CORNER,
    scale: opaque ? 0.74 : undefined,
    ink: ICON_COLOURS.ink,
  });
  return encodePng(size, size, pixels);
}

writeFileSync(publicFile("favicon.svg"), faviconSvg());
writeFileSync(publicFile("favicon.ico"), encodeIco([
  { size: 16, png: icon(16) },
  { size: 32, png: icon(32) },
  { size: 48, png: icon(48) },
]));
writeFileSync(publicFile("apple-touch-icon.png"), icon(180, true));
console.log("Wrote public/favicon.svg, public/favicon.ico and public/apple-touch-icon.png.");
