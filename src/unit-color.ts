import { Color } from 'three';
import type { MapCategory, MapSpace } from './types';

const FALLBACK_UNIT_COLOR = '#9aa29b';

/**
 * Mağaza zemini ve roof için ortak renk sırası:
 * selected → space override → category → SDK fallback
 * (tenant category mapping categories[] üzerinden gelir)
 */
export function resolveUnitBaseColor(
  space: Pick<MapSpace, 'categoryId'> & { color?: string },
  categories: readonly MapCategory[],
  options?: { selected?: boolean; selectedColor?: string | number }
): string {
  if (options?.selected && options.selectedColor !== undefined) {
    return typeof options.selectedColor === 'number'
      ? `#${new Color(options.selectedColor).getHexString()}`
      : String(options.selectedColor);
  }
  if (space.color) return space.color;
  return categories.find(({ id }) => id === space.categoryId)?.color ?? FALLBACK_UNIT_COLOR;
}

/** Solid roof için hafif açılmış ton — oyuncak düz blok görünümünü yumuşatır. */
export function softenUnitRoofColor(hex: string, amount = 0.2): string {
  const color = new Color(hex);
  color.lerp(new Color('#ffffff'), amount);
  return `#${color.getHexString()}`;
}

export type SemanticRenderRole =
  | 'floor-plate'
  | 'floor-plate-side'
  | 'floor-perimeter'
  | 'void-railing'
  | 'void-backdrop'
  | 'atrium-debug'
  | 'structural-wall'
  | 'partition-wall'
  | 'unit-wall'
  | 'unit-floor'
  | 'unit-roof'
  | 'service-floor'
  | 'service-wall'
  | 'facility'
  | 'stairs'
  | 'kiosk'
  | 'route'
  | 'route-marker'
  | 'routing-debug';
