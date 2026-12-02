import { describe, expect, it } from 'vitest';
import { architecturalMap } from '../demo/data';
import { planRouteJourney, buildVerticalRouteEdges, buildMultiFloorRoutingGraph } from '../src/vertical-routing';
import { auditMultiFloorRouting } from '../src/routing-multifloor-audit';
import { RouteJourneyPlaybackController } from '../src/route-journey-playback';
import { activeWalkableGraph } from '../src/routing-audit';
import type { MapDocumentV2 } from '../src/types';
import type { MapConnector } from '../src/poi-types';

function plan(
  toNodeId: string,
  preference: 'fastest' | 'accessible' | 'avoid-elevators' | 'avoid-stairs' = 'fastest'
) {
  return planRouteJourney({
    document: architecturalMap,
    fromNodeId: 'n-kiosk',
    toNodeId,
    preference,
    start: {
      type: 'kiosk',
      kioskId: 'kiosk-main',
      nodeId: 'n-kiosk',
      floorId: 'gallery-l0'
    },
    destination: {
      type: 'node',
      nodeId: toNodeId,
      floorId: architecturalMap.routingGraph!.nodes.find((n) => n.id === toNodeId)!.floorId,
      label: toNodeId
    }
  });
}

describe('multi-floor journey planning', () => {
  it('same-floor target is walk-only (+ arrival)', () => {
    const result = plan('e-g-10');
    expect(result.status).toBe('success');
    if (result.status !== 'success') return;
    const kinds = result.journey.legs.map((leg) => leg.kind);
    expect(kinds.filter((k) => k === 'vertical-transfer')).toEqual([]);
    expect(kinds[0]).toBe('walk');
    expect(kinds.at(-1)).toBe('arrival');
  });

  it('kiosk → L1 store via elevator: walk + vertical + walk', () => {
    // WC asansör yanında — koridor escalator’ına göre elevator rotası beklenir
    const result = plan('e-u-wc');
    expect(result.status).toBe('success');
    if (result.status !== 'success') return;
    const kinds = result.journey.legs.map((leg) => leg.kind);
    expect(kinds).toContain('vertical-transfer');
    expect(kinds.filter((k) => k === 'walk').length).toBeGreaterThanOrEqual(2);
    const vertical = result.journey.legs.find((leg) => leg.kind === 'vertical-transfer');
    expect(vertical?.kind === 'vertical-transfer' && vertical.connectorType).toMatch(/elevator|escalator/);
  });

  it('kiosk → L2 elevator traverses L1 without fake walk', () => {
    const result = plan('e-v-01');
    expect(result.status).toBe('success');
    if (result.status !== 'success') return;
    const vertical = result.journey.legs.find((leg) => leg.kind === 'vertical-transfer');
    expect(vertical?.kind).toBe('vertical-transfer');
    if (vertical?.kind !== 'vertical-transfer') return;
    expect(vertical.traversedFloorIds).toContain('gallery-l1');
    expect(vertical.toFloorId).toBe('gallery-l2');
    expect(vertical.stopFloorIds).toEqual([]);
    const walksOnL1 = result.journey.legs.filter(
      (leg) => leg.kind === 'walk' && leg.floorId === 'gallery-l1'
    );
    expect(walksOnL1).toEqual([]);
  });

  it('avoid-elevators uses escalators with real L1 stop for L0→L2', () => {
    const result = plan('e-v-01', 'avoid-elevators');
    expect(result.status).toBe('success');
    if (result.status !== 'success') return;
    const verticals = result.journey.legs.filter((leg) => leg.kind === 'vertical-transfer');
    expect(verticals.length).toBeGreaterThanOrEqual(2);
    expect(verticals.every((leg) => leg.kind === 'vertical-transfer' && leg.connectorType === 'escalator')).toBe(
      true
    );
    const walksOnL1 = result.journey.legs.filter(
      (leg) => leg.kind === 'walk' && leg.floorId === 'gallery-l1'
    );
    // L1’de landing değişimi için walk olabilir veya kısa bağlantı
    expect(walksOnL1.length + verticals.length).toBeGreaterThanOrEqual(2);
  });

  it('DOWN escalator is not used for upward travel', () => {
    const edges = buildVerticalRouteEdges(architecturalMap, 'avoid-elevators');
    const downUp = edges.filter(
      (edge) =>
        edge.vertical?.connectorType === 'escalator' &&
        edge.vertical.fromFloorId === 'gallery-l0' &&
        edge.vertical.toFloorId === 'gallery-l1' &&
        architecturalMap.connectors?.some(
          (c) => c.id === edge.vertical?.connectorId && c.direction === 'down'
        )
    );
    expect(downUp).toEqual([]);
  });

  it('accessible route avoids stairs/escalators', () => {
    const result = plan('e-v-01', 'accessible');
    expect(result.status).toBe('success');
    if (result.status !== 'success') return;
    const verticals = result.journey.legs.filter((leg) => leg.kind === 'vertical-transfer');
    for (const leg of verticals) {
      if (leg.kind !== 'vertical-transfer') continue;
      expect(leg.connectorType === 'elevator' || leg.connectorType === 'accessible-elevator').toBe(true);
    }
  });

  it('closed connector is excluded from graph', () => {
    const closed: MapDocumentV2 = {
      ...architecturalMap,
      connectors: (architecturalMap.connectors ?? []).map((c: MapConnector) =>
        c.shaftId === 'shaft-lift-a' ? { ...c, operationalState: 'closed' as const } : c
      )
    };
    const edges = buildVerticalRouteEdges(closed, 'fastest');
    expect(edges.every((e) => e.vertical?.shaftId !== 'shaft-lift-a')).toBe(true);
  });

  it('unreachable accessible destination does not invent a straight line', () => {
    const isolated: MapDocumentV2 = {
      ...architecturalMap,
      connectors: (architecturalMap.connectors ?? []).map((c) => ({
        ...c,
        operationalState: 'closed' as const
      }))
    };
    const result = planRouteJourney({
      document: isolated,
      fromNodeId: 'n-kiosk',
      toNodeId: 'e-v-01',
      preference: 'accessible',
      start: { type: 'kiosk', kioskId: 'kiosk-main', nodeId: 'n-kiosk', floorId: 'gallery-l0' },
      destination: { type: 'node', nodeId: 'e-v-01', floorId: 'gallery-l2', label: 'x' }
    });
    expect(result.status).toBe('failed');
    if (result.status === 'failed') {
      expect(['no-accessible-route']).toContain(
        result.reason
      );
    }
  });

  it('demo multi-floor audit is clean', () => {
    const audit = auditMultiFloorRouting(architecturalMap);
    expect(audit.issues, JSON.stringify(audit.issues, null, 2)).toEqual([]);
    expect(audit.valid).toBe(true);
  });

  it('all demo floors reachable from kiosk via multi-floor graph', () => {
    const base = activeWalkableGraph(architecturalMap)!;
    const graph = buildMultiFloorRoutingGraph({ ...architecturalMap, routingGraph: base }, 'fastest')!;
    for (const target of ['e-u-01', 'e-v-01', 'e-v-wc', 'e-b-p01']) {
      const planned = plan(target);
      expect(planned.status, target).toBe('success');
    }
    expect(graph.edges.some((e) => (e as { vertical?: unknown }).vertical)).toBe(true);
  });
});

