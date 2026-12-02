import type { MapDocumentV2 } from './types';
import { resolveFloorElevation } from './floor-elevation';
import type {
  FloorWalkingLeg,
  RouteJourney,
  RouteJourneyFailureReason,
  RouteJourneyLeg,
  VerticalTransferLeg
} from './route-journey-types';

export type PlannedJourneyLegKind = 'walk' | 'vertical-transfer' | 'arrival';

export type PlannedJourneyLeg = {
  readonly index: number;
  readonly kind: PlannedJourneyLegKind;
  readonly fromFloorId: string;
  readonly toFloorId: string;
  readonly renderFloorId: string;
  readonly connectorId?: string;
  readonly nodeIds: readonly string[];
  /** Kaynak journey leg id. */
  readonly sourceLegId: string;
};

export type PlannedRouteJourney = {
  readonly id: string;
  readonly generation: number;
  readonly origin: {
    readonly kioskId?: string;
    readonly floorId: string;
    readonly routeNodeId: string;
  };
  readonly destination: {
    readonly id: string;
    readonly type: 'space' | 'poi' | 'node';
    readonly floorId: string;
    readonly routeNodeId: string;
    readonly entranceId?: string;
    readonly spaceId?: string;
  };
  readonly legs: readonly PlannedJourneyLeg[];
  /** Orijinal runtime journey (freeze’lenmiş). */
  readonly journey: RouteJourney;
};

export type JourneyContinuityIssue = {
  code: string;
  message: string;
  legIndex?: number;
};

export type JourneyContinuityResult =
  | { valid: true }
  | { valid: false; reason: RouteJourneyFailureReason; issues: JourneyContinuityIssue[] };

export type JourneyRuntimeState = {
  originFloorId: string;
  destinationFloorId: string;
  currentPhysicalFloorId: string;
  visibleFloorId: string;
};

export function createJourneyRuntimeState(originFloorId: string, destinationFloorId: string): JourneyRuntimeState {
  return {
    originFloorId,
    destinationFloorId,
    currentPhysicalFloorId: originFloorId,
    visibleFloorId: originFloorId
  };
}

export function deepFreezeJourney<T>(value: T): T {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const child of Object.values(value as object)) {
      deepFreezeJourney(child);
    }
  }
  return value;
}

export function buildPlannedRouteJourney(
  journey: RouteJourney,
  generation: number
): PlannedRouteJourney {
  const originFloorId = journey.start.floorId;
  const originNodeId = journey.start.nodeId;
  const destinationFloorId = journey.destination.floorId;
  const destinationNodeId = journey.destination.nodeId;
  const destinationId =
    journey.destination.type === 'store'
      ? journey.destination.storeId
      : journey.destination.type === 'poi'
        ? journey.destination.poiId
        : journey.destination.nodeId;
  const destinationType =
    journey.destination.type === 'store'
      ? 'space'
      : journey.destination.type === 'poi'
        ? 'poi'
        : 'node';

  const legs: PlannedJourneyLeg[] = journey.legs.map((leg, index) => plannedLegFrom(leg, index));

  const planned: PlannedRouteJourney = {
    id: journey.id,
    generation,
    origin: {
      kioskId: journey.start.type === 'kiosk' ? journey.start.kioskId : undefined,
      floorId: originFloorId,
      routeNodeId: originNodeId
    },
    destination: {
      id: destinationId,
      type: destinationType,
      floorId: destinationFloorId,
      routeNodeId: destinationNodeId,
      entranceId:
        journey.destination.type === 'store' ? journey.destination.entranceId : undefined,
      spaceId: journey.destination.type === 'store' ? journey.destination.spaceId : undefined
    },
    legs,
    journey
  };

  return deepFreezeJourney(planned);
}

function plannedLegFrom(leg: RouteJourneyLeg, index: number): PlannedJourneyLeg {
  if (leg.kind === 'walk') {
    return {
      index,
      kind: 'walk',
      fromFloorId: leg.floorId,
      toFloorId: leg.floorId,
      renderFloorId: leg.floorId,
      nodeIds: [...leg.nodeIds],
      sourceLegId: leg.id
    };
  }
  if (leg.kind === 'vertical-transfer') {
    return {
      index,
      kind: 'vertical-transfer',
      fromFloorId: leg.fromFloorId,
      toFloorId: leg.toFloorId,
      renderFloorId: leg.toFloorId,
      connectorId: leg.connectorId,
      nodeIds: [leg.fromNodeId, leg.toNodeId],
      sourceLegId: leg.id
    };
  }
  return {
    index,
    kind: 'arrival',
    fromFloorId: leg.floorId,
    toFloorId: leg.floorId,
    renderFloorId: leg.floorId,
    nodeIds: [],
    sourceLegId: leg.id
  };
}

/**
 * Playback öncesi leg sürekliliği — elevation ile yön doğrulaması.
 */
