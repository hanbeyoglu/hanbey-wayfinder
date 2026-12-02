import type { MapDocumentV2, MapFloor } from './types';
import {
  connectorIsOpen,
  normalizeConnectorOperationalState,
  type MapConnector,
  type ConnectorKind
} from './poi-types';
import { resolveDocumentConnectors, resolveDocumentPois } from './poi-resolve';
import { findRoute } from './routing';
import { buildRouteInstructions } from './route-instructions';
import type { RouteEdge, RouteNode, RoutingGraph, RoutePoint } from './routing-types';
import { edgeLength, nodeDistance } from './routing-types';
import { resolveFloorElevation } from './floor-elevation';
import {
  pointDistance,
  type ArrivalLeg,
  type FloorWalkingLeg,
  type RouteEndpoint,
  type RouteJourney,
  type RouteJourneyFailureReason,
  type RouteJourneyPlanResult,
  type RoutePreference,
  type VerticalTransferLeg,
  type RouteEdgeWithVertical,
  type VerticalRouteEdgeMeta
} from './route-journey-types';
import {
  allowedTypesForMode,
  DEFAULT_VERTICAL_COSTS,
  resolveEligibleVerticalConnectors,
  resolveVerticalRoutingCosts,
  resolveVerticalRoutingPolicy,
  verticalTransferSeconds,
  type JourneyCostBreakdown,
  type RouteAlternativeSummary,
  type TenantVerticalRoutingRules,
  type VerticalConnectorSelection,
  type VerticalConnectorType,
  type VerticalRoutingCosts,
  type VerticalRoutingPolicy
} from './vertical-routing-policy';

const ELEVATOR_WAIT_S = 25;
const ACCESSIBLE_ELEVATOR_WAIT_S = 20;
const ESCALATOR_TRANSFER_S = 12;
const STAIRS_TRANSFER_S = 18;
const WALK_SPEED_M_S = 1.2;

export function shaftIdForConnector(connector: MapConnector): string {
  if (connector.shaftId) return connector.shaftId;
  // conn-lift-a-l1 → shaft-lift-a
  const m = /^(conn-(?:lift|esc)-[a-z0-9]+)(?:-|$)/i.exec(connector.id);
  if (m) {
    const base = m[1]!.replace(/-(?:b1|l1|l2|l0)$/i, '');
    return `shaft-${base.replace(/^conn-/, '')}`;
  }
  return `shaft-${connector.id}`;
}

export function servedFloorsForConnector(
  connector: MapConnector,
  group: readonly MapConnector[]
): string[] {
  if (connector.servedFloorIds?.length) return [...connector.servedFloorIds];
  const shaft = shaftIdForConnector(connector);
  const floors = new Set<string>([connector.floorId, ...(connector.linkedFloorIds ?? [])]);
  for (const other of group) {
    if (shaftIdForConnector(other) === shaft) {
      floors.add(other.floorId);
      for (const id of other.linkedFloorIds ?? []) floors.add(id);
    }
  }
  return [...floors];
}

function connectorCostMeters(
  type: ConnectorKind,
  fromElev: number,
  toElev: number,
  transferSeconds: number,
  preference: RoutePreference,
  policy?:VerticalRoutingPolicy,
  costs:VerticalRoutingCosts=DEFAULT_VERTICAL_COSTS,
  connector?:MapConnector,
  tenantRules?:TenantVerticalRoutingRules
): number {
  const vertical = Math.abs(toElev - fromElev);
  const waitMeters = transferSeconds * WALK_SPEED_M_S;
  let base = vertical * 0.35 + waitMeters;
  if (type === 'elevator' || type === 'accessible-elevator') {
    base = vertical * 0.22 + waitMeters * 0.9;
    if (type === 'accessible-elevator' && preference === 'accessible') base *= 0.65;
    if (preference === 'avoid-elevators') base *= 8;
  } else if (type === 'escalator') {
    // Varsayılan: asansör tercih; avoid-elevators’ta yürüyen merdiven cazip
    base = vertical * 2.4 + waitMeters * 1.8;
    if (preference === 'avoid-elevators') base = vertical * 0.45 + waitMeters * 0.4;
    if (preference === 'accessible') return Number.POSITIVE_INFINITY;
  } else if (type === 'stairs') {
    base = vertical * 0.9 + waitMeters * 0.5;
    if (preference === 'accessible' || preference === 'avoid-stairs') return Number.POSITIVE_INFINITY;
  }
  const floors=Math.max(1,Math.round(vertical/3.4));let seconds=verticalTransferSeconds(type,floors,costs);if(connector&&tenantRules?.connectorCostOverrides?.[connector.id]!==undefined)seconds+=tenantRules.connectorCostOverrides[connector.id]!;seconds+=tenantRules?.typeCostOverrides?.[type]??0;if(policy?.preferTypes?.includes(type))seconds=Math.max(0,seconds-8);if(policy?.selectionStrategy==='shortest-walking')return .001+seconds*.000001;if(policy?.selectionStrategy==='fewest-transfers')return 100000+seconds*costs.walkingSpeedMetersPerSecond;return seconds*costs.walkingSpeedMetersPerSecond+base*.05;
}

