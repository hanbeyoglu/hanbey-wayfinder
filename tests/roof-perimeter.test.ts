import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { Color } from 'three';
import { architecturalMap } from '../demo/data';
import { softenUnitRoofColor, resolveUnitBaseColor } from '../src/unit-color';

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

function container(): HTMLDivElement {
  const el = document.createElement('div');
  Object.defineProperties(el, { clientWidth: { value: 800 }, clientHeight: { value: 600 } });
  document.body.append(el);
  return el;
}

function hexClose(a: string, b: string, tolerance = 0.08): boolean {
  const ca = new Color(a);
  const cb = new Color(b);
  return Math.abs(ca.r - cb.r) < tolerance && Math.abs(ca.g - cb.g) < tolerance && Math.abs(ca.b - cb.b) < tolerance;
}

describe('unit color helpers', () => {
  it('resolves category color and softens roof tint', () => {
    const categories = architecturalMap.categories;
    const space = architecturalMap.spaces.find((item) => item.id === 'g-03')!;
    const base = resolveUnitBaseColor(space, categories);
    expect(base.toLowerCase()).toBe('#c9a04a');
    expect(softenUnitRoofColor(base)).not.toBe(base);
  });
});

describe('roof color + selection', () => {
  it('uses unit/category color for solid and transparent roofs', () => {
    const map = new WayfinderMap(container(), { renderStyle: 'architectural', enableShadows: false });
    map.load(architecturalMap);
    map.setRoofMode('solid');
    const fashion = architecturalMap.spaces.find((space) => space.id === 'g-01')!;
    const food = architecturalMap.spaces.find((space) => space.id === 'g-03')!;
    const fashionBase = resolveUnitBaseColor(fashion, architecturalMap.categories);
    const foodBase = resolveUnitBaseColor(food, architecturalMap.categories);
    expect(hexClose(map.getSpaceRoofColor('g-01')!, softenUnitRoofColor(fashionBase))).toBe(true);
    expect(hexClose(map.getSpaceRoofColor('g-03')!, softenUnitRoofColor(foodBase))).toBe(true);
    expect(map.getSpaceRoofColor('g-01')).not.toBe(map.getSpaceRoofColor('g-03'));

    map.setRoofMode('transparent');
    const visual = map.getSpaceVisualParts('g-03');
    expect(visual?.roofVisible).toBe(true);
    expect(hexClose(map.getSpaceRoofColor('g-03')!, softenUnitRoofColor(foodBase))).toBe(true);

    map.setRoofMode('hidden');
    expect(map.getSpaceVisualParts('g-03')?.roofVisible).toBe(false);

    map.setViewOptions({ roofs: { mode: 'solid', colorMode: 'custom', color: '#112233' } });
    expect(hexClose(map.getSpaceRoofColor('g-03')!, '#112233')).toBe(true);
    map.destroy();
  });

  it('selects store via roof raycast target and filters roofs together', () => {
    const map = new WayfinderMap(container(), { renderStyle: 'architectural', enableShadows: false });
    map.load(architecturalMap);
    map.setRoofMode('solid');
    const parts = (map as unknown as {
      visuals: Map<string, { roof: { userData: { spaceId: string }; visible: boolean }; floor: { visible: boolean } }>
    }).visuals.get('g-03')!;
    expect(parts.roof.userData.spaceId).toBe('g-03');
    map.showSpace('g-03');
    expect(hexClose(map.getSpaceRoofColor('g-03')!, '#e35a38')).toBe(true);

    map.clearSelection();
    map.setFilter({ categoryIds: ['fashion'] });
    expect(parts.roof.visible).toBe(false);
    expect(parts.floor.visible).toBe(false);
    map.destroy();
  });
});

describe('floor perimeter visibility', () => {
  it('hides only floor-perimeter when borderVisible is false', () => {
    const map = new WayfinderMap(container(), { renderStyle: 'architectural', enableShadows: false });
    map.load(architecturalMap);
    expect(map.getSemanticMeshCount('floor-perimeter')).toBeGreaterThan(0);
    expect(map.getSemanticMeshCount('floor-plate')).toBeGreaterThan(0);
    expect(map.getSemanticMeshCount('void-railing')).toBeGreaterThan(0);
    expect(map.getSemanticMeshCount('unit-wall')).toBeGreaterThan(0);
    expect(architecturalMap.walls.some((wall) => wall.id.startsWith('outer-'))).toBe(false);

    map.setViewOptions({ floorPlate: { borderVisible: false } });
    const perimeterHidden = (() => {
      let allHidden = true;
      let any = false;
      map['root'].traverse((object: { userData?: { semanticRole?: string }; visible?: boolean }) => {
        if (object.userData?.semanticRole === 'floor-perimeter') {
          any = true;
          if (object.visible) allHidden = false;
        }
      });
      return any && allHidden;
    })();
    expect(perimeterHidden).toBe(true);

    let plateVisible = false;
    let railingVisible = false;
    let unitWallVisible = false;
    map['root'].traverse((object: { userData?: { semanticRole?: string; floorId?: string }; visible?: boolean }) => {
      if (object.userData?.semanticRole === 'floor-plate' && object.userData.floorId === 'gallery-l0' && object.visible) plateVisible = true;
      if (object.userData?.semanticRole === 'void-railing' && object.visible) railingVisible = true;
      if (object.userData?.semanticRole === 'unit-wall' && object.visible) unitWallVisible = true;
    });
    expect(plateVisible).toBe(true);
    expect(railingVisible).toBe(true);
    expect(unitWallVisible).toBe(true);

    map.load(architecturalMap, { preserveCamera: true });
    map.setViewOptions({ floorPlate: { borderVisible: false } });
    expect(map.getViewOptions().floorPlate.borderVisible).toBe(false);

    map.setFloor('gallery-l1', { animate: false });
    map['root'].traverse((object: { userData?: { semanticRole?: string; floorId?: string }; visible?: boolean }) => {
      if (object.userData?.semanticRole === 'floor-perimeter' && object.userData.floorId === 'gallery-l0') {
        expect(object.visible).toBe(false);
      }
    });
    map.destroy();
  });
});
