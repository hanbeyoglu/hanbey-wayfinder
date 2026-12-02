export type FloorTransitionContext =
  | 'manual-floor-change'
  | 'building-overview-selection'
  | 'route-elevator-transfer'
  | 'route-escalator-transfer';

export type VerticalTransferAnimationOptions = {
  escalatorMode: 'guided-rise' | 'stack' | 'compact';
  elevatorMode: 'shaft-stack' | 'compact';
  approachDurationMs: number;
  directionCueDurationMs: number;
  travelDurationMsPerFloor: number;
  arrivalDurationMs: number;
  highlightSelectedBand: boolean;
  showConnectorMarker: boolean;
};

export const DEFAULT_VERTICAL_TRANSFER_ANIMATION: VerticalTransferAnimationOptions = {
  escalatorMode: 'guided-rise',
  elevatorMode: 'shaft-stack',
  approachDurationMs: 500,
  directionCueDurationMs: 1100,
  travelDurationMsPerFloor: 1100,
  arrivalDurationMs: 650,
  highlightSelectedBand: true,
  showConnectorMarker: true
};

export type PartialVerticalTransferAnimationOptions = Partial<VerticalTransferAnimationOptions>;

export function normalizeVerticalTransferAnimation(
  partial: PartialVerticalTransferAnimationOptions = {},
  base: VerticalTransferAnimationOptions = DEFAULT_VERTICAL_TRANSFER_ANIMATION
): VerticalTransferAnimationOptions {
  return {
    escalatorMode: partial.escalatorMode ?? base.escalatorMode,
    elevatorMode: partial.elevatorMode ?? base.elevatorMode,
    approachDurationMs: Math.max(0, partial.approachDurationMs ?? base.approachDurationMs),
    directionCueDurationMs: Math.max(0, partial.directionCueDurationMs ?? base.directionCueDurationMs),
    travelDurationMsPerFloor: Math.max(
      200,
      partial.travelDurationMsPerFloor ?? base.travelDurationMsPerFloor
    ),
    arrivalDurationMs: Math.max(0, partial.arrivalDurationMs ?? base.arrivalDurationMs),
    highlightSelectedBand: partial.highlightSelectedBand ?? base.highlightSelectedBand,
    showConnectorMarker: partial.showConnectorMarker ?? base.showConnectorMarker
  };
}

export function applyVerticalTransferReducedMotion(
  options: VerticalTransferAnimationOptions,
  prefersReducedMotion: boolean
): VerticalTransferAnimationOptions {
  if (!prefersReducedMotion) return options;
  return {
    ...options,
    escalatorMode: 'compact',
    elevatorMode: 'compact',
    approachDurationMs: Math.min(options.approachDurationMs, 280),
    directionCueDurationMs: Math.min(options.directionCueDurationMs, 500),
    travelDurationMsPerFloor: Math.min(options.travelDurationMsPerFloor, 450),
    arrivalDurationMs: Math.min(options.arrivalDurationMs, 350)
  };
}

export type EscalatorTransferPhase =
  | 'approach-settle'
  | 'boarding-focus'
  | 'direction-cue'
  | 'escalator-travel'
  | 'target-landing'
  | 'floor-reveal'
  | 'idle';

export type ElevatorTransferPhase =
  | 'elevator-arrival'
  | 'door-shaft-focus'
  | 'vertical-stack'
  | 'passed-floor-cue'
  | 'destination-floor-arrival'
  | 'idle';

export type VerticalTransferSemanticCue = {
  kind: 'direction' | 'passed-floor' | 'arrived';
  direction: 'up' | 'down';
  fromFloorId: string;
  toFloorId: string;
  targetFloorId: string;
  passedFloorId?: string;
  connectorType: 'escalator' | 'elevator' | 'accessible-elevator' | 'stairs';
  connectorId: string;
  bandId?: string;
  progress: number;
};
