/** Rota kamera yönlendirme tercihleri — MapDocument’ten ayrı, route view options altında. */

export type RouteCameraMode = 'overview' | 'start-to-end' | 'follow' | 'none';
export type RouteCameraEasing = 'linear' | 'ease-in-out' | 'ease-out';
/** Semantik kadraj yakınlığı. `far`/`near` eski alias olarak normalize edilir. */
export type RouteCameraProximity = 'wide' | 'balanced' | 'close';
export type RouteGuidanceSpeed = 'slow' | 'normal' | 'fast';
/** Harita yönlendirme: heading-up yürüyüş yönünü ekranın üstüne getirir. */
export type RouteOrientationMode = 'north-up' | 'heading-up' | 'overview';
export type RouteCameraInterruptReason = 'user-input' | 'new-route' | 'clear' | 'floor-change';

export interface CameraPadding {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export interface CameraPose {
  position: [number, number, number];
  target: [number, number, number];
  zoom?: number;
  /** Kamera→target bakış azimutu (radyan). */
  azimuth?: number;
  /** Orbit polar açısı (radyan, 0 = yukarıdan). */
  polar?: number;
  /** Target’a uzaklık. */
  distance?: number;
}

export interface RouteCameraTimingOptions {
  /** Plan metre / saniye (unitsPerMeter ile çevrilmiş). */
  speed: number;
  minDurationMs: number;
  maxDurationMs: number;
  introDurationMs: number;
  arrivalDurationMs: number;
}

/**
 * Güvenli kadraj sınırları — theme/config merkezi.
 * PerspectiveCamera.zoom körlemesine yükseltilmez; mesafe/elevation buradan türetilir.
 */
export interface RouteCameraSafetyLimits {
  minElevation: number;
  maxElevation: number;
  minDistance: number;
  maxDistance: number;
  minPitchDeg: number;
  maxPitchDeg: number;
}

export interface RouteOrientationOptions {
  /** @see RouteOrientationMode — options.orientation ile aynı. */
  mode?: RouteOrientationMode;
  lookAheadDistance?: number;
  /** derece/saniye */
  maxRotationSpeed?: number;
  smoothing?: number;
  deadZoneDegrees?: number;
  turnAnticipation?: number;
}

export interface RouteCameraAnimationOptions extends RouteCameraTimingOptions {
  mode: RouteCameraMode;
  enabled: boolean;
  /**
   * Legacy açık süre override.
   * `explicitTravelDuration: true` ise speed formülünü ezer.
   * @deprecated Prefer `speed` + `minDurationMs` / `maxDurationMs`.
   */
  travelDurationMs: number;
  /** true ise travelDurationMs speed hesabını ezer (geriye uyumluluk). */
  explicitTravelDuration: boolean;
  guidanceSpeed: RouteGuidanceSpeed;
  proximity: RouteCameraProximity;
  /** Harita yönü — varsayılan heading-up. */
  orientation: RouteOrientationMode;
  /** derece/saniye — heading yumuşatma üst sınırı */
  maxRotationSpeed: number;
  /** 0–1 heading smoothing */
  orientationSmoothing: number;
  deadZoneDegrees: number;
  turnAnticipation: number;
  /**
   * Legacy sayısal yakınlık çarpanı (~1.05–1.15 dengeli).
   * proximity profilinden türetilir; doğrudan verilirse güvenli aralığa clamp edilir.
   */
  zoom: number;
  followHeight: number;
  lookAheadDistance: number;
  lookBehindDistance: number;
  routePadding: number;
  corridorPadding: number;
  easing: RouteCameraEasing;
  interruptible: boolean;
  restoreOnClear: boolean;
  cameraPadding: CameraPadding;
}

export type PartialRouteCameraAnimationOptions = Partial<
  Omit<RouteCameraAnimationOptions, 'cameraPadding'>
> & {
  cameraPadding?: Partial<CameraPadding>;
  /** Eski alias: far→wide, near→close */
  proximity?: RouteCameraProximity | 'far' | 'near';
};

export const ROUTE_CAMERA_SAFETY: RouteCameraSafetyLimits = {
  minElevation: 3.4,
  maxElevation: 22,
  minDistance: 5.5,
  maxDistance: 85,
  minPitchDeg: 28,
  maxPitchDeg: 62
};

export const GUIDANCE_SPEED_PRESETS: Record<
  RouteGuidanceSpeed,
  Pick<RouteCameraTimingOptions, 'speed' | 'minDurationMs' | 'maxDurationMs'>
> = {
  slow: { speed: 2.5, minDurationMs: 5000, maxDurationMs: 13000 },
  normal: { speed: 4, minDurationMs: 3500, maxDurationMs: 9000 },
  fast: { speed: 6, minDurationMs: 2500, maxDurationMs: 6500 }
};

/** Proximity → görsel yakınlık ölçeği (1 = dengeli; düşük = daha uzak). */
export const PROXIMITY_ZOOM: Record<RouteCameraProximity, number> = {
  wide: 0.92,
  balanced: 1.08,
  close: 1.16
};

export const PROXIMITY_FOLLOW_HEIGHT: Record<RouteCameraProximity, number> = {
  wide: 11.5,
  balanced: 9.2,
  close: 7.4
};

export const PROXIMITY_ROUTE_PADDING: Record<RouteCameraProximity, number> = {
  wide: 1.55,
  balanced: 1.32,
  close: 1.18
};

export const PROXIMITY_LOOK_AHEAD: Record<RouteCameraProximity, number> = {
  wide: 7.5,
  balanced: 5.2,
  close: 3.6
};

export const PROXIMITY_LOOK_BEHIND: Record<RouteCameraProximity, number> = {
  wide: 4.5,
  balanced: 2.8,
  close: 1.6
};

export const DEFAULT_ROUTE_CAMERA: RouteCameraAnimationOptions = {
  mode: 'start-to-end',
  enabled: true,
  speed: 4,
  minDurationMs: 3500,
  maxDurationMs: 9000,
  introDurationMs: 850,
  arrivalDurationMs: 800,
  travelDurationMs: 0,
  explicitTravelDuration: false,
  guidanceSpeed: 'normal',
  proximity: 'balanced',
  orientation: 'heading-up',
  maxRotationSpeed: 70,
  orientationSmoothing: 0.14,
  deadZoneDegrees: 2,
  turnAnticipation: 0.65,
  zoom: PROXIMITY_ZOOM.balanced,
  followHeight: PROXIMITY_FOLLOW_HEIGHT.balanced,
  lookAheadDistance: 4,
  lookBehindDistance: PROXIMITY_LOOK_BEHIND.balanced,
  routePadding: PROXIMITY_ROUTE_PADDING.balanced,
  corridorPadding: 2.2,
  easing: 'ease-in-out',
  interruptible: true,
  restoreOnClear: true,
  cameraPadding: { top: 24, right: 24, bottom: 24, left: 24 }
};

const MODES = new Set<RouteCameraMode>(['overview', 'start-to-end', 'follow', 'none']);
const EASINGS = new Set<RouteCameraEasing>(['linear', 'ease-in-out', 'ease-out']);
const SPEEDS = new Set<RouteGuidanceSpeed>(['slow', 'normal', 'fast']);
const PROXIMITIES = new Set<RouteCameraProximity>(['wide', 'balanced', 'close']);
const ORIENTATIONS = new Set<RouteOrientationMode>(['north-up', 'heading-up', 'overview']);

const MIN_DURATION = 0;
const MAX_INTRO = 2500;
const MAX_ARRIVAL = 2500;
const MIN_SPEED = 0.8;
const MAX_SPEED = 12;
const MIN_TRAVEL_BOUND = 500;
const MAX_TRAVEL_BOUND = 20000;
const MIN_ZOOM = 0.7;
const MAX_ZOOM = 1.35;
const MIN_FOLLOW_HEIGHT = 5;
const MAX_FOLLOW_HEIGHT = 28;
const MIN_LOOK = 0.8;
const MAX_LOOK = 18;
const MIN_ROUTE_PADDING = 1.05;
const MAX_ROUTE_PADDING = 2.6;
const MAX_PAD = 480;
/** unitsPerMeter yokken plan birimi ≈ metre varsayımı (güvenli normalize). */
export const FALLBACK_UNITS_PER_METER = 1;

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}

