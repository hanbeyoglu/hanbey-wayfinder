/** Pointer drag vs tap sınıflandırması — seçim kapısı. */

export type PointerHitKind = 'space' | 'poi' | 'kiosk' | 'background';

/** Semantik hedef — child mesh UUID değil, mağaza/POI kimliği. */
export type SemanticHitTarget = PointerHitTarget;

export interface PointerHitTarget {
  kind: PointerHitKind;
  id: string | null;
}

export interface GestureCameraPose {
  azimuth: number;
  elevation: number;
  distance: number;
  targetX: number;
  targetY: number;
  targetZ: number;
}

export interface PointerGestureState {
  pointerId: number;
  pointerType: string;
  startClientX: number;
  startClientY: number;
  lastClientX: number;
  lastClientY: number;
  startTime: number;
  maxDistance: number;
  /** Gerçek pointer hareketi veya anlamlı kamera değişimi. OrbitControls start tek başına yetmez. */
  controlsMoved: boolean;
  cancelled: boolean;
  downHit: PointerHitTarget;
  /** DOM marker üzerinden başladıysa (POI/kiosk hit). */
  domTargetId: string | null;
  startCameraPose: GestureCameraPose | null;
  /** Override — mouse varsayılanı interaction.clickMovementThresholdPx. */
  movementThresholdPx?: number;
}

export interface ActivatePointerGestureOptions {
  /** ms — aşırı uzun basılı tutmayı seçim sayma. */
  maxDurationMs?: number;
  /** Multi-touch / pinch sırasında true. */
  multiTouch?: boolean;
  /** Mouse için özel eşik (px). */
  movementThresholdPx?: number;
}

const MOUSE_THRESHOLD_PX = 6;
const PEN_THRESHOLD_PX = 8;
const TOUCH_THRESHOLD_PX = 12;
const DEFAULT_MOUSE_MAX_DURATION_MS = 450;
const DEFAULT_TOUCH_MAX_DURATION_MS = 1200;

/** Kamera azimut/elevation (rad) ve mesafe için anlamlı sürükleme eşiği. */
export const CAMERA_DRAG_AZIMUTH_EPSILON = 0.012;
export const CAMERA_DRAG_ELEVATION_EPSILON = 0.012;
export const CAMERA_DRAG_DISTANCE_EPSILON = 0.08;

export function dragThresholdForPointerType(pointerType: string): number {
  if (pointerType === 'touch') return TOUCH_THRESHOLD_PX;
  if (pointerType === 'pen') return PEN_THRESHOLD_PX;
  return MOUSE_THRESHOLD_PX;
}

export function defaultMaxDurationForPointerType(pointerType: string): number {
  if (pointerType === 'touch' || pointerType === 'pen') return DEFAULT_TOUCH_MAX_DURATION_MS;
  return DEFAULT_MOUSE_MAX_DURATION_MS;
}

export function createPointerGesture(
  event: Pick<PointerEvent, 'pointerId' | 'pointerType' | 'clientX' | 'clientY'>,
  downHit: PointerHitTarget = { kind: 'background', id: null },
  domTargetId: string | null = null,
  startCameraPose: GestureCameraPose | null = null,
  movementThresholdPx?: number
): PointerGestureState {
  return {
    pointerId: event.pointerId,
    pointerType: event.pointerType || 'mouse',
    startClientX: event.clientX,
    startClientY: event.clientY,
    lastClientX: event.clientX,
    lastClientY: event.clientY,
    startTime: typeof performance !== 'undefined' ? performance.now() : Date.now(),
    maxDistance: 0,
    controlsMoved: false,
    cancelled: false,
    downHit,
    domTargetId,
    startCameraPose,
    movementThresholdPx
  };
}

export function updatePointerGestureMove(
  gesture: PointerGestureState,
  event: Pick<PointerEvent, 'clientX' | 'clientY'>
): void {
  gesture.lastClientX = event.clientX;
  gesture.lastClientY = event.clientY;
  const dx = event.clientX - gesture.startClientX;
  const dy = event.clientY - gesture.startClientY;
  gesture.maxDistance = Math.max(gesture.maxDistance, Math.hypot(dx, dy));
}

