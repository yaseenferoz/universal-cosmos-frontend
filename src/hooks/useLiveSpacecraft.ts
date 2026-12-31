import { useEffect } from "react";
import { celestialService } from "../services/api";
import { registerLiveElements } from "../engine/coordinates/liveSatellites";
import { spacecraftProfiles } from "../data/spacecraft";

/** The backend caches elements for two hours; refreshing every three keeps long visits current. */
const REFRESH_MS = 3 * 3_600_000;

/**
 * Fetch the public orbital elements of tracked spacecraft (ISS, Hubble, Tiangong) and keep them
 * fresh, so the Solar System view can place them live. Offline mode returns no elements, and a
 * failed request simply leaves that spacecraft on its labelled illustrative orbit.
 */
export function useLiveSpacecraft(): void {
  useEffect(() => {
    let controller = new AbortController();
    const load = () => {
      for (const profile of Object.values(spacecraftProfiles)) {
        celestialService.getSpacecraftElements(profile.liveId, { signal: controller.signal })
          .then((elements) => { if (elements && !controller.signal.aborted) return registerLiveElements(profile.liveId, elements); })
          .catch(() => undefined);
      }
    };
    load();
    const timer = window.setInterval(() => { controller.abort(); controller = new AbortController(); load(); }, REFRESH_MS);
    return () => { controller.abort(); window.clearInterval(timer); };
  }, []);
}
