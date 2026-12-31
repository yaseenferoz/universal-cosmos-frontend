import type { DescentSample, DescentTrajectory } from "./simulate";

/**
 * Real descents last from a few minutes (Mars) to hours (Titan); they are shown in about twenty
 * seconds. Each stage gets its own share of display time (never more than it really lasts) and
 * runs at a constant time compression within it, so the HUD can say how much faster than real
 * time it is. The last stage slows smoothly so the touchdown itself is shown in real time.
 */
export class DescentPlayback {
  readonly displayDurationS: number;
  private readonly starts: number[] = [];
  private readonly lengths: number[] = [];
  /** Last stage's progress p(u) = a u + b u², with p′(1) giving real time at the end. */
  private readonly ease: { a: number; b: number };

  constructor(readonly trajectory: DescentTrajectory) {
    let total = 0;
    for (const stage of trajectory.stages) {
      const real = stage.endT - stage.startT;
      const length = Math.max(Math.min(stage.displaySeconds, real), Math.min(0.3, stage.displaySeconds));
      this.starts.push(total);
      this.lengths.push(length);
      total += length;
    }
    this.displayDurationS = total;
    const last = trajectory.stages.length - 1;
    const ratio = last >= 0 ? Math.min(1, this.lengths[last] / Math.max(trajectory.stages[last].endT - trajectory.stages[last].startT, 1e-6)) : 1;
    this.ease = { a: 2 - ratio, b: ratio - 1 };
  }

  /** Stage shown at a display time. */
  stageAt(displayS: number): number {
    for (let i = this.starts.length - 1; i >= 0; i--) if (displayS >= this.starts[i]) return i;
    return 0;
  }

  private progress(displayS: number): { i: number; u: number } {
    const i = this.stageAt(displayS);
    return { i, u: Math.min(1, Math.max(0, (displayS - this.starts[i]) / Math.max(this.lengths[i], 1e-6))) };
  }

  /** Mission time (s) shown at a display time (s). */
  realTimeAt(displayS: number): number {
    const stages = this.trajectory.stages;
    if (!stages.length) return 0;
    const { i, u } = this.progress(displayS), stage = stages[i];
    const p = i === stages.length - 1 ? this.ease.a * u + this.ease.b * u * u : u;
    return stage.startT + p * (stage.endT - stage.startT);
  }

  /** Mission seconds per displayed second at a display time. */
  timeScaleAt(displayS: number): number {
    const stages = this.trajectory.stages;
    if (!stages.length) return 1;
    const { i, u } = this.progress(displayS), stage = stages[i];
    const span = (stage.endT - stage.startT) / Math.max(this.lengths[i], 1e-6);
    return i === stages.length - 1 ? span * (this.ease.a + 2 * this.ease.b * u) : span;
  }

  /** The trajectory at a mission time (linear between samples). */
  sampleAt(realS: number): DescentSample {
    const samples = this.trajectory.samples;
    if (realS <= samples[0].t) return samples[0];
    if (realS >= samples[samples.length - 1].t) return samples[samples.length - 1];
    let lo = 0, hi = samples.length - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (samples[mid].t <= realS) lo = mid;
      else hi = mid;
    }
    const a = samples[lo], b = samples[hi], f = (realS - a.t) / Math.max(b.t - a.t, 1e-12);
    const mix = (p: number, q: number) => p + (q - p) * f;
    return {
      t: realS, altitudeM: mix(a.altitudeM, b.altitudeM), rangeM: mix(a.rangeM, b.rangeM), horizontalMs: mix(a.horizontalMs, b.horizontalMs),
      verticalMs: mix(a.verticalMs, b.verticalMs), accelMs2: mix(a.accelMs2, b.accelMs2), mach: mix(a.mach, b.mach), stage: f < 0.5 ? a.stage : b.stage,
    };
  }
}
