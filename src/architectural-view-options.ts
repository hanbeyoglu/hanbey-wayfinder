/** Serialize edilebilir tenant/runtime görünüm tercihleri — MapDocument’ten ayrı. */

import type { PartialRouteAppearanceOptions, RouteAppearanceOptions } from './route-animation-options';
import { DEFAULT_ROUTE_APPEARANCE, mergeRouteAppearance } from './route-animation-options';
import type { VerticalConnectorDisplayMode } from './vertical-connector-geometry';

export type { VerticalConnectorDisplayMode } from './vertical-connector-geometry';

export type {
  RouteAppearanceOptions,
  RouteAnimationOptions,
  RouteAnimationPresetId,
  RouteFlowAnimation,
  RouteRevealAnimation
} from './route-animation-options';

export type RoofMode = 'hidden' | 'transparent' | 'solid';
export type LabelMode = 'all' | 'adaptive' | 'selected-only' | 'hidden';
export type PoiLabelMode = 'adaptive' | 'always' | 'selected-only' | 'hidden';
export type WallMode = 'full' | 'low' | 'hidden';
export type ShadowQuality = 'low' | 'medium' | 'high';
export type ViewPresetId = 'indoor' | 'architectural' | 'mass-model' | 'performance';

export interface ArchitecturalViewOptions {
  floorPlate: {
    visible: boolean;
    borderVisible: boolean;
    borderHeight: number;
    borderThickness: number;
    color: string;
    borderColor: string;
  };
  units: {
    floorsVisible: boolean;
    wallsVisible: boolean;
    wallHeight: number;
    wallThickness: number;
    wallOpacity: number;
    wallColor: string;
  };
  roofs: {
    mode: RoofMode;
    opacity: number;
    /** colorMode=custom veya neutral iken kullanılır. */
    color: string;
    /** unit = mağaza/kategori rengi (varsayılan). */
    colorMode: 'unit' | 'neutral' | 'custom';
  };
  labels: {
    mode: LabelMode;
    /** Kamera mesafesi üstünde etiket bütçesi düşmeye başlar (plan birimi). */
    minZoom: number;
    maxVisible: number;
    collisionDetection: boolean;
    showPois: boolean;
    showUnits: boolean;
  };
  shadows: {
    enabled: boolean;
    quality: ShadowQuality;
  };
  pois: {
    visible: boolean;
    iconScale: number;
    labelMode: PoiLabelMode;
    clusterDistance: number;
    showConnectors: boolean;
    showFacilities: boolean;
    /** Tür bazlı görünürlük; false gizler, true zorla gösterir. */
    typeVisibility: Record<string, boolean>;
  };
  /** Tenant rota görünümü — MapDocument’e yazılmaz. */
  route: RouteAppearanceOptions;
  /** Dikey connector (stair/escalator) görünüm politikası. */
  verticalConnectors: {
    displayMode: VerticalConnectorDisplayMode;
  };
}

export type PartialArchitecturalViewOptions = {
  [K in keyof ArchitecturalViewOptions]?: K extends 'pois'
    ? Partial<Omit<ArchitecturalViewOptions['pois'], 'typeVisibility'>> & {
        typeVisibility?: Record<string, boolean>;
      }
    : K extends 'route'
      ? PartialRouteAppearanceOptions
    : K extends 'verticalConnectors'
      ? Partial<ArchitecturalViewOptions['verticalConnectors']>
      : Partial<ArchitecturalViewOptions[K]>;
};

export const DEFAULT_ARCHITECTURAL_VIEW_OPTIONS: ArchitecturalViewOptions = {
  floorPlate: {
    visible: true,
    borderVisible: true,
    borderHeight: 0.38,
    borderThickness: 0.2,
    color: '#d5d0c6',
    borderColor: '#c4bdb2'
  },
  units: {
    floorsVisible: true,
    wallsVisible: true,
    wallHeight: 1.0,
    wallThickness: 0.14,
    wallOpacity: 1,
    wallColor: '#e0d9cf'
  },
  roofs: {
    mode: 'hidden',
    opacity: 0.35,
    color: '#f0ebe3',
    colorMode: 'unit'
  },
  labels: {
    mode: 'adaptive',
    minZoom: 18,
    maxVisible: 16,
    collisionDetection: true,
    showPois: false,
    showUnits: true
  },
  shadows: {
    enabled: true,
    quality: 'medium'
  },
  pois: {
    visible: true,
    iconScale: 1,
    labelMode: 'adaptive',
    clusterDistance: 1.1,
    showConnectors: true,
    showFacilities: true,
    typeVisibility: {}
  },
  route: structuredClone(DEFAULT_ROUTE_APPEARANCE),
  verticalConnectors: {
    displayMode: 'cutaway'
  }
};

