import { describe, expect, it } from 'vitest';
import { architecturalMap } from '../demo/data';
import {
  DEFAULT_ICON_CORRIDOR_OFFSET,
  MAX_ICON_BOARDING_DIST,
  resolveEscalatorBandByConnectorId
} from '../src/escalator-band';
import { resolvePoiIconAnchor } from '../src/connector-placement';
import {
  assertMonotonicElevation,
  mapPlaybackPhaseToEscalatorPhase,
  sampleEscalatorTransfer
} from '../src/vertical-transfer-controller';
import {
  DEFAULT_VERTICAL_TRANSFER_ANIMATION,
  applyVerticalTransferReducedMotion,
  normalizeVerticalTransferAnimation
} from '../src/vertical-transfer-options';
import { RouteJourneyOrchestrator } from '../src/route-journey-orchestrator';
import { resolveFloorElevation } from '../src/floor-elevation';
import { buildWalkableContext, isPointWalkable } from '../src/walkable';
import { RouteJourneyPlaybackController } from '../src/route-journey-playback';
import type { RouteJourney } from '../src/route-journey-types';

function dist(a: readonly [number, number], b: readonly [number, number]): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1]);
}

describe('ResolvedEscalatorBand placement', () => {
  it('produces distinct UP/DOWN band placements', () => {
    const up = resolveEscalatorBandByConnectorId(architecturalMap, 'conn-esc-up-l1');
    const down = resolveEscalatorBandByConnectorId(architecturalMap, 'conn-esc-down-l1');
    expect(up).toBeTruthy();
    expect(down).toBeTruthy();
    expect(up!.bandId).not.toBe(down!.bandId);
    expect(up!.direction).toBe('up');
    expect(down!.direction).toBe('down');
    expect(up!.iconAnchor).not.toEqual(down!.iconAnchor);
    expect(up!.boardingPoint).not.toEqual(down!.boardingPoint);
    expect(up!.approachPoint).not.toEqual(down!.approachPoint);
  });

  it('keeps iconAnchor near boarding and in corridor offset range', () => {
    for (const id of ['conn-esc-up', 'conn-esc-up-l1', 'conn-esc-down-l1', 'conn-esc-down-l2'] as const) {
      const band = resolveEscalatorBandByConnectorId(architecturalMap, id);
      if (!band) continue;
      expect(dist(band.iconAnchor, band.boardingPoint)).toBeLessThanOrEqual(MAX_ICON_BOARDING_DIST + 1e-6);
      expect(dist(band.iconAnchor, band.boardingPoint)).toBeGreaterThanOrEqual(
        DEFAULT_ICON_CORRIDOR_OFFSET - 0.05
      );
      expect(dist(band.iconAnchor, band.modelAnchor)).toBeGreaterThan(0.2);
    }
  });

  it('uses selected band icon for journey POI', () => {
    const poi = architecturalMap.pois!.find((item) => item.id === 'poi-esc-up-l1')!;
    const band = resolveEscalatorBandByConnectorId(architecturalMap, 'conn-esc-up-l1')!;
    expect(resolvePoiIconAnchor(architecturalMap, poi)).toEqual(band.iconAnchor);
  });

  it('keeps approach walkable and portal short', () => {
    const band = resolveEscalatorBandByConnectorId(architecturalMap, 'conn-esc-up-l1')!;
    const walkable = buildWalkableContext(architecturalMap, 'gallery-l1');
    expect(
      isPointWalkable(band.approachPoint, walkable, { allowEntranceSpaceIds: ['u-escalator'] })
    ).toBe(true);
    expect(dist(band.approachPoint, band.boardingPoint)).toBeLessThan(2.5);
  });

  it('applies floor elevation once in band world sampling', () => {
    const band = resolveEscalatorBandByConnectorId(architecturalMap, 'conn-esc-up-l1')!;
    const from = architecturalMap.floors.find((f) => f.id === 'gallery-l1');
    const to = architecturalMap.floors.find((f) => f.id === 'gallery-l2');
    const fromY = resolveFloorElevation(from, { floors: architecturalMap.floors });
    const toY = resolveFloorElevation(to, { floors: architecturalMap.floors });
    expect(toY).toBeGreaterThan(fromY);
    // sample uses elevations as absolute world Y inputs — not doubled into map point
    const sample = sampleEscalatorTransfer({
      playbackPhase: 'vertical-travel',
      phaseProgress: 0.5,
      band: { ...band, fromFloorId: 'gallery-l1', toFloorId: 'gallery-l2' },
      fromElevation: fromY,
      toElevation: toY,
      connectorType: 'escalator',
      options: DEFAULT_VERTICAL_TRANSFER_ANIMATION,
      cameraSeed: { position: [40, fromY + 12, -20], target: [34, fromY, -15] }
    });
    expect(sample.cameraPosition.y).toBeGreaterThan(fromY);
    expect(sample.cameraPosition.y).toBeLessThan(toY + 20);
  });
});

