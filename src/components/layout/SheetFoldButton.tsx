import { ChevronDown, ChevronUp } from "lucide-react";
import { useSheetFoldable } from "../../hooks/useSheetFolded";
import { useSheetStore } from "../../stores/sheetStore";
import { usePhonePanel } from "../../hooks/usePhonePanel";

/**
 * The arrow in an information sheet's title row, on phones: up opens the sheet's details, down
 * folds them away to leave the view clear. While folded, the whole bar is its target (CSS).
 */
export function SheetFoldButton({ name }: { name: string }) {
  const foldable = useSheetFoldable();
  const folded = useSheetStore((state) => state.folded);
  usePhonePanel("sheet", foldable && !folded, () => useSheetStore.getState().setFolded(true));
  if (!foldable) return null;
  return (
    <button
      type="button"
      className="icon-button sheet-fold"
      aria-expanded={!folded}
      aria-label={folded ? `Show ${name} details` : `Hide ${name} details`}
      onClick={() => useSheetStore.getState().toggle()}
    >
      {folded ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
    </button>
  );
}
