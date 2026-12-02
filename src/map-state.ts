import type { MapDocument, MapDocumentV2, MapFilter, MapSpace } from './types';
import { validateMapDocument } from './validation';
import { normalizeMapDocument } from './map-document';

export class MapState {
  document: MapDocumentV2 | null = null;
  floorId: string | null = null;
  filter: MapFilter | null = null;
  selectedSpaceId: string | null = null;

  load(document: MapDocument): void {
    validateMapDocument(document);
    const normalized=normalizeMapDocument(document).document;
    this.document = normalized;
    this.floorId = normalized.floors[0]!.id;
    this.filter = null;
    this.selectedSpaceId = null;
  }
  setFloor(floorId: string): void {
    if (!this.document?.floors.some((floor) => floor.id === floorId)) throw new Error(`Unknown floorId "${floorId}".`);
    this.floorId = floorId;
    if (this.selectedSpace && this.selectedSpace.floorId !== floorId) this.selectedSpaceId = null;
  }
  setFilter(filter: MapFilter): void { this.assertLoaded(); this.filter = { categoryIds: filter.categoryIds ? [...filter.categoryIds] : undefined }; }
  clearFilter(): void { this.assertLoaded(); this.filter = null; }
  findByStoreId(storeId: string): MapSpace | undefined { return this.document?.spaces.find((space) => (space.externalStoreId ?? space.storeId) === storeId); }
  findBySpaceId(spaceId: string): MapSpace | undefined { return this.document?.spaces.find((space) => space.id === spaceId); }
  matchesFilter(space: MapSpace): boolean { return !this.filter?.categoryIds?.length || this.filter.categoryIds.includes(space.categoryId); }
  get selectedSpace(): MapSpace | null { return this.selectedSpaceId ? this.findBySpaceId(this.selectedSpaceId) ?? null : null; }
  private assertLoaded(): void { if (!this.document) throw new Error('Load a map document first.'); }
}