describe('escalator vertical transfer choreography', () => {
  it('maps playback phases to guided-rise stages', () => {
    expect(mapPlaybackPhaseToEscalatorPhase('connector-arrival', 0.5).phase).toBe('approach-settle');
    expect(mapPlaybackPhaseToEscalatorPhase('transfer-intro', 0.2).phase).toBe('boarding-focus');
    expect(mapPlaybackPhaseToEscalatorPhase('transfer-intro', 0.8).phase).toBe('direction-cue');
    expect(mapPlaybackPhaseToEscalatorPhase('vertical-travel', 0.4).phase).toBe('escalator-travel');
    expect(mapPlaybackPhaseToEscalatorPhase('transfer-arrival', 0.5).phase).toBe('target-landing');
    expect(mapPlaybackPhaseToEscalatorPhase('next-floor-ready', 0.9).phase).toBe('floor-reveal');
  });

  it('uses route-escalator-transfer context and monotonic UP Y', () => {
    const band = resolveEscalatorBandByConnectorId(architecturalMap, 'conn-esc-up')!;
    const fromY = 0;
    const toY = 5.5;
    const ys: number[] = [];
    for (let p = 0; p <= 10; p += 1) {
      const sample = sampleEscalatorTransfer({
        playbackPhase: 'vertical-travel',
        phaseProgress: p / 10,
        band: { ...band, fromFloorId: 'gallery-l0', toFloorId: 'gallery-l1' },
        fromElevation: fromY,
        toElevation: toY,
        connectorType: 'escalator',
        options: DEFAULT_VERTICAL_TRANSFER_ANIMATION,
        cameraSeed: { position: [40, 12, -20], target: [34, 0, -15] }
      });
      expect(sample.context).toBe('route-escalator-transfer');
      ys.push(sample.cameraPosition.y);
    }
    expect(assertMonotonicElevation(ys, 'up')).toBe(true);
  });

  it('uses monotonic DOWN Y', () => {
    const band = resolveEscalatorBandByConnectorId(architecturalMap, 'conn-esc-down-l2')!;
    const ys: number[] = [];
    for (let p = 0; p <= 10; p += 1) {
      const sample = sampleEscalatorTransfer({
        playbackPhase: 'vertical-travel',
        phaseProgress: p / 10,
        band: { ...band, fromFloorId: 'gallery-l2', toFloorId: 'gallery-l1' },
        fromElevation: 11,
        toElevation: 5.5,
        connectorType: 'escalator',
        options: DEFAULT_VERTICAL_TRANSFER_ANIMATION,
        cameraSeed: { position: [40, 18, -20], target: [34, 11, -15] }
      });
      ys.push(sample.cameraPosition.y);
    }
    expect(assertMonotonicElevation(ys, 'down')).toBe(true);
  });

  it('direction cue targets destination floor', () => {
    const band = resolveEscalatorBandByConnectorId(architecturalMap, 'conn-esc-up-l1')!;
    const sample = sampleEscalatorTransfer({
      playbackPhase: 'transfer-intro',
      phaseProgress: 0.8,
      band: { ...band, fromFloorId: 'gallery-l1', toFloorId: 'gallery-l2' },
      fromElevation: 5.5,
      toElevation: 11,
      connectorType: 'escalator',
      options: DEFAULT_VERTICAL_TRANSFER_ANIMATION,
      cameraSeed: { position: [40, 12, -20], target: [34, 5.5, -15] }
    });
    expect(sample.phase).toBe('direction-cue');
    expect(sample.cue?.targetFloorId).toBe('gallery-l2');
    expect(sample.cue?.direction).toBe('up');
  });

  it('reduced motion switches to compact', () => {
    const opts = applyVerticalTransferReducedMotion(
      normalizeVerticalTransferAnimation({ escalatorMode: 'guided-rise' }),
      true
    );
    expect(opts.escalatorMode).toBe('compact');
    expect(opts.elevatorMode).toBe('compact');
  });

  it('does not commit next leg before floor-reveal settle', () => {
    const band = resolveEscalatorBandByConnectorId(architecturalMap, 'conn-esc-up')!;
    const travel = sampleEscalatorTransfer({
      playbackPhase: 'vertical-travel',
      phaseProgress: 1,
      band: { ...band, fromFloorId: 'gallery-l0', toFloorId: 'gallery-l1' },
      fromElevation: 0,
      toElevation: 5.5,
      connectorType: 'escalator',
      options: DEFAULT_VERTICAL_TRANSFER_ANIMATION,
      cameraSeed: { position: [40, 12, -20], target: [34, 0, -15] }
    });
    expect(travel.nextLegReady).toBe(false);
    const reveal = sampleEscalatorTransfer({
      playbackPhase: 'next-floor-ready',
      phaseProgress: 0.95,
      band: { ...band, fromFloorId: 'gallery-l0', toFloorId: 'gallery-l1' },
      fromElevation: 0,
      toElevation: 5.5,
      connectorType: 'escalator',
      options: DEFAULT_VERTICAL_TRANSFER_ANIMATION,
      cameraSeed: { position: [40, 12, -20], target: [34, 0, -15] }
    });
    expect(reveal.nextLegReady).toBe(true);
    expect(reveal.commitTargetFloor).toBe(true);
  });
});

