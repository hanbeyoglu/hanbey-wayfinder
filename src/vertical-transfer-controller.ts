import { Vector3 } from 'three';
import type { Point2D } from './types';
import type { CameraPose } from './route-animation-options';
import { mapPointToWorld } from './scene-math';
import type { ResolvedEscalatorBand } from './escalator-band';
import type {
  EscalatorTransferPhase,
  ElevatorTransferPhase,
  FloorTransitionContext,
  VerticalTransferAnimationOptions,
  VerticalTransferSemanticCue
} from './vertical-transfer-options';
import type { RouteJourneyPlaybackPhase } from './route-journey-types';
import type { ConnectorKind } from './poi-types';

export type VerticalTransferSample = {
  context: FloorTransitionContext;
  phase: EscalatorTransferPhase | ElevatorTransferPhase;
  progress: number;
  cameraPosition: Vector3;
  cameraTarget: Vector3;
  fromFloorOpacity: number;
  toFloorOpacity: number;
  bandHighlight: number;
  otherBandDim: number;
  cue: VerticalTransferSemanticCue | null;
  /** true → hedef kata setFloor(animate:false) uygulanmalı */
  commitTargetFloor: boolean;
  /** true → sonraki walk leg’e izin */
  nextLegReady: boolean;
};

function easeInOut(t: number): number {
  const x = Math.min(1, Math.max(0, t));
  return x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2;
}

