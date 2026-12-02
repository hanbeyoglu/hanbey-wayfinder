import type { FloorOverviewOptions } from './floor-overview-options';
import { computeOverviewFloorYs } from './floor-overview';
import {
  overviewOpacityForRole,
  resolveOverviewFloorRole,
  type FloorOverviewHighlightState,
  type OverviewFloorRole
} from './floor-location';

export type FloorRenderContext =
  | { mode: 'single'; activeFloorId: string }
  | {
      mode: 'transition';
      sourceFloorId: string;
      targetFloorId: string;
      visibleFloorIds: readonly string[];
      worldYByFloor: ReadonlyMap<string, number>;
      opacityByFloor: ReadonlyMap<string, number>;
      interactiveFloorId: string;
    }
  | {
      mode: 'building-overview';
      visibleFloorIds: readonly string[];
      hoveredFloorId: string | null;
      /** @deprecated use highlight.locationFloorId */
      focusedFloorId: string | null;
      highlight: FloorOverviewHighlightState;
      overviewYs: ReadonlyMap<string, number>;
      options: FloorOverviewOptions;
    };

export type FloorVisualMode =
  | 'active'
  | 'source'
  | 'target'
  | 'ghost'
  | 'overview'
  | 'overview-location'
  | 'overview-destination';

export type ResolvedFloorRenderState = {
  floorId: string;
  groupVisible: boolean;
  visualMode: FloorVisualMode;
  interactive: boolean;
  labelsVisible: boolean;
  poisVisible: boolean;
  worldY: number;
  opacity: number;
  scale: number;
  offsetX: number;
  offsetZ: number;
  applyGhostMaterial: boolean;
  showFloorPlate: boolean;
  showUnits: boolean;
  showRoofs: boolean;
  showFacilities: boolean;
  overviewRole?: OverviewFloorRole;
};

/**
 * Tek kaynaklı kat görünürlük / materyal state çözücüsü.
 * Legacy active-floor visibility bu sonucu ezmemeli.
 */
export function resolveFloorRenderState(
  floorId: string,
  baseElevation: number,
  context: FloorRenderContext,
  hoverOffsetDir: { x: number; z: number } = { x: 0, z: 0 },
  unitsPerMeter = 1
): ResolvedFloorRenderState {
  if (context.mode === 'single') {
    const active = floorId === context.activeFloorId;
    return {
      floorId,
      groupVisible: active,
      visualMode: active ? 'active' : 'ghost',
      interactive: active,
      labelsVisible: active,
      poisVisible: active,
      worldY: baseElevation,
      opacity: 1,
      scale: 1,
      offsetX: 0,
      offsetZ: 0,
      applyGhostMaterial: false,
      showFloorPlate: active,
      showUnits: active,
      showRoofs: active,
      showFacilities: active
    };
  }

  if (context.mode === 'transition') {
    const visible = context.visibleFloorIds.includes(floorId);
    const isTarget = floorId === context.targetFloorId;
    const isSource = floorId === context.sourceFloorId;
    const interactive = floorId === context.interactiveFloorId;
    let visualMode: FloorVisualMode = 'ghost';
    if (isTarget) visualMode = 'target';
    else if (isSource) visualMode = 'source';
    return {
      floorId,
      groupVisible: visible,
      visualMode,
      interactive,
      labelsVisible: false,
      poisVisible: false,
      worldY: context.worldYByFloor.get(floorId) ?? baseElevation,
      opacity: context.opacityByFloor.get(floorId) ?? (isTarget ? 1 : 0.4),
      scale: 1,
      offsetX: 0,
      offsetZ: 0,
      applyGhostMaterial: visible && !isTarget,
      showFloorPlate: visible,
      showUnits: visible,
      showRoofs: false,
      showFacilities: false
    };
  }

  // building-overview
  const opts = context.options;
  const highlight = context.highlight;
  const role = resolveOverviewFloorRole(floorId, highlight);
  const hovered = highlight.hoveredFloorId === floorId;
  const emphasized = role === 'location' || role === 'destination' || role === 'selected';
  const opacity = overviewOpacityForRole(role, opts);
  const offsetM = opts.hoveredFloorOffset * unitsPerMeter;
  let visualMode: FloorVisualMode = 'overview';
  if (role === 'location') visualMode = 'overview-location';
  else if (role === 'destination') visualMode = 'overview-destination';

  return {
    floorId,
    groupVisible: context.visibleFloorIds.includes(floorId),
    visualMode,
    interactive: false,
    labelsVisible: false,
    poisVisible: false,
    worldY: context.overviewYs.get(floorId) ?? baseElevation,
    opacity,
    scale: hovered || emphasized ? opts.hoveredFloorScale : opts.floorScale,
    offsetX: hovered ? hoverOffsetDir.x * offsetM : 0,
    offsetZ: hovered ? hoverOffsetDir.z * offsetM : 0,
    applyGhostMaterial: role !== 'location',
    showFloorPlate: true,
    showUnits: true,
    showRoofs: false,
    showFacilities: false,
    overviewRole: role
  };
}

export function resolveAllFloorRenderStates(
  floorIds: readonly string[],
  elevations: ReadonlyMap<string, number>,
  context: FloorRenderContext,
  hoverOffsetDir?: { x: number; z: number },
  unitsPerMeter?: number
): ResolvedFloorRenderState[] {
  return floorIds.map((id) =>
    resolveFloorRenderState(id, elevations.get(id) ?? 0, context, hoverOffsetDir, unitsPerMeter)
  );
}

/** Overview Y haritası — tek hesap yolu. */
export function buildOverviewContextYs(
  orderedAsc: readonly string[],
  elevations: ReadonlyMap<string, number>,
  options: FloorOverviewOptions,
  unitsPerMeter: number
): Map<string, number> {
  return computeOverviewFloorYs(orderedAsc, elevations, options, unitsPerMeter);
}
