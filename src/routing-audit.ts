import { findRoute, validateRoutingGraphShape } from './routing';
import type { RouteEdge, RouteNode, RoutingGraph } from './routing-types';
import type { MapDocumentV2 } from './types';
import {
  buildNavigableFloorGeometry,
  validateNavigableSegment,
  type NavigableFloorGeometry
} from './navigable-geometry';
import {
  buildWalkableContext,
  validateEntrancePoint,
  validateRouteEdge,
  type WalkableContext
} from './walkable';

export interface RoutingAuditInvalidEdge {
  edgeId: string;
  reason: string;
}

export interface RoutingAudit {
  valid: boolean;
  invalidEdges: RoutingAuditInvalidEdge[];
  edgesLeavingWalkableArea: string[];
  edgesCrossingVoids: string[];
  edgesCrossingWalls: string[];
  edgesCrossingRailings: string[];
  edgesCrossingSpaces: string[];
  insufficientClearanceEdges: string[];
  unreachableEntrances: string[];
  orphanNodes: string[];
  duplicateEdges: string[];
  walkableCoverageWarnings: string[];
}

export interface AuditRoutingGraphOptions {
  floorId?: string;
  clearance?: number;
  kioskNodeId?: string;
}

function edgeKey(from: string, to: string): string {
  return from < to ? `${from}|${to}` : `${to}|${from}`;
}

function classifyInvalid(
  edgeId: string,
  reason: string,
  buckets: {
    leaving: string[];
    voids: string[];
    walls: string[];
    railings: string[];
    spaces: string[];
    clearance: string[];
  }
): void {
  const lower = reason.toLowerCase();
  if (lower.includes('void') || lower.includes('atrium')) buckets.voids.push(edgeId);
  else if (lower.includes('railing')) buckets.railings.push(edgeId);
  else if (lower.includes('wall')) buckets.walls.push(edgeId);
  else if (lower.includes('store') || lower.includes('unit') || lower.includes('space')) {
    buckets.spaces.push(edgeId);
  } else if (lower.includes('clearance')) buckets.clearance.push(edgeId);
  else if (lower.includes('walkable')) buckets.leaving.push(edgeId);
  else buckets.leaving.push(edgeId);
}

export function filterGraphToWalkableEdges(
  graph: RoutingGraph,
  contextByFloor: ReadonlyMap<string, WalkableContext>,
  options: {
    minimumClearance?: number;
    navigableByFloor?: ReadonlyMap<string, NavigableFloorGeometry>;
  } = {}
): { graph: RoutingGraph; invalidEdges: RoutingAuditInvalidEdge[] } {
  const nodes = new Map(graph.nodes.map((node) => [node.id, node]));
  const invalidEdges: RoutingAuditInvalidEdge[] = [];
  const edges: RouteEdge[] = [];

  for (const edge of graph.edges) {
    if (edge.status === 'inactive') {
      edges.push(edge);
      continue;
    }
    const from = nodes.get(edge.from);
    const to = nodes.get(edge.to);
    if (!from || !to) {
      invalidEdges.push({ edgeId: edge.id, reason: 'Unknown nodes.' });
      continue;
    }
    if (from.floorId !== to.floorId) {
      if (from.kind !== 'connector' && to.kind !== 'connector') {
        invalidEdges.push({ edgeId: edge.id, reason: 'Cross-floor edge without connector.' });
        continue;
      }
      edges.push(edge);
      continue;
    }
    const navigable = options.navigableByFloor?.get(from.floorId);
    const allowEntranceSpaceIds = [from.spaceId, to.spaceId].filter(Boolean) as string[];
    if (navigable) {
      const validation = validateNavigableSegment(from.position, to.position, navigable, {
        allowEntranceSpaceIds,
        sourceStage: 'graph'
      });
      if (!validation.valid) {
        invalidEdges.push({ edgeId: edge.id, reason: validation.reason ?? 'Invalid edge.' });
        continue;
      }
      edges.push(edge);
      continue;
    }
    const context = contextByFloor.get(from.floorId);
    if (!context) {
      invalidEdges.push({ edgeId: edge.id, reason: `No walkable context for floor "${from.floorId}".` });
      continue;
    }
    const validation = validateRouteEdge(from.position, to.position, context, {
      minimumClearance: options.minimumClearance ?? context.clearance,
      allowEntranceSpaceIds
    });
    if (!validation.valid) {
      invalidEdges.push({ edgeId: edge.id, reason: validation.reason ?? 'Invalid edge.' });
      continue;
    }
    edges.push(edge);
  }

  return { graph: { nodes: graph.nodes, edges }, invalidEdges };
}