function defaultTransferSeconds(type: ConnectorKind, connector: MapConnector): number {
  if (typeof connector.transferSeconds === 'number' && connector.transferSeconds >= 0) {
    return connector.transferSeconds;
  }
  if (type === 'accessible-elevator') return ACCESSIBLE_ELEVATOR_WAIT_S;
  if (type === 'elevator') return ELEVATOR_WAIT_S;
  if (type === 'escalator') return ESCALATOR_TRANSFER_S;
  return STAIRS_TRANSFER_S;
}

function floorsAreAdjacent(
  fromId: string,
  toId: string,
  floors: readonly MapFloor[]
): boolean {
  const ordered = [...floors].sort(
    (a, b) => resolveFloorElevation(a, { floors }) - resolveFloorElevation(b, { floors })
  );
  const i = ordered.findIndex((f) => f.id === fromId);
  const j = ordered.findIndex((f) => f.id === toId);
  if (i < 0 || j < 0) return false;
  return Math.abs(i - j) === 1;
}

function directionAllows(
  direction: MapConnector['direction'],
  fromElev: number,
  toElev: number
): boolean {
  if (!direction || direction === 'both') return true;
  if (direction === 'up') return toElev > fromElev;
  if (direction === 'down') return toElev < fromElev;
  return true;
}

/**
 * Connector landing’lerinden dikey edge’ler üretir.
 * Elevator: servedFloorIds arası doğrudan (çift yön).
 * Escalator/stairs: yalnız komşu kat + direction.
 */
