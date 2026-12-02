/** Tenant/runtime rota görünüm ve animasyon tercihleri — MapDocument’ten ayrı. */

import {
  cameraOptionsForAnimationPreset,
  DEFAULT_ROUTE_CAMERA,
  mergeRouteCamera,
  normalizeRouteCamera,
  type PartialRouteCameraAnimationOptions,
  type RouteCameraAnimationOptions
} from './route-camera-options';

export type RouteRevealAnimation = 'none' | 'draw' | 'fade' | 'grow';
export type RouteFlowAnimation = 'none' | 'flow' | 'arrows' | 'pulse' | 'traveler';
export type RouteAnimationPresetId = 'calm' | 'guided' | 'dynamic' | 'accessible' | 'none';

export type {
  RouteCameraMode,
  RouteCameraEasing,
  RouteCameraProximity,
  RouteGuidanceSpeed,
  RouteOrientationMode,
  RouteCameraInterruptReason,
  CameraPadding,
  CameraPose,
  RouteCameraAnimationOptions,
  PartialRouteCameraAnimationOptions,
  RouteCameraTimingOptions,
  RouteCameraSafetyLimits,
  RouteOrientationOptions
} from './route-camera-options';

export {
  DEFAULT_ROUTE_CAMERA,
  ROUTE_CAMERA_SAFETY,
  GUIDANCE_SPEED_PRESETS,
  PROXIMITY_ZOOM,
  PROXIMITY_FOLLOW_HEIGHT,
  PROXIMITY_ROUTE_PADDING,
  FALLBACK_UNITS_PER_METER,
  normalizeRouteCamera,
  normalizeProximity,
  mergeRouteCamera,
  cameraOptionsForAnimationPreset,
  computeTravelDurationMs,
  planUnitsToMeters,
  proximityToZoom,
  zoomToProximity,
  applyCameraEasing,
  applyCameraReducedMotionGuard
} from './route-camera-options';

export interface RouteAnimationOptions {
  reveal: RouteRevealAnimation;
  flow: RouteFlowAnimation;
  revealDurationMs: number;
  flowSpeed: number;
  pulseIntensity: number;
  arrowSpacing: number;
  travelerSize: number;
  autoplay: boolean;
  respectReducedMotion: boolean;
}

export interface RouteAppearanceOptions {
  color: string;
  width: number;
  opacity: number;
  animation: RouteAnimationOptions;
  camera: RouteCameraAnimationOptions;
}

export type PartialRouteAnimationOptions = Partial<RouteAnimationOptions>;
export type PartialRouteAppearanceOptions = Partial<Omit<RouteAppearanceOptions, 'animation' | 'camera'>> & {
  animation?: PartialRouteAnimationOptions;
  camera?: PartialRouteCameraAnimationOptions;
};

export const DEFAULT_ROUTE_ANIMATION: RouteAnimationOptions = {
  reveal: 'draw',
  flow: 'arrows',
  revealDurationMs: 900,
  flowSpeed: 1,
  pulseIntensity: 0.35,
  arrowSpacing: 2.4,
  travelerSize: 0.16,
  autoplay: true,
  respectReducedMotion: true
};

export const DEFAULT_ROUTE_APPEARANCE: RouteAppearanceOptions = {
  color: '#2f6fed',
  width: 0.3,
  opacity: 1,
  animation: { ...DEFAULT_ROUTE_ANIMATION },
  camera: { ...DEFAULT_ROUTE_CAMERA, cameraPadding: { ...DEFAULT_ROUTE_CAMERA.cameraPadding } }
};

const REVEALS = new Set<RouteRevealAnimation>(['none', 'draw', 'fade', 'grow']);
const FLOWS = new Set<RouteFlowAnimation>(['none', 'flow', 'arrows', 'pulse', 'traveler']);

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}

export function normalizeRouteAnimation(
  partial: PartialRouteAnimationOptions | undefined,
  base: RouteAnimationOptions = DEFAULT_ROUTE_ANIMATION
): RouteAnimationOptions {
  const reveal = partial?.reveal && REVEALS.has(partial.reveal) ? partial.reveal : base.reveal;
  const flow = partial?.flow && FLOWS.has(partial.flow) ? partial.flow : base.flow;
  return {
    reveal,
    flow,
    revealDurationMs: clamp(partial?.revealDurationMs ?? base.revealDurationMs, 0, 4000),
    flowSpeed: clamp(partial?.flowSpeed ?? base.flowSpeed, 0, 3),
    pulseIntensity: clamp(partial?.pulseIntensity ?? base.pulseIntensity, 0, 1),
    arrowSpacing: clamp(partial?.arrowSpacing ?? base.arrowSpacing, 0.8, 8),
    travelerSize: clamp(partial?.travelerSize ?? base.travelerSize, 0.06, 0.4),
    autoplay: partial?.autoplay ?? base.autoplay,
    respectReducedMotion: partial?.respectReducedMotion ?? base.respectReducedMotion
  };
}

