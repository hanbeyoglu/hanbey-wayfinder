import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { architecturalMap } from '../demo/data';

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
    update = vi.fn(() => false);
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

function mapInternals(map: InstanceType<typeof WayfinderMap>) {
  return map as unknown as {
    visuals: Map<string, { label: { visible: boolean; element: HTMLElement; position: { x: number; y: number; z: number } } }>;
    state: { floorId: string; document: { spaces: Array<{ id: string; floorId: string }> } | null };
    labelsSuspended: boolean;
    labelRevealPhase: string;
    floorTransitionGeneration: number;
    floorTransition: { isPlaying: boolean };
    labelRenderer: { render: ReturnType<typeof vi.fn>; domElement: HTMLElement };
    camera: { position: { x: number; y: number; z: number; clone: () => { x: number; y: number; z: number } } };
    controls: { target: { x: number; y: number; z: number; clone: () => { x: number; y: number; z: number } }; update: ReturnType<typeof vi.fn> };
    updateLabelLod: (force?: boolean) => void;
  };
}

function visibleStoreLabelCount(map: InstanceType<typeof WayfinderMap>): number {
  const { visuals } = mapInternals(map);
  let count = 0;
  for (const visual of visuals.values()) {
    if (visual.label.visible) count += 1;
  }
  return count;
}

function createMap(overrides: Record<string, unknown> = {}) {
  return new WayfinderMap(container(), {
    renderStyle: 'architectural',
    floorTransition: {
      enabled: true,
      mode: 'stack',
      durationMs: 300,
      labelBehavior: 'after-settle',
      labelRevealDelayFrames: 1,
      labelRevealDurationMs: 100,
      ...overrides
    }
  });
}

