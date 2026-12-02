import { resolveFloorElevation } from './floor-elevation';
import { connectorIsOpen, type ConnectorKind, type MapConnector } from './poi-types';
import type { MapDocumentV2 } from './types';

export type VerticalConnectorType = Extract<
  ConnectorKind,
  'elevator' | 'accessible-elevator' | 'escalator' | 'stairs'
>;
export type VerticalRoutingMode =
  | 'automatic'
  | 'elevator-only'
  | 'escalator-only'
  | 'elevator-or-escalator'
  | 'accessible';
export type VerticalSelectionStrategy =
  | 'lowest-total-cost'
  | 'shortest-walking'
  | 'fewest-transfers';

export interface VerticalRoutingPolicy {
  mode: VerticalRoutingMode;
  allowedTypes?: VerticalConnectorType[];
  preferTypes?: VerticalConnectorType[];
  avoidTypes?: VerticalConnectorType[];
  requireAccessible?: boolean;
  selectionStrategy?: VerticalSelectionStrategy;
  maxTransfers?: number;
}

export interface VerticalRoutingCosts {
  elevatorBaseSeconds: number;
  elevatorSecondsPerFloor: number;
  escalatorBaseSeconds: number;
  escalatorSecondsPerFloor: number;
  stairsBaseSeconds: number;
  stairsSecondsPerFloor: number;
  transferChangePenaltySeconds: number;
  walkingSpeedMetersPerSecond: number;
}

export interface VerticalRoutingOptions {
  vertical?: Partial<VerticalRoutingPolicy>;
  costs?: Partial<VerticalRoutingCosts>;
}

export interface TenantVerticalRoutingRules {
  disabledConnectorIds?: string[];
  disabledConnectorTypes?: VerticalConnectorType[];
  defaultMode?: VerticalRoutingMode;
  accessibleOnly?: boolean;
  connectorCostOverrides?: Record<string, number>;
  typeCostOverrides?: Partial<Record<VerticalConnectorType, number>>;
}

export type ConnectorEligibilityReason =
  | 'type-not-allowed'
  | 'type-avoided'
  | 'not-accessible'
  | 'out-of-service'
  | 'wrong-direction'
  | 'floor-not-served'
  | 'landing-unreachable'
  | 'transfer-limit'
  | 'not-public';

export interface ConnectorEligibilityDecision {
  connectorId: string;
  type: VerticalConnectorType;
  eligible: boolean;
  reasons: ConnectorEligibilityReason[];
}

export interface EligibleConnectorResult {
  eligible: MapConnector[];
  decisions: ConnectorEligibilityDecision[];
}

export interface JourneyCostBreakdown {
  initialWalking: number;
  verticalTransfers: number;
  intermediateWalking: number;
  destinationWalking: number;
  waiting: number;
  preferencePenalty: number;
  total: number;
}

export interface RouteAlternativeSummary {
  id: string;
  labelKey: string;
  connectorTypes: VerticalConnectorType[];
  connectorIds: string[];
  totalDistanceMeters: number;
  estimatedSeconds: number;
  transferCount: number;
}

export interface VerticalConnectorSelection {
  connectorIds: string[];
  selectedTypes: VerticalConnectorType[];
  requestedMode: VerticalRoutingMode;
  resolvedMode: VerticalRoutingMode;
  policyMode: VerticalRoutingMode;
  strategy: VerticalSelectionStrategy;
  cost: JourneyCostBreakdown;
  alternatives?: RouteAlternativeSummary[];
}

export const DEFAULT_VERTICAL_ROUTING_POLICY: Readonly<
  Required<Pick<VerticalRoutingPolicy, 'mode' | 'selectionStrategy' | 'maxTransfers'>>
> = {
  mode: 'automatic',
  selectionStrategy: 'lowest-total-cost',
  maxTransfers: 4
};

export const DEFAULT_VERTICAL_COSTS: Readonly<VerticalRoutingCosts> = {
  elevatorBaseSeconds: 35,
  elevatorSecondsPerFloor: 8,
  escalatorBaseSeconds: 10,
  escalatorSecondsPerFloor: 22,
  stairsBaseSeconds: 8,
  stairsSecondsPerFloor: 35,
  transferChangePenaltySeconds: 25,
  walkingSpeedMetersPerSecond: 1.3
};

export function allowedTypesForMode(mode: VerticalRoutingMode): VerticalConnectorType[] {
  if (mode === 'elevator-only') return ['elevator', 'accessible-elevator'];
  if (mode === 'escalator-only') return ['escalator'];
  if (mode === 'accessible') return ['accessible-elevator', 'elevator'];
  return ['elevator', 'accessible-elevator', 'escalator'];
}

export function resolveVerticalRoutingPolicy(
  ...layers: Array<Partial<VerticalRoutingPolicy> | undefined>
): VerticalRoutingPolicy {
  const merged = layers.reduce<VerticalRoutingPolicy>(
    (out, layer) => ({
      ...out,
      ...layer,
      allowedTypes: layer?.allowedTypes ? [...layer.allowedTypes] : out.allowedTypes,
      preferTypes: layer?.preferTypes ? [...layer.preferTypes] : out.preferTypes,
      avoidTypes: layer?.avoidTypes ? [...layer.avoidTypes] : out.avoidTypes
    }),
    { ...DEFAULT_VERTICAL_ROUTING_POLICY }
  );
  if (merged.mode === 'accessible') {
    merged.requireAccessible = true;
    merged.preferTypes ??= ['accessible-elevator'];
  }
  merged.maxTransfers = Math.max(0, Math.floor(merged.maxTransfers ?? 4));
  return merged;
}