export function buildVerticalRouteEdges(
  document: MapDocumentV2,
  preference: RoutePreference = 'fastest',
  policy:VerticalRoutingPolicy=resolveVerticalRoutingPolicy(),
  costs:VerticalRoutingCosts=resolveVerticalRoutingCosts(),
  tenantRules?:TenantVerticalRoutingRules
): RouteEdgeWithVertical[] {
  const pois = resolveDocumentPois(document);
  const connectors = resolveDocumentConnectors(document, pois);
  const byShaft = new Map<string, MapConnector[]>();
  for (const c of connectors) {
    const shaft = shaftIdForConnector(c);
    const list = byShaft.get(shaft) ?? [];
    list.push(c);
    byShaft.set(shaft, list);
  }

  const nodeByConnector = new Map<string, RouteNode>();
  for (const node of document.routingGraph?.nodes ?? []) {
    if (node.connectorId) nodeByConnector.set(node.connectorId, node);
  }

  const edges: RouteEdgeWithVertical[] = [];
  let edgeSeq = 0;

  for (const [shaft, group] of byShaft) {
    const openGroup = group.filter((c) => connectorIsOpen(c));
    if (!openGroup.length) continue;

    // Landing çiftleri — her connector kaydı bir kattaki landing
    for (let i = 0; i < openGroup.length; i += 1) {
      for (let j = i + 1; j < openGroup.length; j += 1) {
        const a = openGroup[i]!;
        const b = openGroup[j]!;
        if (a.floorId === b.floorId) continue;
        const type = a.type;
        const fromElev = resolveFloorElevation(
          document.floors.find((f) => f.id === a.floorId),
          { floors: document.floors }
        );
        const toElev = resolveFloorElevation(
          document.floors.find((f) => f.id === b.floorId),
          { floors: document.floors }
        );

        if (type === 'escalator' || type === 'stairs') {
          if (!floorsAreAdjacent(a.floorId, b.floorId, document.floors)) continue;
        }

        const served = servedFloorsForConnector(a, group);
        if (type === 'elevator' || type === 'accessible-elevator') {
          if (!served.includes(a.floorId) || !served.includes(b.floorId)) continue;
        }

        const nodeA = nodeByConnector.get(a.id) ?? findLandingNode(document, a);
        const nodeB = nodeByConnector.get(b.id) ?? findLandingNode(document, b);
        if (!nodeA || !nodeB) continue;

        const transfer = defaultTransferSeconds(type, a);
        const eligibility=resolveEligibleVerticalConnectors(document,policy,{fromFloorId:a.floorId,toFloorId:b.floorId,tenantRules}),decision=eligibility.decisions.find(item=>item.connectorId===a.id);if(!decision?.eligible)continue;
        const cost = connectorCostMeters(type, fromElev, toElev, transfer, preference,policy,costs,a,tenantRules);
        if (!Number.isFinite(cost)) continue;

        const accessible =
          Boolean(a.accessible && b.accessible) ||
          type === 'accessible-elevator' ||
          (type === 'elevator' && a.accessible !== false && b.accessible !== false);

        if (preference === 'accessible' && !accessible) continue;

        // Direction: her landing’in kendi direction’ı
        const allowAB = directionAllows(a.direction, fromElev, toElev);
        const allowBA = directionAllows(b.direction, toElev, fromElev);

        if (allowAB) {
          edges.push(
            makeVerticalEdge(
              `ve-${++edgeSeq}`,
              nodeA.id,
              nodeB.id,
              cost,
              accessible,
              {
                kind: 'vertical',
                connectorId: a.id,
                shaftId: shaft,
                fromFloorId: a.floorId,
                toFloorId: b.floorId,
                connectorType: type,
                accessible,
                operationalState: normalizeConnectorOperationalState(a.operationalState),
                transferSeconds: transfer
              }
            )
          );
        }
        if (allowBA && (type === 'elevator' || type === 'accessible-elevator' || a.direction === 'both' || !a.direction)) {
          // Escalator: ayrı DOWN kaydı varsa BA onun üzerinden gelir; aynı UP kaydından BA ekleme
          if (type === 'escalator' || type === 'stairs') {
            if (b.direction === 'both' || directionAllows(b.direction, toElev, fromElev)) {
              edges.push(
                makeVerticalEdge(
                  `ve-${++edgeSeq}`,
                  nodeB.id,
                  nodeA.id,
                  cost,
                  accessible,
                  {
                    kind: 'vertical',
                    connectorId: b.id,
                    shaftId: shaft,
                    fromFloorId: b.floorId,
                    toFloorId: a.floorId,
                    connectorType: type,
                    accessible,
                    operationalState: normalizeConnectorOperationalState(b.operationalState),
                    transferSeconds: transfer
                  }
                )
              );
            }
          } else {
            edges.push(
              makeVerticalEdge(
                `ve-${++edgeSeq}`,
                nodeB.id,
                nodeA.id,
                cost,
                accessible,
                {
                  kind: 'vertical',
                  connectorId: b.id,
                  shaftId: shaft,
                  fromFloorId: b.floorId,
                  toFloorId: a.floorId,
                  connectorType: type,
                  accessible,
                  operationalState: normalizeConnectorOperationalState(b.operationalState),
                  transferSeconds: transfer
                }
              )
            );
          }
        }
      }
    }
  }

  return edges;
}

function makeVerticalEdge(
  id: string,
  from: string,
  to: string,
  distance: number,
  accessible: boolean,
  vertical: VerticalRouteEdgeMeta
): RouteEdgeWithVertical {
  return {
    id,
    from,
    to,
    distance,
    bidirectional: false,
    accessible,
    status: 'active',
    vertical
  };
}

function findLandingNode(document: MapDocumentV2, connector: MapConnector): RouteNode | null {
  if (connector.routeNodeId) {
    const hit = document.routingGraph?.nodes.find((n) => n.id === connector.routeNodeId);
    if (hit) return hit;
  }
  const nodes = document.routingGraph?.nodes ?? [];
  let best: RouteNode | null = null;
  let bestD = Infinity;
  for (const node of nodes) {
    if (node.floorId !== connector.floorId) continue;
    if (node.kind !== 'connector' && node.kind !== 'entrance' && node.kind !== 'path') continue;
    const d = pointDistance(node.position, connector.point);
    if (d < bestD && d < 4) {
      bestD = d;
      best = node;
    }
  }
  return best;
}

