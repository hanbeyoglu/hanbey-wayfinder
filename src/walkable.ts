import {
  distancePointToRing,
  distancePointToSegment,
  pointInPolygon,
  pointInPolygonWithHoles,
  sampleSegment
} from './polygon-math';
import type { MapDocumentV2, MapSpace, MapWall, Point2D, PolygonGeometry } from './types';

export interface WalkableContext {
  floorId: string;
  walkable: readonly PolygonGeometry[];
  voids: readonly PolygonGeometry[];
  units: readonly { id: string; geometry: PolygonGeometry; type?: string }[];
  structuralObstacles: readonly PolygonGeometry[];
  clearance: number;
}

export interface ValidateRouteEdgeOptions {
  sampleSpacing?: number;
  minimumClearance?: number;
  /** Mağaza giriş kenarında sınır toleransı (koridor tarafı). */
  entranceTolerance?: number;
  allowEntranceSpaceIds?: readonly string[];
}

export interface RouteEdgeValidation {
  valid: boolean;
  reason?: string;
  minimumClearance?: number;
}

const DEFAULT_CLEARANCE = 0.08;
const DEFAULT_SAMPLE = 0.35;

function spaceGeometry(space: MapSpace): PolygonGeometry {
  return space.geometry ?? { outer: space.polygon, holes: [] };
}

function wallObstacle(wall: MapWall): PolygonGeometry | null {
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
  return { outer: [...outer, ...reverse.reverse()], holes: [] };
}

export function buildWalkableContext(
  document: MapDocumentV2,
  floorId: string,
  clearance = DEFAULT_CLEARANCE
): WalkableContext {
  const walkable = document.surfaces
    .filter((surface) => surface.floorId === floorId && (surface.type === 'walkable' || surface.type === 'common-area'))
    .map((surface) => surface.geometry);
  const floorGeom = document.floorGeometries.find((item) => item.floorId === floorId);
  const voids = floorGeom?.voids ?? [];
  const units = document.spaces
    .filter((space) => space.floorId === floorId)
    .map((space) => ({ id: space.id, geometry: spaceGeometry(space), type: space.type }));
  const structuralObstacles = document.walls
    .filter(
      (wall) =>
        wall.floorId === floorId &&
        (wall.type === 'structural' || wall.type === 'partition' || wall.type === 'railing')
    )
    .map(wallObstacle)
    .filter((item): item is PolygonGeometry => item !== null);

  return { floorId, walkable, voids, units, structuralObstacles, clearance };
}

export function isPointWalkable(
  point: Point2D,
  context: WalkableContext,
  options: { allowEntranceSpaceIds?: readonly string[]; entranceTolerance?: number } = {}
): boolean {
  if (!context.walkable.length) return false;
  const onWalkable = context.walkable.some((surface) => pointInPolygonWithHoles(point, surface));
  if (!onWalkable) return false;

  for (const voidGeom of context.voids) {
    if (pointInPolygonWithHoles(point, voidGeom)) return false;
  }

  const allow = new Set(options.allowEntranceSpaceIds ?? []);
  const tolerance = options.entranceTolerance ?? 0.35;
  for (const unit of context.units) {
    if (pointInPolygonWithHoles(point, unit.geometry)) {
      if (allow.has(unit.id)) {
        const dist = distancePointToRing(point, unit.geometry.outer);
        if (dist <= tolerance) continue;
      }
      return false;
    }
  }

  for (const obstacle of context.structuralObstacles) {
    if (pointInPolygonWithHoles(point, obstacle)) return false;
  }
  return true;
}

function clearanceAtPoint(point: Point2D, context: WalkableContext): number {
  let min = Number.POSITIVE_INFINITY;
  for (const unit of context.units) {
    if (pointInPolygon(point, unit.geometry.outer)) return 0;
    min = Math.min(min, distancePointToRing(point, unit.geometry.outer));
  }
  for (const voidGeom of context.voids) {
    if (pointInPolygon(point, voidGeom.outer)) return 0;
    min = Math.min(min, distancePointToRing(point, voidGeom.outer));
  }
  for (const obstacle of context.structuralObstacles) {
    if (pointInPolygon(point, obstacle.outer)) return 0;
    min = Math.min(min, distancePointToRing(point, obstacle.outer));
  }
  return min;
}

export function validateRouteEdge(
  from: Point2D,
  to: Point2D,
  context: WalkableContext,
  options: ValidateRouteEdgeOptions = {}
): RouteEdgeValidation {
  const sampleSpacing = options.sampleSpacing ?? DEFAULT_SAMPLE;
  const minimumClearance = options.minimumClearance ?? context.clearance;
  const length = Math.hypot(to[0] - from[0], to[1] - from[1]);
  if (length < 1e-6) {
    return { valid: false, reason: 'Zero-length edge.', minimumClearance: 0 };
  }

  const samples = sampleSegment(from, to, sampleSpacing);
  let minClearance = Number.POSITIVE_INFINITY;
  for (const sample of samples) {
    if (!isPointWalkable(sample, context, options)) {
      if (context.voids.some((voidGeom) => pointInPolygonWithHoles(sample, voidGeom))) {
        return { valid: false, reason: 'Edge crosses atrium/void.', minimumClearance: 0 };
      }
      if (context.units.some((unit) => pointInPolygonWithHoles(sample, unit.geometry))) {
        return { valid: false, reason: 'Edge crosses store/unit polygon.', minimumClearance: 0 };
      }
      if (context.structuralObstacles.some((obstacle) => pointInPolygonWithHoles(sample, obstacle))) {
        return { valid: false, reason: 'Edge crosses structural obstacle.', minimumClearance: 0 };
      }
      return { valid: false, reason: 'Edge leaves walkable surface.', minimumClearance: 0 };
    }
    minClearance = Math.min(minClearance, clearanceAtPoint(sample, context));
  }

  if (minClearance < minimumClearance) {
    return {
      valid: false,
      reason: `Insufficient clearance (${minClearance.toFixed(2)} < ${minimumClearance}).`,
      minimumClearance: minClearance
    };
  }

  return { valid: true, minimumClearance: minClearance };
}

export function validateEntrancePoint(
  point: Point2D,
  space: MapSpace,
  context: WalkableContext
): RouteEdgeValidation {
  const geometry = spaceGeometry(space);
  const boundaryDist = distancePointToRing(point, geometry.outer);
  if (boundaryDist > 0.8) {
    return { valid: false, reason: 'Entrance is not near space boundary.' };
  }
  if (pointInPolygonWithHoles(point, geometry) && boundaryDist > 0.2) {
    return { valid: false, reason: 'Entrance is too deep inside store polygon.' };
  }
  if (!isPointWalkable(point, context, { allowEntranceSpaceIds: [space.id], entranceTolerance: 0.25 })) {
    return { valid: false, reason: 'Entrance is not on corridor/walkable side.' };
  }
  return { valid: true, minimumClearance: clearanceAtPoint(point, context) };
}

export function nearestDistanceToUnits(point: Point2D, context: WalkableContext): number {
  return Math.min(
    ...context.units.map((unit) =>
      pointInPolygon(point, unit.geometry.outer) ? 0 : distancePointToRing(point, unit.geometry.outer)
    ),
    Number.POSITIVE_INFINITY
  );
}

export function edgeEndpointDistance(from: Point2D, to: Point2D): number {
  return distancePointToSegment(from, from, to);
}
