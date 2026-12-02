import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { architecturalMap } from '../demo/data';
import { BUILTIN_ICONS, IconRegistry, createIconSvgElement, defaultIconNameForPoi } from '../src';
import { layoutPoiMarkers } from '../src/poi-layout';
import { resolveDocumentConnectors, resolveDocumentPois, poiTypeVisible } from '../src/poi-resolve';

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

describe('POI icon registry', () => {
  it('maps poi types to distinct default icons', () => {
    expect(defaultIconNameForPoi('elevator')).toBe('elevator');
    expect(defaultIconNameForPoi('stairs')).toBe('stairs');
    expect(BUILTIN_ICONS.elevator.paths.join()).not.toBe(BUILTIN_ICONS.stairs.paths.join());
  });

  it('registers custom icons and overrides type mapping', () => {
    const registry = new IconRegistry();
    registry.registerIcon('tenant-elevator', { viewBox: '0 0 24 24', paths: ['M2 2h20v20H2z'] });
    registry.setPoiIcon('elevator', 'tenant-elevator');
    expect(registry.resolveIconNameForType('elevator')).toBe('tenant-elevator');
    expect(registry.resolveForType('elevator').paths[0]).toBe('M2 2h20v20H2z');
  });

  it('builds SVG without innerHTML', () => {
    const svg = createIconSvgElement(BUILTIN_ICONS.elevator);
    expect(svg.tagName.toLowerCase()).toBe('svg');
    expect(svg.querySelectorAll('path').length).toBeGreaterThan(0);
  });
});

describe('POI resolve + connectors', () => {
  it('derives pois from space types and keeps connector links', () => {
    const pois = resolveDocumentPois(architecturalMap);
    const types = new Set(pois.map((poi) => poi.type));
    expect(types.has('elevator')).toBe(true);
    expect(types.has('stairs')).toBe(false);
    expect(types.has('escalator')).toBe(true);
    expect(types.has('restroom')).toBe(true);
    expect(types.has('accessible-restroom')).toBe(true);
    expect(types.has('entrance')).toBe(true);
    expect(types.has('information')).toBe(true);
    expect(pois.filter((poi) => poi.type === 'elevator' && poi.floorId === 'gallery-l0').length).toBeGreaterThanOrEqual(2);

    const connectors = resolveDocumentConnectors(architecturalMap, pois);
    const lift = connectors.find((connector) => connector.id === 'conn-lift-a');
    expect(lift?.linkedFloorIds).toContain('gallery-l1');
    expect(lift?.linkedFloorIds).toContain('gallery-b1');
    expect(lift?.linkedFloorIds).toContain('gallery-l2');
    expect(lift?.operationalState).toBe('active');
    expect(pois.find((poi) => poi.id === 'poi-space-g-lift')?.connectorId).toBe('conn-lift-a');
    expect(connectors.some((connector) => connector.type === 'stairs')).toBe(false);
    expect(connectors.filter((connector) => connector.type === 'escalator').length).toBeGreaterThanOrEqual(2);
  });

  it('respects type visibility helpers', () => {
    expect(poiTypeVisible('elevator', {
      visible: true, showConnectors: false, showFacilities: true, typeVisibility: {}
    })).toBe(false);
    expect(poiTypeVisible('restroom', {
      visible: true, showConnectors: true, showFacilities: false, typeVisibility: {}
    })).toBe(false);
    expect(poiTypeVisible('elevator', {
      visible: true, showConnectors: false, showFacilities: false, typeVisibility: { elevator: true }
    })).toBe(true);
  });
});

describe('POI label layout', () => {
  it('keeps selected caption visible and clusters far views', () => {
    const near = layoutPoiMarkers([
      { id: 'a', x: 0, y: 0, category: 'connector', selected: true },
      { id: 'b', x: 10, y: 10, category: 'facility', selected: false }
    ], { labelMode: 'adaptive', clusterDistance: 2, cameraDistance: 12 });
    expect(near.get('a')?.captionVisible).toBe(true);

    const far = layoutPoiMarkers([
      { id: 'a', x: 0, y: 0, category: 'connector', selected: false },
      { id: 'b', x: 0.5, y: 0.2, category: 'facility', selected: false }
    ], { labelMode: 'adaptive', clusterDistance: 2, cameraDistance: 40 });
    expect(far.get('a')?.isClusterRepresentative).toBe(true);
    expect(far.get('b')?.iconVisible).toBe(false);
    expect(far.get('a')?.clusterCount).toBe(2);
  });
});

describe('WayfinderMap POI runtime', () => {
  it('hides off-floor pois, supports type visibility and selection events', () => {
    const map = new WayfinderMap(container());
    const events: Array<{ type: string; poiId?: string }> = [];
    map.onEvent((event) => {
      if (event.type === 'poi-selected') events.push(event);
      if (event.type === 'floor-changed') events.push({ type: event.type });
    });
    map.load(architecturalMap);

    const lift = map.getResolvedPois().find((poi) => poi.id === 'poi-space-g-lift')!;
    const poiVisual = () => (map as unknown as {
      poiVisuals: Map<string, { object: { visible: boolean }; dom: { root: HTMLButtonElement; caption: HTMLSpanElement } }>
    }).poiVisuals.get(lift.id)!;
    const marker = () => poiVisual().dom.root;

    expect(marker().getAttribute('aria-label')).toMatch(/Asansör/i);

    map.setFloor('gallery-l1', { animate: false });
    expect(poiVisual().object.visible).toBe(false);

    map.setFloor('gallery-l0', { animate: false });
    map.setPoiTypeVisibility('elevator', false);
    expect(poiVisual().object.visible).toBe(false);

    map.setPoiTypeVisibility('elevator', true);
    map.showPoi(lift.id);
    expect(events.some((event) => event.type === 'poi-selected' && event.poiId === lift.id)).toBe(true);
    expect((map as unknown as { state: { floorId: string; selectedSpaceId: string | null } }).state.floorId).toBe('gallery-l0');
    expect(poiVisual().dom.caption.hidden).toBe(false);
    expect((map as unknown as { state: { selectedSpaceId: string | null } }).state.selectedSpaceId).toBeNull();

    marker().dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    expect(events.filter((event) => event.type === 'poi-selected').length).toBeGreaterThanOrEqual(2);

    map.registerIcon('tenant-elevator', { viewBox: '0 0 24 24', paths: ['M1 1h22v22H1z'] });
    map.setPoiIcon('elevator', 'tenant-elevator');
    expect(marker().querySelector('path')?.getAttribute('d')).toBe('M1 1h22v22H1z');

    map.destroy();
    expect(document.querySelector(`[data-poi-id="${lift.id}"]`)).toBeNull();
  });

  it('does not leave store selection conflicting after poi select', () => {
    const map = new WayfinderMap(container());
    map.load(architecturalMap);
    map.showStore('store-ember');
    expect(map['state'].selectedSpaceId).toBe('g-03');
    map.selectPoi('poi-space-g-info');
    expect(map['state'].selectedSpaceId).toBeNull();
    expect(map['selectedPoiId']).toBe('poi-space-g-info');
    map.showStore('store-ember');
    expect(map['selectedPoiId']).toBeNull();
    map.destroy();
  });
});
