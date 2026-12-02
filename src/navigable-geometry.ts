import {
  distancePointToRing,
  distancePointToSegment,
  pointInPolygonWithHoles,
  sampleSegment,
  segmentIntersectsRing
} from './polygon-math';
import type { MapDocumentV2, MapFloor, Point2D, PolygonGeometry } from './types';
import { isPointWalkable, type WalkableContext } from './walkable';

export type NavigableBlockedRole =
  | 'void'
  | 'space'
  | 'wall'
  | 'railing'
  | 'facility'
  | 'technical'
  | 'closed-area';

export type NavigableBlockedPolygon = {
  id: string;
  role: NavigableBlockedRole;
  geometry: PolygonGeometry;
};

export type NavigableFloorGeometry = {
  floorId: string;
  walkablePolygons: PolygonGeometry[];
  blockedPolygons: NavigableBlockedPolygon[];
  clearance: number;
  /** Plan biriminde ribbon/insan clearance. */
  requiredClearance: number;
};

export type NavigableClearanceOptions = {
  pedestrianRadiusMeters?: number;
  ribbonHalfWidthMeters?: number;
  safetyMarginMeters?: number;
  unitsPerMeter?: number;
};

export type SegmentValidationResult = {
  valid: boolean;
  reason?: string;
  minimumClearance: number;
  requiredClearance: number;
  intersectsVoidIds: string[];
  intersectsWallIds: string[];
  intersectsSpaceIds: string[];
  leavesWalkableSurface: boolean;
  sourceStage?: 'graph' | 'simplification' | 'smoothing' | 'portal' | 'ribbon';
};

export const DEFAULT_NAVIGABLE_CLEARANCE: Required<
  Omit<NavigableClearanceOptions, 'unitsPerMeter'>
> & { unitsPerMeter: number } = {
  pedestrianRadiusMeters: 0.35,
  ribbonHalfWidthMeters: 0.12,
  safetyMarginMeters: 0.1,
  unitsPerMeter: 1
};

const DEFAULT_SAMPLE = 0.25;

export function resolveRequiredClearance(
  options: NavigableClearanceOptions = {},
  floor?: Pick<MapFloor, 'unitsPerMeter'> | null
): number {
  const upm =
    options.unitsPerMeter ??
    (floor?.unitsPerMeter && floor.unitsPerMeter > 0 ? floor.unitsPerMeter : 1);
  const pedestrian = (options.pedestrianRadiusMeters ?? DEFAULT_NAVIGABLE_CLEARANCE.pedestrianRadiusMeters) * upm;
  const ribbon = (options.ribbonHalfWidthMeters ?? DEFAULT_NAVIGABLE_CLEARANCE.ribbonHalfWidthMeters) * upm;
  const safety = (options.safetyMarginMeters ?? DEFAULT_NAVIGABLE_CLEARANCE.safetyMarginMeters) * upm;
  return Math.max(pedestrian, ribbon) + safety;
}

function spaceGeometry(space: { geometry?: PolygonGeometry; polygon: readonly Point2D[] }): PolygonGeometry {
  return space.geometry ?? { outer: space.polygon, holes: [] };
}

function wallStrip(wall: {
  id: string;
  points: readonly Point2D[];
  thickness: number;
  type: string;
}): NavigableBlockedPolygon | null {
  if (wall.points.length < 2) return null;
  const half = Math.max(wall.thickness, wall.type === 'railing' ? 0.06 : 0.08) / 2 + 0.02;
  const outer: Point2D[] = [];
  const reverse: Point2D[] = [];
  for (let i = 0; i < wall.points.length; i += 1) {
    const prev = wall.points[Math.max(0, i - 1)]!;
    const curr = wall.points[i]!;
    const next = wall.points[Math.min(wall.points.length - 1, i + 1)]!;
    const ax = curr[0] - prev[0];
    const ay = curr[1] - prev[1];
    const bx = next[0] - curr[0];
    const by = next[1] - curr[1];
    const dx = ax + bx;
    const dy = ay + by;
    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len;
    const ny = dx / len;
    outer.push([curr[0] + nx * half, curr[1] + ny * half]);
    reverse.push([curr[0] - nx * half, curr[1] - ny * half]);
  }
  const role: NavigableBlockedRole = wall.type === 'railing' ? 'railing' : 'wall';
  return { id: wall.id, role, geometry: { outer: [...outer, ...reverse.reverse()], holes: [] } };
}

