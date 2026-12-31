import { useLunarStore } from "../../stores/lunarStore";
import { useRenderingStore } from "../../stores/renderingStore";
import { NightPrompt } from "./NightPrompt";

/** The night prompt for landings in the Solar System: Skip to daylight moves the clock to the next local morning. */
export function SurfaceNightPrompt() {
  const telemetry = useLunarStore((state) => state.telemetry);
  const landingKey = telemetry.phase === "surface" ? `${telemetry.bodyId ?? ""}:${telemetry.siteId ?? ""}` : null;
  return (
    <NightPrompt
      landingKey={landingKey}
      altitudeDeg={telemetry.solarAltitudeDeg}
      starName="Sun"
      actionLabel="Skip to daylight"
      actionTitle="Advance the clock to the next local morning here (the Sun 20° up), then pause"
      onAction={() => useRenderingStore.getState().skipToDaylight()}
    />
  );
}