/** Yatay graph + dikey edge birleşimi. */
export function buildMultiFloorRoutingGraph(
  document: MapDocumentV2,
  preference: RoutePreference = 'fastest',
  policy:VerticalRoutingPolicy=resolveVerticalRoutingPolicy(),
  costs:VerticalRoutingCosts=resolveVerticalRoutingCosts(),
  tenantRules?:TenantVerticalRoutingRules
): RoutingGraph | null {
  if (!document.routingGraph) return null;
  const vertical = buildVerticalRouteEdges(document, preference,policy,costs,tenantRules);
  const edges: RouteEdge[] = [
    ...document.routingGraph.edges,
    ...vertical.map(({ vertical: _v, ...rest }) => rest)
  ];
  // Dikey meta’yı edge üzerinde koru (userData benzeri)
  const withMeta = edges.map((edge) => {
    const v = vertical.find((item) => item.id === edge.id);
    return v ? { ...edge, ...{ vertical: v.vertical } } : edge;
  });
  return {
    nodes: document.routingGraph.nodes,
    edges: withMeta
  };
}

function orderedFloorIdsBetween(
  fromFloorId: string,
  toFloorId: string,
  floors: readonly MapFloor[]
): string[] {
  const ordered = [...floors].sort(
    (a, b) => resolveFloorElevation(a, { floors }) - resolveFloorElevation(b, { floors })
  );
  const i = ordered.findIndex((f) => f.id === fromFloorId);
  const j = ordered.findIndex((f) => f.id === toFloorId);
  if (i < 0 || j < 0) return [];
  const step = i < j ? 1 : -1;
  const ids: string[] = [];
  for (let k = i + step; k !== j; k += step) {
    ids.push(ordered[k]!.id);
  }
  return ids;
}

/**
 * Node path → journey legs (walk / vertical-transfer / arrival).
 */