const FACILITY_TYPES = new Set([
  'elevator',
  'accessible-elevator',
  'escalator',
  'stairs',
  'restroom',
  'accessible-restroom',
  'technical',
  'parking'
]);

/**
 * Kat için canonical yürünebilir/engel geometrisi.
 * Floor footprint’in tamamını navigable saymaz — yalnız surface walkable/common-area.
 */
export function buildNavigableFloorGeometry(
  document: MapDocumentV2,
  floorId: string,
  clearanceOptions: NavigableClearanceOptions = {}
): NavigableFloorGeometry {
  const floor = document.floors.find((item) => item.id === floorId);
  const requiredClearance = resolveRequiredClearance(clearanceOptions, floor);
  const walkablePolygons = document.surfaces
    .filter(
      (surface) =>
        surface.floorId === floorId &&
        (surface.type === 'walkable' || surface.type === 'common-area')
    )
    .map((surface) => surface.geometry);

  const blocked: NavigableBlockedPolygon[] = [];
  const floorGeom = document.floorGeometries.find((item) => item.floorId === floorId);
  (floorGeom?.voids ?? []).forEach((voidGeom, index) => {
    blocked.push({ id: `void-${floorId}-${index}`, role: 'void', geometry: voidGeom });
  });

  for (const space of document.spaces.filter((item) => item.floorId === floorId)) {
    // Otopark poligonları B1’de drive aisle ile örtüşür; yürünebilir kabul edilir.
    if (space.type === 'parking') continue;
    const role: NavigableBlockedRole = FACILITY_TYPES.has(space.type ?? '')
      ? space.type === 'technical'
        ? 'technical'
        : 'facility'
      : 'space';
    blocked.push({ id: space.id, role, geometry: spaceGeometry(space) });
  }

  for (const wall of document.walls.filter((item) => item.floorId === floorId)) {
    if (wall.type === 'unit-boundary') continue;
    const strip = wallStrip(wall);
    if (strip) blocked.push(strip);
  }

  return {
    floorId,
    walkablePolygons,
    blockedPolygons: blocked,
    clearance: requiredClearance,
    requiredClearance
  };
}

export function navigableToWalkableContext(geometry: NavigableFloorGeometry): WalkableContext {
  return {
    floorId: geometry.floorId,
    walkable: geometry.walkablePolygons,
    voids: geometry.blockedPolygons.filter((item) => item.role === 'void').map((item) => item.geometry),
    units: geometry.blockedPolygons
      .filter((item) => item.role === 'space' || item.role === 'facility' || item.role === 'technical')
      .map((item) => ({ id: item.id, geometry: item.geometry, type: item.role })),
    structuralObstacles: geometry.blockedPolygons
      .filter((item) => item.role === 'wall' || item.role === 'railing')
      .map((item) => item.geometry),
    clearance: geometry.requiredClearance
  };
}

/** Mağaza (space) sınırı clearance’a girmez — yalnız kesişim reddedilir.
 * Clearance void / wall / railing / facility / teknik için uygulanır. */
const CLEARANCE_ROLES = new Set<NavigableBlockedRole>([
  'void',
  'wall',
  'railing',
  'facility',
  'technical',
  'closed-area'
]);

function clearanceMeetsRequirement(
  point: Point2D,
  blocked: readonly NavigableBlockedPolygon[],
  ignoreIds: ReadonlySet<string>,
  requiredClearance: number
): { ok: boolean; minimumClearance: number } {
  let min = Number.POSITIVE_INFINITY;
  for (const item of blocked) {
    if (!CLEARANCE_ROLES.has(item.role)) continue;
    if (ignoreIds.has(item.id)) continue;
    if (pointInPolygonWithHoles(point, item.geometry)) {
      return { ok: false, minimumClearance: 0 };
    }
    const dist = distancePointToRing(point, item.geometry.outer);
    const need =
      item.role === 'void' || item.role === 'railing'
        ? requiredClearance
        : Math.min(requiredClearance, 0.15);
    if (dist < need - 1e-4) {
      return { ok: false, minimumClearance: dist };
    }
    min = Math.min(min, dist);
  }
  return { ok: true, minimumClearance: min };
}

