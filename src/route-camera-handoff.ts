import type { CameraPose } from './route-camera-options';

/** Route camera travel sonu davranışı. */
export type RouteCameraEndBehavior = 'arrival-focus' | 'handoff-required';

export type CameraPoseDelta = {
  positionDistance: number;
  targetDistance: number;
  azimuthDiffRad: number;
  polarDiffRad: number;
  distanceRatio: number;
};

export type CameraPoseNearThresholds = {
  /** World metre cinsinden (unitsPerMeter ile çevrilir). */
  positionMeters: number;
  targetMeters: number;
  azimuthDeg: number;
  polarDeg: number;
  /** |dA-dB|/max(dA,dB) */
  distanceRatio: number;
};

export const DEFAULT_BOARDING_SETTLE_SKIP_THRESHOLDS: CameraPoseNearThresholds = {
  positionMeters: 0.35,
  targetMeters: 0.25,
  azimuthDeg: 3,
  polarDeg: 3,
  distanceRatio: 0.05
};

function length3(dx: number, dy: number, dz: number): number {
  return Math.hypot(dx, dy, dz);
}

function sphericalFromPose(pose: CameraPose): { azimuth: number; polar: number; distance: number } {
  const dx = pose.position[0] - pose.target[0];
  const dy = pose.position[1] - pose.target[1];
  const dz = pose.position[2] - pose.target[2];
  const distance = Math.max(1e-6, length3(dx, dy, dz));
  const azimuth = Math.atan2(dx, dz);
  const polar = Math.acos(Math.min(1, Math.max(-1, dy / distance)));
  return { azimuth, polar, distance };
}

function shortestAngleDelta(a: number, b: number): number {
  let d = b - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

export function measureCameraPoseDelta(from: CameraPose, to: CameraPose): CameraPoseDelta {
  const a = sphericalFromPose(from);
  const b = sphericalFromPose(to);
  return {
    positionDistance: length3(
      from.position[0] - to.position[0],
      from.position[1] - to.position[1],
      from.position[2] - to.position[2]
    ),
    targetDistance: length3(
      from.target[0] - to.target[0],
      from.target[1] - to.target[1],
      from.target[2] - to.target[2]
    ),
    azimuthDiffRad: Math.abs(shortestAngleDelta(a.azimuth, b.azimuth)),
    polarDiffRad: Math.abs(a.polar - b.polar),
    distanceRatio: Math.abs(a.distance - b.distance) / Math.max(a.distance, b.distance, 1e-6)
  };
}

/**
 * Boarding settle atlanabilir mi?
 * Eşikler plan birimine `unitsPerMeter` ile çevrilir (1 unit = 1/u metre).
 */
export function shouldSkipBoardingSettle(
  current: CameraPose,
  boardingFocus: CameraPose,
  unitsPerMeter = 1,
  thresholds: CameraPoseNearThresholds = DEFAULT_BOARDING_SETTLE_SKIP_THRESHOLDS
): boolean {
  const u = unitsPerMeter > 0 ? unitsPerMeter : 1;
  const delta = measureCameraPoseDelta(current, boardingFocus);
  const posLimit = thresholds.positionMeters * u;
  const targetLimit = thresholds.targetMeters * u;
  const azLimit = (thresholds.azimuthDeg * Math.PI) / 180;
  const polarLimit = (thresholds.polarDeg * Math.PI) / 180;
  return (
    delta.positionDistance <= posLimit &&
    delta.targetDistance <= targetLimit &&
    delta.azimuthDiffRad <= azLimit &&
    delta.polarDiffRad <= polarLimit &&
    delta.distanceRatio <= thresholds.distanceRatio
  );
}

/** Handoff timeline kaydı — test/debug. */
export type CameraHandoffTimelineEntry = {
  timestamp: number;
  journeyPhase: string | null;
  routeCameraPhase: string | null;
  verticalTransferPhase: string | null;
  cameraOwner: string | null;
  cameraPosition: [number, number, number];
  controlsTarget: [number, number, number];
  azimuth: number;
  polar: number;
  distance: number;
  requestedTargetPose: CameraPose | null;
  poseSource: string;
  easingProgress: number | null;
  cameraWriteCount: number;
  controlsDampingDelta: number;
  activeRafReason: string;
};

export function cameraSpeedFromTimeline(
  entries: readonly CameraHandoffTimelineEntry[]
): number[] {
  const speeds: number[] = [];
  for (let i = 1; i < entries.length; i += 1) {
    const a = entries[i - 1]!;
    const b = entries[i]!;
    const dt = Math.max(1e-3, (b.timestamp - a.timestamp) / 1000);
    const dist = length3(
      b.cameraPosition[0] - a.cameraPosition[0],
      b.cameraPosition[1] - a.cameraPosition[1],
      b.cameraPosition[2] - a.cameraPosition[2]
    );
    speeds.push(dist / dt);
  }
  return speeds;
}

/**
 * Hız profilinde iki ayrı deceleration→idle var mı?
 * Connector yaklaşımında hız bir kez ~0'a inmeli.
 */
export function hasDuplicateDecelerationPeaks(
  speeds: readonly number[],
  options: { idleSpeed?: number; minPeakGap?: number; peakFactor?: number } = {}
): boolean {
  const idle = options.idleSpeed ?? 0.15;
  if (speeds.length < 3) return false;
  let idleCrossings = 0;
  let wasMoving = speeds[0]! > idle;
  for (let i = 1; i < speeds.length; i += 1) {
    const moving = speeds[i]! > idle;
    if (wasMoving && !moving) idleCrossings += 1;
    wasMoving = moving;
  }
  return idleCrossings >= 2;
}