function normalizePadding(partial: Partial<CameraPadding> | undefined, base: CameraPadding): CameraPadding {
  return {
    top: clamp(partial?.top ?? base.top, 0, MAX_PAD),
    right: clamp(partial?.right ?? base.right, 0, MAX_PAD),
    bottom: clamp(partial?.bottom ?? base.bottom, 0, MAX_PAD),
    left: clamp(partial?.left ?? base.left, 0, MAX_PAD)
  };
}

export function normalizeProximity(
  value: RouteCameraProximity | 'far' | 'near' | undefined,
  fallback: RouteCameraProximity
): RouteCameraProximity {
  if (value === 'far') return 'wide';
  if (value === 'near') return 'close';
  if (value && PROXIMITIES.has(value)) return value;
  return fallback;
}

export function normalizeRouteCamera(
  partial: PartialRouteCameraAnimationOptions | undefined,
  base: RouteCameraAnimationOptions = DEFAULT_ROUTE_CAMERA
): RouteCameraAnimationOptions {
  const mode = partial?.mode && MODES.has(partial.mode) ? partial.mode : base.mode;
  const easing = partial?.easing && EASINGS.has(partial.easing) ? partial.easing : base.easing;

  let guidanceSpeed = base.guidanceSpeed;
  if (partial?.guidanceSpeed && SPEEDS.has(partial.guidanceSpeed)) {
    guidanceSpeed = partial.guidanceSpeed;
  }

  const fromSpeed = GUIDANCE_SPEED_PRESETS[guidanceSpeed];
  const speedTouched = partial?.guidanceSpeed !== undefined && SPEEDS.has(partial.guidanceSpeed);

  const proximity = normalizeProximity(partial?.proximity, base.proximity);
  const proximityChanged = partial?.proximity !== undefined;

  const explicitTravel =
    partial?.explicitTravelDuration ??
    (partial?.travelDurationMs !== undefined && partial.travelDurationMs > 0
      ? true
      : speedTouched
        ? false
        : base.explicitTravelDuration);

  let speed = clamp(partial?.speed ?? (speedTouched ? fromSpeed.speed : base.speed), MIN_SPEED, MAX_SPEED);
  let minDurationMs = clamp(
    partial?.minDurationMs ?? (speedTouched ? fromSpeed.minDurationMs : base.minDurationMs),
    MIN_TRAVEL_BOUND,
    MAX_TRAVEL_BOUND
  );
  let maxDurationMs = clamp(
    partial?.maxDurationMs ?? (speedTouched ? fromSpeed.maxDurationMs : base.maxDurationMs),
    minDurationMs,
    MAX_TRAVEL_BOUND
  );

  if (speedTouched && partial?.speed === undefined) speed = fromSpeed.speed;
  if (speedTouched && partial?.minDurationMs === undefined) minDurationMs = fromSpeed.minDurationMs;
  if (speedTouched && partial?.maxDurationMs === undefined) {
    maxDurationMs = Math.max(minDurationMs, fromSpeed.maxDurationMs);
  }

  const zoom = clamp(
    partial?.zoom ?? (proximityChanged ? PROXIMITY_ZOOM[proximity] : base.zoom),
    MIN_ZOOM,
    MAX_ZOOM
  );
  const followHeight = clamp(
    partial?.followHeight ?? (proximityChanged ? PROXIMITY_FOLLOW_HEIGHT[proximity] : base.followHeight),
    MIN_FOLLOW_HEIGHT,
    MAX_FOLLOW_HEIGHT
  );
  const lookAheadDistance = clamp(
    partial?.lookAheadDistance ?? (proximityChanged ? PROXIMITY_LOOK_AHEAD[proximity] : base.lookAheadDistance),
    MIN_LOOK,
    MAX_LOOK
  );
  const lookBehindDistance = clamp(
    partial?.lookBehindDistance ?? (proximityChanged ? PROXIMITY_LOOK_BEHIND[proximity] : base.lookBehindDistance),
    MIN_LOOK * 0.5,
    MAX_LOOK
  );
  const routePadding = clamp(
    partial?.routePadding ?? (proximityChanged ? PROXIMITY_ROUTE_PADDING[proximity] : base.routePadding),
    MIN_ROUTE_PADDING,
    MAX_ROUTE_PADDING
  );

  const orientation =
    partial?.orientation && ORIENTATIONS.has(partial.orientation) ? partial.orientation : base.orientation;

  // Wide: daha yavaş dönüş; close: biraz daha çevik ama hâlâ güvenli
  const rotScale = proximity === 'wide' ? 0.75 : proximity === 'close' ? 0.95 : 1;
  const maxRotationSpeed = clamp(
    partial?.maxRotationSpeed ?? base.maxRotationSpeed * (proximityChanged ? rotScale : 1),
    15,
    120
  );

  return {
    mode,
    enabled: partial?.enabled ?? base.enabled,
    speed,
    minDurationMs,
    maxDurationMs,
    introDurationMs: clamp(partial?.introDurationMs ?? base.introDurationMs, MIN_DURATION, MAX_INTRO),
    arrivalDurationMs: clamp(partial?.arrivalDurationMs ?? base.arrivalDurationMs, MIN_DURATION, MAX_ARRIVAL),
    travelDurationMs: clamp(partial?.travelDurationMs ?? base.travelDurationMs, MIN_DURATION, MAX_TRAVEL_BOUND),
    explicitTravelDuration: explicitTravel,
    guidanceSpeed,
    proximity,
    orientation,
    maxRotationSpeed,
    orientationSmoothing: clamp(partial?.orientationSmoothing ?? base.orientationSmoothing, 0.04, 0.45),
    deadZoneDegrees: clamp(partial?.deadZoneDegrees ?? base.deadZoneDegrees, 0, 12),
    turnAnticipation: clamp(partial?.turnAnticipation ?? base.turnAnticipation, 0, 1.5),
    zoom,
    followHeight,
    lookAheadDistance,
    lookBehindDistance,
    routePadding,
    corridorPadding: clamp(partial?.corridorPadding ?? base.corridorPadding, 0.8, 6),
    easing,
    interruptible: partial?.interruptible ?? base.interruptible,
    restoreOnClear: partial?.restoreOnClear ?? base.restoreOnClear,
    cameraPadding: normalizePadding(partial?.cameraPadding, base.cameraPadding)
  };
}