function segmentHitsBlocked(
  from: Point2D,
  to: Point2D,
  blocked: readonly NavigableBlockedPolygon[]
): { voidIds: string[]; wallIds: string[]; spaceIds: string[] } {
  const voidIds: string[] = [];
  const wallIds: string[] = [];
  const spaceIds: string[] = [];
  for (const item of blocked) {
    const hits =
      segmentIntersectsRing(from, to, item.geometry.outer) ||
      pointInPolygonWithHoles(from, item.geometry) ||
      pointInPolygonWithHoles(to, item.geometry) ||
      sampleSegment(from, to, DEFAULT_SAMPLE).some((sample) => pointInPolygonWithHoles(sample, item.geometry));
    if (!hits) continue;
    if (item.role === 'void') voidIds.push(item.id);
    else if (item.role === 'wall' || item.role === 'railing') wallIds.push(item.id);
    else spaceIds.push(item.id);
  }
  return { voidIds, wallIds, spaceIds };
}

export type ValidateNavigableSegmentOptions = {
  sampleSpacing?: number;
  allowEntranceSpaceIds?: readonly string[];
  entranceTolerance?: number;
  sourceStage?: SegmentValidationResult['sourceStage'];
  /** Capsule ofsetleri — ribbon half-width örnekleri. */
  lateralOffsets?: readonly number[];
};

/**
 * Segmentin tamamını walkable birleşiminde ve blocked polygon dışında doğrular.
 * Clearance ribbon/insan genişliğini kapsar.
 *
 * - Centerline: walkable + blocked + clearance
 * - Lateral (ribbon) ofsetleri: void/wall/railing/space içine taşmamalı;
 *   dar koridorda walkable poligonunun biraz dışına taşmak tek başına red değil
 *   (koridor poligonu ribbon kadar şişirilmemiş olabilir).
 */
