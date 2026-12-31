import { useSyncExternalStore } from "react";

/** Phones in either orientation: narrow portrait screens or short landscape ones. */
export const COMPACT_SCREEN_QUERY = "(max-width: 700px), (max-height: 550px)";

/** Where the panels become bottom sheets (the stylesheets' phone layout): narrow or short screens. */
export const PHONE_PANEL_QUERY = "(max-width: 720px), (max-height: 540px)";

/** Whether a CSS media query matches, kept in sync as the window resizes or rotates. */
export function useMediaQuery(query: string): boolean {
  return useSyncExternalStore(
    (onChange) => {
      const list = matchMedia(query);
      list.addEventListener("change", onChange);
      return () => list.removeEventListener("change", onChange);
    },
    () => matchMedia(query).matches,
    () => false,
  );
}
