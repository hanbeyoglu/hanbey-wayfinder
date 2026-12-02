/** Bina overview (Tüm Katlar) görünüm seçenekleri — MapDocument’e yazılmaz. */

export type FloorDisplayMode = 'single' | 'building-overview';

export type FloorOverviewPresetId = 'architectural-stack' | 'compact' | 'solid-building';

export interface FloorOverviewOptions {
  enabled: boolean;
  preset: FloorOverviewPresetId;
  /** Ardışık katlar arası minimum dikey boşluk (metre). */
  separationMeters: number;
  /** Elevation çarpanı — okunabilirlik için. */
  verticalExaggeration: number;
  floorScale: number;
  /** Hover’da kamera yönüne offset (metre). */
  hoveredFloorOffset: number;
  hoveredFloorScale: number;
  nonHoveredOpacity: number;
  hoveredOpacity: number;
  selectedOpacity: number;
  cameraAzimuthDeg: number;
  cameraElevationDeg: number;
  /** Stack fit padding (1/fill). */
  fitPadding: number;
  showFloorBadges: boolean;
  showStoreCounts: boolean;
  interactive: boolean;
  /** Overview OrbitControls polar min (radyan). */
  minPolarAngle: number;
  maxPolarAngle: number;
  minDistanceFactor: number;
  maxDistanceFactor: number;
  /** Hover yumuşatma (ms). */
  hoverTweenMs: number;
}

export type PartialFloorOverviewOptions = {
  [K in keyof FloorOverviewOptions]?: FloorOverviewOptions[K];
};

export interface FloorOverviewState {
  mode: FloorDisplayMode;
  /** Fiziksel “buradasınız” katı — activeFloor ile karıştırılmaz. */
  locationFloorId: string | null;
  /** Tek-kat görünümünde şu an görüntülenen kat. Overview görseline etki etmez. */
  activeFloorId: string | null;
  hoveredFloorId: string | null;
  /** Overview’dan açılmak üzere seçilen kat. */
  selectedFloorId: string | null;
  destinationFloorId: string | null;
  /**
   * @deprecated Primary highlight artık locationFloorId.
   * Geriye uyum: locationFloorId ?? selectedFloorId
   */
  focusedFloorId: string | null;
}

export type OverviewHitTarget = {
  kind: 'floor';
  floorId: string;
};

export const DEFAULT_FLOOR_OVERVIEW: FloorOverviewOptions = {
  enabled: true,
  preset: 'architectural-stack',
  separationMeters: 7.5,
  verticalExaggeration: 1.35,
  floorScale: 1,
  hoveredFloorOffset: 1.2,
  hoveredFloorScale: 1.015,
  nonHoveredOpacity: 0.5,
  hoveredOpacity: 0.92,
  selectedOpacity: 1,
  cameraAzimuthDeg: 38,
  cameraElevationDeg: 25,
  fitPadding: 1.12,
  showFloorBadges: true,
  showStoreCounts: false,
  interactive: true,
  minPolarAngle: (18 * Math.PI) / 180,
  maxPolarAngle: (68 * Math.PI) / 180,
  minDistanceFactor: 0.72,
  maxDistanceFactor: 1.8,
  hoverTweenMs: 180
};

export const FLOOR_OVERVIEW_PRESETS: Record<FloorOverviewPresetId, PartialFloorOverviewOptions> = {
  'architectural-stack': {
    separationMeters: 7.5,
    verticalExaggeration: 1.35,
    nonHoveredOpacity: 0.5,
    hoveredOpacity: 0.92
  },
  compact: {
    separationMeters: 5.2,
    verticalExaggeration: 1.15,
    nonHoveredOpacity: 0.55,
    fitPadding: 1.08
  },
  'solid-building': {
    separationMeters: 4.2,
    verticalExaggeration: 1.05,
    nonHoveredOpacity: 0.72,
    hoveredOpacity: 0.95,
    hoveredFloorOffset: 0.6
  }
};

export function normalizeFloorOverviewOptions(
  partial?: PartialFloorOverviewOptions | null
): FloorOverviewOptions {
  const merged: FloorOverviewOptions = {
    ...DEFAULT_FLOOR_OVERVIEW,
    ...partial
  };
  merged.separationMeters = clamp(merged.separationMeters, 2, 16);
  merged.verticalExaggeration = clamp(merged.verticalExaggeration, 1, 2.2);
  merged.floorScale = clamp(merged.floorScale, 0.85, 1.1);
  merged.hoveredFloorOffset = clamp(merged.hoveredFloorOffset, 0, 4);
  merged.hoveredFloorScale = clamp(merged.hoveredFloorScale, 1, 1.08);
  merged.nonHoveredOpacity = clamp01(merged.nonHoveredOpacity);
  merged.hoveredOpacity = clamp01(merged.hoveredOpacity);
  merged.selectedOpacity = clamp01(merged.selectedOpacity);
  merged.cameraAzimuthDeg = ((merged.cameraAzimuthDeg % 360) + 360) % 360;
  merged.cameraElevationDeg = clamp(merged.cameraElevationDeg, 8, 55);
  merged.fitPadding = clamp(merged.fitPadding, 1.02, 1.4);
  merged.minPolarAngle = clamp(merged.minPolarAngle, 0.05, Math.PI / 2);
  merged.maxPolarAngle = clamp(merged.maxPolarAngle, merged.minPolarAngle + 0.1, Math.PI / 2);
  merged.minDistanceFactor = clamp(merged.minDistanceFactor, 0.4, 1);
  merged.maxDistanceFactor = clamp(merged.maxDistanceFactor, 1, 3);
  merged.hoverTweenMs = clamp(merged.hoverTweenMs, 80, 400);
  if (!isOverviewPreset(merged.preset)) merged.preset = 'architectural-stack';
  return merged;
}

export function mergeFloorOverviewOptions(
  base: FloorOverviewOptions,
  partial?: PartialFloorOverviewOptions | null
): FloorOverviewOptions {
  return normalizeFloorOverviewOptions({ ...base, ...partial });
}

export function applyFloorOverviewPreset(
  base: FloorOverviewOptions,
  preset: FloorOverviewPresetId
): FloorOverviewOptions {
  return mergeFloorOverviewOptions(base, {
    ...FLOOR_OVERVIEW_PRESETS[preset],
    preset
  });
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function clamp01(value: number): number {
  return clamp(value, 0, 1);
}

function isOverviewPreset(value: unknown): value is FloorOverviewPresetId {
  return value === 'architectural-stack' || value === 'compact' || value === 'solid-building';
}