export function planRouteJourney(input: {
  document: MapDocumentV2;
  fromNodeId: string;
  toNodeId: string;
  start: RouteEndpoint;
  destination: RouteEndpoint;
  preference?: RoutePreference;
  verticalRouting?:Partial<VerticalRoutingPolicy>;
  verticalCosts?:Partial<VerticalRoutingCosts>;
  tenantRules?:TenantVerticalRoutingRules;
}): RouteJourneyPlanResult {
  const preference = input.preference ?? 'fastest';
  const accessible = preference === 'accessible';
  const legacyPreferencePolicy: Partial<VerticalRoutingPolicy> | undefined =
    !input.verticalRouting?.mode && preference === 'accessible'
      ? { mode: 'accessible', requireAccessible: true }
      : !input.verticalRouting?.mode && preference === 'avoid-elevators'
        ? { mode: 'escalator-only' }
        : undefined;
  const policy = resolveVerticalRoutingPolicy(legacyPreferencePolicy, input.verticalRouting);
  const costs = resolveVerticalRoutingCosts(input.verticalCosts);
  const graph = buildMultiFloorRoutingGraph(
    input.document,
    preference,
    policy,
    costs,
    input.tenantRules
  );
  if (!graph) {
    return { status: 'failed', reason: 'missing-graph', message: 'Routing graph is missing.' };
  }

  const result = findRoute(graph, {
    fromNodeId: input.fromNodeId,
    toNodeId: input.toNodeId,
    accessible
  });

  if (result.status !== 'success') {
    const reason = failureReasonForPolicy(input.document, policy, input.tenantRules);
    return {
      status: 'failed',
      reason,
      message: result.reason ?? 'Destination unreachable.'
    };
  }

  const nodeMap = new Map(graph.nodes.map((n) => [n.id, n]));
  const edgeByPair = new Map<string, RouteEdgeWithVertical>();
  for (const edge of graph.edges as RouteEdgeWithVertical[]) {
    edgeByPair.set(`${edge.from}>${edge.to}`, edge);
    if (edge.bidirectional !== false) edgeByPair.set(`${edge.to}>${edge.from}`, edge);
  }

  const legs: RouteJourney['legs'] = [];
  let walkNodes: string[] = [result.nodeIds[0]!];
  let legIndex = 0;

  const flushWalk = (): void => {
    if (walkNodes.length < 2) {
      walkNodes = walkNodes.length ? [walkNodes[walkNodes.length - 1]!] : [];
      return;
    }
    const floorId = nodeMap.get(walkNodes[0]!)?.floorId ?? '';
    const points: RoutePoint[] = walkNodes.map((id) => {
      const n = nodeMap.get(id)!;
      return { floorId: n.floorId, position: n.position };
    });
    let distance = 0;
    for (let i = 0; i < walkNodes.length - 1; i += 1) {
      const a = nodeMap.get(walkNodes[i]!)!;
      const b = nodeMap.get(walkNodes[i + 1]!)!;
      distance += nodeDistance(a.position, b.position);
    }
    const walk: FloorWalkingLeg = {
      kind: 'walk',
      id: `walk-${++legIndex}`,
      floorId,
      fromNodeId: walkNodes[0]!,
      toNodeId: walkNodes[walkNodes.length - 1]!,
      nodeIds: [...walkNodes],
      points,
      distanceMeters: distance,
      instructions: buildRouteInstructions(
        { points, nodeIds: walkNodes, distance },
        { destinationLabel: input.destination.label ?? input.destination.nodeId }
      )
    };
    legs.push(walk);
    walkNodes = [walkNodes[walkNodes.length - 1]!];
  };

  for (let i = 0; i < result.nodeIds.length - 1; i += 1) {
    const fromId = result.nodeIds[i]!;
    const toId = result.nodeIds[i + 1]!;
    const from = nodeMap.get(fromId)!;
    const to = nodeMap.get(toId)!;
    const edge = edgeByPair.get(`${fromId}>${toId}`);

    if (from.floorId !== to.floorId || edge?.vertical) {
      flushWalk();
      const meta = edge?.vertical;
      const fromElev = resolveFloorElevation(
        input.document.floors.find((f) => f.id === from.floorId),
        { floors: input.document.floors }
      );
      const toElev = resolveFloorElevation(
        input.document.floors.find((f) => f.id === to.floorId),
        { floors: input.document.floors }
      );
      const direction: 'up' | 'down' = toElev >= fromElev ? 'up' : 'down';
      const traversed = orderedFloorIdsBetween(from.floorId, to.floorId, input.document.floors);
      const connectorType = meta?.connectorType ?? 'elevator';
      const isDirectElevator = connectorType === 'elevator' || connectorType === 'accessible-elevator';
      const transfer: VerticalTransferLeg = {
        kind: 'vertical-transfer',
        id: `vt-${++legIndex}`,
        connectorId: meta?.connectorId ?? from.connectorId ?? to.connectorId ?? 'unknown',
        shaftId: meta?.shaftId,
        connectorType,
        fromFloorId: from.floorId,
        toFloorId: to.floorId,
        fromNodeId: fromId,
        toNodeId: toId,
        traversedFloorIds: traversed,
        stopFloorIds: isDirectElevator ? [] : traversed,
        direction,
        accessible: meta?.accessible ?? false,
        estimatedDurationSeconds: meta?.transferSeconds
      };
      legs.push(transfer);
      walkNodes = [toId];
    } else {
      walkNodes.push(toId);
    }
  }
  flushWalk();

  const arrival: ArrivalLeg = {
    kind: 'arrival',
    id: `arr-${++legIndex}`,
    floorId: input.destination.floorId,
    destinationId:
      input.destination.type === 'store'
        ? input.destination.storeId
        : input.destination.type === 'poi'
          ? input.destination.poiId
          : input.destination.nodeId,
    destinationType:
      input.destination.type === 'store'
        ? 'space'
        : input.destination.type === 'poi'
          ? 'poi'
          : 'node'
  };
  legs.push(arrival);

  const verticalLegs = legs.filter(
    (leg): leg is VerticalTransferLeg => leg.kind === 'vertical-transfer'
  );
  if (verticalLegs.length > (policy.maxTransfers ?? 4)) {
    return {
      status: 'failed',
      reason: 'vertical-route-unreachable',
      message: `Vertical transfer limit (${policy.maxTransfers ?? 4}) exceeded.`
    };
  }

  const totalDistanceMeters = legs.reduce((sum, leg) => {
    if (leg.kind === 'walk') return sum + leg.distanceMeters;
    return sum;
  }, result.distance * 0); // walk legs already sum horizontal; use result.distance for total
  const total = legs
    .filter((l): l is FloorWalkingLeg => l.kind === 'walk')
    .reduce((s, l) => s + l.distanceMeters, 0);

  const walkingLegs = legs.filter((leg): leg is FloorWalkingLeg => leg.kind === 'walk');
  const walkingSeconds = walkingLegs.map(
    (leg) => leg.distanceMeters / costs.walkingSpeedMetersPerSecond
  );
  const transferTravel = verticalLegs.reduce((sum, leg) => {
    const floorCount = Math.max(1, leg.traversedFloorIds.length + 1);
    const type = leg.connectorType as VerticalConnectorType;
    const totalSeconds = verticalTransferSeconds(type, floorCount, costs);
    const base =
      type === 'elevator' || type === 'accessible-elevator'
        ? costs.elevatorBaseSeconds
        : type === 'escalator'
          ? costs.escalatorBaseSeconds
          : costs.stairsBaseSeconds;
    return { travel: sum.travel + totalSeconds - base, waiting: sum.waiting + base };
  }, { travel: 0, waiting: 0 });
  const connectorChanges = verticalLegs.reduce((count, leg, index) => {
    if (index === 0) return count;
    return count + (verticalLegs[index - 1]!.shaftId !== leg.shaftId ? 1 : 0);
  }, 0);
  const preferencePenalty =
    connectorChanges * costs.transferChangePenaltySeconds +
    verticalLegs.reduce((sum, leg) => {
      const type = leg.connectorType as VerticalConnectorType;
      const connectorOverride = input.tenantRules?.connectorCostOverrides?.[leg.connectorId] ?? 0;
      const typeOverride = input.tenantRules?.typeCostOverrides?.[type] ?? 0;
      const preferenceDiscount = policy.preferTypes?.includes(type) ? -8 : 0;
      return sum + connectorOverride + typeOverride + preferenceDiscount;
    }, 0);
  const cost: JourneyCostBreakdown = {
    initialWalking: walkingSeconds[0] ?? 0,
    verticalTransfers: transferTravel.travel,
    intermediateWalking: walkingSeconds.slice(1, -1).reduce((sum, value) => sum + value, 0),
    destinationWalking: walkingSeconds.length > 1 ? walkingSeconds.at(-1)! : 0,
    waiting: transferTravel.waiting,
    preferencePenalty,
    total: 0
  };
  cost.total =
    cost.initialWalking +
    cost.verticalTransfers +
    cost.intermediateWalking +
    cost.destinationWalking +
    cost.waiting +
    cost.preferencePenalty;
  const selection: VerticalConnectorSelection = {
    connectorIds: verticalLegs.map((leg) => leg.connectorId),
    selectedTypes: verticalLegs.map((leg) => leg.connectorType as VerticalConnectorType),
    requestedMode: input.verticalRouting?.mode ?? policy.mode,
    resolvedMode: policy.mode,
    policyMode: policy.mode,
    strategy: policy.selectionStrategy ?? 'lowest-total-cost',
    cost
  };

  const journey: RouteJourney = {
    id: `journey-${Date.now().toString(36)}`,
    start: input.start,
    destination: input.destination,
    legs,
    totalDistanceMeters: total || result.distance,
    estimatedDurationSeconds: Math.round(cost.total),
    accessibilityMode: accessible ? 'accessible' : 'standard',
    preference,
    verticalRouting: selection,
    flattened: result
  };

  void totalDistanceMeters;
  return { status: 'success', journey };
}