export function resolveVerticalRoutingCosts(
  ...layers: Array<Partial<VerticalRoutingCosts> | undefined>
): VerticalRoutingCosts {
  return layers.reduce<VerticalRoutingCosts>((out, layer) => ({ ...out, ...layer }), {
    ...DEFAULT_VERTICAL_COSTS
  });
}

function connectorShaftId(connector: MapConnector): string {
  return connector.shaftId ?? connector.id.replace(/-(?:b1|l0|l1|l2)$/i, '');
}

function connectorServedFloors(connector: MapConnector, all: readonly MapConnector[]): string[] {
  if (connector.servedFloorIds?.length) return [...connector.servedFloorIds];
  const shaft = connectorShaftId(connector);
  const floors = new Set([connector.floorId, ...(connector.linkedFloorIds ?? [])]);
  for (const other of all) {
    if (connectorShaftId(other) !== shaft) continue;
    floors.add(other.floorId);
    for (const floorId of other.linkedFloorIds ?? []) floors.add(floorId);
  }
  return [...floors];
}

function directionAllows(connector: MapConnector, from: number, to: number): boolean {
  return (
    !connector.direction ||
    connector.direction === 'both' ||
    (connector.direction === 'up' && to > from) ||
    (connector.direction === 'down' && to < from)
  );
}

export function resolveEligibleVerticalConnectors(
  document: MapDocumentV2,
  policy: VerticalRoutingPolicy,
  context: {
    fromFloorId: string;
    toFloorId: string;
    tenantRules?: TenantVerticalRoutingRules;
  }
): EligibleConnectorResult {
  const connectors = document.connectors ?? [];
  const tenant = context.tenantRules;
  const modeAllowed = new Set(allowedTypesForMode(policy.mode));
  const explicitlyAllowed = policy.allowedTypes ? new Set(policy.allowedTypes) : null;
  if (policy.mode === 'automatic' && explicitlyAllowed?.has('stairs')) modeAllowed.add('stairs');
  const avoided = new Set([
    ...(policy.avoidTypes ?? []),
    ...(tenant?.disabledConnectorTypes ?? [])
  ]);
  const disabledIds = new Set(tenant?.disabledConnectorIds ?? []);
  const graph = document.routingGraph;
  const fromElevation = resolveFloorElevation(
    document.floors.find((floor) => floor.id === context.fromFloorId),
    { floors: document.floors }
  );
  const toElevation = resolveFloorElevation(
    document.floors.find((floor) => floor.id === context.toFloorId),
    { floors: document.floors }
  );

  const decisions = connectors.map((connector): ConnectorEligibilityDecision => {
    const type = connector.type as VerticalConnectorType;
    const reasons: ConnectorEligibilityReason[] = [];
    if (!modeAllowed.has(type) || (explicitlyAllowed && !explicitlyAllowed.has(type))) {
      reasons.push('type-not-allowed');
    }
    if (avoided.has(type) || disabledIds.has(connector.id)) reasons.push('type-avoided');
    if (!connectorIsOpen(connector)) reasons.push('out-of-service');
    if (
      (policy.requireAccessible || tenant?.accessibleOnly) &&
      !(connector.accessible || type === 'accessible-elevator')
    ) {
      reasons.push('not-accessible');
    }
    if (connector.role === 'service') reasons.push('not-public');

    const served = connectorServedFloors(connector, connectors);
    if (!served.includes(context.fromFloorId) || !served.includes(context.toFloorId)) {
      reasons.push('floor-not-served');
    }
    if (type === 'escalator' && !directionAllows(connector, fromElevation, toElevation)) {
      reasons.push('wrong-direction');
    }

    const landing = graph?.nodes.find(
      (node) => node.connectorId === connector.id && node.floorId === connector.floorId
    );
    const connected =
      landing &&
      graph?.edges.some(
        (edge) =>
          edge.status !== 'inactive' && (edge.from === landing.id || edge.to === landing.id)
      );
    if (!landing || !connected || ((policy.requireAccessible || tenant?.accessibleOnly) && !landing.accessible)) {
      reasons.push('landing-unreachable');
    }

    return { connectorId: connector.id, type, eligible: reasons.length === 0, reasons };
  });

  return {
    eligible: connectors.filter(
      (connector) => decisions.find((decision) => decision.connectorId === connector.id)?.eligible
    ),
    decisions
  };
}

export function verticalTransferSeconds(
  type: VerticalConnectorType,
  floorCount: number,
  costs: VerticalRoutingCosts
): number {
  if (type === 'elevator' || type === 'accessible-elevator') {
    return costs.elevatorBaseSeconds + costs.elevatorSecondsPerFloor * floorCount;
  }
  if (type === 'escalator') {
    return costs.escalatorBaseSeconds + costs.escalatorSecondsPerFloor * floorCount;
  }
  return costs.stairsBaseSeconds + costs.stairsSecondsPerFloor * floorCount;
}
