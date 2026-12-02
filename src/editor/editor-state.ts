import type {
  FloorArchitecturalDefaults,
  FloorSurface,
  MapDocument,
  MapDocumentV2,
  MapFloor,
  MapWall,
  Point2D,
  PolygonGeometry,
  SpaceArchitecturalOverrides
} from '../types';
import { sanitizeFloorArchitectural, sanitizeSpaceArchitectural } from '../architectural-overrides';
import { normalizeMapDocument } from '../map-document';
import type { EditorSpace, EditorSpaceUpdate } from './types';

interface Snapshot {
  spaces: EditorSpace[];
  selectedSpaceId: string | null;
  floors: readonly MapFloor[];
  floorGeometries: MapDocumentV2['floorGeometries'];
  surfaces: readonly FloorSurface[];
  walls: readonly MapWall[];
}

export function createEmptyMapDocument(mapId = 'new-map', venueId = 'new-venue'): MapDocumentV2 {
  return {
    schemaVersion: '2.0', mapId, venueId,
    buildings: [{ id: 'building-1', venueId, label: 'Ana bina' }],
    floors: [{ id: 'floor-1', buildingId: 'building-1', label: 'Zemin kat', level: 0 }],
    categories: [{ id: 'default', label: 'Genel', color: '#57a674' }],
    spaces: [],
    floorGeometries: [],
    surfaces: [],
    walls: [],
    pois: [],
    connectors: [],
    routingGraph: { nodes: [], edges: [] },
    kiosks: []
  };
}

export class EditorState {
  document: MapDocumentV2 | null = null;
  floorId: string | null = null;
  selectedSpaceId: string | null = null;
  drawing: Point2D[] = [];
  private spaces: EditorSpace[] = [];
  private undoStack: Snapshot[] = [];
  private redoStack: Snapshot[] = [];

  load(document: MapDocument): void {
    this.document = normalizeMapDocument(document).document;
    this.spaces = this.document.spaces.map((space) => ({
      ...structuredClone(space),
      type: space.type ?? 'space',
      externalStoreId: space.externalStoreId ?? space.storeId
    }));
    this.floorId = this.document.floors[0]?.id ?? null;
    this.selectedSpaceId = null;
    this.drawing = [];
    this.undoStack = [];
    this.redoStack = [];
  }

  setFloor(floorId: string): void {
    this.assertLoaded();
    if (!this.document!.floors.some((floor) => floor.id === floorId)) throw new Error(`Unknown floorId "${floorId}".`);
    this.floorId = floorId;
    this.selectedSpaceId = null;
    this.drawing = [];
  }

  startPolygon(): void { this.assertLoaded(); this.drawing = []; }
  addPoint(point: Point2D): void { this.assertLoaded(); this.drawing.push([point[0], point[1]]); }
  cancelDrawing(): void { this.drawing = []; }

  finishPolygon(): EditorSpace {
    this.assertLoaded();
    if (this.drawing.length < 3) throw new Error('A polygon needs at least 3 points.');
    const area = this.drawing.reduce((sum, [x, y], index) => {
      const next = this.drawing[(index + 1) % this.drawing.length]!;
      return sum + x * next[1] - next[0] * y;
    }, 0) / 2;
    if (Math.abs(area) < 0.0001) throw new Error('A polygon must enclose an area.');
    const snapshot = this.snapshot();
    const space: EditorSpace = {
      id: this.nextSpaceId(), floorId: this.floorId!, label: 'New area', type: 'space',
      categoryId: this.document!.categories[0]?.id ?? '', height: 1.2,
      polygon: this.drawing.map(([x, y]) => [x, y] as const)
    };
    this.spaces.push(space);
    this.selectedSpaceId = space.id;
    this.drawing = [];
    this.commit(snapshot);
    return structuredClone(space);
  }

  selectSpace(spaceId: string | null): EditorSpace | null {
    if (spaceId === null) { this.selectedSpaceId = null; return null; }
    const space = this.spaces.find((item) => item.id === spaceId);
    if (!space) throw new Error(`Unknown spaceId "${spaceId}".`);
    this.selectedSpaceId = spaceId;
    if (space.floorId !== this.floorId) this.floorId = space.floorId;
    return structuredClone(space);
  }