export function mergeRouteCamera(
  base: RouteCameraAnimationOptions,
  ...partials: Array<PartialRouteCameraAnimationOptions | undefined>
): RouteCameraAnimationOptions {
  let result = normalizeRouteCamera(undefined, base);
  for (const partial of partials) {
    if (!partial) continue;
    result = normalizeRouteCamera(
      {
        ...result,
        ...partial,
        cameraPadding: { ...result.cameraPadding, ...partial.cameraPadding }
      },
      result
    );
  }
  return result;
}

/**
 * Rota mesafesine göre travel süresi.
 * `routeDistancePlanUnits` — graph/polyline plan birimi; `unitsPerMeter` ile metreye çevrilir.
 */
export function computeTravelDurationMs(
  options: Pick<
    RouteCameraAnimationOptions,
    'speed' | 'minDurationMs' | 'maxDurationMs' | 'travelDurationMs' | 'explicitTravelDuration'
  >,
  routeDistancePlanUnits: number,
  unitsPerMeter?: number
): number {
  if (options.explicitTravelDuration && options.travelDurationMs > 0) {
    return clamp(options.travelDurationMs, options.minDurationMs, options.maxDurationMs);
  }
  const upm =
    unitsPerMeter && Number.isFinite(unitsPerMeter) && unitsPerMeter > 0
      ? unitsPerMeter
      : FALLBACK_UNITS_PER_METER;
  const meters = Math.max(0, routeDistancePlanUnits) / upm;
  const speed = Math.max(options.speed, MIN_SPEED);
  const raw = (meters / speed) * 1000;
  return clamp(raw, options.minDurationMs, options.maxDurationMs);
}