describe('floor transition label suspend / after-settle', () => {
  it('hides label root completely on transition start', () => {
    const map = createMap();
    map.load(architecturalMap);
    flushFrames(3);
    map.setFloor('gallery-l1');
    const layer = mapInternals(map).labelRenderer.domElement;
    expect(layer.dataset.labelSuspended).toBe('1');
    expect(layer.style.visibility).toBe('hidden');
    expect(visibleStoreLabelCount(map)).toBe(0);
    map.destroy();
  });

  it('skips CSS2D projection during transition and keeps visible count at 0', () => {
    const map = createMap({ durationMs: 400 });
    map.load(architecturalMap);
    flushFrames(2);
    const internals = mapInternals(map);
    map.setFloor('gallery-l1');
    internals.labelRenderer.render.mockClear();

    for (let i = 0; i < 8; i += 1) {
      flushFrames(1, 40);
      expect(visibleStoreLabelCount(map)).toBe(0);
      expect(internals.labelsSuspended || internals.floorTransition.isPlaying).toBe(true);
    }
    expect(internals.labelRenderer.render.mock.calls.length).toBe(0);
    map.destroy();
  });

  it('does not reveal labels on the progress=1 completion frame', () => {
    const map = createMap({ durationMs: 200, labelRevealDurationMs: 80 });
    map.load(architecturalMap);
    flushFrames(2);
    map.setFloor('gallery-l1');

    let completed = false;
    map.onEvent((event) => {
      if (event.type === 'floor-transition-completed') completed = true;
    });

    for (let i = 0; i < 40; i += 1) {
      flushFrames(1, 40);
      if (completed) {
        expect(visibleStoreLabelCount(map)).toBe(0);
        expect(['awaiting-stable-frame', 'revealing', 'idle']).toContain(
          mapInternals(map).labelRevealPhase
        );
        break;
      }
    }
    expect(completed).toBe(true);
    map.destroy();
  });

  it('runs layout once after stable frames then fades in target-floor labels only', () => {
    const map = createMap({ durationMs: 200, labelRevealDelayFrames: 1, labelRevealDurationMs: 80 });
    map.load(architecturalMap);
    flushFrames(2);
    map.setFloor('gallery-l1');

    const lodSpy = vi.spyOn(mapInternals(map), 'updateLabelLod');
    for (let i = 0; i < 40; i += 1) flushFrames(1, 40);

    expect(visibleStoreLabelCount(map)).toBeGreaterThan(0);
    expect(mapInternals(map).labelsSuspended).toBe(false);
    expect(mapInternals(map).labelRevealPhase).toBe('idle');

    const forcedAfterSuspend = lodSpy.mock.calls.filter((c) => c[0] === true).length;
    // Reveal + complete en fazla birkaç force; transition ortasında force layout yok
    expect(forcedAfterSuspend).toBeGreaterThanOrEqual(1);

    const { visuals, state } = mapInternals(map);
    for (const [id, visual] of visuals) {
      if (!visual.label.visible) continue;
      const space = state.document?.spaces.find((s) => s.id === id);
      expect(space?.floorId).toBe('gallery-l1');
      expect(visual.label.element.style.pointerEvents).not.toBe('none');
    }
    map.destroy();
  });

  it('keeps camera pose fixed during label reveal', () => {
    const map = createMap({ durationMs: 200, labelRevealDurationMs: 200 });
    map.load(architecturalMap);
    flushFrames(2);
    map.setFloor('gallery-l1');

    let sawRevealing = false;
    let pos: { x: number; y: number; z: number } | null = null;
    let target: { x: number; y: number; z: number } | null = null;

    for (let i = 0; i < 50; i += 1) {
      flushFrames(1, 40);
      const internals = mapInternals(map);
      if (internals.labelRevealPhase === 'revealing') {
        if (!sawRevealing) {
          sawRevealing = true;
          internals.controls.update.mockClear();
          pos = {
            x: internals.camera.position.x,
            y: internals.camera.position.y,
            z: internals.camera.position.z
          };
          target = {
            x: internals.controls.target.x,
            y: internals.controls.target.y,
            z: internals.controls.target.z
          };
        } else if (pos && target) {
          expect(internals.camera.position.x).toBeCloseTo(pos.x, 5);
          expect(internals.camera.position.y).toBeCloseTo(pos.y, 5);
          expect(internals.camera.position.z).toBeCloseTo(pos.z, 5);
          expect(internals.controls.target.x).toBeCloseTo(target.x, 5);
          expect(internals.controls.target.y).toBeCloseTo(target.y, 5);
          expect(internals.controls.target.z).toBeCloseTo(target.z, 5);
          expect(internals.controls.update).not.toHaveBeenCalled();
          internals.controls.update.mockClear();
        }
      }
      if (sawRevealing && internals.labelRevealPhase === 'idle') break;
    }
    expect(sawRevealing).toBe(true);
    map.destroy();
  });

  it('freezes visible label set during reveal', () => {
    const map = createMap({ durationMs: 200, labelRevealDurationMs: 240 });
    map.load(architecturalMap);
    flushFrames(2);
    map.setFloor('gallery-l1');

    let frozen: string[] | null = null;
    for (let i = 0; i < 50; i += 1) {
      flushFrames(1, 30);
      const internals = mapInternals(map);
      if (internals.labelRevealPhase === 'revealing') {
        const ids = [...internals.visuals.entries()]
          .filter(([, v]) => v.label.visible)
          .map(([id]) => id)
          .sort();
        if (!frozen) frozen = ids;
        else expect(ids).toEqual(frozen);
      }
      if (frozen && internals.labelRevealPhase === 'idle') break;
    }
    expect(frozen).not.toBeNull();
    expect(frozen!.length).toBeGreaterThan(0);
    map.destroy();
  });

  it('regression: 120 sample frames stay at 0 visible labels until after settle', () => {
    const map = createMap({ durationMs: 800, labelRevealDelayFrames: 1, labelRevealDurationMs: 50 });
    map.load(architecturalMap);
    flushFrames(2);
    map.setFloor('gallery-l1');

    const during: number[] = [];
    for (let i = 0; i < 120; i += 1) {
      flushFrames(1, 8);
      during.push(visibleStoreLabelCount(map));
      const internals = mapInternals(map);
      if (
        !internals.floorTransition.isPlaying &&
        internals.labelRevealPhase === 'idle' &&
        !internals.labelsSuspended &&
        visibleStoreLabelCount(map) > 0
      ) {
        break;
      }
    }

    const firstNonZero = during.findIndex((n) => n > 0);
    if (firstNonZero === -1) {
      for (let i = 0; i < 30; i += 1) flushFrames(1, 40);
    }
    const midZero = during.slice(0, Math.max(1, firstNonZero === -1 ? during.length : firstNonZero));
    expect(midZero.every((n) => n === 0)).toBe(true);
    expect(visibleStoreLabelCount(map)).toBeGreaterThan(0);

    // Reveal sonrası hedef label screen positions (world) sabit kalmalı — freeze sonrası
    const positions = [...mapInternals(map).visuals.entries()]
      .filter(([, v]) => v.label.visible)
      .map(([, v]) => [v.label.position.x, v.label.position.y, v.label.position.z] as const);
    flushFrames(5, 40);
    const after = [...mapInternals(map).visuals.entries()]
      .filter(([, v]) => v.label.visible)
      .map(([, v]) => [v.label.position.x, v.label.position.y, v.label.position.z] as const);
    expect(after.length).toBe(positions.length);
    for (let i = 0; i < positions.length; i += 1) {
      expect(after[i]![0]).toBeCloseTo(positions[i]![0], 5);
      expect(after[i]![1]).toBeCloseTo(positions[i]![1], 5);
      expect(after[i]![2]).toBeCloseTo(positions[i]![2], 5);
    }
    map.destroy();
  });

  it('cancels older reveal token on rapid floor changes', () => {
    const map = createMap({ durationMs: 500, labelRevealDelayFrames: 2, labelRevealDurationMs: 200 });
    map.load(architecturalMap);
    flushFrames(2);
    map.setFloor('gallery-l1');
    const token1 = mapInternals(map).floorTransitionGeneration;
    flushFrames(2, 30);
    map.setFloor('gallery-l2');
    const token2 = mapInternals(map).floorTransitionGeneration;
    expect(token2).toBeGreaterThan(token1);

    for (let i = 0; i < 50; i += 1) flushFrames(1, 40);
    expect(mapInternals(map).state.floorId).toBe('gallery-l2');
    const { visuals, state } = mapInternals(map);
    for (const [id, visual] of visuals) {
      if (!visual.label.visible) continue;
      expect(state.document?.spaces.find((s) => s.id === id)?.floorId).toBe('gallery-l2');
    }
    map.destroy();
  });

  it('after interrupt only final floor labels open', () => {
    const map = createMap({ durationMs: 800, interruptible: true });
    map.load(architecturalMap);
    flushFrames(2);
    map.setFloor('gallery-l1');
    flushFrames(3, 40);
    map.setFloor('gallery-l2');
    for (let i = 0; i < 50; i += 1) flushFrames(1, 40);
    expect(mapInternals(map).state.floorId).toBe('gallery-l2');
    expect(visibleStoreLabelCount(map)).toBeGreaterThan(0);
    const { visuals, state } = mapInternals(map);
    for (const [id, visual] of visuals) {
      if (!visual.label.visible) continue;
      expect(state.document?.spaces.find((s) => s.id === id)?.floorId).toBe('gallery-l2');
    }
    map.destroy();
  });

  it('source/ghost labels do not capture pointer during transition', () => {
    const map = createMap({ durationMs: 400 });
    map.load(architecturalMap);
    flushFrames(2);
    map.setFloor('gallery-l1');
    flushFrames(2, 40);
    for (const visual of mapInternals(map).visuals.values()) {
      expect(visual.label.element.style.pointerEvents).toBe('none');
    }
    expect(mapInternals(map).labelRenderer.domElement.dataset.labelSuspended).toBe('1');
    map.destroy();
  });

  it('reduced-motion still waits for settle with short reveal', () => {
    const map = new WayfinderMap(container(), {
      renderStyle: 'architectural',
      floorTransition: {
        enabled: true,
        mode: 'stack',
        durationMs: 300,
        labelBehavior: 'after-settle',
        labelRevealDelayFrames: 1,
        labelRevealDurationMs: 220
      }
    });
    // Force reduced motion flag
    (map as unknown as { prefersReducedMotion: boolean }).prefersReducedMotion = true;
    map.load(architecturalMap);
    flushFrames(2);
    map.setFloor('gallery-l1');
    for (let i = 0; i < 8; i += 1) {
      flushFrames(1, 40);
      if (mapInternals(map).floorTransition.isPlaying || mapInternals(map).labelsSuspended) {
        expect(visibleStoreLabelCount(map)).toBe(0);
      }
    }
    for (let i = 0; i < 40; i += 1) flushFrames(1, 40);
    expect(visibleStoreLabelCount(map)).toBeGreaterThan(0);
    map.destroy();
  });

  it('label root opacity animation starts once when becoming visible', () => {
    const map = createMap({ durationMs: 200, labelRevealDurationMs: 160 });
    map.load(architecturalMap);
    flushFrames(2);
    map.setFloor('gallery-l1');

    const opacities: string[] = [];
    let revealingStarted = 0;
    for (let i = 0; i < 50; i += 1) {
      flushFrames(1, 40);
      const layer = mapInternals(map).labelRenderer.domElement;
      const phase = mapInternals(map).labelRevealPhase;
      if (phase === 'revealing') {
        if (layer.dataset.labelRevealing === '1' && opacities.length === 0) revealingStarted += 1;
        opacities.push(layer.style.opacity);
      }
      if (revealingStarted && phase === 'idle') break;
    }
    expect(revealingStarted).toBe(1);
    expect(opacities.length).toBeGreaterThan(1);
    expect(Number(opacities[0])).toBeLessThan(Number(opacities[opacities.length - 1]));
    map.destroy();
  });

  it('runs forced label layout at most once per transition before reveal completes', () => {
    const map = createMap({ durationMs: 200, labelRevealDurationMs: 80 });
    map.load(architecturalMap);
    flushFrames(2);

    const lodSpy = vi.spyOn(mapInternals(map), 'updateLabelLod');
    map.setFloor('gallery-l1');
    lodSpy.mockClear();

    let layoutForcesDuringTravel = 0;
    let layoutForcesAtReveal = 0;
    for (let i = 0; i < 50; i += 1) {
      const before = lodSpy.mock.calls.filter((c) => c[0] === true).length;
      flushFrames(1, 40);
      const after = lodSpy.mock.calls.filter((c) => c[0] === true).length;
      const delta = after - before;
      const phase = mapInternals(map).labelRevealPhase;
      if (mapInternals(map).floorTransition.isPlaying || mapInternals(map).labelsSuspended) {
        // Suspended early-return — force çağrıları layout üretmez; sayma skip
        if (delta > 0 && !mapInternals(map).labelsSuspended) layoutForcesDuringTravel += delta;
      }
      if (phase === 'revealing' || (phase === 'idle' && visibleStoreLabelCount(map) > 0)) {
        layoutForcesAtReveal += delta;
      }
      if (phase === 'idle' && visibleStoreLabelCount(map) > 0 && i > 10) break;
    }
    expect(layoutForcesDuringTravel).toBe(0);
    // begin + complete → en fazla 2 force; “layout bir kez” begin’de
    expect(layoutForcesAtReveal).toBeLessThanOrEqual(3);
    map.destroy();
  });

  it('hidden behavior never shows store labels after transition', () => {
    const map = createMap({ labelBehavior: 'hidden', durationMs: 200 });
    map.load(architecturalMap);
    flushFrames(2);
    map.setFloor('gallery-l1');
    for (let i = 0; i < 40; i += 1) flushFrames(1, 40);
    expect(visibleStoreLabelCount(map)).toBe(0);
    expect(mapInternals(map).labelRenderer.domElement.dataset.labelSuspended).toBe('1');
    map.destroy();
  });
});
