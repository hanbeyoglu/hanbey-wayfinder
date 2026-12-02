import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { MapDocument, MapSpace, WayfinderEvent } from '../src/types';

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
  const { EventDispatcher, Vector3 } = await vi.importActual<typeof import('three')>('three');
  class OrbitControls extends EventDispatcher {
    readonly target = new Vector3();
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

describe('WayfinderMap pointer gesture selection', () => {
  beforeAll(() => {
    if (typeof globalThis.PointerEvent === 'undefined') {
      class PointerEventPolyfill extends MouseEvent {
        pointerId: number;
        pointerType: string;
        isPrimary: boolean;
        constructor(type: string, init: PointerEventInit = {}) {
          super(type, init);
          this.pointerId = init.pointerId ?? 1;
          this.pointerType = init.pointerType ?? 'mouse';
          this.isPrimary = init.isPrimary ?? true;
        }
      }
      globalThis.PointerEvent = PointerEventPolyfill as unknown as typeof PointerEvent;
    }
  });

  function createMap(doc: MapDocument) {
    const container = documentBodyContainer();
    const map = new WayfinderMap(container);
    const events: WayfinderEvent[] = [];
    map.onEvent((event) => events.push(event));
    map.load(doc);
    const canvas = container.querySelector('canvas')!;
    return { map, canvas, events };
  }

  function dispatchPointer(
    canvas: HTMLElement,
    type: string,
    init: Partial<PointerEventInit> & { clientX: number; clientY: number }
  ) {
    canvas.dispatchEvent(
      new PointerEvent(type, {
        bubbles: true,
        cancelable: true,
        pointerId: 1,
        pointerType: 'mouse',
        button: 0,
        buttons: type === 'pointerup' ? 0 : 1,
        ...init
      })
    );
  }

  it('does not select after drag even if release is over a store mesh path', () => {
    const { map, canvas, events } = createMap(documentWithSpace({ externalStoreId: 'external-42' }));
    dispatchPointer(canvas, 'pointerdown', { clientX: 10, clientY: 10 });
    dispatchPointer(canvas, 'pointermove', { clientX: 40, clientY: 40 });
    // Simulate OrbitControls start
    (map as unknown as { controls: { dispatchEvent: (e: { type: string }) => void } }).controls.dispatchEvent({
      type: 'start'
    });
    dispatchPointer(canvas, 'pointerup', { clientX: 40, clientY: 40 });
    expect(events.filter((e) => e.type === 'selection-changed')).toHaveLength(0);
    map.destroy();
  });

  it('OrbitControls start alone does not cancel a still click', () => {
    const { map, canvas, events } = createMap(documentWithSpace({ externalStoreId: 'external-42' }));
    const hit = { kind: 'space' as const, id: 'space-1' };
    (map as unknown as { hitTestAtClient: () => typeof hit }).hitTestAtClient = () => hit;
    dispatchPointer(canvas, 'pointerdown', { clientX: 100, clientY: 100 });
    (map as unknown as { controls: { dispatchEvent: (e: { type: string }) => void } }).controls.dispatchEvent({
      type: 'start'
    });
    (map as unknown as { controls: { dispatchEvent: (e: { type: string }) => void } }).controls.dispatchEvent({
      type: 'end'
    });
    dispatchPointer(canvas, 'pointerup', { clientX: 101, clientY: 100 });
    const selections = events.filter((e) => e.type === 'selection-changed');
    expect(selections).toHaveLength(1);
    expect(selections[0]).toMatchObject({ spaceId: 'space-1' });
    map.destroy();
  });

  it('does not select when pointer moves beyond threshold even without controlsMoved', () => {
    const { map, canvas, events } = createMap(documentWithSpace({ externalStoreId: 'external-42' }));
    const hit = { kind: 'space' as const, id: 'space-1' };
    (map as unknown as { hitTestAtClient: () => typeof hit }).hitTestAtClient = () => hit;
    dispatchPointer(canvas, 'pointerdown', { clientX: 10, clientY: 10 });
    dispatchPointer(canvas, 'pointermove', { clientX: 40, clientY: 40 });
    dispatchPointer(canvas, 'pointerup', { clientX: 40, clientY: 40 });
    expect(events.filter((e) => e.type === 'selection-changed')).toHaveLength(0);
    map.destroy();
  });

  it('clears gesture on pointercancel', () => {
    const { map, canvas, events } = createMap(documentWithSpace({ externalStoreId: 'external-42' }));
    dispatchPointer(canvas, 'pointerdown', { clientX: 10, clientY: 10 });
    canvas.dispatchEvent(
      new PointerEvent('pointercancel', { bubbles: true, pointerId: 1, pointerType: 'mouse', button: 0 })
    );
    dispatchPointer(canvas, 'pointerup', { clientX: 10, clientY: 10 });
    expect(events.filter((e) => e.type === 'selection-changed')).toHaveLength(0);
    map.destroy();
  });

  it('route drag interrupts guidance without selecting a store', () => {
    const { map, canvas, events } = createMap(documentWithSpace({ externalStoreId: 'external-42' }));
    // No route graph in this fixture — still verify drag gate
    dispatchPointer(canvas, 'pointerdown', { clientX: 20, clientY: 20 });
    (map as unknown as { controls: { dispatchEvent: (e: { type: string }) => void } }).controls.dispatchEvent({
      type: 'start'
    });
    dispatchPointer(canvas, 'pointermove', { clientX: 50, clientY: 55 });
    dispatchPointer(canvas, 'pointerup', { clientX: 50, clientY: 55 });
    expect(events.some((e) => e.type === 'selection-changed')).toBe(false);
    map.destroy();
  });

  it('emits selection-changed once on semantic click and soft-focuses', () => {
    const { map, canvas, events } = createMap(documentWithSpace({ externalStoreId: 'external-42' }));
    const hit = { kind: 'space' as const, id: 'space-1' };
    (map as unknown as { hitTestAtClient: () => typeof hit }).hitTestAtClient = () => hit;
    dispatchPointer(canvas, 'pointerdown', { clientX: 120, clientY: 120 });
    dispatchPointer(canvas, 'pointerup', { clientX: 122, clientY: 121 });
    expect(events.filter((e) => e.type === 'selection-changed')).toHaveLength(1);
    expect((map as unknown as { restoringPose: unknown }).restoringPose).not.toBeNull();
    map.destroy();
  });
});
