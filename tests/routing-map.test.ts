import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { architecturalMap } from '../demo/data';
import { Group } from 'three';

vi.mock('three', async (importOriginal) => {
  const actual = await importOriginal<typeof import('three')>();
  class WebGLRenderer {
    readonly domElement = document.createElement('canvas');
    shadowMap = { enabled: false, type: 0 };
    setPixelRatio(): void {}
    setClearColor(): void {}
    setSize(): void {}
    render(): void {}
    dispose(): void {}
  }
  return { ...actual, WebGLRenderer };
});

vi.mock('three/examples/jsm/controls/OrbitControls.js', async () => {
  const { EventDispatcher, Vector3: V3 } = await vi.importActual<typeof import('three')>('three');
  class OrbitControls extends EventDispatcher {
    readonly target = new V3();
    update(): void {}
    dispose(): void {}
  }
  return { OrbitControls };
});

vi.mock('three/examples/jsm/renderers/CSS2DRenderer.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('three/examples/jsm/renderers/CSS2DRenderer.js')>();
  class CSS2DRenderer {
    readonly domElement = document.createElement('div');
    setSize(): void {}
    render(): void {}
  }
  return { ...actual, CSS2DRenderer };
});

class ResizeObserverStub {
  observe(): void {}
  disconnect(): void {}
}

let WayfinderMap: typeof import('../src/wayfinder-map').WayfinderMap;

beforeAll(async () => {
  vi.stubGlobal('ResizeObserver', ResizeObserverStub);
  vi.stubGlobal('requestAnimationFrame', () => 1);
  vi.stubGlobal('cancelAnimationFrame', () => undefined);
  ({ WayfinderMap } = await import('../src/wayfinder-map'));
});

beforeEach(() => document.body.replaceChildren());

function container(): HTMLDivElement {
  const el = document.createElement('div');
  Object.defineProperties(el, { clientWidth: { value: 800 }, clientHeight: { value: 600 } });
  document.body.append(el);
  return el;
}

