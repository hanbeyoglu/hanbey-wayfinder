export type FloorTransitionMode = 'stack' | 'slide' | 'fade' | 'instant';
export type FloorStackMode = 'single' | 'adjacent' | 'all';
export type FloorTransitionEasing = 'linear' | 'ease-in-out' | 'ease-out';
export type FloorTransitionDirection = 'up' | 'down' | 'same';
export type FloorTransitionPresetId =
  | 'architectural'
  | 'cinematic'
  | 'compact'
  | 'accessible'
  | 'none';
/** Mağaza/POI metin label’larının transition sonrası davranışı. */
export type FloorTransitionLabelBehavior = 'after-settle' | 'cross-fade' | 'hidden';

export interface FloorTransitionOptions {
  enabled: boolean;
  mode: FloorTransitionMode;
  durationMs: number;
  /** Lift aşaması süresi (ms). */
  liftDurationMs: number;
  /** Traverse aşaması süresi (ms). */
  travelDurationMs: number;
  /** Settle aşaması süresi (ms). */
  settleDurationMs: number;
  /**
   * Transition sırasında ek dikey ayrışma (metre).
   * unitsPerMeter ile plan birimine çevrilir.
   */
  transitionSeparationMeters: number;
  /** Adjacent idle stack’te gerçek elevation kullanılır; ekstra ayrışma (metre). */
  restingSeparationMeters: number;
  cameraTravel: boolean;
  showAdjacentFloors: boolean;
  adjacentFloorCount: number;
  adjacentOpacity: number;
  sourceOpacity: number;
  targetOpacity: number;
  easing: FloorTransitionEasing;
  interruptible: boolean;
  preserveAzimuth: boolean;
  fitTargetOnArrival: boolean;
  /** Lift ortasında viewport doluluk. */
  liftFillRatio: number;
  /** Settle sonunda viewport doluluk. */
  settleFillRatio: number;
  stackMode: FloorStackMode;
  distantOpacityFalloff: number;
  /** Ghost görünüm ince ayarı. */
  ghostFloorOpacity: number;
  ghostWallOpacity: number;
  ghostUnitOpacity: number;
  /** Varsayılan: harita yerleştikten sonra label. */
  labelBehavior: FloorTransitionLabelBehavior;
  /** Final WebGL frame sonrası beklenecek stabil frame sayısı. */
  labelRevealDelayFrames: number;
  /** Label opacity fade süresi (ms). */
  labelRevealDurationMs: number;
}

export type PartialFloorTransitionOptions = {
  [K in keyof FloorTransitionOptions]?: FloorTransitionOptions[K];
};

export const DEFAULT_FLOOR_TRANSITION: FloorTransitionOptions = {
  enabled: true,
  mode: 'stack',
  durationMs: 1350,
  liftDurationMs: 360,
  travelDurationMs: 580,
  settleDurationMs: 410,
  transitionSeparationMeters: 2.4,
  restingSeparationMeters: 0,
  cameraTravel: true,
  showAdjacentFloors: true,
  adjacentFloorCount: 1,
  adjacentOpacity: 0.14,
  sourceOpacity: 0.55,
  targetOpacity: 1,
  easing: 'ease-in-out',
  interruptible: true,
  preserveAzimuth: true,
  fitTargetOnArrival: true,
  liftFillRatio: 0.68,
  settleFillRatio: 0.76,
  stackMode: 'single',
  distantOpacityFalloff: 0.22,
  ghostFloorOpacity: 0.55,
  ghostWallOpacity: 0.22,
  ghostUnitOpacity: 0.14,
  labelBehavior: 'after-settle',
  labelRevealDelayFrames: 1,
  labelRevealDurationMs: 220
};

export const FLOOR_TRANSITION_PRESETS: Record<FloorTransitionPresetId, PartialFloorTransitionOptions> = {
  architectural: {
    enabled: true,
    mode: 'stack',
    durationMs: 1350,
    liftDurationMs: 360,
    travelDurationMs: 580,
    settleDurationMs: 410,
    transitionSeparationMeters: 2.4,
    cameraTravel: true,
    liftFillRatio: 0.68,
    settleFillRatio: 0.76
  },
  cinematic: {
    enabled: true,
    mode: 'stack',
    durationMs: 1700,
    liftDurationMs: 420,
    travelDurationMs: 780,
    settleDurationMs: 500,
    transitionSeparationMeters: 3.2,
    cameraTravel: true,
    liftFillRatio: 0.62,
    settleFillRatio: 0.78
  },
  compact: {
    enabled: true,
    mode: 'slide',
    durationMs: 700,
    liftDurationMs: 160,
    travelDurationMs: 360,
    settleDurationMs: 180,
    transitionSeparationMeters: 1.2,
    cameraTravel: true,
    liftFillRatio: 0.72,
    settleFillRatio: 0.78
  },
  accessible: {
    enabled: true,
    mode: 'fade',
    durationMs: 420,
    liftDurationMs: 80,
    travelDurationMs: 220,
    settleDurationMs: 120,
    transitionSeparationMeters: 0.2,
    cameraTravel: false,
    liftFillRatio: 0.76,
    settleFillRatio: 0.76
  },
  none: {
    enabled: true,
    mode: 'instant',
    durationMs: 0,
    cameraTravel: false
  }
};