type JourneyPlanInput = Parameters<typeof planRouteJourney>[0];

/** Compares complete journeys, rather than choosing the nearest landing. */
export function planRouteJourneyWithAlternatives(input: JourneyPlanInput): RouteJourneyPlanResult {
  const legacyPreferencePolicy: Partial<VerticalRoutingPolicy> | undefined =
    !input.verticalRouting?.mode && input.preference === 'accessible'
      ? { mode: 'accessible', requireAccessible: true }
      : !input.verticalRouting?.mode && input.preference === 'avoid-elevators'
        ? { mode: 'escalator-only' }
        : undefined;
  const policy = resolveVerticalRoutingPolicy(legacyPreferencePolicy, input.verticalRouting);
  const candidates: RouteJourney[] = [];
  const combined = planRouteJourney(input);
  if (combined.status === 'success') candidates.push(combined.journey);

  for (const type of policy.allowedTypes ?? allowedTypesForMode(policy.mode)) {
    const planned = planRouteJourney({
      ...input,
      verticalRouting: { ...policy, allowedTypes: [type] }
    });
    if (planned.status === 'success') candidates.push(planned.journey);
  }
  if (!candidates.length) return combined;

  const unique = [...new Map(
    candidates.map((journey) => [journey.verticalRouting?.connectorIds.join('>') ?? '', journey])
  ).values()];
  unique.sort((a, b) => compareJourneys(a, b, policy));
  const alternatives = unique.map(journeyAlternativeSummary);
  const selected = unique[0]!;
  return {
    status: 'success',
    journey: {
      ...selected,
      verticalRouting: selected.verticalRouting
        ? { ...selected.verticalRouting, alternatives }
        : undefined
    }
  };
}

