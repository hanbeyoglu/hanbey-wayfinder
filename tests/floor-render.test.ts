import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { architecturalMap } from '../demo/data';
import { validateMapDocument } from '../src/validation';
import { resolveFloorElevation, sortFloorsByElevation } from '../src/floor-elevation';

vi.mock('three', async (importOriginal) => {
  const actual = await importOriginal<typeof import('three')>();
  class WebGLRenderer {
    readonly domElement = document.createElement('canvas');
    shadowMap = { enabled: false, type: 0 };
    outputColorSpace = '';
    toneMapping = 0;
    toneMappingExposure = 1;
    setPixelRatio(): void {}
    setClearColor(): void {}
    setSize(): void {}
    render = vi.fn();
    dispose(): void {}
  }
  return { ...actual, WebGLRenderer };
});

vi.mock('three/examples/jsm/controls/OrbitControls.js', async () => {
  const { EventDispatcher, Vector3: V3 } = await vi.importActual<typeof import('three')>('three');
  class OrbitControls extends EventDispatcher {
    readonly target = new V3();
    enableDamping = false;
    dampingFactor = 0;
    minDistance = 0;
    maxDistance = Infinity;
    maxPolarAngle = Math.PI;
    update(): boolean {
      return false;
    }
    dispose(): void {}
  }
  return { OrbitControls };
});

vi.mock('three/examples/jsm/renderers/CSS2DRenderer.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('three/examples/jsm/renderers/CSS2DRenderer.js')>();
  class CSS2DRenderer {
    readonly domElement = document.createElement('div');
    setSize(): void {}
    render = vi.fn();
  }
  return { ...actual, CSS2DRenderer };
});

class ResizeObserverStub {
  observe(): void {}
  disconnect(): void {}
}

let WayfinderMap: typeof import('../src/wayfinder-map').WayfinderMap;
let rafQueue: FrameRequestCallback[] = [];
let fakeNow = 1000;

beforeAll(async () => {
  vi.stubGlobal('ResizeObserver', ResizeObserverStub);
  vi.stubGlobal('performance', {
    now: () => fakeNow
  });
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
    rafQueue.push(cb);
    return rafQueue.length;
  });
  vi.stubGlobal('cancelAnimationFrame', () => undefined);
  ({ WayfinderMap } = await import('../src/wayfinder-map'));
});

beforeEach(() => {
  document.body.replaceChildren();
  rafQueue = [];
  fakeNow = 1000;
});

function container(width = 800, height = 600): HTMLDivElement {
  const el = document.createElement('div');
  Object.defineProperties(el, { clientWidth: { value: width }, clientHeight: { value: height } });
  document.body.append(el);
  return el;
}

function flushFrames(n = 3, stepMs = 50): void {
  for (let i = 0; i < n; i += 1) {
    fakeNow += stepMs;
    const batch = rafQueue.splice(0, rafQueue.length);
    for (const cb of batch) cb(fakeNow);
  }
}

describe('demo multi-floor document', () => {
  it('has at least three floors with deterministic elevations', () => {
    expect(architecturalMap.floors.length).toBeGreaterThanOrEqual(3);
    const sorted = sortFloorsByElevation(architecturalMap.floors);
    for (let i = 1; i < sorted.length; i += 1) {
      const prev = resolveFloorElevation(sorted[i - 1]!, { floors: architecturalMap.floors });
      const next = resolveFloorElevation(sorted[i]!, { floors: architecturalMap.floors });
      expect(next).toBeGreaterThanOrEqual(prev);
    }
    validateMapDocument(architecturalMap);
  });

  it('keeps vertical connectors aligned within tolerance', () => {
    const lifts = architecturalMap.spaces.filter((s) => s.type === 'elevator' && s.label === 'Asansör');
    const byApprox = new Map<string, typeof lifts>();
    for (const space of lifts) {
      const c = space.polygon.reduce((acc, p) => [acc[0] + p[0], acc[1] + p[1]] as const, [0, 0] as const);
      const cx = c[0] / space.polygon.length;
      const cy = c[1] / space.polygon.length;
      const key = `${cx.toFixed(0)},${cy.toFixed(0)}`;
      const list = byApprox.get(key) ?? [];
      list.push(space);
      byApprox.set(key, list);
    }
    // En az bir asansör kulesi birden fazla katta hizalı
    expect([...byApprox.values()].some((list) => list.length >= 2)).toBe(true);

    for (const connector of architecturalMap.connectors ?? []) {
      for (const linked of connector.linkedFloorIds ?? []) {
        expect(architecturalMap.floors.some((f) => f.id === linked)).toBe(true);
      }
    }
  });
});

