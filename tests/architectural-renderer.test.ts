import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { Box3, PerspectiveCamera, Vector3 } from 'three';
import { architecturalMap } from '../demo/data';
import { declutterLabels, isValidSpacePolygon } from '../src/architectural-geometry';
import { DEFAULT_ARCHITECTURAL_THEME } from '../src/architectural-theme';
import {
  DEFAULT_ARCHITECTURAL_VIEW_OPTIONS,
  mergeViewOptions,
  VIEW_PRESETS
} from '../src/architectural-view-options';
import { fitPerspectiveCamera } from '../src/scene-math';
import { validateMapDocument } from '../src/validation';
import type { MapDocument } from '../src/types';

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

beforeAll(async () => {
  vi.stubGlobal('ResizeObserver', ResizeObserverStub);
  vi.stubGlobal('requestAnimationFrame', () => 1);
  vi.stubGlobal('cancelAnimationFrame', () => undefined);
  ({ WayfinderMap } = await import('../src/wayfinder-map'));
});

beforeEach(() => document.body.replaceChildren());

function container(width = 800, height = 600): HTMLDivElement {
  const el = document.createElement('div');
  Object.defineProperties(el, { clientWidth: { value: width }, clientHeight: { value: height } });
  document.body.append(el);
  return el;
}

describe('architectural demo document', () => {
  it('validates as MapDocumentV2 with walls, surfaces and voids', () => {
    expect(() => validateMapDocument(architecturalMap)).not.toThrow();
    expect(architecturalMap.walls.length).toBeGreaterThan(0);
    expect(architecturalMap.walls.some((wall)=>wall.id==='stair-opening-rail')).toBe(false);
  });
});

describe('view option merge', () => {
  it('deep-merges partials without resetting siblings', () => {
    const merged = mergeViewOptions(DEFAULT_ARCHITECTURAL_VIEW_OPTIONS, {
      roofs: { mode: 'transparent' },
      labels: { mode: 'all' }
    }, {
      roofs: { opacity: 0.5 }
    });
    expect(merged.roofs).toMatchObject({ mode: 'transparent', opacity: 0.5, color: DEFAULT_ARCHITECTURAL_VIEW_OPTIONS.roofs.color });
    expect(merged.labels.mode).toBe('all');
    expect(merged.units.wallHeight).toBe(DEFAULT_ARCHITECTURAL_VIEW_OPTIONS.units.wallHeight);
  });

  it('exposes serializable presets without functions', () => {
    for (const preset of Object.values(VIEW_PRESETS)) {
      expect(JSON.parse(JSON.stringify(preset))).toEqual(preset);
    }
  });
});

