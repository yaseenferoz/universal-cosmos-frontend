import { useEffect } from "react";
import { attachAmbientMusic } from "./ambientMusicController";

/** Mounts the background music for the app's lifetime. */
export function useAmbientMusic(): void {
  useEffect(() => attachAmbientMusic(), []);
}