describe('kiosk + routing map API', () => {
  it('resolves tenant, instance, runtime, and request vertical policies without mutating a journey', () => {
    const map = new WayfinderMap(container(), {
      tenantRoutingOptions: { vertical: { mode: 'elevator-only' } },
      routingOptions: { vertical: { mode: 'escalator-only' } }
    });
    map.load(architecturalMap);
    expect(map.getVerticalRoutingPolicy().mode).toBe('escalator-only');
    const events: string[] = [];
    map.onEvent((event) => events.push(event.type));
    map.setVerticalRoutingPolicy({ mode: 'automatic' });
    const route = map.routeFromKioskToStore('store-apex-upper', {
      verticalRouting: { mode: 'elevator-only' },
      play: false
    });
    expect(route.status).toBe('success');
    const journey = map.getActiveRouteJourney()!;
    expect(journey.verticalRouting?.policyMode).toBe('elevator-only');
    expect(journey.verticalRouting?.selectedTypes.every((type) => type.includes('elevator'))).toBe(true);
    expect(map.getVerticalRoutingPolicy().mode).toBe('automatic');
    expect(map.getRouteAlternatives().length).toBeGreaterThan(0);
    map.setVerticalRoutingPolicy({ mode: 'escalator-only' });
    expect(map.getActiveRouteJourney()).toEqual(journey);
    expect(events).toContain('vertical-route-policy-changed');
    expect(events).toContain('route-alternatives-calculated');
    map.destroy();
  });

  it('keeps connector POI visibility independent from routing eligibility', () => {
    const map = new WayfinderMap(container(), {
      routingOptions: { vertical: { mode: 'elevator-only' } }
    });
    map.load(architecturalMap);
    map.setPoiTypeVisibility('elevator', false);
    const route = map.routeFromKioskToStore('store-apex-upper', { play: false });
    expect(route.status).toBe('success');
    expect(map.getActiveRouteJourney()?.verticalRouting?.selectedTypes.every(
      (type) => type.includes('elevator')
    )).toBe(true);
    map.destroy();
  });

  it('removes connector debug objects and the former elevator shaft ray from production scene', () => {
    const map = new WayfinderMap(container());
    map.load(architecturalMap);
    expect(map.getSceneLineInventory().filter((line) => line.debug && line.renderedVisible)).toEqual([]);
    map.setConnectorPlacementDebugVisible(true);
    const debugLines = map.getSceneLineInventory().filter((line) => line.debug);
    expect(debugLines.length).toBeGreaterThan(0);
    expect(debugLines.every((line) => line.coordinateSpace === 'world-space')).toBe(true);
    expect(debugLines.every((line) => line.name.startsWith('connector-placement:'))).toBe(true);
    expect(debugLines.every((line) => line.start?.[1] === line.end?.[1])).toBe(true);
    const debugCapture = map.captureVisibleLineInventory(100);
    expect(debugCapture.entries.filter((line) => line.debug).every((line) =>
      line.createdAtFrame === 100 && line.materialType.length > 0 && line.parentChain.length > 0
    )).toBe(true);
    expect(map.getDebugRegistrySnapshot().filter((entry) => entry.owner === 'connector-placement').length)
      .toBeGreaterThan(0);
    map.setConnectorPlacementDebugVisible(false);
    map.captureVisibleLineInventory(101);
    expect(map.getSceneLineInventory().filter((line) => line.debug)).toEqual([]);
    expect(map.getDebugRegistrySnapshot()).toEqual([]);
    expect(map.getLineLifecycleTimeline().some((entry) =>
      entry.event === 'removed' && entry.ownerSubsystem === 'connector-placement' && entry.frameId === 101
    )).toBe(true);

    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    map.routeFromKioskToStore('store-apex-upper');
    map.nextRouteJourneyLeg();
    const lines = map.getSceneLineInventory();
    expect(lines.some((line) => line.parentGroup === 'vertical-transfer-viz')).toBe(false);
    expect(map.getJourneyOrchestratorSnapshot().cameraOwner).toBe('vertical-transfer');
    expect(warn).not.toHaveBeenCalledWith(expect.stringContaining('camera ownership conflict'));
    warn.mockRestore();
    map.destroy();
  });

  it('captures actual journey frames without a cross-floor escalator trajectory', () => {
    let now = 0;
    const nowSpy = vi.spyOn(performance, 'now').mockImplementation(() => now);
    const map = new WayfinderMap(container(), {
      routingOptions: { vertical: { mode: 'escalator-only' } }
    });
    map.load(architecturalMap);
    map.routeFromKioskToStore('store-apex-upper');
    map.nextRouteJourneyLeg();
    now += 50;
    (map as unknown as { animate(): void }).animate();
    let maxVisibleDebugObjects = 0;
    let suspiciousConnectorLines = 0;
    for (let frame = 1; frame < 120; frame += 1) {
      now += 50;
      (map as unknown as { animate(): void }).animate();
      const capture = map.getLastVisibleLineCapture();
      maxVisibleDebugObjects = Math.max(
        maxVisibleDebugObjects,
        capture?.entries.filter((entry) => entry.debug && entry.renderedVisible).length ?? 0
      );
      suspiciousConnectorLines += capture?.suspicious.filter((entry) =>
        capture.entries.some((line) => line.uuid === entry.uuid && line.connectorId != null)
      ).length ?? 0;
    }
    expect(map.getLineLifecycleTimeline().some((entry) => entry.name === 'escalator-accent-line')).toBe(false);
    expect(maxVisibleDebugObjects).toBe(0);
    expect(suspiciousConnectorLines).toBe(0);
    map.destroy();
    nowSpy.mockRestore();
  });

  it('does not restore debug geometry from browser storage and enforces one UUID owner', () => {
    const storage = { setItem: vi.fn(), clear: vi.fn() };
    Object.defineProperty(window, 'localStorage', { configurable: true, value: storage });
    Object.defineProperty(window, 'sessionStorage', { configurable: true, value: storage });
    window.localStorage.setItem('wayfinder:journey-debug', 'true');
    window.sessionStorage.setItem('wayfinder:connector-debug', 'true');
    const map = new WayfinderMap(container());
    map.load(architecturalMap);
    expect(map.getDebugRegistrySnapshot()).toEqual([]);
    expect(map.getSceneLineInventory().filter((line) => line.debug && line.renderedVisible)).toEqual([]);

    const object = new Group();
    object.name = 'registry-owner-test';
    map.registerDebugObject('owner-a', object);
    expect(() => map.registerDebugObject('owner-b', object)).toThrow(/already belongs/);
    map.disposeAllDebugObjects();
    expect(map.getDebugRegistrySnapshot()).toEqual([]);
    map.destroy();
    expect(map.getDebugRegistrySnapshot()).toEqual([]);
    window.localStorage.clear();
    window.sessionStorage.clear();
  });

  it('invalidates old vertical callbacks and debug geometry on a rapid reroute', () => {
    const map = new WayfinderMap(container());
    map.load(architecturalMap);
    map.setConnectorPlacementDebugVisible(true);
    map.routeFromKioskToStore('store-apex-upper');
    map.nextRouteJourneyLeg();
    const firstGeneration = map.getJourneyOrchestratorSnapshot().generation;
    expect(map.getSceneLineInventory().filter((line) => line.debug)).toEqual([]);
    map.routeFromKioskToStore('store-pilot');
    const secondGeneration = map.getJourneyOrchestratorSnapshot().generation;
    expect(secondGeneration).toBeGreaterThan(firstGeneration);
    expect(map.getSceneLineInventory().some((line) => line.parentGroup === 'vertical-transfer-viz')).toBe(false);
    map.destroy();
  });

  it('auto-activates kiosk, draws continuous route ribbon, and clears', () => {
    const map = new WayfinderMap(container());
    map.load(architecturalMap);
    expect(map.getActiveKiosk()?.id).toBe('kiosk-main');
    expect(map.getSemanticMeshCount('kiosk')).toBeGreaterThan(0);
    const first = map.routeFromKioskToStore('store-pantry');
    expect(first.status).toBe('success');
    expect(first.nodeIds.at(-1)).toBe('e-g-10');
    expect(first.instructions?.length).toBeGreaterThan(0);
    expect(map.getSemanticMeshCount('route')).toBeGreaterThan(0);
    const audit = map.auditRouting('gallery-l0');
    expect(audit.valid).toBe(true);
    expect(map.routeFromKioskToStore('store-ember').nodeIds.at(-1)).toBe('e-g-03');
    map.clearRoute();
    expect(map.getActiveRoute()).toBeNull();
    expect(map.getSemanticMeshCount('route')).toBe(0);
    expect(map.routeFromKioskToPoi('poi-space-g-wc').status).toBe('success');
    map.focusRoute();
    map.destroy();
  });

  it('supports route animation presets and lifecycle events', () => {
    const map = new WayfinderMap(container());
    map.load(architecturalMap);
    const events: string[] = [];
    map.onEvent((event) => {
      if (event.type.startsWith('route-animation')) events.push(event.type);
    });
    map.applyRouteAnimationPreset('guided');
    expect(map.getRouteAnimation().flow).toBe('arrows');
    map.setRouteAnimation({ flow: 'pulse', revealDurationMs: 50, respectReducedMotion: false });
    expect(map.getRouteAnimation().flow).toBe('pulse');
    const route = map.routeFromKioskToStore('store-pantry', { focus: false });
    expect(route.status).toBe('success');
    map.restartRouteAnimation();
    map.pauseRouteAnimation();
    map.playRouteAnimation();
    map.clearRoute();
    expect(map.getSemanticMeshCount('route')).toBe(0);
    expect(events).toContain('route-animation-started');
    map.destroy();
  });

  it('supports route camera API, events, and interrupt without clearing route', () => {
    const map = new WayfinderMap(container());
    map.load(architecturalMap);
    map.setRouteCameraOptions({
      mode: 'start-to-end',
      introDurationMs: 50,
      travelDurationMs: 120,
      arrivalDurationMs: 50,
      explicitTravelDuration: true
    });
    map.setRouteAnimation({ respectReducedMotion: false, revealDurationMs: 120 });
    const events: string[] = [];
    map.onEvent((event) => {
      if (event.type.startsWith('route-camera')) events.push(event.type);
    });
    expect(map.getRouteCameraOptions().mode).toBe('start-to-end');
    const route = map.routeFromKioskToStore('store-pantry');
    expect(route.status).toBe('success');
    expect(map.isRouteCameraAnimating() || map.getRouteCameraPhase() !== 'idle').toBe(true);
    map.cancelRouteCameraAnimation();
    expect(map.wasRouteCameraInterrupted()).toBe(true);
    expect(map.getActiveRoute()?.result.status).toBe('success');
    expect(map.getSemanticMeshCount('route')).toBeGreaterThan(0);
    map.playRouteCameraAnimation();
    map.focusRouteStart();
    map.focusRouteDestination();
    map.clearRoute();
    expect(events.length).toBeGreaterThan(0);
    map.destroy();
  });

  it('does not start camera when routing fails', () => {
    const map = new WayfinderMap(container());
    const poisoned = {
      ...architecturalMap,
      routingGraph: {
        nodes: architecturalMap.routingGraph!.nodes,
        edges: [
          { id: 'fly', from: 'n-kiosk', to: 'e-g-10', bidirectional: true, status: 'active' as const }
        ]
      }
    };
    map.load(poisoned);
    const failed = map.routeFromKioskToStore('store-pantry');
    expect(failed.status).not.toBe('success');
    expect(map.getSemanticMeshCount('route')).toBe(0);
    expect(map.isRouteCameraAnimating()).toBe(false);
    expect(map.getRouteCameraPhase()).toBe('idle');
    map.destroy();
  });

  it('selects among kiosks and rejects inactive', () => {
    const map = new WayfinderMap(container());
    map.load({
      ...architecturalMap,
      kiosks: [
        ...(architecturalMap.kiosks ?? []),
        { id: 'kiosk-b', floorId: 'gallery-l0', position: [8, 13.2], routeNodeId: 'n-kiosk', status: 'active' },
        { id: 'kiosk-off', floorId: 'gallery-l0', position: [10, 13.2], routeNodeId: 'n-kiosk', status: 'inactive' }
      ]
    });
    map.setActiveKiosk('kiosk-b');
    expect(map.getActiveKiosk()?.id).toBe('kiosk-b');
    expect(() => map.setActiveKiosk('kiosk-off')).toThrow(/inactive/);
    map.setFloor('gallery-l1');
    expect(map.getActiveKiosk()?.floorId).toBe('gallery-l0');
    map.destroy();
    expect(() => map.setActiveKiosk('kiosk-b')).toThrow(/destroyed/);
  });
});