  updateSpace(spaceId: string, update: EditorSpaceUpdate): EditorSpace {
    const index = this.spaces.findIndex((space) => space.id === spaceId);
    if (index < 0) throw new Error(`Unknown spaceId "${spaceId}".`);
    if (update.id !== undefined && update.id !== spaceId && this.spaces.some((space) => space.id === update.id)) throw new Error(`Duplicate spaceId "${update.id}".`);
    if (update.id !== undefined && !update.id.trim()) throw new Error('Space id is required.');
    if (update.categoryId !== undefined && !this.document?.categories.some(({ id }) => id === update.categoryId)) throw new Error(`Unknown categoryId "${update.categoryId}".`);
    if (update.height !== undefined && (!Number.isFinite(update.height) || update.height <= 0)) throw new Error('Space height must be positive.');
    const snapshot = this.snapshot();
    const current = this.spaces[index]!;
    const { architectural, ...rest } = update;
    const updated: EditorSpace = { ...current, ...rest };
    if (architectural === null) delete updated.architectural;
    else if (architectural !== undefined) {
      const sanitized = sanitizeSpaceArchitectural(architectural);
      if (sanitized) updated.architectural = sanitized;
      else delete updated.architectural;
    }
    this.spaces[index] = updated;
    this.selectedSpaceId = updated.id;
    this.commit(snapshot);
    return structuredClone(updated);
  }

  setSpaceArchitecture(spaceId: string, overrides: SpaceArchitecturalOverrides | null): EditorSpace {
    return this.updateSpace(spaceId, { architectural: overrides });
  }

  setFloorArchitecture(floorId: string, defaults: FloorArchitecturalDefaults | null): MapFloor {
    this.assertLoaded();
    const index = this.document!.floors.findIndex((floor) => floor.id === floorId);
    if (index < 0) throw new Error(`Unknown floorId "${floorId}".`);
    const snapshot = this.snapshot();
    const current = this.document!.floors[index]!;
    const next: MapFloor = { ...current };
    if (defaults === null) delete next.architectural;
    else {
      const sanitized = sanitizeFloorArchitectural({
        ...current.architectural,
        ...defaults
      });
      if (sanitized) next.architectural = sanitized;
      else delete next.architectural;
    }
    this.document!.floors = this.document!.floors.map((floor, i) => (i === index ? next : floor));
    this.commit(snapshot);
    return structuredClone(next);
  }

  getFloorArchitecture(floorId: string): FloorArchitecturalDefaults | undefined {
    return structuredClone(this.document?.floors.find((floor) => floor.id === floorId)?.architectural);
  }

  deleteSpace(spaceId: string): void {
    const index = this.spaces.findIndex((space) => space.id === spaceId);
    if (index < 0) throw new Error(`Unknown spaceId "${spaceId}".`);
    const snapshot = this.snapshot();
    this.spaces.splice(index, 1);
    if (this.selectedSpaceId === spaceId) this.selectedSpaceId = null;
    this.commit(snapshot);
  }

  clearFloorSpaces(): void {
    this.assertLoaded();
    const snapshot = this.snapshot();
    this.spaces = this.spaces.filter(({ floorId }) => floorId !== this.floorId);
    this.selectedSpaceId = null;
    this.commit(snapshot);
  }

  addSpace(polygon: readonly Point2D[], properties: EditorSpaceUpdate = {}): EditorSpace {
    this.drawing = polygon.map(([x, y]) => [x, y]);
    const created = this.finishPolygon();
    const index = this.spaces.findIndex(({ id }) => id === created.id);
    const { architectural, ...rest } = properties;
    this.spaces[index] = {
      ...this.spaces[index]!,
      ...rest,
      ...(architectural === null
        ? {}
        : architectural !== undefined
          ? { architectural: sanitizeSpaceArchitectural(architectural) }
          : {})
    };
    if (architectural === null) delete this.spaces[index]!.architectural;
    this.selectedSpaceId = this.spaces[index]!.id;
    return structuredClone(this.spaces[index]!);
  }

  moveVertex(spaceId: string, index: number, point: Point2D): EditorSpace {
    const spaceIndex = this.spaces.findIndex(({ id }) => id === spaceId);
    if (spaceIndex < 0) throw new Error(`Unknown spaceId "${spaceId}".`);
    const space = this.spaces[spaceIndex]!;
    if (!space.polygon[index]) throw new Error(`Unknown vertex index "${index}".`);
    const snapshot = this.snapshot();
    const polygon = space.polygon.map((vertex, vertexIndex) => vertexIndex === index ? [point[0], point[1]] as const : vertex);
    this.spaces[spaceIndex] = { ...space, polygon };
    this.commit(snapshot);
    return structuredClone(this.spaces[spaceIndex]!);
  }