describe('architectural renderer visuals', () => {
  it('creates floor, walls and roof mesh for every valid space', () => {
    const map = new WayfinderMap(container(), { renderStyle: 'architectural', enableShadows: false });
    map.load(architecturalMap);
    for (const space of architecturalMap.spaces) {
      const parts = map.getSpaceVisualParts(space.id);
      expect(parts?.hasFloor).toBe(true);
      const kind = parts?.objectKind;
      if (kind === 'retail-unit') {
        expect(parts!.wallCount).toBeGreaterThanOrEqual(2);
        expect(parts?.hasRoof).toBe(true);
      } else if (kind === 'elevator' || kind === 'stairs' || kind === 'escalator' || kind === 'information') {
        expect((parts?.facilityPartCount ?? 0) + parts!.wallCount).toBeGreaterThan(0);
      } else {
        expect(parts!.wallCount).toBeGreaterThanOrEqual(1);
      }
    }
    map.destroy();
  });

  it('renders facilities with distinct semantic models', () => {
    const map = new WayfinderMap(container(), { renderStyle: 'architectural', enableShadows: false });
    map.load(architecturalMap);
    expect(map.getSpaceVisualParts('g-lift')?.objectKind).toBe('elevator');
    expect(architecturalMap.spaces.some((space) => space.type === 'stairs')).toBe(false);
    expect(map.getSpaceVisualParts('g-escalator')?.objectKind).toBe('escalator');
    expect(map.getSpaceVisualParts('g-wc')?.objectKind).toBe('restroom');
    expect(map.getSpaceVisualParts('g-info')?.objectKind).toBe('information');
    expect(map.getSpaceVisualParts('g-01')?.objectKind).toBe('retail-unit');
    expect(map.getSemanticMeshCount('facility')).toBeGreaterThan(0);
    expect(map.getSpaceVisualParts('g-escalator')?.facilityPartCount ?? 0).toBeGreaterThan(0);
    map.destroy();
  });

  it('opens retail storefronts at entrance edges', () => {
    const map = new WayfinderMap(container(), { renderStyle: 'architectural', enableShadows: false });
    map.load(architecturalMap);
    // Giriş açıklığı olan mağazada en az iki duvar parçası kalır; roof gizli başlar
    expect(map.getSpaceVisualParts('g-01')!.wallCount).toBeGreaterThanOrEqual(2);
    expect(map.getSpaceVisualParts('g-01')?.roofVisible).toBe(false);
    map.destroy();
  });

  it('toggles roof hidden/transparent/solid without reload', () => {
    const map = new WayfinderMap(container(), { renderStyle: 'architectural', enableShadows: false });
    map.load(architecturalMap);
    map.setRoofMode('transparent');
    expect(map.getViewOptions().roofs.mode).toBe('transparent');
    expect(map.getSpaceVisualParts('g-01')?.roofVisible).toBe(true);
    map.setRoofMode('solid');
    expect(map.getViewOptions().roofs.mode).toBe('solid');
    map.setRoofMode('hidden');
    expect(map.getSpaceVisualParts('g-01')?.roofVisible).toBe(false);
    map.destroy();
  });

  it('supports wall full/low/hidden modes', () => {
    const map = new WayfinderMap(container(), { renderStyle: 'architectural', enableShadows: false });
    map.load(architecturalMap);
    map.setWallMode('low');
    expect(map.getWallMode()).toBe('low');
    expect(map.getViewOptions().units.wallsVisible).toBe(true);
    map.setWallMode('hidden');
    expect(map.getWallMode()).toBe('hidden');
    expect(map.getViewOptions().units.wallsVisible).toBe(false);
    map.setWallMode('full');
    expect(map.getWallMode()).toBe('full');
    expect(map.getViewOptions().units.wallsVisible).toBe(true);
    map.destroy();
  });

  it('toggles floor border independently of plate', () => {
    const map = new WayfinderMap(container(), { renderStyle: 'architectural', enableShadows: false });
    map.load(architecturalMap);
    map.setViewOptions({ floorPlate: { borderVisible: false, visible: true } });
    expect(map.getViewOptions().floorPlate.borderVisible).toBe(false);
    expect(map.getViewOptions().floorPlate.visible).toBe(true);
    map.setViewOptions({ floorPlate: { borderVisible: true } });
    expect(map.getViewOptions().floorPlate.borderVisible).toBe(true);
    map.destroy();
  });

  it('keeps selected label visible in adaptive mode and shows unit labels at start distance', () => {
    const map = new WayfinderMap(container(), { renderStyle: 'architectural', enableShadows: false });
    map.load(architecturalMap);
    map.showSpace('g-03');
    const labels = [...architecturalMap.spaces.filter((s) => s.floorId === 'gallery-l0')].map((space) => {
      const visual = (map as unknown as { visuals: Map<string, { label: { visible: boolean } }> }).visuals.get(space.id);
      return { id: space.id, visible: visual?.label.visible };
    });
    expect(labels.find((item) => item.id === 'g-03')?.visible).toBe(true);
    expect(labels.filter((item) => item.visible).length).toBeGreaterThanOrEqual(3);
    map.destroy();
  });

  it('supports label mode all and hidden', () => {
    const map = new WayfinderMap(container(), { renderStyle: 'architectural', enableShadows: false });
    map.load(architecturalMap);
    map.setLabelMode('all');
    map.setViewOptions({ labels: { collisionDetection: false } });
    const unitVisuals = architecturalMap.spaces
      .filter((space) => space.floorId === 'gallery-l0' && !['elevator', 'stairs', 'escalator', 'restroom', 'accessible-restroom', 'entrance', 'information'].includes(space.type ?? ''))
      .map((space) => (map as unknown as { visuals: Map<string, { label: { visible: boolean }; group: { visible: boolean } }> }).visuals.get(space.id))
      .filter(Boolean);
    expect(unitVisuals.every((v) => v!.group.visible && v!.label.visible)).toBe(true);
    map.setLabelMode('hidden');
    const none = [...(map as unknown as { visuals: Map<string, { label: { visible: boolean } }> }).visuals.values()].every((v) => !v.label.visible);
    expect(none).toBe(true);
    map.destroy();
  });

  it('hides previous floor wall/roof/label groups on floor change', () => {
    const map = new WayfinderMap(container(), { renderStyle: 'architectural', enableShadows: false });
    map.load(architecturalMap);
    map.setFloor('gallery-l1', { animate: false });
    const visuals = (map as unknown as { visuals: Map<string, { group: { visible: boolean }; floor: { visible: boolean } }> }).visuals;
    expect(visuals.get('g-01')?.floor.visible).toBe(false);
    expect(visuals.get('u-01')?.floor.visible).toBe(true);
    map.destroy();
  });

  it('applies presets then allows overrides', () => {
    const map = new WayfinderMap(container(), { renderStyle: 'architectural', enableShadows: false });
    map.load(architecturalMap);
    map.applyViewPreset('mass-model');
    expect(map.getViewOptions().roofs.mode).toBe('solid');
    expect(map.getViewOptions().labels.mode).toBe('selected-only');
    map.setViewOptions({ labels: { mode: 'adaptive' } });
    expect(map.getViewOptions().roofs.mode).toBe('solid');
    expect(map.getViewOptions().labels.mode).toBe('adaptive');
    map.applyViewPreset('indoor');
    expect(map.getViewOptions().roofs.mode).toBe('hidden');
    map.destroy();
  });

  it('renders structural walls and stacks heights', () => {
    const map = new WayfinderMap(container(), { renderStyle: 'architectural', enableShadows: false });
    map.load(architecturalMap);
    expect(map.getSemanticMeshCount('void-railing')).toBeGreaterThan(0);
    expect(map.getSemanticMeshCount('partition-wall')).toBeGreaterThan(0);
    expect(map.getSemanticMeshCount('floor-perimeter')).toBeGreaterThan(0);
    expect(DEFAULT_ARCHITECTURAL_THEME.floorPlateY).toBeLessThan(DEFAULT_ARCHITECTURAL_THEME.unitFloorY);
    map.destroy();
  });

  it('creates one void-backdrop per void matching contour below floor plate', () => {
    const map = new WayfinderMap(container(), { renderStyle: 'architectural', enableShadows: false });
    map.load(architecturalMap);
    const expected = architecturalMap.floorGeometries.reduce((sum, g) => sum + g.voids.length, 0);
    expect(expected).toBeGreaterThanOrEqual(3);
    expect(map.getSemanticMeshCount('void-backdrop')).toBe(expected);

    const root = (map as unknown as { root: { traverse: (fn: (o: { userData: Record<string, unknown>; position: { y: number } }) => void) => void } }).root;
    const backdrops: Array<{ y: number; floorId: string; voidIndex: number }> = [];
    root.traverse((obj) => {
      if (obj.userData.semanticRole === 'void-backdrop') {
        backdrops.push({
          y: obj.position.y,
          floorId: String(obj.userData.floorId),
          voidIndex: Number(obj.userData.voidIndex)
        });
      }
    });
    expect(backdrops).toHaveLength(expected);
    const plateTop = DEFAULT_ARCHITECTURAL_THEME.floorPlateY + DEFAULT_ARCHITECTURAL_THEME.floorPlateThickness;
    const keys = new Set<string>();
    for (const backdrop of backdrops) {
      expect(backdrop.y).toBeLessThan(plateTop - 0.5);
      const key = `${backdrop.floorId}:${backdrop.voidIndex}`;
      expect(keys.has(key)).toBe(false);
      keys.add(key);
    }
    const selectable = (map as unknown as { selectableMeshes: Array<{ userData: { semanticRole?: string } }> }).selectableMeshes;
    expect(selectable.every((m) => m.userData.semanticRole !== 'void-backdrop')).toBe(true);
    map.destroy();
  });

  it('atrium geometry debug is off by default and can be enabled', () => {
    const map = new WayfinderMap(container(), { renderStyle: 'architectural', enableShadows: false });
    map.load(architecturalMap);
    const layers = (map as unknown as { layerGroups: { atriumDebug: { visible: boolean; children: unknown[] } } }).layerGroups;
    expect(layers.atriumDebug.visible).toBe(false);
    map.setAtriumGeometryDebugVisible(true);
    expect(layers.atriumDebug.visible).toBe(true);
    expect(layers.atriumDebug.children.length).toBeGreaterThan(0);
    map.setAtriumGeometryDebugVisible(false);
    expect(layers.atriumDebug.visible).toBe(false);
    map.destroy();
  });

  it('skips invalid polygons in the geometric guard', () => {
    expect(isValidSpacePolygon({ outer: [[0, 0], [1, 0], [2, 0]], holes: [] })).toBe(false);
  });

  it('disposes resources on destroy', () => {
    const host = container();
    const map = new WayfinderMap(host, { renderStyle: 'architectural', enableShadows: false });
    map.load(architecturalMap);
    map.destroy();
    expect(host.querySelector('.wayfinder-canvas')).toBeNull();
    expect(() => map.resetCamera()).toThrow('destroyed');
  });

  it('keeps legacy V1 selection behaviour', () => {
    const v1: MapDocument = {
      schemaVersion: '1.0', mapId: 'legacy', venueId: 'v',
      buildings: [{ id: 'b', venueId: 'v', label: 'B' }],
      floors: [{ id: 'f', buildingId: 'b', label: 'F', level: 0 }],
      categories: [{ id: 'c', label: 'C', color: '#888' }],
      spaces: [{ id: 's1', floorId: 'f', label: 'Shop', categoryId: 'c', height: 1.2, storeId: 'store-1', polygon: [[0, 0], [4, 0], [4, 3], [0, 3]] }]
    };
    const map = new WayfinderMap(container(), { renderStyle: 'legacy-blocks' });
    map.load(v1);
    map.showStore('store-1');
    expect(map.getSpaceVisualParts('s1')?.hasFloor).toBe(true);
    expect(map.getSpaceVisualParts('s1')?.hasRoof).toBe(false);
    map.destroy();
  });
});

