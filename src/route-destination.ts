import type { MapDocumentV2, MapSpace, Point2D, SpaceEntrance } from './types';
import { nodeDistance, type RouteNode, type RoutingGraph } from './routing-types';
import {
  normalizeSpaceEntrance,
  selectCandidateEntrances,
  validatePortalSegment
} from './space-entrance';
import { buildWalkableContext, validateEntrancePoint } from './walkable';
import { resolveDocumentPois } from './poi-resolve';

export interface DestinationResolution {
  nodeId: string;
  label: string;
  spaceId?: string;
  storeId?: string;
  poiId?: string;
  entranceId?: string;
  entrancePoint?: Point2D;
  floorId?: string;
  resolution?: ResolvedRouteDestination['resolution'];
  warnings: string[];
}

export type ResolveSpaceRouteDestinationOptions = {
  accessible?: boolean;
  preferEntranceId?: string;
};

export type ResolvedRouteDestination = {
  spaceId: string;
  floorId: string;
  entranceId: string;
  entrancePoint: Point2D;
  routeNodeId: string;
  routeNodePoint: Point2D;
  resolution: 'explicit-main' | 'explicit-accessible' | 'legacy-normalized';
};

export type ResolveSpaceRouteDestinationResult =
  | { status: 'success'; destination: ResolvedRouteDestination }
  | {
      status: 'failed';
      reason: 'destination-entrance-missing' | 'destination-entrance-invalid';
      message: string;
    };

function findSpace(document: MapDocumentV2, spaceOrStoreId: string): MapSpace | undefined {
  return document.spaces.find(
    (item) =>
      item.id === spaceOrStoreId ||
      item.externalStoreId === spaceOrStoreId ||
      item.storeId === spaceOrStoreId
  );
}

function findNodeOnFloor(
  graph: RoutingGraph,
  nodeId: string,
  floorId: string
): RouteNode | undefined {
  const node = graph.nodes.find((item) => item.id === nodeId);
  if (!node) return undefined;
  if (node.floorId !== floorId) return undefined;
  return node;
}

function classifyResolution(
  entrance: SpaceEntrance,
  options: ResolveSpaceRouteDestinationOptions
): ResolvedRouteDestination['resolution'] {
  if (options.accessible && (entrance.accessible || entrance.role === 'accessible')) {
    return 'explicit-accessible';
  }
  if (entrance.routeNodeId && entrance.role) return 'explicit-main';
  return 'legacy-normalized';
}

function validateResolvedEntrance(
  document: MapDocumentV2,
  space: MapSpace,
  entrance: SpaceEntrance,
  graph: RoutingGraph
): { ok: true; node: RouteNode } | { ok: false; reason: string } {
  if (!entrance.routeNodeId) {
    return { ok: false, reason: 'Entrance has no routeNodeId.' };
  }
  const node = findNodeOnFloor(graph, entrance.routeNodeId, space.floorId);
  if (!node) {
    return { ok: false, reason: `Route node "${entrance.routeNodeId}" missing or wrong floor.` };
  }
  if (node.kind === 'connector') {
    return { ok: false, reason: 'Connector landing cannot be a store destination.' };
  }
  if (node.spaceId && node.spaceId !== space.id) {
    return { ok: false, reason: `Route node belongs to space "${node.spaceId}".` };
  }
  const context = buildWalkableContext(document, space.floorId);
  const pointCheck = validateEntrancePoint(entrance.point, space, context);
  if (!pointCheck.valid) {
    return { ok: false, reason: pointCheck.reason ?? 'Invalid entrance point.' };
  }
  const portal = validatePortalSegment(node, entrance.point, space, context);
  if (!portal.valid) {
    return { ok: false, reason: portal.reason ?? 'Invalid portal segment.' };
  }
  return { ok: true, node };
}

/**
 * Saf destination resolver — centroid / nearest-node / connector fallback YOK.
 * Geçerli entrance yoksa açık failure.
 */