export function normalizeRouteAppearance(
  partial: PartialRouteAppearanceOptions | undefined,
  base: RouteAppearanceOptions = DEFAULT_ROUTE_APPEARANCE,
  options: { maxWidth?: number } = {}
): RouteAppearanceOptions {
  const maxWidth = options.maxWidth ?? 0.55;
  return {
    color: typeof partial?.color === 'string' && partial.color.trim() ? partial.color : base.color,
    width: clamp(partial?.width ?? base.width, 0.08, maxWidth),
    opacity: clamp(partial?.opacity ?? base.opacity, 0, 1),
    animation: normalizeRouteAnimation(partial?.animation, base.animation),
    camera: normalizeRouteCamera(partial?.camera, base.camera)
  };
}

export function mergeRouteAppearance(
  base: RouteAppearanceOptions,
  ...partials: Array<PartialRouteAppearanceOptions | undefined>
): RouteAppearanceOptions {
  let result = normalizeRouteAppearance(undefined, base);
  for (const partial of partials) {
    if (!partial) continue;
    result = normalizeRouteAppearance(
      {
        color: partial.color ?? result.color,
        width: partial.width ?? result.width,
        opacity: partial.opacity ?? result.opacity,
        animation: { ...result.animation, ...partial.animation },
        camera: mergeRouteCamera(result.camera, partial.camera)
      },
      result
    );
  }
  return result;
}

/** Reduced-motion altında güvenli, hareketi azaltılmış görünüm. */
export function applyReducedMotionGuard(animation: RouteAnimationOptions): RouteAnimationOptions {
  if (!animation.respectReducedMotion) return animation;
  return {
    ...animation,
    reveal: animation.reveal === 'none' ? 'none' : 'fade',
    revealDurationMs: Math.min(animation.revealDurationMs, 280),
    flow: animation.flow === 'arrows' ? 'arrows' : 'none',
    flowSpeed: 0,
    pulseIntensity: 0,
    autoplay: true
  };
}

export const ROUTE_ANIMATION_PRESETS: Record<RouteAnimationPresetId, PartialRouteAnimationOptions> = {
  calm: {
    reveal: 'fade',
    flow: 'pulse',
    revealDurationMs: 700,
    flowSpeed: 0.55,
    pulseIntensity: 0.28
  },
  guided: {
    reveal: 'draw',
    flow: 'arrows',
    revealDurationMs: 900,
    flowSpeed: 1,
    arrowSpacing: 2.4
  },
  dynamic: {
    reveal: 'draw',
    flow: 'traveler',
    revealDurationMs: 850,
    flowSpeed: 1.15,
    travelerSize: 0.18
  },
  accessible: {
    reveal: 'none',
    flow: 'none',
    revealDurationMs: 0,
    flowSpeed: 0,
    pulseIntensity: 0
  },
  none: {
    reveal: 'none',
    flow: 'none',
    revealDurationMs: 0,
    flowSpeed: 0,
    pulseIntensity: 0
  }
};

export function resolveRouteAnimationPreset(id: RouteAnimationPresetId): RouteAnimationOptions {
  return normalizeRouteAnimation(ROUTE_ANIMATION_PRESETS[id], DEFAULT_ROUTE_ANIMATION);
}

/** Animasyon + kamera ayarlarını birlikte çözer. */
export function resolveRouteAppearancePreset(id: RouteAnimationPresetId): RouteAppearanceOptions {
  return normalizeRouteAppearance({
    animation: ROUTE_ANIMATION_PRESETS[id],
    camera: cameraOptionsForAnimationPreset(id)
  });
}

/** Desteklenen reveal+flow çiftleri; çakışmada flow önceliği notu için. */
export function resolveCompatibleFlow(
  reveal: RouteRevealAnimation,
  flow: RouteFlowAnimation
): RouteFlowAnimation {
  void reveal;
  return flow;
}