export function cameraPoseDeltaExceedsDrag(
  start: GestureCameraPose | null | undefined,
  current: GestureCameraPose | null | undefined
): boolean {
  if (!start || !current) return false;
  const dAz = Math.abs(current.azimuth - start.azimuth);
  const az = Math.min(dAz, Math.abs(dAz - Math.PI * 2));
  if (az > CAMERA_DRAG_AZIMUTH_EPSILON) return true;
  if (Math.abs(current.elevation - start.elevation) > CAMERA_DRAG_ELEVATION_EPSILON) return true;
  if (Math.abs(current.distance - start.distance) > CAMERA_DRAG_DISTANCE_EPSILON) return true;
  return false;
}

export function markGestureCameraDragIfNeeded(
  gesture: PointerGestureState,
  currentPose: GestureCameraPose
): void {
  if (cameraPoseDeltaExceedsDrag(gesture.startCameraPose, currentPose)) {
    gesture.controlsMoved = true;
  }
}

export function samePointerHit(a: PointerHitTarget, b: PointerHitTarget): boolean {
  if (a.kind === 'background' && b.kind === 'background') return true;
  return a.kind === b.kind && a.id !== null && a.id === b.id;
}

function resolveMovementThreshold(gesture: PointerGestureState, options: ActivatePointerGestureOptions): number {
  if (options.movementThresholdPx !== undefined) return options.movementThresholdPx;
  if (gesture.movementThresholdPx !== undefined) return gesture.movementThresholdPx;
  return dragThresholdForPointerType(gesture.pointerType);
}

/**
 * Gerçek seçim / tap için tek kapı.
 * OrbitControls `start` tek başına iptal nedeni değildir — `controlsMoved` yalnız
 * gerçek pointer eşiği veya anlamlı kamera delta sonrası true olmalı.
 */
export function shouldActivatePointerGesture(
  gesture: PointerGestureState | null | undefined,
  upEvent: Pick<PointerEvent, 'pointerId' | 'button' | 'pointerType'>,
  upHit: PointerHitTarget,
  options: ActivatePointerGestureOptions = {}
): boolean {
  if (!gesture || gesture.cancelled) return false;
  if (gesture.pointerId !== upEvent.pointerId) return false;
  if (upEvent.button !== 0 && upEvent.button !== undefined) return false;
  if (gesture.controlsMoved) return false;
  if (options.multiTouch) return false;

  const threshold = resolveMovementThreshold(gesture, options);
  if (gesture.maxDistance > threshold) return false;

  const maxDuration =
    options.maxDurationMs ?? defaultMaxDurationForPointerType(gesture.pointerType);
  const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
  if (now - gesture.startTime > maxDuration) return false;

  // Background → mağaza / farklı hedefler seçilmez
  if (gesture.downHit.kind === 'background' && upHit.kind !== 'background') return false;
  if (upHit.kind === 'background') return false;
  if (!samePointerHit(gesture.downHit, upHit)) return false;

  return true;
}

/** DOM marker (POI/kiosk/label) kısa tap — down/up aynı öğe ailesinde. */
export function shouldActivateDomPointerGesture(
  gesture: PointerGestureState | null | undefined,
  upEvent: Pick<PointerEvent, 'pointerId' | 'button'>,
  options: ActivatePointerGestureOptions = {}
): boolean {
  if (!gesture || gesture.cancelled) return false;
  if (gesture.pointerId !== upEvent.pointerId) return false;
  if (upEvent.button !== 0 && upEvent.button !== undefined) return false;
  if (gesture.controlsMoved) return false;
  if (options.multiTouch) return false;

  const threshold = resolveMovementThreshold(gesture, options);
  if (gesture.maxDistance > threshold) return false;

  const maxDuration =
    options.maxDurationMs ?? defaultMaxDurationForPointerType(gesture.pointerType);
  const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
  if (now - gesture.startTime > maxDuration) return false;

  return true;
}
