import type { Point2D } from './types';
import type { ConnectorKind } from './poi-types';
import type { RouteInstruction, RoutePoint, RouteResult } from './routing-types';

export type RouteAccessibilityMode = 'standard' | 'accessible';

export type RoutePreference =
  | 'fastest'
  | 'accessible'
  | 'avoid-elevators'
  | 'avoid-stairs';

export type RouteEndpoint =
  | { type: 'kiosk'; kioskId: string; nodeId: string; floorId: string; label?: string }
  | {
      type: 'store';
      storeId: string;
      nodeId: string;
      floorId: string;
      spaceId?: string;
      entranceId?: string;
      entrancePoint?: import('./types').Point2D;
      label: string;
    }
  | { type: 'poi'; poiId: string; nodeId: string; floorId: string; label: string }
  | { type: 'node'; nodeId: string; floorId: string; label?: string };

export type FloorWalkingLeg = {
  kind: 'walk';
  id: string;
  floorId: string;
  fromNodeId: string;
  toNodeId: string;
  nodeIds: string[];
  points: RoutePoint[];
  distanceMeters: number;
  instructions: RouteInstruction[];
  /** Corridor node → entrance point portal (visual only; A* toNodeId değişmez). */
  portalToEntrance?: import('./types').Point2D;
};

export type VerticalTransferLeg = {
  kind: 'vertical-transfer';
  id: string;
  connectorId: string;
  shaftId?: string;
  connectorType: ConnectorKind;
  fromFloorId: string;
  toFloorId: string;
  fromNodeId: string;
  toNodeId: string;
  traversedFloorIds: string[];
  stopFloorIds: string[];
  direction: 'up' | 'down';
  accessible: boolean;
  estimatedDurationSeconds?: number;
};

export type ArrivalLeg = {
  kind: 'arrival';
  id: string;
  floorId: string;
  destinationId: string;
  destinationType: 'space' | 'poi' | 'node';
};

export type RouteJourneyLeg = FloorWalkingLeg | VerticalTransferLeg | ArrivalLeg;

export type RouteJourney = {
  id: string;
  start: RouteEndpoint;
  destination: RouteEndpoint;
  legs: RouteJourneyLeg[];
  totalDistanceMeters: number;
  estimatedDurationSeconds?: number;
  accessibilityMode: RouteAccessibilityMode;
  preference: RoutePreference;
  /** Route-time policy resolution; never persisted to MapDocument. */
  verticalRouting?: import('./vertical-routing-policy').VerticalConnectorSelection;
  /** Geriye uyum: düzleştirilmiş tek RouteResult görünümü. */
  flattened: RouteResult;
};

export type RouteJourneyFailureReason =
  | 'no-accessible-connector'
  | 'connector-out-of-service'
  | 'unreachable-floor'
  | 'unreachable-destination'
  | 'destination-entrance-missing'
  | 'destination-entrance-invalid'
  | 'missing-graph'
  | 'invalid'
  | 'invalid-leg-continuity'
  | 'preflight-failed'
  | 'no-elevator-route'
  | 'no-escalator-route'
  | 'no-accessible-route'
  | 'no-operational-connector'
  | 'connector-direction-unavailable'
  | 'connector-floor-not-served'
  | 'vertical-route-unreachable';

export type RouteJourneyPlanResult =
  | { status: 'success'; journey: RouteJourney }
  | { status: 'failed'; reason: RouteJourneyFailureReason; message: string };

export type ExtendedRouteInstructionType =
  | 'start'
  | 'continue'
  | 'turn-left'
  | 'turn-right'
  | 'connector-approach'
  | 'go-up'
  | 'go-down'
  | 'pass-floor'
  | 'exit-connector'
  | 'arrive';

export type RouteJourneyPlaybackPhase =
  | 'idle'
  | 'walking'
  | 'connector-arrival'
  | 'transfer-intro'
  | 'vertical-travel'
  | 'intermediate-floor'
  | 'transfer-arrival'
  | 'next-floor-ready'
  | 'destination-arrival'
  | 'paused'
  | 'interrupted';

export type RouteJourneyPlaybackOptions = {
  autoPlay: boolean;
  walkingPauseMs: number;
  connectorArrivalPauseMs: number;
  intermediateFloorPauseMs: number;
  destinationFloorPauseMs: number;
  verticalTravelMsPerFloor: number;
  showTraversedFloors: boolean;
  openIntermediateFloorsForDirectElevator: boolean;
  /** Journey vertical transfer choreography (tenant/view overlay). */
  verticalTransfer?: import('./vertical-transfer-options').PartialVerticalTransferAnimationOptions;
};

export const DEFAULT_ROUTE_JOURNEY_PLAYBACK: RouteJourneyPlaybackOptions = {
  autoPlay: true,
  walkingPauseMs: 500,
  connectorArrivalPauseMs: 500,
  intermediateFloorPauseMs: 900,
  destinationFloorPauseMs: 650,
  verticalTravelMsPerFloor: 2200,
  showTraversedFloors: true,
  openIntermediateFloorsForDirectElevator: false,
  verticalTransfer: undefined
};

export type VerticalTransferVisualization = {
  mode: 'shaft-stack';
  activeConnectorId: string;
  fromFloorId: string;
  toFloorId: string;
  currentFloorId: string;
  progress: number;
};

export type VerticalRouteEdgeMeta = {
  kind: 'vertical';
  connectorId: string;
  shaftId?: string;
  fromFloorId: string;
  toFloorId: string;
  connectorType: ConnectorKind;
  accessible: boolean;
  operationalState: 'open' | 'closed' | 'maintenance';
  transferSeconds: number;
};

/** Edge.userData / distance yanında dikey meta — RouteEdge alanına soft-extend. */
export type RouteEdgeWithVertical = {
  id: string;
  from: string;
  to: string;
  distance?: number;
  bidirectional?: boolean;
  accessible?: boolean;
  status?: 'active' | 'inactive';
  vertical?: VerticalRouteEdgeMeta;
};

export function isVerticalEdge(edge: { vertical?: VerticalRouteEdgeMeta }): edge is RouteEdgeWithVertical & {
  vertical: VerticalRouteEdgeMeta;
} {
  return Boolean(edge.vertical && edge.vertical.kind === 'vertical');
}

export function pointDistance(a: Point2D, b: Point2D): number {
  return Math.hypot(b[0] - a[0], b[1] - a[1]);
}