export function resolveSpaceRouteDestination(
  document: MapDocumentV2,
  spaceId: string,
  options: ResolveSpaceRouteDestinationOptions = {}
): ResolveSpaceRouteDestinationResult {
  const graph = document.routingGraph;
  if (!graph) {
    return {
      status: 'failed',
      reason: 'destination-entrance-missing',
      message: 'Routing graph is missing.'
    };
  }

  const space = findSpace(document, spaceId);
  if (!space) {
    return {
      status: 'failed',
      reason: 'destination-entrance-missing',
      message: `Unknown space "${spaceId}".`
    };
  }

  const normalized = (space.entrances ?? []).map((entrance, index) =>
    normalizeSpaceEntrance(entrance, index, space, graph)
  );
  const workingSpace: MapSpace = { ...space, entrances: normalized };

  let candidates = selectCandidateEntrances(workingSpace, { accessible: options.accessible });
  if (options.preferEntranceId) {
    const preferred = normalized.find((item) => item.id === options.preferEntranceId);
    if (preferred && (preferred.operationalState ?? 'open') !== 'closed') {
      candidates = [preferred, ...candidates.filter((item) => item.id !== preferred.id)];
    }
  }

  if (!candidates.length) {
    return {
      status: 'failed',
      reason: 'destination-entrance-missing',
      message: `No open entrance for space "${space.id}".`
    };
  }

  const failures: string[] = [];
  for (const entrance of candidates) {
    const check = validateResolvedEntrance(document, workingSpace, entrance, graph);
    if (!check.ok) {
      failures.push(`${entrance.id}: ${check.reason}`);
      continue;
    }
    return {
      status: 'success',
      destination: {
        spaceId: space.id,
        floorId: space.floorId,
        entranceId: entrance.id,
        entrancePoint: entrance.point,
        routeNodeId: check.node.id,
        routeNodePoint: check.node.position,
        resolution: classifyResolution(entrance, options)
      }
    };
  }

  return {
    status: 'failed',
    reason: 'destination-entrance-invalid',
    message: failures.join(' ') || `No valid entrance for space "${space.id}".`
  };
}

/** Geriye uyum: storeId → DestinationResolution. Fail-closed (nearest-node yok). */
export function resolveStoreDestination(
  document: MapDocumentV2,
  storeId: string,
  options: ResolveSpaceRouteDestinationOptions = {}
): DestinationResolution | null {
  const resolved = resolveSpaceRouteDestination(document, storeId, options);
  if (resolved.status !== 'success') return null;
  const space = findSpace(document, resolved.destination.spaceId)!;
  return {
    nodeId: resolved.destination.routeNodeId,
    label: space.label,
    spaceId: space.id,
    storeId: space.externalStoreId ?? space.storeId,
    entranceId: resolved.destination.entranceId,
    entrancePoint: resolved.destination.entrancePoint,
    floorId: resolved.destination.floorId,
    resolution: resolved.destination.resolution,
    warnings: []
  };
}

export function resolvePoiDestination(
  document: MapDocumentV2,
  poiId: string
): DestinationResolution | null {
  const graph = document.routingGraph;
  if (!graph) return null;
  const pois = resolveDocumentPois(document);
  const poi = pois.find((item) => item.id === poiId);
  if (!poi) return null;

  const linked = graph.nodes.find((node) => node.poiId === poi.id && node.floorId === poi.floorId);
  if (linked && linked.kind !== 'connector') {
    return {
      nodeId: linked.id,
      label: poi.label,
      poiId: poi.id,
      spaceId: poi.spaceId,
      floorId: poi.floorId,
      warnings: []
    };
  }

  if (poi.spaceId) {
    const spaceResolved = resolveSpaceRouteDestination(document, poi.spaceId);
    if (spaceResolved.status === 'success') {
      return {
        nodeId: spaceResolved.destination.routeNodeId,
        label: poi.label,
        poiId: poi.id,
        spaceId: poi.spaceId,
        floorId: spaceResolved.destination.floorId,
        entranceId: spaceResolved.destination.entranceId,
        entrancePoint: spaceResolved.destination.entrancePoint,
        resolution: spaceResolved.destination.resolution,
        warnings: []
      };
    }
  }

  // POI için yalnız aynı kattaki dedicated non-connector node; centroid nearest YOK.
  return null;
}

export function emptyRoutingGraph(): RoutingGraph {
  return { nodes: [], edges: [] };
}

/** Test/debug yardımcısı — centroid nearest fallback’in bilinçli olarak yokluğunu doğrular. */
export function debugNearestNodeDistance(
  nodes: readonly RouteNode[],
  point: Point2D,
  floorId: string
): { nodeId: string; distance: number } | null {
  let best: RouteNode | undefined;
  let bestDist = Number.POSITIVE_INFINITY;
  for (const node of nodes) {
    if (node.floorId !== floorId) continue;
    const dist = nodeDistance(node.position, point);
    if (dist < bestDist) {
      best = node;
      bestDist = dist;
    }
  }
  return best ? { nodeId: best.id, distance: bestDist } : null;
}
