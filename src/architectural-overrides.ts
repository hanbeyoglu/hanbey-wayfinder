import type { RoofMode } from './architectural-view-options';
import type { MapFloor, MapSpace } from './types';

/** Seçili alanın kalıcı mimari override’ları — MapDocument’te saklanır. */
export interface SpaceArchitecturalOverrides {
  wallHeight?: number;
  wallThickness?: number;
  /** `inherit` = kat/tenant varsayılanına dön. */
  roofMode?: 'inherit' | RoofMode;
}

/** Aktif katın kalıcı mimari varsayılanları — MapFloor üzerinde. */
export interface FloorArchitecturalDefaults {
  unitWallHeight?: number;
  unitWallThickness?: number;
  roofMode?: RoofMode;
  borderVisible?: boolean;
  borderHeight?: number;
  borderThickness?: number;
}

export const ARCH_WALL_HEIGHT_MIN = 0.05;
export const ARCH_WALL_HEIGHT_MAX = 3;
export const ARCH_WALL_THICKNESS_MIN = 0.05;
export const ARCH_WALL_THICKNESS_MAX = 0.5;

export function clampWallHeight(value: number): number {
  return Math.min(ARCH_WALL_HEIGHT_MAX, Math.max(ARCH_WALL_HEIGHT_MIN, value));
}

export function clampWallThickness(value: number): number {
  return Math.min(ARCH_WALL_THICKNESS_MAX, Math.max(ARCH_WALL_THICKNESS_MIN, value));
}

/**
 * Öncelik (yükseklik/kalınlık):
 * space.architectural → floor.architectural → tenant/runtime base
 */
export function resolveUnitWallHeight(
  space: MapSpace | undefined,
  floor: MapFloor | undefined,
  baseHeight: number
): number {
  const fromSpace = space?.architectural?.wallHeight;
  if (fromSpace !== undefined && Number.isFinite(fromSpace)) return clampWallHeight(fromSpace);
  const fromFloor = floor?.architectural?.unitWallHeight;
  if (fromFloor !== undefined && Number.isFinite(fromFloor)) return clampWallHeight(fromFloor);
  return clampWallHeight(baseHeight);
}

export function resolveUnitWallThickness(
  space: MapSpace | undefined,
  floor: MapFloor | undefined,
  baseThickness: number
): number {
  const fromSpace = space?.architectural?.wallThickness;
  if (fromSpace !== undefined && Number.isFinite(fromSpace)) return clampWallThickness(fromSpace);
  const fromFloor = floor?.architectural?.unitWallThickness;
  if (fromFloor !== undefined && Number.isFinite(fromFloor)) return clampWallThickness(fromFloor);
  return clampWallThickness(baseThickness);
}

export function resolveSpaceRoofMode(
  space: MapSpace | undefined,
  floor: MapFloor | undefined,
  previewMode: RoofMode
): RoofMode {
  const spaceMode = space?.architectural?.roofMode;
  if (spaceMode && spaceMode !== 'inherit') return spaceMode;
  if (floor?.architectural?.roofMode) return floor.architectural.roofMode;
  return previewMode;
}

export function sanitizeSpaceArchitectural(
  input: SpaceArchitecturalOverrides | null | undefined
): SpaceArchitecturalOverrides | undefined {
  if (!input) return undefined;
  const next: SpaceArchitecturalOverrides = {};
  if (input.wallHeight !== undefined) next.wallHeight = clampWallHeight(input.wallHeight);
  if (input.wallThickness !== undefined) next.wallThickness = clampWallThickness(input.wallThickness);
  if (input.roofMode !== undefined) next.roofMode = input.roofMode;
  return Object.keys(next).length ? next : undefined;
}

export function sanitizeFloorArchitectural(
  input: FloorArchitecturalDefaults | null | undefined
): FloorArchitecturalDefaults | undefined {
  if (!input) return undefined;
  const next: FloorArchitecturalDefaults = {};
  if (input.unitWallHeight !== undefined) next.unitWallHeight = clampWallHeight(input.unitWallHeight);
  if (input.unitWallThickness !== undefined) next.unitWallThickness = clampWallThickness(input.unitWallThickness);
  if (input.roofMode !== undefined) next.roofMode = input.roofMode;
  if (input.borderVisible !== undefined) next.borderVisible = input.borderVisible;
  if (input.borderHeight !== undefined) next.borderHeight = Math.max(0.05, Math.min(2, input.borderHeight));
  if (input.borderThickness !== undefined) next.borderThickness = Math.max(0.05, Math.min(1, input.borderThickness));
  return Object.keys(next).length ? next : undefined;
}
