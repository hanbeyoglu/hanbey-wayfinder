import type { MapDocument, MapSpace, Point2D, PolygonGeometry } from './types';
import { validateRoutingGraphShape } from './routing';

export class MapValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'MapValidationError';
  }
}

const signedArea = (ring: readonly Point2D[]) =>
  ring.reduce((sum, [x, y], i) => {
    const next = ring[(i + 1) % ring.length]!;
    return sum + x * next[1] - next[0] * y;
  }, 0) / 2;

const orientation = (a: Point2D, b: Point2D, c: Point2D) =>
  (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);

const intersects = (a: Point2D, b: Point2D, c: Point2D, d: Point2D) =>
  orientation(a, b, c) * orientation(a, b, d) < 0 && orientation(c, d, a) * orientation(c, d, b) < 0;

const inside = (point: Point2D, ring: readonly Point2D[]) => {
  let yes = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i]!;
    const b = ring[j]!;
    if ((a[1] > point[1]) !== (b[1] > point[1]) && point[0] < ((b[0] - a[0]) * (point[1] - a[1])) / (b[1] - a[1]) + a[0]) yes = !yes;
  }
  return yes;
};

export function validateRing(ring: readonly Point2D[], path: string): void {
  if (new Set(ring.map((p) => `${p[0]},${p[1]}`)).size < 3) throw new MapValidationError(`${path} en az üç benzersiz nokta içermelidir.`);
  if (ring.some(([x, y]) => !Number.isFinite(x) || !Number.isFinite(y))) throw new MapValidationError(`${path} sonlu olmayan koordinat içeriyor.`);
  if (Math.abs(signedArea(ring)) < 0.0001) throw new MapValidationError(`${path} sıfır alanlıdır.`);
  for (let i = 0; i < ring.length; i++) {
    for (let j = i + 1; j < ring.length; j++) {
      if (Math.abs(i - j) <= 1 || (i === 0 && j === ring.length - 1)) continue;
      if (intersects(ring[i]!, ring[(i + 1) % ring.length]!, ring[j]!, ring[(j + 1) % ring.length]!)) {
        throw new MapValidationError(`${path} kendi kendini kesiyor.`);
      }
    }
  }
}

export function validateGeometry(geometry: PolygonGeometry, path: string): void {
  validateRing(geometry.outer, `${path}.outer`);
  geometry.holes.forEach((hole, index) => {
    validateRing(hole, `${path}.holes[${index}]`);
    if (hole.some((point) => !inside(point, geometry.outer))) {
      throw new MapValidationError(`${path}.holes[${index}] footprint dışında olamaz.`);
    }
  });
}

export function validatePolygon(space: MapSpace): void {
  validateRing(space.geometry?.outer ?? space.polygon, `spaces[${space.id}].polygon`);
  if (!Number.isFinite(space.height) || space.height <= 0) throw new MapValidationError(`Space "${space.id}" height must be positive.`);
}