describe('camera ownership during vertical transfer', () => {
  it('allows only one camera writer per frame for vertical-transfer', () => {
    const orch = new RouteJourneyOrchestrator({ warnOnMultiCameraWrite: false });
    orch.setCameraOwner('vertical-transfer');
    orch.beginFrame();
    expect(orch.claimCameraWrite('vertical-transfer')).toBe(true);
    expect(orch.claimCameraWrite('route')).toBe(false);
    expect(orch.cameraWritesThisFrameCount).toBe(1);
  });
});

function elevatorJourney(fromFloorId: string, toFloorId: string, traversedFloorIds: string[]): RouteJourney {
  return {
    id: `journey-${fromFloorId}-${toFloorId}`,
    start: { type: 'node', nodeId: 'from', floorId: fromFloorId },
    destination: { type: 'node', nodeId: 'to', floorId: toFloorId },
    legs: [
      {
        kind: 'vertical-transfer', id: 'vertical', connectorId: 'lift', connectorType: 'elevator',
        fromFloorId, toFloorId, fromNodeId: 'from', toNodeId: 'to', traversedFloorIds,
        stopFloorIds: [], direction: fromFloorId === 'gallery-l2' ? 'down' : 'up', accessible: true
      },
      { kind: 'arrival', id: 'arrival', floorId: toFloorId, destinationId: 'to', destinationType: 'node' }
    ],
    totalDistanceMeters: 0,
    accessibilityMode: 'standard',
    preference: 'fastest',
    flattened: { status: 'success', nodeIds: ['from', 'to'], points: [], distance: 0 }
  };
}

describe('elevator playback rhythm', () => {
  for (const [label, journey] of [
    ['L0→L1', elevatorJourney('gallery-l0', 'gallery-l1', [])],
    ['L0→L2', elevatorJourney('gallery-l0', 'gallery-l2', ['gallery-l1'])],
    ['L2→L0', elevatorJourney('gallery-l2', 'gallery-l0', ['gallery-l1'])]
  ] as const) {
    it(`${label} has one boarding settle and one landing settle`, () => {
      const controller = new RouteJourneyPlaybackController();
      controller.start(journey, {
        connectorArrivalPauseMs: 500,
        verticalTravelMsPerFloor: 300,
        intermediateFloorPauseMs: 300,
        destinationFloorPauseMs: 650,
        showTraversedFloors: true
      });
      const phaseStarts: string[] = [];
      let previous = '';
      for (let frame = 0; frame < 200 && controller.isActive; frame += 1) {
        const tick = controller.tick(0.05);
        const key = `${tick.legIndex}:${tick.phase}`;
        if (key !== previous) phaseStarts.push(key);
        previous = key;
      }
      expect(phaseStarts.filter((phase) => phase.endsWith(':connector-arrival'))).toHaveLength(1);
      expect(phaseStarts.filter((phase) => phase.endsWith(':transfer-arrival'))).toHaveLength(1);
      expect(phaseStarts.some((phase) => phase.endsWith(':transfer-intro'))).toBe(false);
      expect(phaseStarts.some((phase) => phase.endsWith(':next-floor-ready'))).toBe(false);
      expect(phaseStarts.some((phase) => phase.endsWith(':intermediate-floor'))).toBe(false);
      expect(new Set(phaseStarts).size).toBe(phaseStarts.length);
    });
  }
});

describe('L0→L1→L2 / L2→L1 regression anchors', () => {
  it('route end ≈ boarding for UP L0 and L1', () => {
    for (const id of ['conn-esc-up', 'conn-esc-up-l1'] as const) {
      const band = resolveEscalatorBandByConnectorId(architecturalMap, id)!;
      expect(dist(band.iconAnchor, band.boardingPoint)).toBeLessThan(MAX_ICON_BOARDING_DIST + 0.01);
      const focusMinX = Math.min(band.approachPoint[0], band.lowerLandingCenter[0]) - 1;
      const focusMaxX = Math.max(band.approachPoint[0], band.lowerLandingCenter[0]) + 1;
      const focusMinY = Math.min(band.approachPoint[1], band.lowerLandingCenter[1]) - 1;
      const focusMaxY = Math.max(band.approachPoint[1], band.lowerLandingCenter[1]) + 1;
      expect(band.lowerLandingCenter[0]).toBeGreaterThanOrEqual(focusMinX);
      expect(band.lowerLandingCenter[0]).toBeLessThanOrEqual(focusMaxX);
      expect(band.lowerLandingCenter[1]).toBeGreaterThanOrEqual(focusMinY);
      expect(band.lowerLandingCenter[1]).toBeLessThanOrEqual(focusMaxY);
    }
  });

  it('DOWN L2→L1 uses down band boarding', () => {
    const band = resolveEscalatorBandByConnectorId(architecturalMap, 'conn-esc-down-l2')!;
    expect(band.direction).toBe('down');
    expect(dist(band.iconAnchor, band.boardingPoint)).toBeLessThan(MAX_ICON_BOARDING_DIST + 0.01);
  });
});
