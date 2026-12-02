import type { MapDocumentV2 } from './types';
import { resolveDocumentConnectors, resolveDocumentPois } from './poi-resolve';
import { connectorIsOpen, type MapConnector } from './poi-types';
import {
  shaftIdForConnector,
  servedFloorsForConnector,
  buildVerticalRouteEdges,
  buildMultiFloorRoutingGraph
} from './vertical-routing';
import { pointDistance } from './route-journey-types';
import { findRoute } from './routing';
import { resolveVerticalRoutingPolicy, type VerticalRoutingMode } from './vertical-routing-policy';

export type MultiFloorRoutingIssue = {
  code: string;
  message: string;
  connectorId?: string;
  edgeId?: string;
  floorId?: string;
};

export type MultiFloorRoutingAudit = {
  valid: boolean;
  issues: MultiFloorRoutingIssue[];
};

export type VerticalPolicyReachability = Record<
  'automatic' | 'elevatorOnly' | 'escalatorOnly' | 'accessible',
  { reachableTargets: string[]; unreachableTargets: string[] }
>;

const ALIGN_TOLERANCE = 2.5;

export function auditMultiFloorRouting(document: MapDocumentV2): MultiFloorRoutingAudit {
  const issues: MultiFloorRoutingIssue[] = [];
  const pois = resolveDocumentPois(document);
  const connectors = resolveDocumentConnectors(document, pois);
  const floorIds = new Set(document.floors.map((f) => f.id));
  const graph = document.routingGraph;

  for (const c of connectors) {
    if (!floorIds.has(c.floorId)) {
      issues.push({
        code: 'missing-floor',
        message: `Connector ${c.id} references missing floor ${c.floorId}`,
        connectorId: c.id,
        floorId: c.floorId
      });
    }
    for (const linked of c.linkedFloorIds ?? []) {
      if (!floorIds.has(linked)) {
        issues.push({
          code: 'missing-linked-floor',
          message: `Connector ${c.id} linkedFloor ${linked} missing`,
          connectorId: c.id,
          floorId: linked
        });
      }
    }
    const served = servedFloorsForConnector(c, connectors);
    for (const s of served) {
      if (!floorIds.has(s)) {
        issues.push({
          code: 'invalid-served-floor',
          message: `Connector ${c.id} servedFloor ${s} missing`,
          connectorId: c.id,
          floorId: s
        });
      }
    }

    if ((c.type === 'escalator' || c.type === 'stairs') && (c.linkedFloorIds?.length ?? 0) > 1) {
      issues.push({
        code: 'non-adjacent-escalator',
        message: `Escalator/stairs ${c.id} should link a single neighbour floor`,
        connectorId: c.id
      });
    }

    if (c.routeNodeId && graph && !graph.nodes.some((n) => n.id === c.routeNodeId)) {
      issues.push({
        code: 'missing-landing',
        message: `Connector ${c.id} routeNodeId ${c.routeNodeId} not in graph`,
        connectorId: c.id
      });
    }
    if (c.role === 'service' && connectorIsOpen(c)) {
      const publicEdges = buildVerticalRouteEdges(document).filter(
        (edge) => edge.vertical?.connectorId === c.id
      );
      if (publicEdges.length) {
        issues.push({
          code: 'non-public-connector-edge',
          message: `Service connector ${c.id} entered the public routing graph`,
          connectorId: c.id
        });
      }
    }
  }

  // Shaft alignment
  const byShaft = new Map<string, MapConnector[]>();
  for (const c of connectors) {
    const shaft = shaftIdForConnector(c);
    const list = byShaft.get(shaft) ?? [];
    list.push(c);
    byShaft.set(shaft, list);
  }
  for (const [shaft, group] of byShaft) {
    if (group.length < 2) continue;
    const ref = group[0]!;
    for (const other of group.slice(1)) {
      const d = pointDistance(ref.point, other.point);
      if (d > ALIGN_TOLERANCE) {
        issues.push({
          code: 'misaligned-shaft',
          message: `Shaft ${shaft} landings misaligned (${d.toFixed(2)})`,
          connectorId: other.id
        });
      }
    }
  }

  // Vertical edges sanity
  const vertical = buildVerticalRouteEdges(document, 'fastest');
  for (const edge of vertical) {
    if (!graph?.nodes.some((n) => n.id === edge.from) || !graph.nodes.some((n) => n.id === edge.to)) {
      issues.push({
        code: 'invalid-vertical-edge',
        message: `Vertical edge ${edge.id} references missing nodes`,
        edgeId: edge.id
      });
    }
    if (!connectorIsOpen(connectors.find((c) => c.id === edge.vertical?.connectorId) ?? { operationalState: 'open' } as MapConnector)) {
      issues.push({
        code: 'closed-connector-edge',
        message: `Vertical edge ${edge.id} uses closed connector`,
        edgeId: edge.id,
        connectorId: edge.vertical?.connectorId
      });
    }
  }

  // Orphan connector nodes
  if (graph) {
    for (const node of graph.nodes) {
      if (node.kind !== 'connector' || !node.connectorId) continue;
      if (!connectors.some((c) => c.id === node.connectorId)) {
        issues.push({
          code: 'orphan-connector-node',
          message: `Node ${node.id} connectorId ${node.connectorId} missing`,
          floorId: node.floorId
        });
      }
    }
  }

  return { valid: issues.length === 0, issues };
}

export function auditVerticalRoutingPolicies(document: MapDocumentV2): VerticalPolicyReachability {
  const modes: Array<[keyof VerticalPolicyReachability, VerticalRoutingMode]> = [
    ['automatic', 'automatic'],
    ['elevatorOnly', 'elevator-only'],
    ['escalatorOnly', 'escalator-only'],
    ['accessible', 'accessible']
  ];
  const source = document.kiosks?.find((kiosk) => kiosk.status !== 'inactive')?.routeNodeId ??
    document.routingGraph?.nodes[0]?.id;
  const targetIds = (document.routingGraph?.nodes ?? [])
    .filter((node) => node.id !== source && node.kind !== 'connector')
    .map((node) => node.id);
  return Object.fromEntries(modes.map(([key, mode]) => {
    const graph = buildMultiFloorRoutingGraph(
      document,
      mode === 'accessible' ? 'accessible' : 'fastest',
      resolveVerticalRoutingPolicy({ mode })
    );
    const reachableTargets: string[] = [];
    const unreachableTargets: string[] = [];
    for (const target of targetIds) {
      const result = graph && source
        ? findRoute(graph, { fromNodeId: source, toNodeId: target, accessible: mode === 'accessible' })
        : { status: 'invalid' as const };
      (result.status === 'success' ? reachableTargets : unreachableTargets).push(target);
    }
    return [key, { reachableTargets, unreachableTargets }];
  })) as VerticalPolicyReachability;
}
