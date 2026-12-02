import { describe, expect, it } from 'vitest';
import { architecturalMap } from '../demo/data';
import {
  buildPlannedRouteJourney,
  validateJourneyLegContinuity,
  createJourneyRuntimeState
} from '../src/route-journey-plan';
import { RouteJourneyOrchestrator } from '../src/route-journey-orchestrator';
import { planRouteJourney } from '../src/vertical-routing';
import type { RouteJourney } from '../src/route-journey-types';

function planTo(toNodeId: string, preference: 'fastest' | 'avoid-elevators' = 'fastest') {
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

describe('journey leg continuity', () => {
  it('accepts Zemin→2 elevator plan: walk l0 + vertical l0/l2 + walk l2', () => {
    const result = planTo('e-v-01');
    expect(result.status).toBe('success');
    if (result.status !== 'success') return;
    const continuity = validateJourneyLegContinuity(result.journey, architecturalMap);
    expect(continuity.valid).toBe(true);
    const planned = buildPlannedRouteJourney(result.journey, 1);
    expect(planned.origin.floorId).toBe('gallery-l0');
    expect(planned.destination.floorId).toBe('gallery-l2');
    expect(planned.legs[0]).toMatchObject({
      kind: 'walk',
      fromFloorId: 'gallery-l0',
      toFloorId: 'gallery-l0',
      renderFloorId: 'gallery-l0'
    });
    const vertical = planned.legs.find((leg) => leg.kind === 'vertical-transfer');
    expect(vertical).toMatchObject({
      fromFloorId: 'gallery-l0',
      toFloorId: 'gallery-l2'
    });
    expect(Object.isFrozen(planned)).toBe(true);
  });

  it('rejects same-floor vertical leg', () => {
    const result = planTo('e-v-01');
    expect(result.status).toBe('success');
    if (result.status !== 'success') return;
    const broken: RouteJourney = {
      ...result.journey,
      legs: result.journey.legs.map((leg) =>
        leg.kind === 'vertical-transfer'
          ? { ...leg, toFloorId: leg.fromFloorId, direction: 'up' as const }
          : leg
      )
    };
    const continuity = validateJourneyLegContinuity(broken, architecturalMap);
    expect(continuity.valid).toBe(false);
    if (!continuity.valid) {
      expect(continuity.issues.some((item) => item.code === 'same-floor-vertical')).toBe(true);
    }
  });

  it('rejects wrong vertical direction vs elevation', () => {
    const result = planTo('e-v-01');
    expect(result.status).toBe('success');
    if (result.status !== 'success') return;
    const broken: RouteJourney = {
      ...result.journey,
      legs: result.journey.legs.map((leg) =>
        leg.kind === 'vertical-transfer' ? { ...leg, direction: 'down' as const } : leg
      )
    };
    const continuity = validateJourneyLegContinuity(broken, architecturalMap);
    expect(continuity.valid).toBe(false);
    if (!continuity.valid) {
      expect(continuity.issues.some((item) => item.code === 'vertical-direction-mismatch')).toBe(true);
    }
  });

  it('rejects discontinuous leg chain', () => {
    const result = planTo('e-v-01');
    expect(result.status).toBe('success');
    if (result.status !== 'success') return;
    const legs = [...result.journey.legs];
    const walk = legs.find((leg) => leg.kind === 'walk' && leg.floorId === 'gallery-l2');
    if (walk && walk.kind === 'walk') {
      const idx = legs.indexOf(walk);
      legs[idx] = { ...walk, floorId: 'gallery-l1' };
    }
    const continuity = validateJourneyLegContinuity({ ...result.journey, legs }, architecturalMap);
    expect(continuity.valid).toBe(false);
  });
});

describe('journey orchestrator preflight', () => {
  it('returns to origin before playing legs', () => {
    const result = planTo('e-v-01');
    expect(result.status).toBe('success');
    if (result.status !== 'success') return;
    const planned = buildPlannedRouteJourney(result.journey, 1);
    const orch = new RouteJourneyOrchestrator({ warnOnMultiCameraWrite: false });
    let originRequested = false;
    let playingStarted = false;
    let visibleFloor = 'gallery-l2';
    orch.startPreflight(planned, {
      prepareForJourneyPlayback: () => {
        visibleFloor = 'gallery-l2';
      },
      requestOriginFloor: (floorId) => {
        originRequested = true;
        expect(floorId).toBe('gallery-l0');
        visibleFloor = floorId;
      },
      isOriginFloorReady: (floorId) => visibleFloor === floorId,
      beginPlayingLegs: () => {
        playingStarted = true;
      },
      onPreflightFailed: () => undefined
    });

    expect(playingStarted).toBe(false);
    for (let i = 0; i < 10; i += 1) orch.tick(0.05);
    expect(originRequested).toBe(true);
    expect(playingStarted).toBe(true);
    expect(orch.preflightPhase).toBe('playing-leg');
    expect(orch.runtimeState?.originFloorId).toBe('gallery-l0');
    expect(orch.runtimeState?.visibleFloorId).toBe('gallery-l0');
  });

  it('camera ownership rejects second writer in the same frame', () => {
    const orch = new RouteJourneyOrchestrator({ warnOnMultiCameraWrite: false });
    orch.beginFrame();
    expect(orch.claimCameraWrite('floor-transition')).toBe(true);
    expect(orch.claimCameraWrite('route')).toBe(false);
    orch.beginFrame();
    orch.releaseCameraOwner('floor-transition');
    expect(orch.claimCameraWrite('route')).toBe(true);
  });

  it('stale generation cannot finalize vertical transfer', () => {
    const result = planTo('e-v-01');
    expect(result.status).toBe('success');
    if (result.status !== 'success') return;
    const orch = new RouteJourneyOrchestrator({ warnOnMultiCameraWrite: false });
    const planned = buildPlannedRouteJourney(result.journey, 1);
    let ready = true;
    const gen = orch.startPreflight(planned, {
      prepareForJourneyPlayback: () => undefined,
      requestOriginFloor: () => undefined,
      isOriginFloorReady: () => ready,
      beginPlayingLegs: () => undefined,
      onPreflightFailed: () => undefined
    });
    for (let i = 0; i < 8; i += 1) orch.tick(0.05);
    orch.invalidateGeneration();
    expect(orch.finalizeVerticalTransfer({ generation: gen, toFloorId: 'gallery-l2' })).toBe(false);
  });

  it('canonical runtime starts at kiosk floor, not UI floor', () => {
    const runtime = createJourneyRuntimeState('gallery-l0', 'gallery-l2');
    expect(runtime.originFloorId).toBe('gallery-l0');
    expect(runtime.currentPhysicalFloorId).toBe('gallery-l0');
    expect(runtime.visibleFloorId).toBe('gallery-l0');
    expect(runtime.destinationFloorId).toBe('gallery-l2');
  });
});
