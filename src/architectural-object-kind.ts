import { isPoiSpaceType, normalizePoiType, type MapConnector, type MapPoi, type PoiType } from './poi-types';
import type { MapSpace } from './types';

/**
 * Mimari render stratejisi — “poligon = mağaza” varsayımını kırar.
 * Saf / deterministik; MapDocument alanlarını çoğaltmaz.
 */
export type ArchitecturalObjectKind =
  | 'retail-unit'
  | 'service-room'
  | 'elevator'
  | 'stairs'
  | 'escalator'
  | 'restroom'
  | 'information'
  | 'entrance'
  | 'kiosk'
  | 'void'
  | 'structural';

const RETAIL_TYPES = new Set([
  'retail',
  'restaurant',
  'cafe',
  'fast-food',
  'supermarket',
  'cinema',
  'banking',
  'prayer-room',
  'storage',
  'common-area',
  'space',
  'shop',
  'store'
]);

const SERVICE_ROOM_TYPES = new Set(['technical', 'service', 'back-of-house', 'staff']);

export function resolveArchitecturalObjectKind(
  space: Pick<MapSpace, 'type' | 'id'> | null | undefined,
  poi?: Pick<MapPoi, 'type'> | null,
  connector?: Pick<MapConnector, 'type'> | null
): ArchitecturalObjectKind {
  const fromPoi = poi?.type ? kindFromPoiType(poi.type) : null;
  if (fromPoi) return fromPoi;

  const fromConnector = connector?.type ? kindFromPoiType(connector.type) : null;
  if (fromConnector) return fromConnector;

  const raw = space?.type?.trim().toLowerCase();
  if (!raw) return 'retail-unit';

  if (raw === 'void' || raw === 'atrium' || raw === 'open-void') return 'void';
  if (raw === 'kiosk' || raw === 'kiosk-island') return 'kiosk';
  if (raw === 'structural' || raw === 'column' || raw === 'core-wall') return 'structural';
  if (SERVICE_ROOM_TYPES.has(raw)) return 'service-room';

  const poiType = normalizePoiType(raw);
  if (poiType) return kindFromPoiType(poiType) ?? 'service-room';

  if (RETAIL_TYPES.has(raw)) return 'retail-unit';
  // Bilinmeyen ama POI değilse mağaza varsay
  if (!isPoiSpaceType(raw)) return 'retail-unit';
  return 'service-room';
}

function kindFromPoiType(type: PoiType): ArchitecturalObjectKind | null {
  switch (type) {
    case 'elevator':
    case 'accessible-elevator':
      return 'elevator';
    case 'stairs':
      return 'stairs';
    case 'escalator':
      return 'escalator';
    case 'restroom':
    case 'accessible-restroom':
      return 'restroom';
    case 'information':
      return 'information';
    case 'entrance':
    case 'exit':
      return 'entrance';
    default:
      return null;
  }
}

/** Mağaza gibi kategori zemini + storefront duvarı kullanır. */
export function usesRetailUnitRender(kind: ArchitecturalObjectKind): boolean {
  return kind === 'retail-unit';
}

/** Nötr servis zemini + düşük duvar / kapı. */
export function usesServiceRoomRender(kind: ArchitecturalObjectKind): boolean {
  return kind === 'service-room' || kind === 'restroom';
}

/** Özel düşük poligon facility modeli. */
export function usesFacilityModel(kind: ArchitecturalObjectKind): boolean {
  return (
    kind === 'elevator' ||
    kind === 'stairs' ||
    kind === 'escalator' ||
    kind === 'information' ||
    kind === 'entrance'
  );
}
