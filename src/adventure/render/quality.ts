export type QualityName = 'low' | 'medium' | 'high' | 'cinematic';
export interface Quality {
  name: QualityName;
  pixelRatio: number;
  shadows: boolean;
  shadowSize: number;
  bloom: boolean;
  waterDetail: number;
  mangroveCount: number;
  particles: number;
  hdri: boolean;
  shadowRadius: number;
  shadowExtent: number;
  contactShadows: boolean;
  /** Planar water reflection render-target size; 0 = analytic sky/bank reflection (phone-low). */
  reflectionSize: number;
  /** Render the reflection every N frames. */
  reflectionInterval: number;
}

export const QUALITY: Record<QualityName, Quality> = {
  low: { name: 'low', pixelRatio: 1, shadows: false, shadowSize: 512, bloom: false, waterDetail: 40, mangroveCount: 36, particles: 80, hdri: false, shadowRadius: 2, shadowExtent: 18, contactShadows: true, reflectionSize: 0, reflectionInterval: 0 },
  medium: { name: 'medium', pixelRatio: 1.25, shadows: true, shadowSize: 1024, bloom: true, waterDetail: 64, mangroveCount: 48, particles: 160, hdri: true, shadowRadius: 3, shadowExtent: 22, contactShadows: true, reflectionSize: 320, reflectionInterval: 2 },
  high: { name: 'high', pixelRatio: 1.35, shadows: true, shadowSize: 2048, bloom: true, waterDetail: 96, mangroveCount: 64, particles: 240, hdri: true, shadowRadius: 3, shadowExtent: 26, contactShadows: true, reflectionSize: 512, reflectionInterval: 1 },
  cinematic: { name: 'cinematic', pixelRatio: 1.6, shadows: true, shadowSize: 2048, bloom: true, waterDetail: 120, mangroveCount: 80, particles: 360, hdri: true, shadowRadius: 4, shadowExtent: 30, contactShadows: true, reflectionSize: 768, reflectionInterval: 1 },
};

export function defaultQuality(width: number, coarse: boolean): QualityName {
  if (coarse || width < 700) return 'low';
  if (width < 1100) return 'medium';
  return 'high';
}

export function parseQuality(value: string | null | undefined): QualityName | null {
  return value === 'low' || value === 'medium' || value === 'high' || value === 'cinematic' ? value : null;
}

export function parsePerfFlag(value: string | null | undefined): boolean {
  return value === '1' || value === 'true';
}

/**
 * Adaptive render scale, as a fraction of the quality preset's pixel-ratio
 * cap. Steps down only after sustained slow frames and steps back up only
 * after several fast windows, so it cannot oscillate frame to frame.
 * Warmup keeps asset streaming hitches from triggering a drop.
 */
export class AdaptivePixelRatio {
  static readonly STEPS = [1, 0.85, 0.7, 0.55] as const;
  private step = 0;
  private warmupMs = 8000;
  private windowMs = 0;
  private windowFrames = 0;
  private goodWindows = 0;

  get scale(): number { return AdaptivePixelRatio.STEPS[this.step]!; }

  reset(): void {
    this.step = 0; this.warmupMs = 8000;
    this.windowMs = 0; this.windowFrames = 0; this.goodWindows = 0;
  }

  /** Feed one real frame interval. Returns the new scale if it changed. */
  sample(frameMs: number): number | null {
    if (!Number.isFinite(frameMs) || frameMs <= 0 || frameMs > 1000) return null;
    if (this.warmupMs > 0) { this.warmupMs -= frameMs; return null; }
    this.windowMs += frameMs; this.windowFrames++;
    if (this.windowMs < 2000) return null;
    const avg = this.windowMs / Math.max(1, this.windowFrames);
    this.windowMs = 0; this.windowFrames = 0;
    if (avg > 38 && this.step < AdaptivePixelRatio.STEPS.length - 1) {
      this.step++; this.goodWindows = 0; return this.scale;
    }
    if (avg < 17 && this.step > 0) {
      this.goodWindows++;
      if (this.goodWindows >= 3) { this.step--; this.goodWindows = 0; return this.scale; }
    } else this.goodWindows = 0;
    return null;
  }
}
