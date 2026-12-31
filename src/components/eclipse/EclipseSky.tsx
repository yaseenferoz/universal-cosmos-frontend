import { useEffect, useRef } from "react";
import { ECLIPSE_2027_ELEMENTS } from "../../data/eclipses/eclipse2027";
import { ECLIPSE_DELTA_T_SECONDS } from "../../engine/eclipse/eclipseShadow";
import { EclipseSkyRenderer, type EclipseSkyView } from "../../engine/eclipse/EclipseSkyRenderer";

/**
 * The observer's sky as a canvas. Drawing belongs to EclipseSkyRenderer, which animates with the
 * 3D engine's clock on its own frames; React only creates it and passes the place and view.
 */
export function EclipseSky({ latDeg, lonDeg, view, label }: { latDeg: number; lonDeg: number; view: EclipseSkyView; label: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const renderer = useRef<EclipseSkyRenderer | null>(null);
  useEffect(() => {
    const element = canvas.current;
    if (!element) return;
    const created = new EclipseSkyRenderer(element, ECLIPSE_2027_ELEMENTS, ECLIPSE_DELTA_T_SECONDS);
    renderer.current = created;
    return () => {
      created.dispose();
      renderer.current = null;
    };
  }, []);
  useEffect(() => renderer.current?.setObserver(latDeg, lonDeg), [latDeg, lonDeg]);
  useEffect(() => renderer.current?.setView(view), [view]);
  return <canvas ref={canvas} className="eclipse-sky" role="img" aria-label={label} />;
}
