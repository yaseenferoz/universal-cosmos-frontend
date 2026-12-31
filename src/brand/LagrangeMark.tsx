import { BRAND_MARK, markMarkup } from "./markGeometry.ts";

/** Built once: the markup is a constant of the mark's geometry, not user content. */
const MARKUP = markMarkup();
const BRAND_MARKUP = markMarkup(BRAND_MARK);

/**
 * The Universal Cosmos mark (a body on its orbit and its five Lagrange points), in the CSS
 * `color`. `brand` draws the bolder version made for the top bar's size.
 */
export function LagrangeMark({ className, size, brand = false }: { className?: string; size?: number; brand?: boolean }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      width={size}
      height={size}
      aria-hidden="true"
      focusable="false"
      dangerouslySetInnerHTML={{ __html: brand ? BRAND_MARKUP : MARKUP }}
    />
  );
}