/** Plan birimi mesafeyi metreye çevir. */
export function planUnitsToMeters(distancePlanUnits: number, unitsPerMeter?: number): number {
  const upm =
    unitsPerMeter && Number.isFinite(unitsPerMeter) && unitsPerMeter > 0
      ? unitsPerMeter
      : FALLBACK_UNITS_PER_METER;
  return Math.max(0, distancePlanUnits) / upm;
}

export function cameraOptionsForAnimationPreset(
  presetId: 'calm' | 'guided' | 'dynamic' | 'accessible' | 'none'
): PartialRouteCameraAnimationOptions {
  switch (presetId) {
    case 'guided':
      return {
        mode: 'start-to-end',
        enabled: true,
        guidanceSpeed: 'normal',
        proximity: 'balanced',
        orientation: 'heading-up',
        explicitTravelDuration: false,
        easing: 'ease-in-out'
      };
    case 'calm':
      return {
        mode: 'start-to-end',
        enabled: true,
        guidanceSpeed: 'slow',
        proximity: 'wide',
        orientation: 'heading-up',
        maxRotationSpeed: 55,
        explicitTravelDuration: false,
        easing: 'ease-out'
      };
    case 'dynamic':
      return {
        mode: 'follow',
        enabled: true,
        guidanceSpeed: 'fast',
        proximity: 'close',
        orientation: 'heading-up',
        explicitTravelDuration: false,
        easing: 'ease-in-out'
      };
    case 'accessible':
      return {
        mode: 'overview',
        enabled: true,
        guidanceSpeed: 'normal',
        proximity: 'wide',
        orientation: 'overview',
        introDurationMs: 0,
        travelDurationMs: 0,
        arrivalDurationMs: 0,
        explicitTravelDuration: true,
        easing: 'ease-out'
      };
    case 'none':
      return {
        mode: 'none',
        enabled: false,
        introDurationMs: 0,
        travelDurationMs: 0,
        arrivalDurationMs: 0,
        explicitTravelDuration: true
      };
  }
}

