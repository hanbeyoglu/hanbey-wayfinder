import { nodeDistance, type RoutePoint } from './routing-types';
import type { Point2D } from './types';
import {
  validateNavigableSegment,
  type NavigableFloorGeometry
} from './navigable-geometry';
import { validateRouteEdge, type WalkableContext } from './walkable';

export interface PrepareRoutePolylineOptions {
  collinearEpsilon?: number;
  minSegmentLength?: number;
  smoothCornerRadius?: number;
  walkableContext?: WalkableContext;
  navigableGeometry?: NavigableFloorGeometry;
  /** Çok katlı: kat başına navigable geometry. */
  navigableByFloor?: ReadonlyMap<string, NavigableFloorGeometry>;
  minimumClearance?: number;
  /** Simplification/smoothing sırasında silinmeyecek noktalar (index). */
  protectedIndexes?: ReadonlySet<number>;
  /** Portal / connector yaklaşımında izin verilen space id’leri. */
  allowEntranceSpaceIds?: readonly string[];
}

export type RoutePolylineStage = 'raw' | 'simplified' | 'smoothed' | 'failed';

export type PrepareRoutePolylineResult = {
  points: RoutePoint[];
  stage: RoutePolylineStage;
  warnings: string[];
};

const COLLINEAR_DOT = 0.999;
const MIN_SEG = 0.05;

function toPoint(point: RoutePoint): Point2D {
  return point.position;
}

function segmentOk(
  from: RoutePoint,
  to: RoutePoint,
  options: PrepareRoutePolylineOptions,
  sourceStage: 'simplification' | 'smoothing' | 'portal'
): boolean {
  if (from.floorId !== to.floorId) return true;
  const navigable =
    options.navigableByFloor?.get(from.floorId) ??
    (options.navigableGeometry?.floorId === from.floorId ? options.navigableGeometry : undefined);
  if (navigable) {
    return validateNavigableSegment(from.position, to.position, navigable, {
      sourceStage,
      allowEntranceSpaceIds: options.allowEntranceSpaceIds
    }).valid;
  }
  if (options.walkableContext) {
    return validateRouteEdge(from.position, to.position, options.walkableContext, {
      minimumClearance: options.minimumClearance,
      allowEntranceSpaceIds: options.allowEntranceSpaceIds
    }).valid;
  }
  return true;
}

function collinear(a: Point2D, b: Point2D, c: Point2D, epsilon = COLLINEAR_DOT): boolean {
  const abx = b[0] - a[0];
  const aby = b[1] - a[1];
  const bcx = c[0] - b[0];
  const bcy = c[1] - b[1];
  const abLen = Math.hypot(abx, aby);
  const bcLen = Math.hypot(bcx, bcy);
  if (abLen < 1e-9 || bcLen < 1e-9) return true;
  const dot = (abx * bcx + aby * bcy) / (abLen * bcLen);
  return dot >= epsilon;
}

function removeDuplicates(points: RoutePoint[], minSegmentLength: number): RoutePoint[] {
  if (!points.length) return [];
  const out: RoutePoint[] = [points[0]!];
  for (let i = 1; i < points.length; i += 1) {
    const prev = out[out.length - 1]!;
    const curr = points[i]!;
    if (prev.floorId !== curr.floorId) {
      out.push(curr);
      continue;
    }
    if (nodeDistance(prev.position, curr.position) >= minSegmentLength) out.push(curr);
  }
  return out;
}

/**
 * Collinear sadeleştirme — yalnız güvenli chord replacement.
 * Protected noktalar ve güvensiz A→D chord’ları korunur.
 */
function simplifyCollinearSafe(
  points: RoutePoint[],
  epsilon: number,
  options: PrepareRoutePolylineOptions
): RoutePoint[] {
  if (points.length < 3) return points;
  const protectedSet = options.protectedIndexes ?? new Set<number>();
  const out: RoutePoint[] = [points[0]!];
  let lastKeptIndex = 0;

  for (let i = 1; i < points.length - 1; i += 1) {
    const curr = points[i]!;
    const next = points[i + 1]!;
    const prev = out[out.length - 1]!;
    if (protectedSet.has(i)) {
      out.push(curr);
      lastKeptIndex = i;
      continue;
    }
    if (
      prev.floorId === curr.floorId &&
      curr.floorId === next.floorId &&
      collinear(toPoint(prev), toPoint(curr), toPoint(next), epsilon) &&
      segmentOk(prev, next, options, 'simplification')
    ) {
      continue;
    }
    // En uzun güvenli replacement: curr’dan geriye doğru bak
    let replaced = false;
    if (
      prev.floorId === curr.floorId &&
      curr.floorId === next.floorId &&
      collinear(toPoint(prev), toPoint(curr), toPoint(next), epsilon)
    ) {
      // Chord güvensiz — curr korunmalı
      out.push(curr);
      lastKeptIndex = i;
      replaced = true;
    }
    if (!replaced) {
      out.push(curr);
      lastKeptIndex = i;
    }
  }
  void lastKeptIndex;
  out.push(points[points.length - 1]!);
  return out;
}

function turnAngle(a: Point2D, b: Point2D, c: Point2D): number {
  const abx = b[0] - a[0];
  const aby = b[1] - a[1];
  const bcx = c[0] - b[0];
  const bcy = c[1] - b[1];
  const abLen = Math.hypot(abx, aby) || 1;
  const bcLen = Math.hypot(bcx, bcy) || 1;
  const cross = (abx / abLen) * (bcy / bcLen) - (aby / abLen) * (bcx / bcLen);
  const dot = (abx / abLen) * (bcx / bcLen) + (aby / abLen) * (bcy / bcLen);
  return Math.atan2(cross, dot);
}

