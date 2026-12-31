import { useEffect, useState } from "react";
import { loadedMeasuredSite, loadMeasuredSite } from "../../services/terrain/measuredSites";
import type { TerrainManifest } from "../../types/terrain";

/** A prepared site's manifest once its chunk has loaded (undefined until then or without an id). */
export function useMeasuredSite(id: string | undefined): TerrainManifest | undefined {
  const [manifest, setManifest] = useState<TerrainManifest | undefined>(() => loadedMeasuredSite(id));
  useEffect(() => {
    if (!id) return;
    let live = true;
    loadMeasuredSite(id).then(loaded => { if (live) setManifest(loaded); }).catch(() => undefined);
    return () => { live = false; };
  }, [id]);
  return id && manifest?.id === id ? manifest : loadedMeasuredSite(id);
}