/** @deprecated Use proximity profiles; kept for API compat. */
export function proximityToZoom(proximity: RouteCameraProximity | 'far' | 'near'): number {
  return PROXIMITY_ZOOM[normalizeProximity(proximity, 'balanced')];
}

/** @deprecated Use getRouteCameraProximity / options.proximity. */
export function zoomToProximity(zoom: number): RouteCameraProximity {
  if (zoom <= 0.98) return 'wide';
  if (zoom >= 1.12) return 'close';
  return 'balanced';
}

export function applyCameraEasing(t: number, easing: RouteCameraEasing): number {
  const x = clamp(t, 0, 1);
  if (easing === 'linear') return x;
  if (easing === 'ease-out') return 1 - (1 - x) * (1 - x);
  return x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2;
}

/** Reduced-motion: yolculuk yok, yalnız kısa/anlık overview; aşırı zoom yok. */
export function applyCameraReducedMotionGuard(
  camera: RouteCameraAnimationOptions,
  respectReducedMotion: boolean
): RouteCameraAnimationOptions {
  if (!respectReducedMotion) return camera;
  if (camera.mode === 'none' || !camera.enabled) return camera;
  return normalizeRouteCamera(
    {
      ...camera,
      mode: 'overview',
      proximity: 'wide',
      orientation: 'overview',
      introDurationMs: 0,
      travelDurationMs: 0,
      arrivalDurationMs: Math.min(camera.arrivalDurationMs, 220),
      explicitTravelDuration: true,
      zoom: PROXIMITY_ZOOM.wide
    },
    camera
  );
}
