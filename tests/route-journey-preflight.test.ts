import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { architecturalMap } from '../demo/data';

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

describe('journey preflight map integration', () => {
  it('starts from kiosk floor even when UI is on L2', () => {
    const map = new WayfinderMap(container());
    map.load(architecturalMap);
    map.setFloor('gallery-l2', { animate: false, source: 'user' });
    expect(map.getActiveFloorId()).toBe('gallery-l2');

    const floors: string[] = [];
    map.onEvent((event) => {
      if (event.type === 'floor-changed') floors.push(`${event.source ?? 'api'}:${event.floorId}`);
    });

    const route = map.routeFromKioskToStore('store-apex-upper', { play: true });
    expect(route.status).toBe('success');

    // Preflight origin’e döndürmeli
    expect(map.getActiveFloorId()).toBe('gallery-l0');
    const snap = map.getJourneyOrchestratorSnapshot();
    expect(snap.runtime?.originFloorId).toBe('gallery-l0');
    expect(snap.runtime?.visibleFloorId).toBe('gallery-l0');
    expect(snap.runtime?.currentPhysicalFloorId).toBe('gallery-l0');
    expect(snap.preflightPhase).toBe('playing-leg');
    expect(map.getSemanticMeshCount('route')).toBeGreaterThan(0);
    expect(floors.some((item) => item.includes('gallery-l0'))).toBe(true);
    map.destroy();
  });

  it('same-floor target with already-visible origin skips vertical and plays walk', () => {
    const map = new WayfinderMap(container());
    map.load(architecturalMap);
    expect(map.getActiveFloorId()).toBe('gallery-l0');
    const route = map.routeFromKioskToStore('store-pantry');
    expect(route.status).toBe('success');
    const journey = map.getActiveRouteJourney();
    expect(journey?.legs.every((leg) => leg.kind !== 'vertical-transfer')).toBe(true);
    expect(map.getJourneyOrchestratorSnapshot().preflightPhase).toBe('playing-leg');
    map.destroy();
  });

  it('restartJourneyFromOrigin invalidates previous generation', () => {
    const map = new WayfinderMap(container());
    map.load(architecturalMap);
    map.routeFromKioskToStore('store-apex-upper');
    const firstGen = map.getJourneyOrchestratorSnapshot().generation;
    map.restartJourneyFromOrigin();
    const secondGen = map.getJourneyOrchestratorSnapshot().generation;
    expect(secondGen).toBeGreaterThan(firstGen);
    expect(map.getActiveFloorId()).toBe('gallery-l0');
    map.destroy();
  });
});
