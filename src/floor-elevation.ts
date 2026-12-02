import type { MapFloor } from './types';

/** Varsayılan kat arası yükseklik (metre). unitsPerMeter ile plan birimine çevrilir. */
export const DEFAULT_FLOOR_HEIGHT_M = 5.5;

export interface FloorElevationResolveOptions {
  /** Belge/tema varsayılan kat yüksekliği (metre). */
  defaultFloorHeightM?: number;
  /** Fallback sıra için floor dizisi. */
  floors?: readonly MapFloor[];
}

/**
 * Kat world-Y elevation çözümleyicisi.
 * Öncelik: açık elevation → level × floorHeight → dizi sırası × varsayılan.
 * Child mesh’lere ikinci kez uygulanmaz; yalnız floor group.position.y kullanır.
 */
export function resolveFloorElevation(
  floor: MapFloor | undefined | null,
  options: FloorElevationResolveOptions = {}
): number {
  if (!floor) return 0;
  if (typeof floor.elevation === 'number' && Number.isFinite(floor.elevation)) {
    return floor.elevation;
  }

  const unitsPerMeter = floor.unitsPerMeter && floor.unitsPerMeter > 0 ? floor.unitsPerMeter : 1;
  const heightM =
    typeof floor.floorHeight === 'number' && floor.floorHeight > 0
      ? floor.floorHeight
      : options.defaultFloorHeightM ?? DEFAULT_FLOOR_HEIGHT_M;
  const rise = heightM * unitsPerMeter;

  if (typeof floor.level === 'number' && Number.isFinite(floor.level)) {
    return floor.level * rise;
  }

  const floors = options.floors;
  if (floors?.length) {
    const index = floors.findIndex((item) => item.id === floor.id);
    if (index >= 0) {
      const groundIndex = findGroundFloorIndex(floors);
      return (index - groundIndex) * rise;
    }
  }

  return 0;
}

/** level === 0 olan katı zemin referansı say; yoksa ilk kat. */
export function findGroundFloorIndex(floors: readonly MapFloor[]): number {
  const byLevel = floors.findIndex((floor) => floor.level === 0);
  return byLevel >= 0 ? byLevel : 0;
}

/** Elevation’a göre artan sıra (bodrum → zemin → üst). Eşitlikte dizi sırası. */
export function sortFloorsByElevation(
  floors: readonly MapFloor[],
  options: FloorElevationResolveOptions = {}
): MapFloor[] {
  return [...floors].sort((a, b) => {
    const ea = resolveFloorElevation(a, { ...options, floors });
    const eb = resolveFloorElevation(b, { ...options, floors });
    if (ea !== eb) return ea - eb;
    return floors.indexOf(a) - floors.indexOf(b);
  });
}

export function floorElevationMap(
  floors: readonly MapFloor[],
  options: FloorElevationResolveOptions = {}
): Map<string, number> {
  const map = new Map<string, number>();
  for (const floor of floors) {
    map.set(floor.id, resolveFloorElevation(floor, { ...options, floors }));
  }
  return map;
}

export function floorDirection(
  fromElevation: number,
  toElevation: number,
  epsilon = 1e-4
): 'up' | 'down' | 'same' {
  if (Math.abs(toElevation - fromElevation) <= epsilon) return 'same';
  return toElevation > fromElevation ? 'up' : 'down';
}
