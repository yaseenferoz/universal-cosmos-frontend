import { useEffect, useLayoutEffect, useRef } from "react";
import { openPhonePanel } from "../stores/phonePanelStore";
import { PHONE_PANEL_QUERY, useMediaQuery } from "./useMediaQuery";

/**
 * Takes part in the phones' one-panel-at-a-time rule (stores/phonePanelStore): while `open` on a
 * phone, this panel is the open one, and opening another calls `fold`.
 */
export function usePhonePanel(id: string, open: boolean, fold: () => void): void {
  const phone = useMediaQuery(PHONE_PANEL_QUERY);
  const latest = useRef(fold);
  useLayoutEffect(() => {
    latest.current = fold;
  });
  useEffect(() => {
    if (!phone || !open) return;
    return openPhonePanel(id, () => latest.current());
  }, [phone, open, id]);
}
