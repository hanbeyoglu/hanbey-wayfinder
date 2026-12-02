import type { Point2D } from './types';

export type PolygonWinding = 'ccw' | 'cw';

const DEFAULT_EPSILON = 1e-4;

/** Kapalı halkayı kopyalar; kaynak mutate edilmez. */
export function normalizeClosedPolygon(
  points: readonly Point2D[],
  epsilon = DEFAULT_EPSILON
): Point2D[] {
  if (points.length === 0) return [];
  const out: Point2D[] = [];
  for (const point of points) {
    const prev = out[out.length - 1];
    if (prev && Math.hypot(point[0] - prev[0], point[1] - prev[1]) <= epsilon) continue;
    out.push([point[0], point[1]]);
  }
  if (out.length >= 2) {
    const first = out[0]!;
    const last = out[out.length - 1]!;
    if (Math.hypot(first[0] - last[0], first[1] - last[1]) <= epsilon) out.pop();
  }
  // Çok kısa segmentleri kaldır (kapalı halka üzerinde)
  if (out.length >= 3) {
    const filtered: Point2D[] = [];
    for (let i = 0; i < out.length; i += 1) {
      const curr = out[i]!;
      const next = out[(i + 1) % out.length]!;
      if (Math.hypot(next[0] - curr[0], next[1] - curr[1]) <= epsilon) continue;
      filtered.push(curr);
    }
    if (filtered.length >= 3) return filtered;
  }
  return out;
}

export function getPolygonWinding(points: readonly Point2D[]): PolygonWinding {
  let sum = 0;
  for (let i = 0; i < points.length; i += 1) {
    const [x0, y0] = points[i]!;
    const [x1, y1] = points[(i + 1) % points.length]!;
    sum += x0 * y1 - x1 * y0;
  }
  return sum >= 0 ? 'ccw' : 'cw';
}

export function ensurePolygonWinding(
  points: readonly Point2D[],
  direction: PolygonWinding
): Point2D[] {
  const normalized = normalizeClosedPolygon(points);
  if (normalized.length < 3) return normalized;
  const current = getPolygonWinding(normalized);
  if (current === direction) return normalized;
  return [...normalized].reverse();
}

export interface BoundarySegment {
  start: Point2D;
  end: Point2D;
  length: number;
  /** Kapalı halka üzerinde başlangıç mesafesi (arc-length). */
  fromDistance: number;
  toDistance: number;
  index: number;
}

export function buildClosedBoundarySegments(
  points: readonly Point2D[],
  epsilon = DEFAULT_EPSILON
): BoundarySegment[] {
  const ring = normalizeClosedPolygon(points, epsilon);
  if (ring.length < 3) return [];
  const segments: BoundarySegment[] = [];
  let cursor = 0;
  for (let i = 0; i < ring.length; i += 1) {
    const start = ring[i]!;
    const end = ring[(i + 1) % ring.length]!;
    const length = Math.hypot(end[0] - start[0], end[1] - start[1]);
    if (length <= epsilon) continue;
    segments.push({
      start,
      end,
      length,
      fromDistance: cursor,
      toDistance: cursor + length,
      index: segments.length
    });
    cursor += length;
  }
  return segments;
}

export function perimeterLength(segments: readonly BoundarySegment[]): number {
  return segments.reduce((sum, segment) => sum + segment.length, 0);
}

export interface BoundaryContinuityIssue {
  code: 'gap' | 'too-short' | 'open-chain';
  message: string;
  index?: number;
}

export function validateBoundaryContinuity(
  segments: readonly BoundarySegment[],
  epsilon = DEFAULT_EPSILON
): BoundaryContinuityIssue[] {
  const issues: BoundaryContinuityIssue[] = [];
  if (segments.length === 0) {
    issues.push({ code: 'open-chain', message: 'No boundary segments.' });
    return issues;
  }
  for (let i = 0; i < segments.length; i += 1) {
    const curr = segments[i]!;
    const next = segments[(i + 1) % segments.length]!;
    if (curr.length <= epsilon) {
      issues.push({ code: 'too-short', message: `Segment ${i} shorter than epsilon.`, index: i });
    }
    const gap = Math.hypot(curr.end[0] - next.start[0], curr.end[1] - next.start[1]);
    if (gap > epsilon) {
      issues.push({
        code: 'gap',
        message: `Gap ${gap.toFixed(4)} between segment ${i} and ${(i + 1) % segments.length}.`,
        index: i
      });
    }
  }
  return issues;
}

/** Basit self-intersection (bitişik olmayan kenarlar). */
export function polygonHasSelfIntersection(
  points: readonly Point2D[],
  epsilon = DEFAULT_EPSILON
): boolean {
  const ring = normalizeClosedPolygon(points, epsilon);
  const n = ring.length;
  if (n < 4) return false;
  for (let i = 0; i < n; i += 1) {
    const a = ring[i]!;
    const b = ring[(i + 1) % n]!;
    for (let j = i + 1; j < n; j += 1) {
      if (Math.abs(i - j) <= 1 || (i === 0 && j === n - 1)) continue;
      const c = ring[j]!;
      const d = ring[(j + 1) % n]!;
      if (segmentsProperlyIntersect(a, b, c, d, epsilon)) return true;
    }
  }
  return false;
}

function orient(a: Point2D, b: Point2D, c: Point2D): number {
  return (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
}

function onSegment(a: Point2D, b: Point2D, p: Point2D, epsilon: number): boolean {
  return (
    Math.min(a[0], b[0]) - epsilon <= p[0] &&
    p[0] <= Math.max(a[0], b[0]) + epsilon &&
    Math.min(a[1], b[1]) - epsilon <= p[1] &&
    p[1] <= Math.max(a[1], b[1]) + epsilon
  );
}

function segmentsProperlyIntersect(
  a: Point2D,
  b: Point2D,
  c: Point2D,
  d: Point2D,
  epsilon: number
): boolean {
  const o1 = orient(a, b, c);
  const o2 = orient(a, b, d);
  const o3 = orient(c, d, a);
  const o4 = orient(c, d, b);
  if (o1 * o2 < 0 && o3 * o4 < 0) return true;
  if (Math.abs(o1) <= epsilon && onSegment(a, b, c, epsilon)) return true;
  if (Math.abs(o2) <= epsilon && onSegment(a, b, d, epsilon)) return true;
  if (Math.abs(o3) <= epsilon && onSegment(c, d, a, epsilon)) return true;
  if (Math.abs(o4) <= epsilon && onSegment(c, d, b, epsilon)) return true;
  return false;
}