function mix(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function mixVec(a: Vector3, b: Vector3, t: number, out = new Vector3()): Vector3 {
  return out.set(mix(a.x, b.x, t), mix(a.y, b.y, t), mix(a.z, b.z, t));
}

function worldOnBand(point: Point2D, elevation: number, markerLift = 0.35): Vector3 {
  return mapPointToWorld(point, elevation + markerLift);
}

function isometricOffset(distance: number, yaw = 0.85, pitch = 0.55): Vector3 {
  const horiz = Math.cos(pitch) * distance;
  return new Vector3(Math.sin(yaw) * horiz, Math.sin(pitch) * distance, Math.cos(yaw) * horiz);
}

export function mapPlaybackPhaseToEscalatorPhase(
  phase: RouteJourneyPlaybackPhase,
  progress: number
): { phase: EscalatorTransferPhase; localProgress: number } {
  if (phase === 'connector-arrival') {
    return { phase: 'approach-settle', localProgress: progress };
  }
  if (phase === 'transfer-intro') {
    return { phase: progress < 0.45 ? 'boarding-focus' : 'direction-cue', localProgress: progress };
  }
  if (phase === 'vertical-travel' || phase === 'intermediate-floor') {
    return { phase: 'escalator-travel', localProgress: progress };
  }
  if (phase === 'transfer-arrival') {
    return { phase: 'target-landing', localProgress: progress };
  }
  if (phase === 'next-floor-ready') {
    return { phase: 'floor-reveal', localProgress: progress };
  }
  return { phase: 'idle', localProgress: 1 };
}

export function mapPlaybackPhaseToElevatorPhase(
  phase: RouteJourneyPlaybackPhase,
  progress: number,
  hasPassedCue: boolean
): { phase: ElevatorTransferPhase; localProgress: number } {
  if (phase === 'connector-arrival') {
    return { phase: 'elevator-arrival', localProgress: progress };
  }
  if (phase === 'transfer-intro') {
    return { phase: 'door-shaft-focus', localProgress: progress };
  }
  if (phase === 'intermediate-floor') {
    return { phase: 'passed-floor-cue', localProgress: progress };
  }
  if (phase === 'vertical-travel') {
    return {
      phase: hasPassedCue ? 'vertical-stack' : 'vertical-stack',
      localProgress: progress
    };
  }
  if (phase === 'transfer-arrival' || phase === 'next-floor-ready') {
    return { phase: 'destination-floor-arrival', localProgress: progress };
  }
  return { phase: 'idle', localProgress: 1 };
}

export type SampleEscalatorTransferInput = {
  playbackPhase: RouteJourneyPlaybackPhase;
  phaseProgress: number;
  band: ResolvedEscalatorBand;
  fromElevation: number;
  toElevation: number;
  connectorType: ConnectorKind;
  options: VerticalTransferAnimationOptions;
  cameraSeed: CameraPose;
  /** Route camera zaten boarding kadrajındaysa settle atla. */
  skipBoardingSettle?: boolean;
};

export function sampleEscalatorTransfer(input: SampleEscalatorTransferInput): VerticalTransferSample {
  const { band, fromElevation, toElevation, options, cameraSeed } = input;
  const mapped = mapPlaybackPhaseToEscalatorPhase(input.playbackPhase, input.phaseProgress);
  const t = easeInOut(mapped.localProgress);
  const goingUp = toElevation >= fromElevation;
  const lowerY = Math.min(fromElevation, toElevation);
  const upperY = Math.max(fromElevation, toElevation);

  const boarding = worldOnBand(band.boardingPoint, fromElevation, 0.2);
  const lower = worldOnBand(band.lowerLandingCenter, fromElevation, 0.15);
  const upper = worldOnBand(band.upperLandingCenter, toElevation, 0.15);
  const approach = worldOnBand(band.approachPoint, fromElevation, 0.15);

  const seedPos = new Vector3(cameraSeed.position[0], cameraSeed.position[1], cameraSeed.position[2]);
  const seedTarget = new Vector3(cameraSeed.target[0], cameraSeed.target[1], cameraSeed.target[2]);

  let cameraTarget = boarding.clone();
  let cameraPosition = seedPos.clone();
  let fromOpacity = 1;
  let toOpacity = 0;
  let bandHighlight = options.highlightSelectedBand ? 1 : 0;
  let otherBandDim = 0.55;
  let cue: VerticalTransferSemanticCue | null = null;
  let commitTargetFloor = false;
  let nextLegReady = false;

  const context: FloorTransitionContext = 'route-escalator-transfer';

  if (mapped.phase === 'approach-settle') {
    if (input.skipBoardingSettle) {
      cameraTarget = seedTarget.clone();
      cameraPosition = seedPos.clone();
    } else {
      cameraTarget = mixVec(seedTarget, mixVec(approach, boarding, 0.5), t);
      const look = isometricOffset(14, 0.9, 0.48);
      cameraPosition = mixVec(seedPos, cameraTarget.clone().add(look), t);
    }
    fromOpacity = 1;
    toOpacity = 0.08;
  } else if (mapped.phase === 'boarding-focus') {
    if (input.skipBoardingSettle) {
      cameraTarget = seedTarget.clone();
      cameraPosition = seedPos.clone();
    } else {
      cameraTarget = mixVec(approach, boarding, 0.35 + 0.5 * t);
      const look = isometricOffset(11, 0.95, 0.42);
      cameraPosition = cameraTarget.clone().add(look);
    }
    bandHighlight = 1;
    otherBandDim = 0.4;
    fromOpacity = 1;
    toOpacity = 0.12;
  } else if (mapped.phase === 'direction-cue') {
    cameraTarget = boarding.clone();
    cameraPosition = boarding.clone().add(isometricOffset(12, 0.95, 0.45));
    cue = {
      kind: 'direction',
      direction: goingUp ? 'up' : 'down',
      fromFloorId: band.fromFloorId,
      toFloorId: band.toFloorId,
      targetFloorId: band.toFloorId,
      connectorType: 'escalator',
      connectorId: band.connectorId,
      bandId: band.bandId,
      progress: mapped.localProgress
    };
    fromOpacity = 1;
    toOpacity = 0.2;
  } else if (mapped.phase === 'escalator-travel') {
    if (options.escalatorMode === 'compact') {
      cameraTarget = mixVec(lower, upper, t);
      cameraPosition = cameraTarget.clone().add(isometricOffset(13, 0.9, 0.5));
    } else {
      // Guided rise: target band centerline, position rises monotonically with elevation
      cameraTarget = mixVec(lower, upper, t);
      const elev = mix(fromElevation, toElevation, t);
      const along = mixVec(
        worldOnBand(band.lowerLandingCenter, elev, 0.2),
        worldOnBand(band.upperLandingCenter, elev, 0.2),
        t
      );
      const look = isometricOffset(12.5, 0.88, 0.5);
      cameraPosition.set(along.x + look.x, elev + look.y, along.z + look.z);
      // Azimuth: keep similar offset direction (no big yaw swing)
    }
    fromOpacity = mix(1, 0.15, t);
    toOpacity = mix(0.15, 1, t);
    bandHighlight = 1;
    otherBandDim = 0.35;
  } else if (mapped.phase === 'target-landing') {
    cameraTarget = mixVec(upper, worldOnBand(band.exitPoint, toElevation, 0.2), t);
    cameraPosition = cameraTarget.clone().add(isometricOffset(12, 0.9, 0.48));
    fromOpacity = mix(0.2, 0, t);
    toOpacity = 1;
    commitTargetFloor = t > 0.35;
    cue = {
      kind: 'arrived',
      direction: goingUp ? 'up' : 'down',
      fromFloorId: band.fromFloorId,
      toFloorId: band.toFloorId,
      targetFloorId: band.toFloorId,
      connectorType: 'escalator',
      connectorId: band.connectorId,
      bandId: band.bandId,
      progress: mapped.localProgress
    };
  } else if (mapped.phase === 'floor-reveal') {
    const corridor = worldOnBand(band.exitPoint, toElevation, 0.15);
    cameraTarget = mixVec(upper, corridor, t);
    cameraPosition = mixVec(
      cameraTarget.clone().add(isometricOffset(12, 0.9, 0.48)),
      cameraTarget.clone().add(isometricOffset(16, 0.85, 0.55)),
      t
    );
    fromOpacity = 0;
    toOpacity = 1;
    commitTargetFloor = true;
    nextLegReady = t > 0.85;
  } else {
    commitTargetFloor = true;
    nextLegReady = true;
    fromOpacity = 0;
    toOpacity = 1;
    cameraTarget = upper;
    cameraPosition = upper.clone().add(isometricOffset(16, 0.85, 0.55));
  }

  // Monotonic Y for travel
  if (mapped.phase === 'escalator-travel') {
    const yStart = fromElevation + 6;
    const yEnd = toElevation + 6;
    cameraPosition.y = mix(yStart, yEnd, t);
    if ((goingUp && cameraPosition.y < yStart - 0.01) || (!goingUp && cameraPosition.y > yStart + 0.01)) {
      cameraPosition.y = mix(yStart, yEnd, t);
    }
  }

  void lowerY;
  void upperY;

  return {
    context,
    phase: mapped.phase,
    progress: mapped.localProgress,
    cameraPosition,
    cameraTarget,
    fromFloorOpacity: fromOpacity,
    toFloorOpacity: toOpacity,
    bandHighlight,
    otherBandDim,
    cue,
    commitTargetFloor,
    nextLegReady
  };
}

export type SampleElevatorTransferInput = {
  playbackPhase: RouteJourneyPlaybackPhase;
  phaseProgress: number;
  connectorId: string;
  fromFloorId: string;
  toFloorId: string;
  fromElevation: number;
  toElevation: number;
  landingPoint: Point2D;
  passedFloorId?: string | null;
  connectorType: ConnectorKind;
  options: VerticalTransferAnimationOptions;
  cameraSeed: CameraPose;
  skipBoardingSettle?: boolean;
};

export function sampleElevatorTransfer(input: SampleElevatorTransferInput): VerticalTransferSample {
  const mapped = mapPlaybackPhaseToElevatorPhase(
    input.playbackPhase,
    input.phaseProgress,
    Boolean(input.passedFloorId)
  );
  const t = easeInOut(mapped.localProgress);
  const goingUp = input.toElevation >= input.fromElevation;
  const landing = worldOnBand(input.landingPoint, input.fromElevation, 0.25);
  const destLanding = worldOnBand(input.landingPoint, input.toElevation, 0.25);
  const seedPos = new Vector3(
    input.cameraSeed.position[0],
    input.cameraSeed.position[1],
    input.cameraSeed.position[2]
  );
  const seedTarget = new Vector3(
    input.cameraSeed.target[0],
    input.cameraSeed.target[1],
    input.cameraSeed.target[2]
  );

  let cameraTarget = landing.clone();
  let cameraPosition = seedPos.clone();
  let fromOpacity = 1;
  let toOpacity = 0;
  let cue: VerticalTransferSemanticCue | null = null;
  let commitTargetFloor = false;
  let nextLegReady = false;

  if (mapped.phase === 'elevator-arrival' || mapped.phase === 'door-shaft-focus') {
    if (input.skipBoardingSettle) {
      cameraTarget = seedTarget.clone();
      cameraPosition = seedPos.clone();
    } else {
      cameraTarget = mixVec(seedTarget, landing, t);
      cameraPosition = mixVec(seedPos, landing.clone().add(isometricOffset(10, 0.7, 0.4)), t);
    }
    cue = {
      kind: 'direction',
      direction: goingUp ? 'up' : 'down',
      fromFloorId: input.fromFloorId,
      toFloorId: input.toFloorId,
      targetFloorId: input.toFloorId,
      connectorType: input.connectorType === 'accessible-elevator' ? 'accessible-elevator' : 'elevator',
      connectorId: input.connectorId,
      progress: mapped.localProgress
    };
    toOpacity = 0.15;
  } else if (mapped.phase === 'passed-floor-cue') {
    const midY = mix(input.fromElevation, input.toElevation, 0.5);
    cameraTarget.set(landing.x, midY + 0.5, landing.z);
    cameraPosition = cameraTarget.clone().add(isometricOffset(18, 0.6, 0.55));
    fromOpacity = 0.45;
    toOpacity = 0.45;
    cue = {
      kind: 'passed-floor',
      direction: goingUp ? 'up' : 'down',
      fromFloorId: input.fromFloorId,
      toFloorId: input.toFloorId,
      targetFloorId: input.toFloorId,
      passedFloorId: input.passedFloorId ?? undefined,
      connectorType: 'elevator',
      connectorId: input.connectorId,
      progress: mapped.localProgress
    };
  } else if (mapped.phase === 'vertical-stack') {
    if (input.options.elevatorMode === 'compact') {
      cameraTarget = mixVec(landing, destLanding, t);
      cameraPosition = cameraTarget.clone().add(isometricOffset(16, 0.65, 0.55));
    } else {
      const elev = mix(input.fromElevation, input.toElevation, t);
      cameraTarget.set(landing.x, elev + 0.4, landing.z);
      cameraPosition = cameraTarget.clone().add(isometricOffset(20, 0.55, 0.58));
      cameraPosition.y = elev + 8;
    }
    fromOpacity = mix(1, 0.2, t);
    toOpacity = mix(0.2, 1, t);
    cue = {
      kind: 'direction',
      direction: goingUp ? 'up' : 'down',
      fromFloorId: input.fromFloorId,
      toFloorId: input.toFloorId,
      targetFloorId: input.toFloorId,
      connectorType: 'elevator',
      connectorId: input.connectorId,
      progress: mapped.localProgress
    };
  } else if (mapped.phase === 'destination-floor-arrival') {
    cameraTarget = mixVec(destLanding, destLanding.clone().add(new Vector3(0, 0, -2)), t);
    cameraPosition = cameraTarget.clone().add(isometricOffset(15, 0.85, 0.5));
    fromOpacity = 0;
    toOpacity = 1;
    commitTargetFloor = true;
    nextLegReady = t > 0.8;
    cue = {
      kind: 'arrived',
      direction: goingUp ? 'up' : 'down',
      fromFloorId: input.fromFloorId,
      toFloorId: input.toFloorId,
      targetFloorId: input.toFloorId,
      connectorType: 'elevator',
      connectorId: input.connectorId,
      progress: mapped.localProgress
    };
  } else {
    commitTargetFloor = true;
    nextLegReady = true;
    toOpacity = 1;
    fromOpacity = 0;
    cameraTarget = destLanding;
    cameraPosition = destLanding.clone().add(isometricOffset(16, 0.85, 0.55));
  }

  return {
    context: 'route-elevator-transfer',
    phase: mapped.phase,
    progress: mapped.localProgress,
    cameraPosition,
    cameraTarget,
    fromFloorOpacity: fromOpacity,
    toFloorOpacity: toOpacity,
    bandHighlight: 0,
    otherBandDim: 1,
    cue,
    commitTargetFloor,
    nextLegReady
  };
}

/** Boarding-focus hedef pose — skip eşiği karşılaştırması için. */
export function computeEscalatorBoardingFocusPose(
  band: ResolvedEscalatorBand,
  fromElevation: number,
  cameraSeed: CameraPose
): CameraPose {
  const approach = worldOnBand(band.approachPoint, fromElevation, 0.15);
  const boarding = worldOnBand(band.boardingPoint, fromElevation, 0.2);
  const target = mixVec(approach, boarding, 0.6);
  const look = isometricOffset(11, 0.95, 0.42);
  const position = target.clone().add(look);
  void cameraSeed;
  return {
    position: [position.x, position.y, position.z],
    target: [target.x, target.y, target.z]
  };
}

/** Development: elevation monotonicity for escalator travel samples. */
export function assertMonotonicElevation(
  samples: readonly number[],
  direction: 'up' | 'down'
): boolean {
  for (let i = 1; i < samples.length; i += 1) {
    const d = samples[i]! - samples[i - 1]!;
    if (direction === 'up' && d < -1e-4) return false;
    if (direction === 'down' && d > 1e-4) return false;
  }
  return true;
}