export function validateJourneyLegContinuity(
  journey: RouteJourney,
  document: MapDocumentV2
): JourneyContinuityResult {
  const issues: JourneyContinuityIssue[] = [];
  const originFloorId = journey.start.floorId;
  const destinationFloorId = journey.destination.floorId;
  const legs = journey.legs;

  if (!legs.length) {
    issues.push({ code: 'empty-legs', message: 'Journey has no legs.' });
  }

  const first = legs[0];
  if (first) {
    const firstFrom = legFromFloor(first);
    if (firstFrom !== originFloorId) {
      issues.push({
        code: 'first-leg-origin-mismatch',
        message: `First leg fromFloor ${firstFrom} !== origin ${originFloorId}`,
        legIndex: 0
      });
    }
  }

  const last = legs[legs.length - 1];
  if (last) {
    const lastTo = legToFloor(last);
    if (lastTo !== destinationFloorId) {
      issues.push({
        code: 'last-leg-destination-mismatch',
        message: `Last leg toFloor ${lastTo} !== destination ${destinationFloorId}`,
        legIndex: legs.length - 1
      });
    }
  }

  for (let i = 0; i < legs.length; i += 1) {
    const leg = legs[i]!;
    if (leg.kind === 'walk') {
      validateWalkLeg(leg, i, issues);
    } else if (leg.kind === 'vertical-transfer') {
      validateVerticalLeg(leg, i, document, issues);
    }

    if (i < legs.length - 1) {
      const next = legs[i + 1]!;
      const to = legToFloor(leg);
      const from = legFromFloor(next);
      if (to !== from) {
        issues.push({
          code: 'leg-discontinuity',
          message: `Leg ${i} ends on ${to} but leg ${i + 1} starts on ${from}`,
          legIndex: i
        });
      }
    }
  }

  const lastWalk = [...legs].reverse().find((leg): leg is FloorWalkingLeg => leg.kind === 'walk');
  if (lastWalk && lastWalk.toNodeId !== journey.destination.nodeId) {
    issues.push({
      code: 'immutable-destination-violated',
      message: `finalWalkLeg.toNodeId (${lastWalk.toNodeId}) !== journey.destination.nodeId (${journey.destination.nodeId})`
    });
  }

  if (issues.length) {
    return { valid: false, reason: 'invalid', issues };
  }
  return { valid: true };
}

function validateWalkLeg(leg: FloorWalkingLeg, index: number, issues: JourneyContinuityIssue[]): void {
  if (leg.points.some((point) => point.floorId !== leg.floorId)) {
    issues.push({
      code: 'walk-cross-floor-points',
      message: `Walk leg ${index} has points on another floor`,
      legIndex: index
    });
  }
  if (leg.nodeIds.length < 1) {
    issues.push({ code: 'walk-empty-nodes', message: `Walk leg ${index} has no nodes`, legIndex: index });
  }
}

function validateVerticalLeg(
  leg: VerticalTransferLeg,
  index: number,
  document: MapDocumentV2,
  issues: JourneyContinuityIssue[]
): void {
  if (leg.fromFloorId === leg.toFloorId) {
    issues.push({
      code: 'same-floor-vertical',
      message: `Vertical leg ${index} has identical from/to floor ${leg.fromFloorId}`,
      legIndex: index
    });
    return;
  }

  const fromElev = resolveFloorElevation(
    document.floors.find((floor) => floor.id === leg.fromFloorId),
    { floors: document.floors }
  );
  const toElev = resolveFloorElevation(
    document.floors.find((floor) => floor.id === leg.toFloorId),
    { floors: document.floors }
  );
  const expected: 'up' | 'down' = toElev > fromElev ? 'up' : 'down';
  if (leg.direction !== expected) {
    issues.push({
      code: 'vertical-direction-mismatch',
      message: `Vertical leg ${index} direction ${leg.direction} but elevation implies ${expected}`,
      legIndex: index
    });
  }

  const connector = document.connectors?.find((item) => item.id === leg.connectorId);
  if (connector) {
    const served = new Set([
      connector.floorId,
      ...(connector.linkedFloorIds ?? []),
      ...(connector.servedFloorIds ?? [])
    ]);
    // Aynı shaft’taki diğer landing’ler
    if (connector.shaftId) {
      for (const other of document.connectors ?? []) {
        if (other.shaftId === connector.shaftId) served.add(other.floorId);
      }
    }
    if (!served.has(leg.fromFloorId) || !served.has(leg.toFloorId)) {
      issues.push({
        code: 'connector-floor-mismatch',
        message: `Connector ${leg.connectorId} does not serve ${leg.fromFloorId}→${leg.toFloorId}`,
        legIndex: index
      });
    }
  }
}

export function legFromFloor(leg: RouteJourneyLeg): string {
  if (leg.kind === 'walk' || leg.kind === 'arrival') return leg.floorId;
  return leg.fromFloorId;
}

export function legToFloor(leg: RouteJourneyLeg): string {
  if (leg.kind === 'walk' || leg.kind === 'arrival') return leg.floorId;
  return leg.toFloorId;
}

export function walkLegAt(journey: RouteJourney, index: number): FloorWalkingLeg | null {
  const leg = journey.legs[index];
  return leg?.kind === 'walk' ? leg : null;
}

export function verticalLegAt(journey: RouteJourney, index: number): VerticalTransferLeg | null {
  const leg = journey.legs[index];
  return leg?.kind === 'vertical-transfer' ? leg : null;
}
