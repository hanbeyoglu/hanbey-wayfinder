import type { Point2D } from './types';

export type RouteNodeKind = 'path' | 'junction' | 'entrance' | 'kiosk' | 'connector';

export interface RouteNode {
  id: string;
  floorId: string;
  position: Point2D;
  kind: RouteNodeKind;
  spaceId?: string;
  poiId?: string;
  connectorId?: string;
  accessible?: boolean;
}

export interface RouteEdge {
  id: string;
  from: string;
  to: string;
  distance?: number;
  bidirectional?: boolean;
  accessible?: boolean;
  status?: 'active' | 'inactive';
}

export interface RoutingGraph {
  nodes: readonly RouteNode[];
  edges: readonly RouteEdge[];
}

export interface MapKiosk {
  id: string;
  floorId: string;
  position: Point2D;
  heading?: number;
  label?: string;
  routeNodeId: string;
  status?: 'active' | 'inactive';
}

export interface RoutePoint {
  floorId: string;
  position: Point2D;
}

export type RouteInstructionType =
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

export interface RouteInstruction {
  type: RouteInstructionType;
  distance?: number;
  atNodeId?: string;
  label?: string;
}

export interface RouteResult {
  status: 'success' | 'unreachable' | 'invalid';
  nodeIds: string[];
  points: RoutePoint[];
  distance: number;
  instructions?: RouteInstruction[];
  warnings?: string[];
  reason?: string;
}

export interface FindRouteOptions {
  fromNodeId: string;
  toNodeId: string;
  accessible?: boolean;
}

export interface ActiveRouteSnapshot {
  result: RouteResult;
  origin: { type: 'kiosk' | 'node'; kioskId?: string; nodeId: string };
  destination: {
    type: 'store' | 'poi' | 'node';
    storeId?: string;
    spaceId?: string;
    poiId?: string;
    nodeId: string;
    label: string;
    entranceId?: string;
    entrancePoint?: Point2D;
    floorId?: string;
  };
}

export function nodeDistance(a: Point2D, b: Point2D): number {
  return Math.hypot(b[0] - a[0], b[1] - a[1]);
}

export function edgeLength(edge: RouteEdge, nodes: ReadonlyMap<string, RouteNode>): number {
  if (edge.distance !== undefined && Number.isFinite(edge.distance) && edge.distance >= 0) return edge.distance;
  const from = nodes.get(edge.from);
  const to = nodes.get(edge.to);
  if (!from || !to) return Number.POSITIVE_INFINITY;
  return nodeDistance(from.position, to.position);
}
