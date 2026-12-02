import type { Point2D, PolygonGeometry } from './types';

/** Ray-casting point-in-polygon (boundary counts as outside for strict interior). */
export function pointInPolygon(point: Point2D, polygon: readonly Point2D[]): boolean {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [xi, yi] = polygon[i]!;
    const [xj, yj] = polygon[j]!;
    const intersect =
      yi > point[1] !== yj > point[1] &&
      point[0] < ((xj - xi) * (point[1] - yi)) / (yj - yi + Number.EPSILON) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

export function pointInPolygonWithHoles(point: Point2D, geometry: PolygonGeometry): boolean {
  if (!pointInPolygon(point, geometry.outer)) return false;
  for (const hole of geometry.holes) {
    if (pointInPolygon(point, hole)) return false;
  }
  return true;
}

export function distancePointToSegment(point: Point2D, a: Point2D, b: Point2D): number {
  const abx = b[0] - a[0];
  const aby = b[1] - a[1];
  const length2 = abx * abx + aby * aby;
  if (length2 <= Number.EPSILON) return Math.hypot(point[0] - a[0], point[1] - a[1]);
  const t = Math.max(0, Math.min(1, ((point[0] - a[0]) * abx + (point[1] - a[1]) * aby) / length2));
  return Math.hypot(point[0] - (a[0] + abx * t), point[1] - (a[1] + aby * t));
}

export function distancePointToRing(point: Point2D, ring: readonly Point2D[]): number {
  if (ring.length < 2) return Number.POSITIVE_INFINITY;
  let min = Number.POSITIVE_INFINITY;
  for (let i = 0; i < ring.length; i += 1) {
    const a = ring[i]!;
    const b = ring[(i + 1) % ring.length]!;
    min = Math.min(min, distancePointToSegment(point, a, b));
  }
  return min;
}

export function sampleSegment(from: Point2D, to: Point2D, spacing: number): Point2D[] {
  const length = Math.hypot(to[0] - from[0], to[1] - from[1]);
  if (length <= Number.EPSILON) return [[from[0], from[1]]];
  const steps = Math.max(1, Math.ceil(length / Math.max(spacing, 0.05)));
  const points: Point2D[] = [];
  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps;
    points.push([from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t]);
  }
  return points;
}

export function expandRing(ring: readonly Point2D[], amount: number): Point2D[] {
  if (ring.length < 3 || amount === 0) return ring.map((point) => [point[0], point[1]] as Point2D);
  const area = ringArea(ring);
  const sign = area >= 0 ? 1 : -1;
  const out: Point2D[] = [];
  for (let i = 0; i < ring.length; i += 1) {
    const prev = ring[(i - 1 + ring.length) % ring.length]!;
    const curr = ring[i]!;
    const next = ring[(i + 1) % ring.length]!;
    const ax = curr[0] - prev[0];
    const ay = curr[1] - prev[1];
    const bx = next[0] - curr[0];
    const by = next[1] - curr[1];
    const al = Math.hypot(ax, ay) || 1;
    const bl = Math.hypot(bx, by) || 1;
    const nx = sign * (ay / al + by / bl);
    const ny = sign * (-(ax / al) - bx / bl);
    const nl = Math.hypot(nx, ny) || 1;
    out.push([curr[0] + (nx / nl) * amount, curr[1] + (ny / nl) * amount]);
  }
  return out;
}

function ringArea(ring: readonly Point2D[]): number {
  let sum = 0;
  for (let i = 0; i < ring.length; i += 1) {
    const a = ring[i]!;
    const b = ring[(i + 1) % ring.length]!;
    sum += a[0] * b[1] - b[0] * a[1];
  }
  return sum / 2;
}

export function segmentIntersectsRing(a: Point2D, b: Point2D, ring: readonly Point2D[]): boolean {
  for (let i = 0; i < ring.length; i += 1) {
    const c = ring[i]!;
    const d = ring[(i + 1) % ring.length]!;
    if (segmentsIntersect(a, b, c, d)) return true;
  }
  return false;
}

function segmentsIntersect(a: Point2D, b: Point2D, c: Point2D, d: Point2D): boolean {
  const o1 = orient(a, b, c);
  const o2 = orient(a, b, d);
  const o3 = orient(c, d, a);
  const o4 = orient(c, d, b);
  if (o1 !== o2 && o3 !== o4) return true;
  return false;
}

function orient(a: Point2D, b: Point2D, c: Point2D): number {
  const value = (b[1] - a[1]) * (c[0] - b[0]) - (b[0] - a[0]) * (c[1] - b[1]);
  if (Math.abs(value) < 1e-9) return 0;
  return value > 0 ? 1 : 2;
}