export function normalizeFloorTransitionOptions(
  partial?: PartialFloorTransitionOptions | null
): FloorTransitionOptions {
  const merged: FloorTransitionOptions = {
    ...DEFAULT_FLOOR_TRANSITION,
    ...partial
  };
  merged.durationMs = Math.max(0, Math.min(8000, merged.durationMs));
  merged.liftDurationMs = Math.max(0, Math.min(3000, merged.liftDurationMs));
  merged.travelDurationMs = Math.max(0, Math.min(5000, merged.travelDurationMs));
  merged.settleDurationMs = Math.max(0, Math.min(3000, merged.settleDurationMs));
  // Faz süreleri toplamı duration ile uyumlu değilse orantıla
  const phaseSum = merged.liftDurationMs + merged.travelDurationMs + merged.settleDurationMs;
  if (merged.durationMs > 0 && phaseSum > 0 && Math.abs(phaseSum - merged.durationMs) > 40) {
    const scale = merged.durationMs / phaseSum;
    merged.liftDurationMs *= scale;
    merged.travelDurationMs *= scale;
    merged.settleDurationMs *= scale;
  } else if (merged.durationMs > 0 && phaseSum <= 0) {
    merged.liftDurationMs = merged.durationMs * 0.27;
    merged.travelDurationMs = merged.durationMs * 0.43;
    merged.settleDurationMs = merged.durationMs * 0.3;
  }
  merged.transitionSeparationMeters = Math.max(0, Math.min(12, merged.transitionSeparationMeters));
  merged.restingSeparationMeters = Math.max(0, Math.min(12, merged.restingSeparationMeters));
  merged.adjacentFloorCount = Math.max(0, Math.min(8, Math.round(merged.adjacentFloorCount)));
  merged.adjacentOpacity = clamp01(merged.adjacentOpacity);
  merged.sourceOpacity = clamp01(merged.sourceOpacity);
  merged.targetOpacity = clamp01(merged.targetOpacity);
  merged.distantOpacityFalloff = clamp01(merged.distantOpacityFalloff);
  merged.liftFillRatio = Math.max(0.45, Math.min(0.9, merged.liftFillRatio));
  merged.settleFillRatio = Math.max(0.5, Math.min(0.9, merged.settleFillRatio));
  merged.ghostFloorOpacity = clamp01(merged.ghostFloorOpacity);
  merged.ghostWallOpacity = clamp01(merged.ghostWallOpacity);
  merged.ghostUnitOpacity = clamp01(merged.ghostUnitOpacity);
  if (!isLabelBehavior(merged.labelBehavior)) merged.labelBehavior = 'after-settle';
  merged.labelRevealDelayFrames = Math.max(0, Math.min(4, Math.round(merged.labelRevealDelayFrames)));
  merged.labelRevealDurationMs = Math.max(0, Math.min(1200, merged.labelRevealDurationMs));
  if (!isFloorTransitionMode(merged.mode)) merged.mode = 'stack';
  if (!isFloorStackMode(merged.stackMode)) merged.stackMode = 'single';
  if (!isEasing(merged.easing)) merged.easing = 'ease-in-out';
  return merged;
}

export function mergeFloorTransitionOptions(
  base: FloorTransitionOptions,
  partial?: PartialFloorTransitionOptions | null
): FloorTransitionOptions {
  return normalizeFloorTransitionOptions({ ...base, ...partial });
}

export function applyFloorTransitionPreset(
  base: FloorTransitionOptions,
  preset: FloorTransitionPresetId
): FloorTransitionOptions {
  return mergeFloorTransitionOptions(base, FLOOR_TRANSITION_PRESETS[preset] ?? FLOOR_TRANSITION_PRESETS.architectural);
}

export function applyFloorTransitionReducedMotion(
  options: FloorTransitionOptions,
  prefersReducedMotion: boolean
): FloorTransitionOptions {
  if (!prefersReducedMotion) return options;
  if (options.mode === 'instant') return options;
  return normalizeFloorTransitionOptions({
    ...options,
    mode: 'fade',
    durationMs: Math.min(options.durationMs, 360),
    liftDurationMs: 60,
    travelDurationMs: 180,
    settleDurationMs: 120,
    transitionSeparationMeters: Math.min(options.transitionSeparationMeters, 0.2),
    cameraTravel: false,
    labelRevealDurationMs: Math.min(options.labelRevealDurationMs, 80)
  });
}

export function applyFloorTransitionEasing(t: number, easing: FloorTransitionEasing): number {
  const x = clamp01(t);
  if (easing === 'linear') return x;
  if (easing === 'ease-out') return 1 - Math.pow(1 - x, 3);
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

export function isFloorTransitionMode(value: unknown): value is FloorTransitionMode {
  return value === 'stack' || value === 'slide' || value === 'fade' || value === 'instant';
}

export function isFloorStackMode(value: unknown): value is FloorStackMode {
  return value === 'single' || value === 'adjacent' || value === 'all';
}

export function isFloorTransitionPresetId(value: unknown): value is FloorTransitionPresetId {
  return (
    value === 'architectural' ||
    value === 'cinematic' ||
    value === 'compact' ||
    value === 'accessible' ||
    value === 'none'
  );
}

function isLabelBehavior(value: unknown): value is FloorTransitionLabelBehavior {
  return value === 'after-settle' || value === 'cross-fade' || value === 'hidden';
}

function isEasing(value: unknown): value is FloorTransitionEasing {
  return value === 'linear' || value === 'ease-in-out' || value === 'ease-out';
}

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(1, value));
}

export type SetFloorOptions = {
  animate?: boolean;
  transition?: FloorTransitionMode;
  /** floor-changed event kaynağı — journey UI recursion önlemek için. */
  source?: 'user' | 'journey' | 'api' | 'overview';
};
