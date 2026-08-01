import type { MapDocument, MapSpace, Point2D } from './types';

export class MapValidationError extends Error {
  constructor(message: string) { super(message); this.name = 'MapValidationError'; }
}

function signedArea(points: readonly Point2D[]): number {
  return points.reduce((area, [x, y], index) => {
    const next = points[(index + 1) % points.length]!;
    return area + x * next[1] - next[0] * y;
  }, 0) / 2;
}

export function validatePolygon(space: MapSpace): void {
  if (space.polygon.length < 3) throw new MapValidationError(`Space "${space.id}" polygon needs at least 3 points.`);
  if (space.polygon.some(([x, y]) => !Number.isFinite(x) || !Number.isFinite(y))) {
    throw new MapValidationError(`Space "${space.id}" polygon contains a non-finite coordinate.`);
  }
  if (Math.abs(signedArea(space.polygon)) < 0.0001) throw new MapValidationError(`Space "${space.id}" polygon has no area.`);
  if (!Number.isFinite(space.height) || space.height <= 0) throw new MapValidationError(`Space "${space.id}" height must be positive.`);
}

export function validateMapDocument(document: MapDocument): void {
  if (document.schemaVersion !== '1.0') throw new MapValidationError(`Unsupported schemaVersion "${String(document.schemaVersion)}". Expected "1.0".`);
  if (!document.mapId || !document.venueId) throw new MapValidationError('mapId and venueId are required.');
  if (!document.buildings.length || !document.floors.length) throw new MapValidationError('At least one building and floor are required.');
  const buildingIds = new Set(document.buildings.map(({ id }) => id));
  const floorIds = new Set(document.floors.map(({ id }) => id));
  const categoryIds = new Set(document.categories.map(({ id }) => id));
  for (const floor of document.floors) {
    if (!buildingIds.has(floor.buildingId)) throw new MapValidationError(`Floor "${floor.id}" references an unknown building.`);
    if (floor.unitsPerMeter !== undefined && (!Number.isFinite(floor.unitsPerMeter) || floor.unitsPerMeter <= 0)) throw new MapValidationError(`Floor "${floor.id}" unitsPerMeter must be positive.`);
  }
  for (const space of document.spaces) {
    if (!floorIds.has(space.floorId)) throw new MapValidationError(`Space "${space.id}" references an unknown floor.`);
    if (!categoryIds.has(space.categoryId)) throw new MapValidationError(`Space "${space.id}" references an unknown category.`);
    validatePolygon(space);
  }
}