function compareJourneys(
  a: RouteJourney,
  b: RouteJourney,
  policy: VerticalRoutingPolicy
): number {
  const aSelection = a.verticalRouting!;
  const bSelection = b.verticalRouting!;
  const strategy = policy.selectionStrategy ?? 'lowest-total-cost';
  const aTransfers = aSelection.connectorIds.length;
  const bTransfers = bSelection.connectorIds.length;
  const primary =
    strategy === 'shortest-walking'
      ? a.totalDistanceMeters - b.totalDistanceMeters
      : strategy === 'fewest-transfers'
        ? aTransfers - bTransfers
        : aSelection.cost.total - bSelection.cost.total;
  return (
    primary ||
    aSelection.cost.total - bSelection.cost.total ||
    a.totalDistanceMeters - b.totalDistanceMeters ||
    aTransfers - bTransfers ||
    aSelection.connectorIds.join('>').localeCompare(bSelection.connectorIds.join('>'))
  );
}

function journeyAlternativeSummary(journey: RouteJourney): RouteAlternativeSummary {
  const selection = journey.verticalRouting!;
  const uniqueTypes = [...new Set(selection.selectedTypes)];
  return {
    id: `route-${selection.connectorIds.join('-') || 'same-floor'}`,
    labelKey:
      uniqueTypes.length === 1 ? `route.by_${uniqueTypes[0]}` : 'route.by_mixed_connectors',
    connectorTypes: [...selection.selectedTypes],
    connectorIds: [...selection.connectorIds],
    totalDistanceMeters: journey.totalDistanceMeters,
    estimatedSeconds: journey.estimatedDurationSeconds ?? Math.round(selection.cost.total),
    transferCount: selection.connectorIds.length
  };
}

function failureReasonForPolicy(
  document: MapDocumentV2,
  policy: VerticalRoutingPolicy,
  tenantRules?: TenantVerticalRoutingRules
): RouteJourneyFailureReason {
  if (policy.mode === 'elevator-only') return 'no-elevator-route';
  if (policy.mode === 'escalator-only') return 'no-escalator-route';
  if (policy.mode === 'accessible' || policy.requireAccessible) return 'no-accessible-route';
  const connectors = resolveDocumentConnectors(document, resolveDocumentPois(document));
  if (
    connectors.length > 0 &&
    connectors.every(
      (connector) =>
        !connectorIsOpen(connector) || tenantRules?.disabledConnectorIds?.includes(connector.id)
    )
  ) {
    return 'no-operational-connector';
  }
  return 'vertical-route-unreachable';
}

export function journeyFlattenedPoints(journey: RouteJourney): RoutePoint[] {
  const points: RoutePoint[] = [];
  for (const leg of journey.legs) {
    if (leg.kind === 'walk') {
      for (const p of leg.points) {
        if (
          !points.length ||
          points[points.length - 1]!.floorId !== p.floorId ||
          points[points.length - 1]!.position[0] !== p.position[0] ||
          points[points.length - 1]!.position[1] !== p.position[1]
        ) {
          points.push(p);
        }
      }
    }
  }
  return points;
}

export { edgeLength };