describe('render invalidation on setFloor', () => {
  it('requests render without mouse/scroll and updates both renderers', () => {
    const map = new WayfinderMap(container(), { renderStyle: 'architectural' });
    map.load(architecturalMap);
    flushFrames(2);

    const renderer = (map as unknown as { renderer: { render: ReturnType<typeof vi.fn> } }).renderer;
    const labelRenderer = (map as unknown as { labelRenderer: { render: ReturnType<typeof vi.fn> } }).labelRenderer;
    const webglBefore = renderer.render.mock.calls.length;
    const cssBefore = labelRenderer.render.mock.calls.length;

    map.setFloor('gallery-l1', { animate: false });
    flushFrames(2);

    expect(renderer.render.mock.calls.length).toBeGreaterThan(webglBefore);
    expect(labelRenderer.render.mock.calls.length).toBeGreaterThan(cssBefore);

    const root = (map as unknown as { floorScenes: Map<string, { root: { visible: boolean; position: { y: number } } }> }).floorScenes;
    expect(root.get('gallery-l1')?.root.visible).toBe(true);
    expect(root.get('gallery-l0')?.root.visible).toBe(false);
    expect(root.get('gallery-l1')!.root.position.y).toBeGreaterThan(root.get('gallery-l0')!.root.position.y);

    map.destroy();
  });

  it('sleeps RAF after instant floor change when idle', () => {
    const map = new WayfinderMap(container(), { renderStyle: 'architectural' });
    map.load(architecturalMap);
    flushFrames(4);
    map.setFloor('gallery-l2', { animate: false });
    flushFrames(6);
    const active = (map as unknown as { renderLoopActive: boolean }).renderLoopActive;
    expect(active).toBe(false);
    map.destroy();
  });

  it('animates stack transition and ends interactive on target only', () => {
    const map = new WayfinderMap(container(), {
      renderStyle: 'architectural',
      floorTransition: { enabled: true, mode: 'stack', durationMs: 200, fitTargetOnArrival: false }
    });
    map.load(architecturalMap);
    flushFrames(2);
    const events: string[] = [];
    map.onEvent((event) => {
      if (event.type.startsWith('floor-transition')) events.push(event.type);
    });
    map.setFloor('gallery-l1');
    for (let i = 0; i < 40; i += 1) flushFrames(1);
    expect(events).toContain('floor-transition-started');
    expect(events).toContain('floor-transition-completed');
    const scenes = (map as unknown as { floorScenes: Map<string, { root: { userData: { interactive?: boolean; ghost?: boolean } } }> }).floorScenes;
    expect(scenes.get('gallery-l1')?.root.userData.interactive).toBe(true);
    expect(scenes.get('gallery-l0')?.root.userData.interactive).not.toBe(true);
    map.destroy();
  });

  it('stack mode adjacent shows neighbors', () => {
    const map = new WayfinderMap(container(), { renderStyle: 'architectural' });
    map.load(architecturalMap);
    map.setFloor('gallery-l0', { animate: false });
    map.setFloorStackMode('adjacent');
    flushFrames(2);
    const scenes = (map as unknown as { floorScenes: Map<string, { root: { visible: boolean } }> }).floorScenes;
    expect(scenes.get('gallery-l0')?.root.visible).toBe(true);
    expect(scenes.get('gallery-l1')?.root.visible).toBe(true);
    expect(scenes.get('gallery-b1')?.root.visible).toBe(true);
    map.setFloorStackMode('single');
    flushFrames(1);
    expect(scenes.get('gallery-l1')?.root.visible).toBe(false);
    map.destroy();
  });

  it('keeps floor plates visible mid-transition and hides overlays on ghost', () => {
    const map = new WayfinderMap(container(), {
      renderStyle: 'architectural',
      floorTransition: { enabled: true, mode: 'stack', durationMs: 400, fitTargetOnArrival: true }
    });
    map.load(architecturalMap);
    flushFrames(2);
    map.setFloor('gallery-l1');
    for (let i = 0; i < 4; i += 1) flushFrames(1, 40);
    const scenes = (map as unknown as {
      floorScenes: Map<string, { root: { visible: boolean; userData: { ghost?: boolean }; position: { y: number } }; layers: { floorPlate: { children: Array<{ visible: boolean }> }; pois: { visible: boolean } } }>
    }).floorScenes;
    const source = scenes.get('gallery-l0')!;
    const target = scenes.get('gallery-l1')!;
    expect(source.root.visible).toBe(true);
    expect(target.root.visible).toBe(true);
    expect(source.layers.floorPlate.children.some((c) => c.visible)).toBe(true);
    expect(target.layers.floorPlate.children.some((c) => c.visible)).toBe(true);
    expect(source.root.userData.ghost).toBe(true);
    expect(target.root.userData.ghost).toBe(false);
    expect(source.layers.pois.visible).toBe(false);
    expect(target.root.position.y).toBeGreaterThan(source.root.position.y);
    for (let i = 0; i < 30; i += 1) flushFrames(1, 50);
    expect(scenes.get('gallery-l1')?.root.userData.ghost).toBeFalsy();
    map.destroy();
  });
});