export function validateNavigableSegment(
  from: Point2D,
  to: Point2D,
  floorGeometry: NavigableFloorGeometry,
  options: ValidateNavigableSegmentOptions = {}
): SegmentValidationResult {
  const required = floorGeometry.requiredClearance;
  const length = Math.hypot(to[0] - from[0], to[1] - from[1]);
  const empty: SegmentValidationResult = {
    valid: false,
    reason: 'Zero-length edge.',
    minimumClearance: 0,
    requiredClearance: required,
    intersectsVoidIds: [],
    intersectsWallIds: [],
    intersectsSpaceIds: [],
    leavesWalkableSurface: false,
    sourceStage: options.sourceStage
  };
  if (length < 1e-6) return empty;

  const context = navigableToWalkableContext(floorGeometry);
  const allow = new Set(options.allowEntranceSpaceIds ?? []);
  const ribbonHalf =
    options.lateralOffsets?.[1] ??
    Math.min(
      required * 0.85,
      DEFAULT_NAVIGABLE_CLEARANCE.ribbonHalfWidthMeters + DEFAULT_NAVIGABLE_CLEARANCE.safetyMarginMeters
    );
  const offsets = options.lateralOffsets ?? [0, ribbonHalf, -ribbonHalf];
  const dx = to[0] - from[0];
  const dy = to[1] - from[1];
  const len = length || 1;
  const nx = -dy / len;
  const ny = dx / len;

  let minClearance = Number.POSITIVE_INFINITY;

  for (const offset of offsets) {
    const a: Point2D = [from[0] + nx * offset, from[1] + ny * offset];
    const b: Point2D = [to[0] + nx * offset, to[1] + ny * offset];
    const isCenterline = Math.abs(offset) < 1e-9;
    const samples = sampleSegment(a, b, options.sampleSpacing ?? DEFAULT_SAMPLE);

    const hits = segmentHitsBlocked(a, b, floorGeometry.blockedPolygons);
    const spaceHits = hits.spaceIds.filter((id) => !allow.has(id));
    if (hits.voidIds.length) {
      return {
        valid: false,
        reason: 'Edge crosses atrium/void.',
        minimumClearance: 0,
        requiredClearance: required,
        intersectsVoidIds: hits.voidIds,
        intersectsWallIds: hits.wallIds,
        intersectsSpaceIds: spaceHits,
        leavesWalkableSurface: false,
        sourceStage: options.sourceStage
      };
    }
    if (hits.wallIds.length) {
      return {
        valid: false,
        reason: 'Edge crosses wall/railing.',
        minimumClearance: 0,
        requiredClearance: required,
        intersectsVoidIds: [],
        intersectsWallIds: hits.wallIds,
        intersectsSpaceIds: spaceHits,
        leavesWalkableSurface: false,
        sourceStage: options.sourceStage
      };
    }
    if (spaceHits.length) {
      return {
        valid: false,
        reason: 'Edge crosses store/unit polygon.',
        minimumClearance: 0,
        requiredClearance: required,
        intersectsVoidIds: [],
        intersectsWallIds: [],
        intersectsSpaceIds: spaceHits,
        leavesWalkableSurface: false,
        sourceStage: options.sourceStage
      };
    }

    for (const sample of samples) {
      if (isCenterline) {
        if (
          !isPointWalkable(sample, context, {
            allowEntranceSpaceIds: options.allowEntranceSpaceIds,
            entranceTolerance: options.entranceTolerance
          })
        ) {
          const leavesWalkable = !floorGeometry.walkablePolygons.some((poly) =>
            pointInPolygonWithHoles(sample, poly)
          );
          return {
            valid: false,
            reason: leavesWalkable ? 'Edge leaves walkable surface.' : 'Edge blocked.',
            minimumClearance: 0,
            requiredClearance: required,
            intersectsVoidIds: [],
            intersectsWallIds: [],
            intersectsSpaceIds: [],
            leavesWalkableSurface: leavesWalkable,
            sourceStage: options.sourceStage
          };
        }
      }
      const clearance = clearanceMeetsRequirement(
        sample,
        floorGeometry.blockedPolygons,
        allow,
        required
      );
      if (!clearance.ok) {
        return {
          valid: false,
          reason: `Insufficient clearance (${clearance.minimumClearance.toFixed(2)} < ${required.toFixed(2)}).`,
          minimumClearance: clearance.minimumClearance,
          requiredClearance: required,
          intersectsVoidIds: [],
          intersectsWallIds: [],
          intersectsSpaceIds: [],
          leavesWalkableSurface: false,
          sourceStage: options.sourceStage
        };
      }
      minClearance = Math.min(minClearance, clearance.minimumClearance);
    }
  }

  return {
    valid: true,
    minimumClearance: minClearance,
    requiredClearance: required,
    intersectsVoidIds: [],
    intersectsWallIds: [],
    intersectsSpaceIds: [],
    leavesWalkableSurface: false,
    sourceStage: options.sourceStage
  };
}

/** Rendered ribbon vertex plan noktalarını audit eder. */
export function auditRenderedRouteRibbon(
  planPoints: readonly Point2D[],
  floorGeometry: NavigableFloorGeometry
): { valid: boolean; invalidPointIndexes: number[]; reasons: string[] } {
  const context = navigableToWalkableContext(floorGeometry);
  const invalidPointIndexes: number[] = [];
  const reasons: string[] = [];
  for (let i = 0; i < planPoints.length; i += 1) {
    const point = planPoints[i]!;
    if (!isPointWalkable(point, context)) {
      invalidPointIndexes.push(i);
      if (floorGeometry.blockedPolygons.some((b) => b.role === 'void' && pointInPolygonWithHoles(point, b.geometry))) {
        reasons.push(`Point ${i} inside void.`);
      } else {
        reasons.push(`Point ${i} not walkable.`);
      }
    }
  }
  for (let i = 0; i < planPoints.length - 1; i += 1) {
    const check = validateNavigableSegment(planPoints[i]!, planPoints[i + 1]!, floorGeometry, {
      sourceStage: 'ribbon'
    });
    if (!check.valid) {
      invalidPointIndexes.push(i);
      reasons.push(check.reason ?? `Segment ${i} invalid.`);
    }
  }
  return { valid: invalidPointIndexes.length === 0, invalidPointIndexes, reasons };
}

export function pointToSegmentClearance(point: Point2D, from: Point2D, to: Point2D): number {
  return distancePointToSegment(point, from, to);
}
