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
}

export const QUALITY: Record<QualityName, Quality> = {
  low: { name: 'low', pixelRatio: 1, shadows: false, shadowSize: 512, bloom: false, waterDetail: 40, mangroveCount: 36, particles: 80, hdri: false },
  medium: { name: 'medium', pixelRatio: 1.25, shadows: true, shadowSize: 1024, bloom: true, waterDetail: 64, mangroveCount: 48, particles: 160, hdri: true },
  high: { name: 'high', pixelRatio: 1.35, shadows: true, shadowSize: 1024, bloom: true, waterDetail: 96, mangroveCount: 64, particles: 240, hdri: true },
  cinematic: { name: 'cinematic', pixelRatio: 1.6, shadows: true, shadowSize: 2048, bloom: true, waterDetail: 120, mangroveCount: 80, particles: 360, hdri: true },
};

export function defaultQuality(width: number, coarse: boolean): QualityName {
  if (coarse || width < 700) return 'low';
  if (width < 1100) return 'medium';
  return 'high';
}

export function parseQuality(value: string | null | undefined): QualityName | null {
  return value === 'low' || value === 'medium' || value === 'high' || value === 'cinematic' ? value : null;
}