  setFloorScale(pointA: Point2D, pointB: Point2D, meters: number): number {
    this.assertLoaded();
    if (!Number.isFinite(meters) || meters <= 0) throw new Error('Mesafe pozitif olmalıdır.');
    const unitsPerMeter = Math.hypot(pointB[0] - pointA[0], pointB[1] - pointA[1]) / meters;
    if (!Number.isFinite(unitsPerMeter) || unitsPerMeter <= 0) throw new Error('Ölçek noktaları farklı olmalıdır.');
    const floor = this.document!.floors.find(({ id }) => id === this.floorId)!;
    floor.unitsPerMeter = unitsPerMeter;
    return unitsPerMeter;
  }

  setFloorFootprint(geometry: PolygonGeometry): void {
    this.assertLoaded();
    const before = this.snapshot();
    const floorId = this.floorId!;
    const entry = {
      floorId,
      footprint: structuredClone(geometry),
      voids: this.document!.floorGeometries.find((g) => g.floorId === floorId)?.voids ?? []
    };
    this.document!.floorGeometries = [...this.document!.floorGeometries.filter((g) => g.floorId !== floorId), entry];
    this.commit(before);
  }

  addSurface(surface: FloorSurface): void {
    this.assertLoaded();
    const before = this.snapshot();
    this.document!.surfaces = [...this.document!.surfaces, structuredClone(surface)];
    this.commit(before);
  }

  addVoid(geometry: PolygonGeometry): void {
    this.assertLoaded();
    const before = this.snapshot();
    const floorId = this.floorId!;
    const current = this.document!.floorGeometries.find((g) => g.floorId === floorId);
    if (!current) throw new Error('Önce kat dış sınırını çizin.');
    this.document!.floorGeometries = this.document!.floorGeometries.map((g) =>
      g.floorId === floorId ? { ...g, voids: [...g.voids, structuredClone(geometry)] } : g
    );
    this.commit(before);
  }

  addWall(wall: MapWall): void {
    this.assertLoaded();
    const before = this.snapshot();
    this.document!.walls = [...this.document!.walls, structuredClone(wall)];
    this.commit(before);
  }

  undo(): boolean { return this.restoreFrom(this.undoStack, this.redoStack); }
  redo(): boolean { return this.restoreFrom(this.redoStack, this.undoStack); }
  get canUndo(): boolean { return this.undoStack.length > 0; }
  get canRedo(): boolean { return this.redoStack.length > 0; }
  get selectedSpace(): EditorSpace | null { return structuredClone(this.spaces.find((space) => space.id === this.selectedSpaceId) ?? null); }
  get visibleSpaces(): EditorSpace[] { return this.spaces.filter((space) => space.floorId === this.floorId).map((space) => structuredClone(space)); }

  exportDocument(): MapDocumentV2 {
    this.assertLoaded();
    return {
      ...structuredClone(this.document!),
      spaces: this.spaces.map(({ storeId: _legacyStoreId, ...space }) => structuredClone(space))
    };
  }

  private snapshot(): Snapshot {
    return {
      spaces: structuredClone(this.spaces),
      selectedSpaceId: this.selectedSpaceId,
      floors: structuredClone(this.document?.floors ?? []),
      floorGeometries: structuredClone(this.document?.floorGeometries ?? []),
      surfaces: structuredClone(this.document?.surfaces ?? []),
      walls: structuredClone(this.document?.walls ?? [])
    };
  }

  private commit(before: Snapshot): void {
    this.undoStack.push(before);
    this.redoStack = [];
  }

  private restoreFrom(source: Snapshot[], target: Snapshot[]): boolean {
    const next = source.pop();
    if (!next) return false;
    target.push(this.snapshot());
    this.spaces = structuredClone(next.spaces);
    this.selectedSpaceId = next.selectedSpaceId;
    this.document!.floors = structuredClone(next.floors);
    this.document!.floorGeometries = structuredClone(next.floorGeometries);
    this.document!.surfaces = structuredClone(next.surfaces);
    this.document!.walls = structuredClone(next.walls);
    this.drawing = [];
    return true;
  }

  private nextSpaceId(): string {
    let index = this.spaces.length + 1;
    while (this.spaces.some(({ id }) => id === `space-${index}`)) index += 1;
    return `space-${index}`;
  }

  private assertLoaded(): void {
    if (!this.document) throw new Error('Load a map document first.');
  }
}
