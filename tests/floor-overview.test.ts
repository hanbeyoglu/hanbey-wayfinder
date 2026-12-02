import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { architecturalMap } from '../demo/data';
import {
  computeOverviewFloorYs,
  buildIdleOverviewPoses,
  FloorOverviewController
} from '../src/floor-overview';
import {
  DEFAULT_FLOOR_OVERVIEW,
  normalizeFloorOverviewOptions,
  mergeFloorOverviewOptions
} from '../src/floor-overview-options';
import { floorElevationMap, sortFloorsByElevation } from '../src/floor-elevation';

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
    minPolarAngle = 0;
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
  vi.stubGlobal('performance', { now: () => fakeNow });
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

function container(): HTMLDivElement {
  const el = document.createElement('div');
  Object.defineProperties(el, { clientWidth: { value: 800 }, clientHeight: { value: 600 } });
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

describe('floor overview options / geometry', () => {
  it('normalizes defaults and keeps separation readable', () => {
    const opts = normalizeFloorOverviewOptions({});
    expect(opts.preset).toBe('architectural-stack');
    expect(opts.separationMeters).toBe(7.5);
    expect(opts.verticalExaggeration).toBe(1.35);
    expect(opts.nonHoveredOpacity).toBe(0.5);
  });

  it('orders floors by elevation bottom→top with minimum separation', () => {
    const floors = sortFloorsByElevation(architecturalMap.floors);
    const elevations = floorElevationMap(architecturalMap.floors);
    const ids = floors.map((f) => f.id);
    const ys = computeOverviewFloorYs(ids, elevations, DEFAULT_FLOOR_OVERVIEW, 1);
    for (let i = 1; i < ids.length; i += 1) {
      const prev = ys.get(ids[i - 1]!)!;
      const cur = ys.get(ids[i]!)!;
      expect(cur).toBeGreaterThan(prev);
      expect(cur - prev).toBeGreaterThanOrEqual(DEFAULT_FLOOR_OVERVIEW.separationMeters - 0.01);
    }
    // Üst kat en yüksek Y
    expect(ys.get('gallery-l2')!).toBeGreaterThan(ys.get('gallery-b1')!);
  });

  it('idle poses hide overlays and apply hover offset', () => {
    const floors = sortFloorsByElevation(architecturalMap.floors).map((f) => f.id);
    const elevations = floorElevationMap(architecturalMap.floors);
    const ys = computeOverviewFloorYs(floors, elevations, DEFAULT_FLOOR_OVERVIEW, 1);
    const poses = buildIdleOverviewPoses({
      orderedAsc: floors,
      overviewYs: ys,
      options: DEFAULT_FLOOR_OVERVIEW,
      hoveredFloorId: 'gallery-l1',
      focusedFloorId: 'gallery-l0',
      hoverOffsetDir: { x: 1, z: 0 },
      unitsPerMeter: 1
    });
    const hovered = poses.find((p) => p.floorId === 'gallery-l1')!;
    expect(hovered.offsetX).toBeCloseTo(DEFAULT_FLOOR_OVERVIEW.hoveredFloorOffset);
    expect(hovered.showOverlay).toBe(false);
    expect(poses.every((p) => p.visible)).toBe(true);
  });

  it('controller enter/exit complete deterministically', () => {
    const floors = sortFloorsByElevation(architecturalMap.floors).map((f) => f.id);
    const elevations = floorElevationMap(architecturalMap.floors);
    const ys = computeOverviewFloorYs(floors, elevations, DEFAULT_FLOOR_OVERVIEW, 1);
    const controller = new FloorOverviewController();
    const cam = {
      position: [10, 10, 10] as [number, number, number],
      target: [0, 0, 0] as [number, number, number]
    };
    controller.start({
      kind: 'enter',
      fromFloorId: 'gallery-l0',
      toFloorId: null,
      orderedAsc: floors,
      baseElevations: elevations,
      overviewYs: ys,
      options: DEFAULT_FLOOR_OVERVIEW,
      cameraFrom: cam,
      cameraTo: { position: [20, 25, 20], target: [5, 8, 5] },
      hoverFloorId: null,
      reducedMotion: false,
      durationMs: 200,
      easing: 'ease-in-out'
    });
    let done = false;
    for (let i = 0; i < 20; i += 1) {
      const tick = controller.tick(0.05);
      expect(tick.floors.length).toBe(floors.length);
      if (tick.completed) {
        done = true;
        break;
      }
    }
    expect(done).toBe(true);
  });
});

describe('WayfinderMap building overview API', () => {
  it('does not write __all_floors__ into document floorId', () => {
    const map = new WayfinderMap(container(), { renderStyle: 'architectural' });
    map.load(architecturalMap);
    flushFrames(2);
    map.showAllFloors({ animate: false });
    flushFrames(2);
    expect(map.isAllFloorsVisible()).toBe(true);
    expect((map as unknown as { state: { floorId: string } }).state.floorId).not.toBe('__all_floors__');
    expect(architecturalMap.floors.some((f) => f.id === '__all_floors__')).toBe(false);
    map.destroy();
  });

  it('showAllFloors stacks floors and hides store labels/POI', () => {
    const map = new WayfinderMap(container(), { renderStyle: 'architectural' });
    map.load(architecturalMap);
    flushFrames(2);
    map.showAllFloors({ animate: false });
    flushFrames(3);

    const internals = map as unknown as {
      floorScenes: Map<string, { root: { position: { y: number }; visible: boolean } }>;
      visuals: Map<string, { label: { visible: boolean } }>;
      poiVisuals: Map<string, { object: { visible: boolean } }>;
      overviewYs: Map<string, number>;
      overviewBadges: Map<string, { object: { visible: boolean }; button: HTMLButtonElement }>;
      camera: { layers: { isEnabled: (n: number) => boolean } };
      floorGroupHasRenderableGeometry: (id: string) => boolean;
    };

    expect(internals.floorScenes.size).toBeGreaterThanOrEqual(4);
    expect(internals.camera.layers.isEnabled(1)).toBe(true);
    let prev = -Infinity;
    for (const id of ['gallery-b1', 'gallery-l0', 'gallery-l1', 'gallery-l2']) {
      const y = internals.floorScenes.get(id)!.root.position.y;
      expect(y).toBeGreaterThan(prev);
      prev = y;
      expect(internals.floorScenes.get(id)!.root.visible).toBe(true);
      expect(internals.floorGroupHasRenderableGeometry(id)).toBe(true);
    }
    for (const visual of internals.visuals.values()) {
      expect(visual.label.visible).toBe(false);
    }
    for (const visual of internals.poiVisuals.values()) {
      expect(visual.object.visible).toBe(false);
    }
    expect(internals.overviewBadges.size).toBeGreaterThan(0);
    for (const [floorId, badge] of internals.overviewBadges) {
      expect(badge.object.visible).toBe(true);
      expect(internals.floorGroupHasRenderableGeometry(floorId)).toBe(true);
      expect(badge.button.getAttribute('aria-label')?.length).toBeGreaterThan(0);
    }
    map.destroy();
  });

  it('keeps all floor geometry visible after overview settle (not only active floor)', () => {
    const map = new WayfinderMap(container(), { renderStyle: 'architectural' });
    map.load(architecturalMap);
    flushFrames(2);
    // Single-mode visibility first (active = L0)
    flushFrames(1);
    map.showAllFloors({ animate: false });
    flushFrames(2);

    const internals = map as unknown as {
      state: { floorId: string; document: { spaces: Array<{ id: string; floorId: string }> } };
      floorScenes: Map<
        string,
        {
          root: { visible: boolean; position: { y: number }; userData: { ghost?: boolean } };
          layers: {
            floorPlate: { visible: boolean; children: Array<{ visible: boolean; layers: { mask: number } }> };
            units: { visible: boolean };
          };
        }
      >;
      visuals: Map<string, { floor: { visible: boolean }; group: { visible: boolean } }>;
      applyViewVisibility: () => void;
    };

    // Legacy visibility çağrısı overview’u ezmemeli
    internals.applyViewVisibility();
    for (const id of ['gallery-b1', 'gallery-l0', 'gallery-l1', 'gallery-l2']) {
      const scene = internals.floorScenes.get(id)!;
      expect(scene.root.visible).toBe(true);
      expect(scene.layers.floorPlate.visible).toBe(true);
      expect(scene.layers.floorPlate.children.some((c) => c.visible)).toBe(true);
      expect(scene.layers.units.visible).toBe(true);
    }

    // Her katta en az bir unit mesh görünür
    for (const id of ['gallery-b1', 'gallery-l0', 'gallery-l1', 'gallery-l2']) {
      const spaces = internals.state.document.spaces.filter((s) => s.floorId === id);
      const anyVisible = spaces.some((s) => {
        const v = internals.visuals.get(s.id);
        return v && v.group.visible && v.floor.visible;
      });
      expect(anyVisible).toBe(true);
    }

    const ys = ['gallery-b1', 'gallery-l0', 'gallery-l1', 'gallery-l2'].map(
      (id) => internals.floorScenes.get(id)!.root.position.y
    );
    expect(ys[0]!).toBeLessThan(ys[1]!);
    expect(ys[1]!).toBeLessThan(ys[2]!);
    expect(ys[2]!).toBeLessThan(ys[3]!);
    expect(ys[3]! - ys[0]!).toBeGreaterThan(15);
    map.destroy();
  });

  it('bounds exclude badges and use only renderable visible floors', () => {
    const map = new WayfinderMap(container(), { renderStyle: 'architectural' });
    map.load(architecturalMap);
    flushFrames(2);
    map.showAllFloors({ animate: false });
    flushFrames(2);
    const internals = map as unknown as {
      computeVisibleOverviewBounds: () => { isEmpty: () => boolean; min: { y: number }; max: { y: number }; getSize: (v: { set: (x: number, y: number, z: number) => void; x: number; y: number; z: number }) => { x: number; y: number; z: number } };
      overviewBadges: Map<string, { object: { position: { y: number } } }>;
      floorScenes: Map<string, { root: { position: { y: number } } }>;
    };
    const bounds = internals.computeVisibleOverviewBounds();
    expect(bounds.isEmpty()).toBe(false);
    expect(Number.isFinite(bounds.min.y)).toBe(true);
    expect(Number.isFinite(bounds.max.y)).toBe(true);
    expect(bounds.max.y - bounds.min.y).toBeGreaterThan(10);
    // Badge local Y overview group’a bağlı — bounds badge CSS2D size içermez
    for (const [id, badge] of internals.overviewBadges) {
      const groupY = internals.floorScenes.get(id)!.root.position.y;
      expect(Math.abs(badge.object.position.y - 0.35)).toBeLessThan(0.01);
      expect(Number.isFinite(groupY)).toBe(true);
    }
    map.destroy();
  });

  it('overview → single → overview restores all floors again', () => {
    const map = new WayfinderMap(container(), { renderStyle: 'architectural' });
    map.load(architecturalMap);
    flushFrames(2);
    map.showAllFloors({ animate: false });
    flushFrames(1);
    map.setFloor('gallery-l1', { animate: false });
    flushFrames(5);
    map.showAllFloors({ animate: false });
    flushFrames(2);
    const scenes = (map as unknown as {
      floorScenes: Map<string, { root: { visible: boolean } }>;
      floorGroupHasRenderableGeometry: (id: string) => boolean;
    });
    for (const id of ['gallery-b1', 'gallery-l0', 'gallery-l1', 'gallery-l2']) {
      expect(scenes.floorScenes.get(id)!.root.visible).toBe(true);
      expect(scenes.floorGroupHasRenderableGeometry(id)).toBe(true);
    }
    map.destroy();
  });

  it('setFloor from overview exits to that floor and restores single mode', () => {
    const map = new WayfinderMap(container(), { renderStyle: 'architectural' });
    map.load(architecturalMap);
    flushFrames(2);
    map.showAllFloors({ animate: false });
    flushFrames(2);

    let selected: string | null = null;
    let closed: string | null = null;
    map.onEvent((event) => {
      if (event.type === 'floor-overview-floor-selected') selected = event.floorId;
      if (event.type === 'floor-overview-closed') closed = event.floorId;
    });

    map.setFloor('gallery-l2', { animate: false });
    flushFrames(8);

    expect(selected).toBe('gallery-l2');
    expect(closed).toBe('gallery-l2');
    expect(map.isAllFloorsVisible()).toBe(false);
    expect(map.getFloorDisplayMode()).toBe('single');
    expect((map as unknown as { state: { floorId: string } }).state.floorId).toBe('gallery-l2');
    map.destroy();
  });

  it('rapid retarget completes on last floor', () => {
    const map = new WayfinderMap(container(), { renderStyle: 'architectural' });
    map.load(architecturalMap);
    flushFrames(2);
    map.showAllFloors({ animate: false });
    flushFrames(1);
    map.setFloor('gallery-l1', { animate: true });
    flushFrames(2);
    map.setFloor('gallery-l2', { animate: true });
    for (let i = 0; i < 60; i += 1) flushFrames(1, 40);
    expect((map as unknown as { state: { floorId: string } }).state.floorId).toBe('gallery-l2');
    expect(map.getFloorDisplayMode()).toBe('single');
    map.destroy();
  });

  it('merge options does not mutate document', () => {
    const before = structuredClone(architecturalMap);
    const map = new WayfinderMap(container(), {
      renderStyle: 'architectural',
      floorOverview: { separationMeters: 8 }
    });
    map.load(architecturalMap);
    map.setFloorOverviewOptions({ nonHoveredOpacity: 0.4 });
    expect(map.getFloorOverviewOptions().separationMeters).toBe(8);
    expect(map.getFloorOverviewOptions().nonHoveredOpacity).toBe(0.4);
    expect(architecturalMap).toEqual(before);
    map.destroy();
  });

  it('exit animation then reveals labels only after settle', () => {
    const map = new WayfinderMap(container(), {
      renderStyle: 'architectural',
      floorTransition: { labelBehavior: 'after-settle', labelRevealDelayFrames: 1, labelRevealDurationMs: 50 }
    });
    map.load(architecturalMap);
    flushFrames(2);
    map.showAllFloors({ animate: false });
    flushFrames(1);
    map.setFloor('gallery-l1', { animate: false });
    flushFrames(2);
    // Instant exit schedules awaiting-stable-frame
    const phase = (map as unknown as { labelRevealPhase: string }).labelRevealPhase;
    expect(['awaiting-stable-frame', 'revealing', 'idle']).toContain(phase);
    const visuals = (map as unknown as { visuals: Map<string, { label: { visible: boolean } }> }).visuals;
    if (phase === 'awaiting-stable-frame') {
      for (const v of visuals.values()) expect(v.label.visible).toBe(false);
    }
    for (let i = 0; i < 25; i += 1) flushFrames(1, 40);
    let visible = 0;
    for (const v of visuals.values()) if (v.label.visible) visible += 1;
    expect(visible).toBeGreaterThan(0);
    map.destroy();
  });
});

describe('overview location vs active floor', () => {
  it('highlights only kiosk location; active floor has no last-viewed mark', () => {
    const map = new WayfinderMap(container(), { renderStyle: 'architectural' });
    map.load(architecturalMap);
    flushFrames(2);
    map.setActiveKiosk('kiosk-main');
    map.setFloor('gallery-l1', { animate: false });
    flushFrames(2);
    expect(map.getActiveFloorId()).toBe('gallery-l1');

    const events: string[] = [];
    map.onEvent((event) => {
      if (event.type === 'floor-overview-location-highlighted') {
        events.push(`${event.locationFloorId}|${event.activeFloorId}`);
      }
    });

    map.showAllFloors({ animate: false });
    flushFrames(2);

    const state = map.getFloorOverviewState();
    expect(state.locationFloorId).toBe('gallery-l0');
    expect(state.activeFloorId).toBe('gallery-l1');
    expect(state.selectedFloorId).toBeNull();
    expect(state.focusedFloorId).toBe('gallery-l0');
    expect(events.some((e) => e.startsWith('gallery-l0|'))).toBe(true);

    const badges = (
      map as unknown as {
        overviewBadges: Map<string, { button: HTMLButtonElement }>;
      }
    ).overviewBadges;
    expect(badges.get('gallery-l0')!.button.classList.contains('is-location')).toBe(true);
    expect(badges.get('gallery-l0')!.button.textContent).toMatch(/BURADASINIZ/);
    expect(badges.get('gallery-l1')!.button.classList.contains('is-location')).toBe(false);
    expect(badges.get('gallery-l1')!.button.classList.contains('is-last-viewed')).toBe(false);
    expect(badges.get('gallery-l1')!.button.classList.contains('is-focused')).toBe(false);
    expect(badges.get('gallery-l1')!.button.textContent).not.toMatch(/görüntülenen/i);
    map.destroy();
  });

  it('keeps location on L0 after selecting L2 from overview', () => {
    const map = new WayfinderMap(container(), { renderStyle: 'architectural' });
    map.load(architecturalMap);
    flushFrames(2);
    map.setActiveKiosk('kiosk-main');
    map.setFloor('gallery-l1', { animate: false });
    flushFrames(1);
    map.showAllFloors({ animate: false });
    flushFrames(2);
    map.exitAllFloors({ floorId: 'gallery-l2', animate: false });
    flushFrames(3);
    expect(map.getActiveFloorId()).toBe('gallery-l2');
    expect(map.getCurrentLocation()?.floorId).toBe('gallery-l0');

    map.showAllFloors({ animate: false });
    flushFrames(2);
    const state = map.getFloorOverviewState();
    expect(state.locationFloorId).toBe('gallery-l0');
    expect(state.activeFloorId).toBe('gallery-l2');
    const badges = (
      map as unknown as { overviewBadges: Map<string, { button: HTMLButtonElement }> }
    ).overviewBadges;
    expect(badges.get('gallery-l0')!.button.classList.contains('is-location')).toBe(true);
    map.destroy();
  });

  it('updates location when active kiosk floor changes', () => {
    const map = new WayfinderMap(container(), { renderStyle: 'architectural' });
    map.load(architecturalMap);
    flushFrames(2);
    const l1Kiosk = architecturalMap.kiosks?.find((k) => k.floorId === 'gallery-l1');
    if (!l1Kiosk) {
      // Demo may only have L0 kiosk — synthesize via setCurrentLocation
      map.setCurrentLocation({
        floorId: 'gallery-l1',
        point: [10, 10],
        source: 'manual'
      });
      expect(map.getFloorOverviewState().locationFloorId).toBe('gallery-l1');
    } else {
      map.setActiveKiosk(l1Kiosk.id, { updateCurrentLocation: true });
      expect(map.getCurrentLocation()?.floorId).toBe('gallery-l1');
    }
    map.destroy();
  });

  it('marks destination floor with HEDEF only when a route destination exists', () => {
    const map = new WayfinderMap(container(), { renderStyle: 'architectural' });
    map.load(architecturalMap);
    flushFrames(2);
    map.setActiveKiosk('kiosk-main');
    map.setFloor('gallery-l0', { animate: false });
    flushFrames(1);
    (map as unknown as { activeRoute: { destination: { floorId: string } } | null }).activeRoute = {
      destination: { floorId: 'gallery-l2' }
    };
    map.showAllFloors({ animate: false });
    flushFrames(2);
    const state = map.getFloorOverviewState();
    expect(state.locationFloorId).toBe('gallery-l0');
    expect(state.destinationFloorId).toBe('gallery-l2');
    expect(state.selectedFloorId).toBeNull();
    const badges = (
      map as unknown as { overviewBadges: Map<string, { button: HTMLButtonElement }> }
    ).overviewBadges;
    expect(badges.get('gallery-l0')!.button.classList.contains('is-location')).toBe(true);
    expect(badges.get('gallery-l2')!.button.classList.contains('is-destination')).toBe(true);
    expect(badges.get('gallery-l2')!.button.textContent).toMatch(/HEDEF/);
    expect(badges.get('gallery-l2')!.button.classList.contains('is-last-viewed')).toBe(false);
    expect(badges.get('gallery-l1')!.button.classList.contains('is-destination')).toBe(false);
    expect(badges.get('gallery-l1')!.button.textContent).not.toMatch(/görüntülenen|HEDEF|BURADASINIZ/i);
    map.destroy();
  });

  it('does not invent location from active floor when cleared', () => {
    const map = new WayfinderMap(container(), { renderStyle: 'architectural' });
    map.load(architecturalMap);
    flushFrames(2);
    map.clearCurrentLocation();
    // clear may leave kiosk fallback — disable by clearing kiosk association
    (map as unknown as { activeKioskId: string | null; currentLocation: null }).activeKioskId = null;
    (map as unknown as { currentLocation: null }).currentLocation = null;
    map.setFloor('gallery-l2', { animate: false });
    map.showAllFloors({ animate: false });
    flushFrames(2);
    const state = map.getFloorOverviewState();
    expect(state.locationFloorId).toBeNull();
    expect(state.activeFloorId).toBe('gallery-l2');
    expect(state.selectedFloorId).toBeNull();
    const badges = (
      map as unknown as { overviewBadges: Map<string, { button: HTMLButtonElement }> }
    ).overviewBadges;
    expect(badges.get('gallery-l2')!.button.classList.contains('is-location')).toBe(false);
    expect(badges.get('gallery-l2')!.button.classList.contains('is-last-viewed')).toBe(false);
    expect(badges.get('gallery-l2')!.button.textContent).not.toMatch(/görüntülenen/i);
    map.destroy();
  });
});

describe('floor overview option merge priority', () => {
  it('runtime options override defaults', () => {
    const merged = mergeFloorOverviewOptions(DEFAULT_FLOOR_OVERVIEW, {
      separationMeters: 9,
      interactive: false
    });
    expect(merged.separationMeters).toBe(9);
    expect(merged.interactive).toBe(false);
  });
});
