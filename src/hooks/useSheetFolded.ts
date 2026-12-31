import { useSheetStore } from "../stores/sheetStore";
import { PHONE_PANEL_QUERY, useMediaQuery } from "./useMediaQuery";

/** Whether information sheets show only their title bar: phones only, and only while folded. */
export function useSheetFolded(): boolean {
  const phone = useMediaQuery(PHONE_PANEL_QUERY);
  const folded = useSheetStore((state) => state.folded);
  return phone && folded;
}

/** Whether the sheets' fold arrow is offered (phones). */
export function useSheetFoldable(): boolean {
  return useMediaQuery(PHONE_PANEL_QUERY);
}
