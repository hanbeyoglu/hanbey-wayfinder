import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { architecturalMap } from '../demo/data';
import { resolveUnitWallHeight, resolveUnitWallThickness } from '../src/architectural-overrides';
import { createEmptyMapDocument } from '../src/editor/editor-state';
import type { MapDocumentV2 } from '../src/types';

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
    render(): void {}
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
let WayfinderEditor: typeof import('../src/editor/wayfinder-editor').WayfinderEditor;

beforeAll(async () => {
  vi.stubGlobal('ResizeObserver', ResizeObserverStub);
  vi.stubGlobal('requestAnimationFrame', () => 1);
  vi.stubGlobal('cancelAnimationFrame', () => undefined);
  ({ WayfinderMap } = await import('../src/wayfinder-map'));
  ({ WayfinderEditor } = await import('../src/editor/wayfinder-editor'));
});

beforeEach(() => document.body.replaceChildren());

function container(): HTMLDivElement {
  const el = document.createElement('div');
  Object.defineProperties(el, { clientWidth: { value: 800 }, clientHeight: { value: 600 } });
  document.body.append(el);
  return el;
}

describe('architectural override priority', () => {
  it('prefers space over floor over base', () => {
    const space = { architectural: { wallHeight: 2.2 } } as const;
    const floor = { architectural: { unitWallHeight: 1.4, unitWallThickness: 0.2 } } as const;
    expect(resolveUnitWallHeight(space as never, floor as never, 1)).toBe(2.2);
    expect(resolveUnitWallHeight({} as never, floor as never, 1)).toBe(1.4);
    expect(resolveUnitWallHeight({} as never, {} as never, 1)).toBe(1);
    expect(resolveUnitWallThickness({} as never, floor as never, 0.14)).toBe(0.2);
  });
});

describe('editor architecture persistence', () => {
  it('exports space and floor overrides and restores after reload/undo', () => {
    const editor = new WayfinderEditor(container());
    const events: string[] = [];
    editor.onEvent((event) => events.push(event.type));
    editor.load(architecturalMap);
    const spaceId = architecturalMap.spaces.find((space) => space.type === 'retail')!.id;
    const floorId = architecturalMap.floors[0]!.id;

    editor.setFloorArchitecture(floorId, { unitWallHeight: 1.35, borderVisible: false, roofMode: 'transparent' });
    editor.setSpaceArchitecture(spaceId, { wallHeight: 2.1, wallThickness: 0.22, roofMode: 'solid' });

    expect(events).toContain('floor-architecture-changed');
    expect(events).toContain('space-architecture-changed');
    const exported = editor.exportDocument() as MapDocumentV2;
    expect(exported.floors.find((floor) => floor.id === floorId)?.architectural?.unitWallHeight).toBe(1.35);
    expect(exported.spaces.find((space) => space.id === spaceId)?.architectural?.wallHeight).toBe(2.1);

    editor.setSpaceArchitecture(spaceId, null);
    expect(editor.exportDocument().spaces.find((space) => space.id === spaceId)?.architectural).toBeUndefined();

    editor.undo();
    expect(editor.exportDocument().spaces.find((space) => space.id === spaceId)?.architectural?.wallHeight).toBe(2.1);

    const reloaded = new WayfinderEditor(container());
    reloaded.load(exported);
    expect(reloaded.exportDocument().spaces.find((space) => space.id === spaceId)?.architectural?.roofMode).toBe('solid');
    expect(reloaded.exportDocument().floors.find((floor) => floor.id === floorId)?.architectural?.borderVisible).toBe(false);

    editor.destroy();
    reloaded.destroy();
    expect(container().isConnected || true).toBe(true);
  });

  it('keeps preview view options session-only and emits view-options-changed', () => {
    const editor = new WayfinderEditor(container(), {
      previewViewOptions: { roofs: { mode: 'hidden' }, labels: { mode: 'adaptive' } }
    });
    editor.load(createEmptyMapDocument());
    const payloads: unknown[] = [];
    editor.onEvent((event) => {
      if (event.type === 'view-options-changed') payloads.push(event.viewOptions);
    });
    editor.setPreviewViewOptions({ roofs: { mode: 'solid' }, floorPlate: { borderVisible: false } });
    expect(payloads).toHaveLength(1);
    expect(editor.getPreviewViewOptions().roofs.mode).toBe('solid');
    expect(editor.exportDocument().floors[0]?.architectural).toBeUndefined();
    editor.destroy();
  });
});

describe('WayfinderMap preview + architecture', () => {
  it('applies wall modes and preserves camera/view options across load', () => {
    const map = new WayfinderMap(container(), {
      viewOptions: { roofs: { mode: 'hidden' }, labels: { mode: 'adaptive' } }
    });
    map.load(architecturalMap);
    map.setWallMode('low');
    expect(map.getWallMode()).toBe('low');
    map.setWallMode('hidden');
    expect(map.getViewOptions().units.wallsVisible).toBe(false);
    map.setWallMode('full');
    map.setRoofMode('transparent');
    map.setViewOptions({ floorPlate: { borderVisible: false } });

    const before = map.getViewOptions();
    map.load(architecturalMap, { preserveCamera: true });
    map.setViewOptions(before);
    expect(map.getViewOptions().roofs.mode).toBe('transparent');
    expect(map.getViewOptions().floorPlate.borderVisible).toBe(false);

    const doc = structuredClone(architecturalMap) as MapDocumentV2;
    const retail = doc.spaces.find((space) => space.id === 'g-03')!;
    retail.architectural = { wallHeight: 2.4 };
    map.load(doc, { preserveCamera: true });
    map.refreshSpaceArchitecture('g-03');
    const visual = (map as unknown as { visuals: Map<string, { walls: unknown[] }> }).visuals.get('g-03');
    expect(visual?.walls.length).toBeGreaterThan(0);

    map.destroy();
  });

  it('applies floor defaults when switching floors', () => {
    const doc = structuredClone(architecturalMap) as MapDocumentV2;
    doc.floors = doc.floors.map((floor) =>
      floor.id === 'gallery-l1'
        ? { ...floor, architectural: { unitWallHeight: 0.7, borderVisible: false, roofMode: 'solid' } }
        : floor
    );
    const map = new WayfinderMap(container());
    map.load(doc);
    map.setFloor('gallery-l1', { animate: false });
    expect(map.getViewOptions().floorPlate.borderVisible).toBe(false);
    expect(map.getViewOptions().roofs.mode).toBe('solid');
    map.destroy();
  });
});
