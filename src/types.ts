export type Point2D = readonly [x: number, y: number];

export interface MapCategory { id: string; label: string; color: string; }
export interface MapBuilding { id: string; venueId: string; label: string; }
export interface MapFloor { id: string; buildingId: string; label: string; level: number; unitsPerMeter?: number; }
export interface SpaceEntrance { id: string; point: Point2D; }
export interface MapSpace {
  id: string;
  floorId: string;
  type?: string;
  storeId?: string;
  externalStoreId?: string;
  label: string;
  categoryId: string;
  polygon: readonly Point2D[];
  height: number;
  labelPoint?: Point2D;
  entrances?: readonly SpaceEntrance[];
}

export interface MapDocument {
  schemaVersion: '1.0';
  mapId: string;
  venueId: string;
  buildings: readonly MapBuilding[];
  floors: readonly MapFloor[];
  spaces: readonly MapSpace[];
  categories: readonly MapCategory[];
}

export interface MapFilter { categoryIds?: readonly string[]; }
export type WayfinderEvent =
  | { type: 'loaded'; mapId: string }
  | { type: 'floor-changed'; floorId: string }
  | { type: 'filter-changed'; filter: MapFilter | null }
  | { type: 'selection-changed'; spaceId: string | null; storeId: string | null };
export type WayfinderEventListener = (event: WayfinderEvent) => void;

export interface WayfinderOptions {
  backgroundColor?: string | number;
  selectedColor?: string | number;
  floorColor?: string | number;
}