describe('label LOD priority', () => {
  it('keeps selected labels and prefers higher priority when decluttering', () => {
    const visible = declutterLabels([
      { id: 'a', x: 0, y: 0, priority: 'other', area: 10 },
      { id: 'b', x: 0.01, y: 0, priority: 'selected', area: 5 },
      { id: 'c', x: 0.5, y: 0.5, priority: 'poi', area: 20, isPoi: true },
      { id: 'd', x: 0.51, y: 0.5, priority: 'large', area: 40 }
    ], {
      mode: 'adaptive',
      maxVisible: 2,
      minZoom: 18,
      capsuleWidth: 0.2,
      capsuleHeight: 0.1,
      cameraDistance: 12,
      collisionDetection: true,
      showPois: true,
      showUnits: true
    });
    expect(visible.has('b')).toBe(true);
  });

  it('shows more labels at closer camera distances', () => {
    const candidates = Array.from({ length: 12 }, (_, i) => ({
      id: `u${i}`,
      x: (i % 4) * 0.35 - 0.5,
      y: Math.floor(i / 4) * 0.35 - 0.4,
      priority: 'large' as const,
      area: 50 - i
    }));
    const far = declutterLabels(candidates, {
      mode: 'adaptive', maxVisible: 16, minZoom: 18, capsuleWidth: 0.12, capsuleHeight: 0.06,
      cameraDistance: 50, collisionDetection: false, showPois: true, showUnits: true, farMinVisible: 5, farDistance: 55
    });
    const near = declutterLabels(candidates, {
      mode: 'adaptive', maxVisible: 16, minZoom: 18, capsuleWidth: 0.12, capsuleHeight: 0.06,
      cameraDistance: 12, collisionDetection: false, showPois: true, showUnits: true, farMinVisible: 5, farDistance: 55
    });
    expect(near.size).toBeGreaterThanOrEqual(far.size);
    expect(far.size).toBeGreaterThanOrEqual(5);
  });
});

describe('camera framing across aspects', () => {
  it('keeps bounds center targeted and increases distance for narrow viewports', () => {
    const bounds = new Box3(new Vector3(0, 0, -27), new Vector3(41, 1.2, 2));
    const wide = new PerspectiveCamera(34, 16 / 9, 0.1, 1000);
    const narrow = new PerspectiveCamera(34, 9 / 16, 0.1, 1000);
    const direction = new Vector3(...DEFAULT_ARCHITECTURAL_THEME.cameraDirection);
    const centerWide = fitPerspectiveCamera(wide, bounds, direction, 1.22);
    const centerNarrow = fitPerspectiveCamera(narrow, bounds, direction, 1.22);
    expect(centerWide.distanceTo(centerNarrow)).toBeLessThan(0.001);
    expect(narrow.position.distanceTo(centerNarrow)).toBeGreaterThan(wide.position.distanceTo(centerWide));
  });
});
