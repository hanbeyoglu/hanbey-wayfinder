import type { Point2D } from './types';

/** Harita üzerinde fiziksel “buradasınız” konumu — görüntülenen kattan bağımsız. */
export type CurrentLocationSource = 'kiosk' | 'device' | 'manual';

export type CurrentLocation = {
  floorId: string;
  point: Point2D;
  source: CurrentLocationSource;
};

export type OverviewFloorRole =
  | 'location'
  | 'destination'
  | 'selected'
  | 'hovered'
  | 'normal';

export type FloorOverviewHighlightState = {
  locationFloorId: string | null;
  /** Tek-kat renderer için bilinen active floor — overview görseline etki etmez. */
  activeFloorId: string | null;
  hoveredFloorId: string | null;
  selectedFloorId: string | null;
  destinationFloorId: string | null;
};

/**
 * Fiziksel konum katı — activeFloorId asla fallback değildir.
 * Öncelik: explicit currentLocation → journey origin → active kiosk → null
 */
export function resolveLocationFloorId(input: {
  currentLocationFloorId?: string | null;
  journeyOriginFloorId?: string | null;
  activeKioskFloorId?: string | null;
  /** Journey sırasında location’ı journey floor’a bağla (varsayılan false). */
  followJourneyLocation?: boolean;
  journeyCurrentFloorId?: string | null;
}): string | null {
  if (input.followJourneyLocation && input.journeyCurrentFloorId) {
    return input.journeyCurrentFloorId;
  }
  if (input.currentLocationFloorId) return input.currentLocationFloorId;
  if (input.journeyOriginFloorId) return input.journeyOriginFloorId;
  if (input.activeKioskFloorId) return input.activeKioskFloorId;
  return null;
}

/** Badge / opacity önceliği: location > destination > selected > hovered > normal */
export function resolveOverviewFloorRole(
  floorId: string,
  state: FloorOverviewHighlightState
): OverviewFloorRole {
  if (state.locationFloorId === floorId) return 'location';
  if (state.destinationFloorId === floorId) return 'destination';
  if (state.selectedFloorId === floorId) return 'selected';
  if (state.hoveredFloorId === floorId) return 'hovered';
  return 'normal';
}

/** Aynı katta birden fazla anlam → tek birleşik badge rolleri. */
export function collectOverviewFloorRoles(
  floorId: string,
  state: FloorOverviewHighlightState
): OverviewFloorRole[] {
  const roles: OverviewFloorRole[] = [];
  if (state.locationFloorId === floorId) roles.push('location');
  if (state.destinationFloorId === floorId) roles.push('destination');
  if (state.selectedFloorId === floorId && !roles.includes('location')) roles.push('selected');
  if (state.hoveredFloorId === floorId && roles.length === 0) roles.push('hovered');
  if (roles.length === 0) roles.push('normal');
  return roles;
}

const ROLE_BADGE_SUFFIX: Partial<Record<OverviewFloorRole, string>> = {
  location: 'BURADASINIZ',
  destination: 'HEDEF',
  selected: 'SEÇİLİ'
};

const ROLE_ARIA: Partial<Record<OverviewFloorRole, string>> = {
  location: 'buradasınız',
  destination: 'hedef',
  selected: 'seçili',
  hovered: 'üzerinde'
};

export function formatOverviewBadgeContent(
  floorLabel: string,
  roles: readonly OverviewFloorRole[]
): { text: string; ariaLabel: string; primaryRole: OverviewFloorRole } {
  const upper = floorLabel.toLocaleUpperCase('tr-TR');
  const primary = roles[0] ?? 'normal';
  const suffixes = roles
    .map((role) => ROLE_BADGE_SUFFIX[role])
    .filter((s): s is string => Boolean(s));
  const text = suffixes.length > 0 ? `${upper} · ${suffixes.join(' · ')}` : upper;
  const ariaParts = [floorLabel];
  for (const role of roles) {
    const a = ROLE_ARIA[role];
    if (a) ariaParts.push(a);
  }
  if (!roles.includes('location')) {
    ariaParts.push('açmak için seçin');
  }
  return { text, ariaLabel: ariaParts.join(', '), primaryRole: primary };
}

/** Overview opacity — location en güçlü; activeFloorId görsel rol taşımaz. */
export function overviewOpacityForRole(
  role: OverviewFloorRole,
  options: {
    nonHoveredOpacity: number;
    hoveredOpacity: number;
    selectedOpacity: number;
    locationOpacity?: number;
    destinationOpacity?: number;
  }
): number {
  switch (role) {
    case 'location':
      return options.locationOpacity ?? options.selectedOpacity;
    case 'destination':
      return options.destinationOpacity ?? Math.min(1, options.selectedOpacity * 0.96);
    case 'selected':
      return options.selectedOpacity;
    case 'hovered':
      return options.hoveredOpacity;
    default:
      return options.nonHoveredOpacity;
  }
}
