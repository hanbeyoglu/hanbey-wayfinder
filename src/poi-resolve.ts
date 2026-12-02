import type { MapDocumentV2, Point2D } from './types';
import {
  defaultPoiCaption,
  isConnectorType,
  normalizePoiType,
  type ConnectorKind,
  type MapConnector,
  type MapPoi,
  type PoiType
} from './poi-types';

function polygonCenter(polygon: readonly Point2D[]): Point2D {
  const total = polygon.reduce<[number, number]>(([x, y], point) => [x + point[0], y + point[1]], [0, 0]);
  return [total[0] / Math.max(polygon.length, 1), total[1] / Math.max(polygon.length, 1)];
}

const INTERFLOOR_CONNECTORS = new Set<string>(['elevator', 'stairs', 'escalator', 'accessible-elevator']);

/** Belge pois[] + POI türündeki space’lerden birleşik liste (space başına tek POI). */
export function resolveDocumentPois(document: MapDocumentV2): MapPoi[] {
  const result: MapPoi[] = [];
  const occupiedSpaceIds = new Set<string>();
  const occupiedIds = new Set<string>();

  for (const poi of document.pois ?? []) {
    const type = normalizePoiType(poi.type);
    if (!type) continue;
    result.push({ ...poi, type });
    occupiedIds.add(poi.id);
    if (poi.spaceId) occupiedSpaceIds.add(poi.spaceId);
  }

  for (const space of document.spaces) {
    const type = normalizePoiType(space.type);
    if (!type) continue;
    if (occupiedSpaceIds.has(space.id)) continue;
    const id = `poi-space-${space.id}`;
    if (occupiedIds.has(id)) continue;
    const accessible = type === 'accessible-elevator' || type === 'accessible-restroom' || type === 'accessible-route';
    const linkedConnector = (document.connectors ?? []).find((connector) => connector.poiId === id);
    result.push({
      id,
      floorId: space.floorId,
      type,
      label: defaultPoiCaption(type, space.label),
      point: space.labelPoint ?? polygonCenter(space.polygon),
      spaceId: space.id,
      accessible,
      connectorId: linkedConnector?.id ?? (INTERFLOOR_CONNECTORS.has(type) ? `conn-space-${space.id}` : undefined)
    });
    occupiedSpaceIds.add(space.id);
    occupiedIds.add(id);
  }

  return result;
}

/** Belge connectors[] + interfloor POI’lerden routing kayıtları. */
export function resolveDocumentConnectors(document: MapDocumentV2, pois: readonly MapPoi[]): MapConnector[] {
  const result: MapConnector[] = [];
  const occupiedIds = new Set<string>();
  const occupiedPoiIds = new Set<string>();

  for (const connector of document.connectors ?? []) {
    result.push({ ...connector });
    occupiedIds.add(connector.id);
    if (connector.poiId) occupiedPoiIds.add(connector.poiId);
  }

  for (const poi of pois) {
    if (!INTERFLOOR_CONNECTORS.has(poi.type)) continue;
    if (occupiedPoiIds.has(poi.id)) continue;
    const id = poi.connectorId ?? `conn-${poi.id}`;
    if (occupiedIds.has(id)) continue;
    result.push({
      id,
      type: poi.type as ConnectorKind,
      floorId: poi.floorId,
      point: poi.point,
      linkedFloorIds: [],
      direction: 'both',
      operationalState: 'active',
      accessible: poi.accessible ?? poi.type === 'accessible-elevator',
      poiId: poi.id
    });
    occupiedIds.add(id);
    occupiedPoiIds.add(poi.id);
  }

  return result;
}

export function poiTypeVisible(
  type: PoiType,
  options: {
    visible: boolean;
    showConnectors: boolean;
    showFacilities: boolean;
    typeVisibility: Readonly<Record<string, boolean | undefined>>;
  }
): boolean {
  if (!options.visible) return false;
  if (options.typeVisibility[type] === false) return false;
  if (options.typeVisibility[type] === true) return true;
  const connector = isConnectorType(type);
  if (connector && !options.showConnectors) return false;
  if (!connector && !options.showFacilities) return false;
  return true;
}
