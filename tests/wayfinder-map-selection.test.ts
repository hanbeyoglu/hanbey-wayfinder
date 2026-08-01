import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { MapDocument, MapSpace, WayfinderEvent } from '../src/types';

vi.mock('three', async (importOriginal) => {
  const actual = await importOriginal<typeof import('three')>();
  class WebGLRenderer {
    readonly domElement = document.createElement('canvas');
    setPixelRatio(): void {}
    setClearColor(): void {}
    setSize(): void {}
    render(): void {}
    dispose(): void {}
  }
  return { ...actual, WebGLRenderer };
});

vi.mock('three/examples/jsm/controls/OrbitControls.js', async () => {
  const { EventDispatcher, Vector3 } = await vi.importActual<typeof import('three')>('three');
  class OrbitControls extends EventDispatcher {
    readonly target = new Vector3();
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

function documentWithSpace(reference: Pick<MapSpace, 'storeId' | 'externalStoreId'>): MapDocument {
  return {
    schemaVersion: '1.0', mapId: 'selection-test', venueId: 'venue-1',
    buildings: [{ id: 'building-1', venueId: 'venue-1', label: 'Building' }],
    floors: [{ id: 'floor-1', buildingId: 'building-1', label: 'Ground', level: 0 }],
    categories: [{ id: 'retail', label: 'Retail', color: '#448866' }],
    spaces: [{
      id: 'space-1', floorId: 'floor-1', label: 'Store', categoryId: 'retail', height: 1.2,
      polygon: [[0, 0], [4, 0], [4, 3], [0, 3]], ...reference
    }]
  };
}

function selectionEvent(document: MapDocument, select: (map: InstanceType<typeof WayfinderMap>) => void): WayfinderEvent {
  const container = documentBodyContainer();
  const map = new WayfinderMap(container);
  const events: WayfinderEvent[] = [];
  map.onEvent((event) => events.push(event));
  map.load(document);
  select(map);
  map.destroy();
  return [...events].reverse().find((event) => event.type === 'selection-changed')!;
}

function documentBodyContainer(): HTMLDivElement {
  const container = window.document.createElement('div');
  Object.defineProperties(container, { clientWidth: { value: 800 }, clientHeight: { value: 600 } });
  window.document.body.append(container);
  return container;
}

describe('WayfinderMap store references', () => {
  it('emits externalStoreId when it is the only store reference', () => {
    expect(selectionEvent(documentWithSpace({ externalStoreId: 'external-42' }), (map) => map.showSpace('space-1')))
      .toMatchObject({ type: 'selection-changed', spaceId: 'space-1', storeId: 'external-42' });
  });

  it('keeps emitting the legacy storeId for old documents', () => {
    expect(selectionEvent(documentWithSpace({ storeId: 'legacy-42' }), (map) => map.showSpace('space-1')))
      .toMatchObject({ type: 'selection-changed', storeId: 'legacy-42' });
  });

  it('prefers externalStoreId when both references exist', () => {
    expect(selectionEvent(documentWithSpace({ externalStoreId: 'external-42', storeId: 'legacy-42' }), (map) => map.showSpace('space-1')))
      .toMatchObject({ type: 'selection-changed', storeId: 'external-42' });
  });

  it('selects the correct area through showStore(externalStoreId)', () => {
    expect(selectionEvent(documentWithSpace({ externalStoreId: 'external-42' }), (map) => map.showStore('external-42')))
      .toMatchObject({ type: 'selection-changed', spaceId: 'space-1', storeId: 'external-42' });
  });
});