function trySmoothCorner(
  prev: RoutePoint,
  curr: RoutePoint,
  next: RoutePoint,
  radius: number,
  options: PrepareRoutePolylineOptions
): RoutePoint[] | null {
  const inLen = nodeDistance(prev.position, curr.position);
  const outLen = nodeDistance(curr.position, next.position);
  const inset = Math.min(radius, inLen * 0.35, outLen * 0.35);
  if (inset < 0.08) return null;
  const ax = (curr.position[0] - prev.position[0]) / (inLen || 1);
  const ay = (curr.position[1] - prev.position[1]) / (inLen || 1);
  const bx = (next.position[0] - curr.position[0]) / (outLen || 1);
  const by = (next.position[1] - curr.position[1]) / (outLen || 1);
  const p1: RoutePoint = {
    floorId: curr.floorId,
    position: [curr.position[0] - ax * inset, curr.position[1] - ay * inset]
  };
  const p2: RoutePoint = {
    floorId: curr.floorId,
    position: [curr.position[0] + bx * inset, curr.position[1] + by * inset]
  };
  const mid: RoutePoint = {
    floorId: curr.floorId,
    position: [
      (p1.position[0] + curr.position[0] + p2.position[0]) / 3,
      (p1.position[1] + curr.position[1] + p2.position[1]) / 3
    ]
  };
  if (
    segmentOk(p1, mid, options, 'smoothing') &&
    segmentOk(mid, p2, options, 'smoothing') &&
    segmentOk(prev, p1, options, 'smoothing') &&
    segmentOk(p2, next, options, 'smoothing')
  ) {
    return [p1, mid, p2];
  }
  return null;
}

/**
 * Adaptif smoothing: radius → ×0.5 → ×0.25 → raw corner.
 */
function smoothCornersSafe(
  points: RoutePoint[],
  radius: number,
  options: PrepareRoutePolylineOptions
): RoutePoint[] {
  if (points.length < 3 || radius <= 0) return points;
  const out: RoutePoint[] = [points[0]!];
  for (let i = 1; i < points.length - 1; i += 1) {
    const prev = points[i - 1]!;
    const curr = points[i]!;
    const next = points[i + 1]!;
    if (prev.floorId !== curr.floorId || curr.floorId !== next.floorId) {
      out.push(curr);
      continue;
    }
    const angle = turnAngle(toPoint(prev), toPoint(curr), toPoint(next));
    if (Math.abs(angle) < 0.2) {
      out.push(curr);
      continue;
    }
    const candidates = [radius, radius * 0.5, radius * 0.25];
    let inserted: RoutePoint[] | null = null;
    for (const r of candidates) {
      inserted = trySmoothCorner(prev, curr, next, r, options);
      if (inserted) break;
    }
    if (inserted) out.push(...inserted);
    else out.push(curr);
  }
  out.push(points[points.length - 1]!);
  return out;
}

function pathFullyValid(points: RoutePoint[], options: PrepareRoutePolylineOptions): boolean {
  for (let i = 0; i < points.length - 1; i += 1) {
    if (!segmentOk(points[i]!, points[i + 1]!, options, 'smoothing')) return false;
  }
  return true;
}

/** A* noktalarından kesintisiz, güvenli polyline. Güvensiz smooth/simplify asla render edilmez. */
export function prepareRoutePolylineDetailed(
  points: readonly RoutePoint[],
  options: PrepareRoutePolylineOptions = {}
): PrepareRoutePolylineResult {
  const warnings: string[] = [];
  const minSegmentLength = options.minSegmentLength ?? MIN_SEG;
  const collinearEpsilon = options.collinearEpsilon ?? COLLINEAR_DOT;
  let raw = removeDuplicates([...points], minSegmentLength);
  if (!raw.length) return { points: raw, stage: 'raw', warnings };

  const start = raw[0]!;
  const end = raw[raw.length - 1]!;

  if (!pathFullyValid(raw, options)) {
    warnings.push('Raw A* polyline has unsafe segments.');
    return { points: raw, stage: 'failed', warnings };
  }

  const simplified = simplifyCollinearSafe(raw, collinearEpsilon, options);
  let stage: RoutePolylineStage = 'simplified';
  let result = simplified;
  if (!pathFullyValid(simplified, options)) {
    warnings.push('Simplification produced unsafe chord; using raw polyline.');
    result = raw;
    stage = 'raw';
  }

  const requestedRadius = options.smoothCornerRadius ?? 0.35;
  if (requestedRadius > 0) {
    const smoothed = smoothCornersSafe(result, requestedRadius, options);
    const cleaned = removeDuplicates(smoothed, minSegmentLength);
    if (pathFullyValid(cleaned, options)) {
      result = cleaned;
      stage = 'smoothed';
    } else {
      warnings.push('Smoothing unsafe; using last safe polyline.');
    }
  }

  result = removeDuplicates(result, minSegmentLength);
  if (result[0] !== start) result = [start, ...result];
  if (result[result.length - 1] !== end) result = [...result, end];
  result = removeDuplicates(result, minSegmentLength);
  if (result.length === 1 && start !== end) result = [start, end];

  if (!pathFullyValid(result, options)) {
    warnings.push('Final polyline unsafe; falling back to raw A*.');
    return { points: raw, stage: 'raw', warnings };
  }
  return { points: result, stage, warnings };
}

/** Geriye uyumlu sarmalayıcı. */
export function prepareRoutePolyline(
  points: readonly RoutePoint[],
  options: PrepareRoutePolylineOptions = {}
): RoutePoint[] {
  return prepareRoutePolylineDetailed(points, options).points;
}