export function auditRoutingGraph(document: MapDocumentV2, floorId?: string): RoutingAudit {
  const graph = document.routingGraph;
  const empty: RoutingAudit = {
    valid: false,
    invalidEdges: [],
    edgesLeavingWalkableArea: [],
    edgesCrossingVoids: [],
    edgesCrossingWalls: [],
    edgesCrossingRailings: [],
    edgesCrossingSpaces: [],
    insufficientClearanceEdges: [],
    unreachableEntrances: [],
    orphanNodes: [],
    duplicateEdges: [],
    walkableCoverageWarnings: ['Routing graph is missing.']
  };
  if (!graph) return empty;

  const shapeErrors = validateRoutingGraphShape(graph);
  const duplicateEdges: string[] = [];
  const seenPairs = new Map<string, string>();
  const edgeIds = new Set<string>();
  for (const edge of graph.edges) {
    if (edgeIds.has(edge.id)) duplicateEdges.push(edge.id);
    edgeIds.add(edge.id);
    const key = edgeKey(edge.from, edge.to);
    const existing = seenPairs.get(key);
    if (existing && existing !== edge.id) duplicateEdges.push(edge.id);
    else seenPairs.set(key, edge.id);
  }

  const floors = floorId ? [floorId] : [...new Set(graph.nodes.map((node) => node.floorId))];
  const contextByFloor = new Map(floors.map((id) => [id, buildWalkableContext(document, id)] as const));
  const navigableByFloor = new Map(
    floors.map((id) => [id, buildNavigableFloorGeometry(document, id)] as const)
  );

  const nodeMap = new Map(graph.nodes.map((node) => [node.id, node]));
  const scopedGraph: RoutingGraph = floorId
    ? {
        nodes: graph.nodes.filter((node) => node.floorId === floorId),
        edges: graph.edges.filter((edge) => {
          const from = nodeMap.get(edge.from);
          const to = nodeMap.get(edge.to);
          return Boolean(from && to && from.floorId === floorId && to.floorId === floorId);
        })
      }
    : graph;

  const { invalidEdges } = filterGraphToWalkableEdges(scopedGraph, contextByFloor, { navigableByFloor });
  for (const error of shapeErrors) {
    invalidEdges.push({ edgeId: '*', reason: error });
  }

  const buckets = {
    leaving: [] as string[],
    voids: [] as string[],
    walls: [] as string[],
    railings: [] as string[],
    spaces: [] as string[],
    clearance: [] as string[]
  };
  for (const item of invalidEdges) {
    if (item.edgeId === '*') continue;
    classifyInvalid(item.edgeId, item.reason, buckets);
  }

  const connected = new Set<string>();
  for (const edge of scopedGraph.edges) {
    if (edge.status === 'inactive') continue;
    if (invalidEdges.some((item) => item.edgeId === edge.id)) continue;
    connected.add(edge.from);
    connected.add(edge.to);
  }
  const orphanNodes = scopedGraph.nodes
    .filter((node) => !connected.has(node.id) && scopedGraph.nodes.length > 1)
    .map((node) => node.id);

  const kiosk = (document.kiosks ?? []).find((item) => item.status !== 'inactive');
  const startNodeId = kiosk?.routeNodeId ?? graph.nodes.find((node) => node.kind === 'kiosk')?.id;
  const filtered = filterGraphToWalkableEdges(scopedGraph, contextByFloor, { navigableByFloor }).graph;
  const unreachableEntrances: string[] = [];
  const entrances = graph.nodes.filter(
    (node) => node.kind === 'entrance' && (!floorId || node.floorId === floorId)
  );
  for (const entrance of entrances) {
    if (!startNodeId) {
      unreachableEntrances.push(entrance.id);
      continue;
    }
    // Multifloor reachability: aynı kattaysa filtered; değilse full navigable graph
    if (entrance.floorId === (nodeMap.get(startNodeId)?.floorId ?? '')) {
      const route = findRoute(filtered, { fromNodeId: startNodeId, toNodeId: entrance.id });
      if (route.status !== 'success') unreachableEntrances.push(entrance.id);
    }
  }

  const walkableCoverageWarnings: string[] = [];
  for (const [id, context] of contextByFloor) {
    if (!context.walkable.length) {
      walkableCoverageWarnings.push(`Floor "${id}" has no walkable/common-area surfaces.`);
    }
  }

  for (const entrance of entrances) {
    const space = document.spaces.find((item) => item.id === entrance.spaceId);
    const context = contextByFloor.get(entrance.floorId);
    if (!space || !context) continue;
    const check = validateEntrancePoint(entrance.position, space, context);
    if (!check.valid) {
      walkableCoverageWarnings.push(`Entrance "${entrance.id}": ${check.reason}`);
    }
  }

  const uniqueDuplicates = [...new Set(duplicateEdges)];
  /** Navigability-first: void/wall/space/clearance temizliği. Orphan/unreachable uyarıdır. */
  const valid =
    invalidEdges.filter((item) => item.edgeId !== '*').length === 0 && uniqueDuplicates.length === 0;

  return {
    valid,
    invalidEdges,
    edgesLeavingWalkableArea: [...new Set(buckets.leaving)],
    edgesCrossingVoids: [...new Set(buckets.voids)],
    edgesCrossingWalls: [...new Set(buckets.walls)],
    edgesCrossingRailings: [...new Set(buckets.railings)],
    edgesCrossingSpaces: [...new Set(buckets.spaces)],
    insufficientClearanceEdges: [...new Set(buckets.clearance)],
    unreachableEntrances,
    orphanNodes,
    duplicateEdges: uniqueDuplicates,
    walkableCoverageWarnings
  };
}

export function activeWalkableGraph(document: MapDocumentV2): RoutingGraph | null {
  if (!document.routingGraph) return null;
  const floors = [...new Set(document.routingGraph.nodes.map((node) => node.floorId))];
  const contextByFloor = new Map(floors.map((id) => [id, buildWalkableContext(document, id)] as const));
  const navigableByFloor = new Map(
    floors.map((id) => [id, buildNavigableFloorGeometry(document, id)] as const)
  );
  return filterGraphToWalkableEdges(document.routingGraph, contextByFloor, { navigableByFloor }).graph;
}

export function listInvalidEdgeIds(document: MapDocumentV2, floorId?: string): Set<string> {
  const audit = auditRoutingGraph(document, floorId);
  return new Set(audit.invalidEdges.map((item) => item.edgeId).filter((id) => id !== '*'));
}

export type { RouteNode };
