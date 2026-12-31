import { create } from "zustand";

/**
 * On phones one panel is open at a time: opening the information sheet, an Explore card, the
 * Sun's panel, the action ring or the surface controls folds whichever was open, so two never
 * stack over the view (hooks/usePhonePanel). Wider screens have room for several and skip it.
 */
interface PhonePanelState {
  /** The panel open on a phone, if any. */
  open: string | null;
}

export const usePhonePanelStore = create<PhonePanelState>(() => ({ open: null }));

/** How each open panel folds itself, by panel. */
const folds = new Map<string, () => void>();

/**
 * Records `id` as the open panel and folds every other one. Returns the release to call when
 * `id` folds or leaves the page; it does nothing once another panel has taken over.
 */
export function openPhonePanel(id: string, fold: () => void): () => void {
  for (const [other, foldOther] of [...folds]) {
    if (other === id) continue;
    folds.delete(other);
    foldOther();
  }
  folds.set(id, fold);
  usePhonePanelStore.setState({ open: id });
  return () => {
    if (folds.get(id) !== fold) return;
    folds.delete(id);
    usePhonePanelStore.setState({ open: null });
  };
}
