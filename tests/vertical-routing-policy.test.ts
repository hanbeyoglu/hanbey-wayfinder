import { describe, expect, it } from 'vitest';
import { architecturalMap } from '../demo/data';
import {
  resolveEligibleVerticalConnectors,
  resolveVerticalRoutingPolicy
} from '../src/vertical-routing-policy';
import { planRouteJourneyWithAlternatives } from '../src/vertical-routing';
import { auditVerticalRoutingPolicies } from '../src/routing-multifloor-audit';
import type { MapDocumentV2 } from '../src/types';

const context = { fromFloorId: 'gallery-l0', toFloorId: 'gallery-l1' };

function plan(mode: 'automatic' | 'elevator-only' | 'escalator-only' | 'accessible') {
  return planRouteJourneyWithAlternatives({
    document: architecturalMap,
    fromNodeId: 'n-kiosk',
    toNodeId: 'e-v-01',
    start: { type: 'node', nodeId: 'n-kiosk', floorId: 'gallery-l0' },
    destination: { type: 'node', nodeId: 'e-v-01', floorId: 'gallery-l2' },
    verticalRouting: { mode }
  });
}

describe('vertical connector policy', () => {
  it('filters connector kinds without cost-based fallback', () => {
    const elevators = resolveEligibleVerticalConnectors(
      architecturalMap,
      resolveVerticalRoutingPolicy({ mode: 'elevator-only' }),
      context
    );
    expect(elevators.eligible.length).toBeGreaterThan(0);
    expect(elevators.eligible.every((item) => item.type.includes('elevator'))).toBe(true);

    const escalators = resolveEligibleVerticalConnectors(
      architecturalMap,
      resolveVerticalRoutingPolicy({ mode: 'escalator-only' }),
      context
    );
    expect(escalators.eligible.length).toBeGreaterThan(0);
    expect(escalators.eligible.every((item) => item.type === 'escalator')).toBe(true);
    expect(
      escalators.decisions.some((item) =>
        item.reasons.includes('wrong-direction')
      )
    ).toBe(true);
  });

  it('rejects closed and service connectors and preserves the document', () => {
    const source = structuredClone(architecturalMap);
    const connectorId = source.connectors![0]!.id;
    source.connectors = source.connectors!.map((connector, index) =>
      index === 0
        ? { ...connector, operationalState: 'closed', role: 'service' }
        : connector
    );
    const before = structuredClone(source);
    const result = resolveEligibleVerticalConnectors(
      source,
      resolveVerticalRoutingPolicy({ mode: 'automatic' }),
      context
    );
    const decision = result.decisions.find((item) => item.connectorId === connectorId)!;
    expect(decision.reasons).toContain('out-of-service');
    expect(decision.reasons).toContain('not-public');
    expect(source).toEqual(before);
  });

  it('returns selected connectors, deterministic costs, and alternatives', () => {
    const result = plan('automatic');
    expect(result.status).toBe('success');
    if (result.status !== 'success') return;
    const selection = result.journey.verticalRouting!;
    expect(selection.connectorIds.length).toBeGreaterThan(0);
    expect(selection.cost.total).toBeGreaterThan(0);
    expect(selection.cost.total).toBeCloseTo(
      selection.cost.initialWalking + selection.cost.verticalTransfers +
        selection.cost.intermediateWalking + selection.cost.destinationWalking +
        selection.cost.waiting + selection.cost.preferencePenalty
    );
    expect(selection.alternatives!.length).toBeGreaterThan(1);
    expect(selection.alternatives![0]!.connectorIds).toEqual(selection.connectorIds);
  });

  it('honours strict modes and transfer limits', () => {
    const elevator = plan('elevator-only');
    expect(elevator.status).toBe('success');
    if (elevator.status === 'success') {
      expect(elevator.journey.verticalRouting!.selectedTypes.every((type) => type.includes('elevator'))).toBe(true);
    }
    const escalator = plan('escalator-only');
    expect(escalator.status).toBe('success');
    if (escalator.status === 'success') {
      expect(escalator.journey.verticalRouting!.selectedTypes.every((type) => type === 'escalator')).toBe(true);
    }
    const limited = planRouteJourneyWithAlternatives({
      document: architecturalMap,
      fromNodeId: 'n-kiosk',
      toNodeId: 'e-v-01',
      start: { type: 'node', nodeId: 'n-kiosk', floorId: 'gallery-l0' },
      destination: { type: 'node', nodeId: 'e-v-01', floorId: 'gallery-l2' },
      verticalRouting: { mode: 'escalator-only', maxTransfers: 1 }
    });
    expect(limited).toMatchObject({ status: 'failed', reason: 'vertical-route-unreachable' });
  });

  it('does not fall back when the only allowed type is unavailable', () => {
    const closedElevators: MapDocumentV2 = {
      ...architecturalMap,
      connectors: architecturalMap.connectors?.map((connector) =>
        connector.type === 'elevator' || connector.type === 'accessible-elevator'
          ? { ...connector, operationalState: 'closed' as const }
          : connector
      )
    };
    const result = planRouteJourneyWithAlternatives({
      document: closedElevators,
      fromNodeId: 'n-kiosk',
      toNodeId: 'e-v-01',
      start: { type: 'node', nodeId: 'n-kiosk', floorId: 'gallery-l0' },
      destination: { type: 'node', nodeId: 'e-v-01', floorId: 'gallery-l2' },
      verticalRouting: { mode: 'elevator-only' }
    });
    expect(result).toMatchObject({ status: 'failed', reason: 'no-elevator-route' });
  });

  it('audits reachability separately for every public policy mode', () => {
    const audit = auditVerticalRoutingPolicies(architecturalMap);
    expect(audit.automatic.reachableTargets.length).toBeGreaterThan(0);
    expect(audit.elevatorOnly.reachableTargets.length).toBeGreaterThan(0);
    expect(audit.escalatorOnly.unreachableTargets.length).toBeGreaterThan(0);
    expect(audit.accessible.unreachableTargets.length).toBeGreaterThan(0);
  });
});