export function validateMapDocument(document: MapDocument): void {
  if (document.schemaVersion !== '1.0' && document.schemaVersion !== '2.0') {
    throw new MapValidationError(`Unsupported schemaVersion "${String((document as { schemaVersion?: unknown }).schemaVersion)}".`);
  }
  if (!document.mapId || !document.venueId) throw new MapValidationError('mapId and venueId are required.');
  if (!document.buildings.length || !document.floors.length) throw new MapValidationError('At least one building and floor are required.');
  const collections: Array<[string, readonly { id: string }[]]> = [
    ['buildings', document.buildings],
    ['floors', document.floors],
    ['categories', document.categories],
    ['spaces', document.spaces]
  ];
  if (document.schemaVersion === '2.0') collections.push(['surfaces', document.surfaces], ['walls', document.walls]);
  const ids = new Set<string>();
  for (const [path, items] of collections) {
    for (const item of items) {
      if (ids.has(item.id)) throw new MapValidationError(`${path} duplicate id "${item.id}".`);
      ids.add(item.id);
    }
  }
  const buildings = new Set(document.buildings.map((x) => x.id));
  const floors = new Set(document.floors.map((x) => x.id));
  const categories = new Set(document.categories.map((x) => x.id));
  const spaces = new Set(document.spaces.map((x) => x.id));
  document.floors.forEach((floor, index) => {
    if (!buildings.has(floor.buildingId)) throw new MapValidationError(`floors[${index}].buildingId bilinmeyen binaya başvuruyor.`);
    if (floor.unitsPerMeter !== undefined && (!Number.isFinite(floor.unitsPerMeter) || floor.unitsPerMeter <= 0)) {
      throw new MapValidationError(`floors[${index}].unitsPerMeter pozitif olmalıdır.`);
    }
  });
  document.spaces.forEach((space, index) => {
    if (!floors.has(space.floorId)) throw new MapValidationError(`spaces[${index}].floorId bilinmeyen kata başvuruyor.`);
    if (!categories.has(space.categoryId)) throw new MapValidationError(`spaces[${index}].categoryId bilinmeyen kategoriye başvuruyor.`);
    validatePolygon(space);
  });
  if (document.schemaVersion === '1.0') return;

  document.floorGeometries.forEach((item, index) => {
    if (!floors.has(item.floorId)) throw new MapValidationError(`floorGeometries[${index}].floorId bilinmeyen kata başvuruyor.`);
    validateGeometry(item.footprint, `floorGeometries[${index}].footprint`);
    item.voids.forEach((itemVoid, voidIndex) => {
      validateGeometry(itemVoid, `floorGeometries[${index}].voids[${voidIndex}]`);
      if (itemVoid.outer.some((point) => !inside(point, item.footprint.outer))) {
        throw new MapValidationError(`floorGeometries[${index}].voids[${voidIndex}] footprint dışında olamaz.`);
      }
    });
  });
  document.surfaces.forEach((surface, index) => {
    if (!floors.has(surface.floorId)) throw new MapValidationError(`surfaces[${index}].floorId bilinmeyen kata başvuruyor.`);
    validateGeometry(surface.geometry, `surfaces[${index}].geometry`);
    const footprint = document.floorGeometries.find((item) => item.floorId === surface.floorId)?.footprint;
    if (footprint && surface.geometry.outer.some((point) => !inside(point, footprint.outer))) {
      throw new MapValidationError(`surfaces[${index}].geometry footprint dışında olamaz.`);
    }
  });
  document.walls.forEach((wall, index) => {
    if (!floors.has(wall.floorId)) throw new MapValidationError(`walls[${index}].floorId bilinmeyen kata başvuruyor.`);
    if (wall.points.length < 2 || wall.points.some(([x, y]) => !Number.isFinite(x) || !Number.isFinite(y))) {
      throw new MapValidationError(`walls[${index}].points en az iki sonlu nokta içermelidir.`);
    }
    if (!Number.isFinite(wall.height) || !Number.isFinite(wall.thickness) || wall.height < 0 || wall.thickness < 0) {
      throw new MapValidationError(`walls[${index}] height/thickness negatif olamaz.`);
    }
  });

  const pois = document.pois ?? [];
  const poiIds = new Set<string>();
  for (const poi of pois) {
    if (poiIds.has(poi.id)) throw new MapValidationError(`pois duplicate id "${poi.id}".`);
    poiIds.add(poi.id);
    if (!floors.has(poi.floorId)) throw new MapValidationError(`poi "${poi.id}" unknown floorId.`);
    if (poi.spaceId && !spaces.has(poi.spaceId)) throw new MapValidationError(`poi "${poi.id}" unknown spaceId.`);
    if (!Number.isFinite(poi.point[0]) || !Number.isFinite(poi.point[1])) {
      throw new MapValidationError(`poi "${poi.id}" has non-finite coordinates.`);
    }
  }

  const connectors = document.connectors ?? [];
  const connectorIds = new Set<string>();
  for (const connector of connectors) {
    if (connectorIds.has(connector.id)) throw new MapValidationError(`connectors duplicate id "${connector.id}".`);
    connectorIds.add(connector.id);
    if (!floors.has(connector.floorId)) throw new MapValidationError(`connector "${connector.id}" unknown floorId.`);
    for (const linked of connector.linkedFloorIds ?? []) {
      if (!floors.has(linked)) throw new MapValidationError(`connector "${connector.id}" linkedFloorIds unknown floor "${linked}".`);
    }
    if (connector.poiId && !poiIds.has(connector.poiId) && !spaces.has(connector.poiId.replace(/^poi-space-/, ''))) {
      // poi may be derived from space; allow space-based derivation ids checked loosely via document spaces
    }
    if (connector.poiId && pois.length && !poiIds.has(connector.poiId)) {
      const spaceId = connector.poiId.startsWith('poi-space-') ? connector.poiId.slice('poi-space-'.length) : null;
      if (!spaceId || !spaces.has(spaceId)) throw new MapValidationError(`connector "${connector.id}" unknown poiId.`);
    }
  }

  const graph = document.routingGraph;
  if (graph) {
    for (const error of validateRoutingGraphShape(graph)) throw new MapValidationError(error);
    for (const node of graph.nodes) {
      if (!floors.has(node.floorId)) throw new MapValidationError(`route node "${node.id}" unknown floorId.`);
      if (node.spaceId && !spaces.has(node.spaceId)) throw new MapValidationError(`route node "${node.id}" unknown spaceId.`);
      if (node.poiId && pois.length && !poiIds.has(node.poiId)) {
        const spaceId = node.poiId.startsWith('poi-space-') ? node.poiId.slice('poi-space-'.length) : null;
        if (!spaceId || !spaces.has(spaceId)) throw new MapValidationError(`route node "${node.id}" unknown poiId.`);
      }
      if (node.connectorId && connectors.length && !connectorIds.has(node.connectorId)) {
        throw new MapValidationError(`route node "${node.id}" unknown connectorId.`);
      }
    }
  }

  const kiosks = document.kiosks ?? [];
  const kioskIds = new Set<string>();
  const routeNodeIds = new Set(graph?.nodes.map((node) => node.id) ?? []);
  for (const kiosk of kiosks) {
    if (kioskIds.has(kiosk.id)) throw new MapValidationError(`kiosks duplicate id "${kiosk.id}".`);
    kioskIds.add(kiosk.id);
    if (!floors.has(kiosk.floorId)) throw new MapValidationError(`kiosk "${kiosk.id}" unknown floorId.`);
    if (!Number.isFinite(kiosk.position[0]) || !Number.isFinite(kiosk.position[1])) {
      throw new MapValidationError(`kiosk "${kiosk.id}" has non-finite coordinates.`);
    }
    if (graph && !routeNodeIds.has(kiosk.routeNodeId)) {
      throw new MapValidationError(`kiosk "${kiosk.id}" unknown routeNodeId.`);
    }
  }
}