const LOW_WALL_HEIGHT = 0.42;

export function mergeViewOptions(
  base: ArchitecturalViewOptions,
  ...partials: Array<PartialArchitecturalViewOptions | undefined>
): ArchitecturalViewOptions {
  let result: ArchitecturalViewOptions = {
    floorPlate: { ...base.floorPlate },
    units: { ...base.units },
    roofs: { ...base.roofs },
    labels: { ...base.labels },
    shadows: { ...base.shadows },
    pois: {
      ...base.pois,
      typeVisibility: { ...base.pois.typeVisibility }
    },
    route: mergeRouteAppearance(base.route ?? DEFAULT_ROUTE_APPEARANCE),
    verticalConnectors: { ...(base.verticalConnectors ?? { displayMode: 'cutaway' as const }) }
  };
  for (const partial of partials) {
    if (!partial) continue;
    result = {
      floorPlate: { ...result.floorPlate, ...partial.floorPlate },
      units: { ...result.units, ...partial.units },
      roofs: { ...result.roofs, ...partial.roofs },
      labels: { ...result.labels, ...partial.labels },
      shadows: { ...result.shadows, ...partial.shadows },
      pois: {
        ...result.pois,
        ...partial.pois,
        typeVisibility: {
          ...result.pois.typeVisibility,
          ...(partial.pois?.typeVisibility ?? {})
        }
      },
      route: mergeRouteAppearance(result.route, partial.route),
      verticalConnectors: {
        ...result.verticalConnectors,
        ...partial.verticalConnectors
      }
    };
  }
  return result;
}

export function viewOptionsForWallMode(mode: WallMode, current: ArchitecturalViewOptions): PartialArchitecturalViewOptions {
  if (mode === 'hidden') return { units: { wallsVisible: false } };
  if (mode === 'low') return { units: { wallsVisible: true, wallHeight: LOW_WALL_HEIGHT } };
  return { units: { wallsVisible: true, wallHeight: Math.max(current.units.wallHeight, 0.9) } };
}

export function resolveWallMode(options: ArchitecturalViewOptions): WallMode {
  if (!options.units.wallsVisible) return 'hidden';
  if (options.units.wallHeight <= 0.55) return 'low';
  return 'full';
}

export const VIEW_PRESETS: Record<ViewPresetId, PartialArchitecturalViewOptions> = {
  indoor: {
    roofs: { mode: 'hidden' },
    units: { wallsVisible: true, wallHeight: LOW_WALL_HEIGHT, wallOpacity: 1 },
    labels: { mode: 'adaptive', maxVisible: 16, collisionDetection: true },
    floorPlate: { borderVisible: true },
    shadows: { enabled: true, quality: 'medium' },
    pois: { visible: true, labelMode: 'adaptive' }
  },
  architectural: {
    roofs: { mode: 'hidden' },
    units: { wallsVisible: true, wallHeight: 1.05, wallOpacity: 1 },
    labels: { mode: 'adaptive', maxVisible: 14, collisionDetection: true },
    floorPlate: { borderVisible: true },
    shadows: { enabled: true, quality: 'high' },
    pois: { visible: true, labelMode: 'adaptive' }
  },
  'mass-model': {
    roofs: { mode: 'solid', opacity: 1 },
    units: { wallsVisible: true, wallHeight: 1.15, wallOpacity: 1 },
    labels: { mode: 'selected-only', maxVisible: 4 },
    floorPlate: { borderVisible: true },
    shadows: { enabled: true, quality: 'medium' },
    pois: { visible: true, labelMode: 'selected-only' }
  },
  performance: {
    roofs: { mode: 'hidden' },
    units: { wallsVisible: true, wallHeight: LOW_WALL_HEIGHT, wallOpacity: 1 },
    labels: { mode: 'adaptive', maxVisible: 10, collisionDetection: true },
    floorPlate: { borderVisible: false },
    shadows: { enabled: false, quality: 'low' },
    pois: { visible: true, labelMode: 'selected-only', clusterDistance: 2.4 }
  }
};

export function shadowMapSizeForQuality(quality: ShadowQuality): number {
  if (quality === 'low') return 512;
  if (quality === 'high') return 2048;
  return 1024;
}