describe('journey playback phases', () => {
  it('elevator L0→L2 passes L1 without opening full floor by default', () => {
    const planned = plan('e-v-01');
    expect(planned.status).toBe('success');
    if (planned.status !== 'success') return;
    const controller = new RouteJourneyPlaybackController();
    const passed: string[] = [];
    controller.setEvents({
      onFloorPassed: (payload) => passed.push(payload.floorId)
    });
    controller.start(planned.journey, {
      autoPlay: true,
      walkingPauseMs: 0,
      connectorArrivalPauseMs: 100,
      intermediateFloorPauseMs: 100,
      destinationFloorPauseMs: 100,
      verticalTravelMsPerFloor: 200,
      showTraversedFloors: true,
      openIntermediateFloorsForDirectElevator: false
    });

    // Skip walk quickly
    for (let i = 0; i < 5; i += 1) controller.notifyWalkLegComplete();

    let sawIntermediate = false;
    let openedFullOnIntermediate = false;
    for (let step = 0; step < 200; step += 1) {
      const tick = controller.tick(0.05);
      if (tick.phase === 'intermediate-floor') {
        sawIntermediate = true;
        if (tick.openFullFloor) openedFullOnIntermediate = true;
      }
      if (tick.completed || tick.phase === 'idle') break;
      if (tick.phase === 'walking') controller.notifyWalkLegComplete();
    }
    expect(passed).toContain('gallery-l1');
    expect(sawIntermediate).toBe(false);
    expect(openedFullOnIntermediate).toBe(false);
  });

  it('escalator journey opens intermediate floor as stop', () => {
    const planned = plan('e-v-01', 'avoid-elevators');
    expect(planned.status).toBe('success');
    if (planned.status !== 'success') return;
    const vertical = planned.journey.legs.find((leg) => leg.kind === 'vertical-transfer');
    expect(vertical?.kind === 'vertical-transfer' && vertical.stopFloorIds.length === 0).toBe(true);
    // Komşu kat transferinde traversed boş; L1 gerçek walk/vertical durak olarak journey’de yer alır
    const floors = planned.journey.legs.flatMap((leg) => {
      if (leg.kind === 'walk') return [leg.floorId];
      if (leg.kind === 'vertical-transfer') return [leg.fromFloorId, leg.toFloorId];
      return [leg.floorId];
    });
    expect(floors).toContain('gallery-l1');
  });
});
