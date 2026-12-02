import type { MapWall, Point2D } from './types';
import {
  buildClosedBoundarySegments,
  ensurePolygonWinding,
  normalizeClosedPolygon,
  perimeterLength,
  polygonHasSelfIntersection,
  type BoundarySegment
} from './polygon-normalize';

export type BoundaryOpeningRole = 'bridge' | 'escalator' | 'access';

export interface BoundaryOpening {
  id: string;
  voidId: string;
  /** Kapalı kontur üzerinde arc-length aralığı [from, to). Normalize ring üzerinde çözülmüş olmalı. */
  fromDistance: number;
  toDistance: number;
  role: BoundaryOpeningRole;
}

export interface BoundaryInterval {
  start: number;
  end: number;
  perimeter: number;
}

export interface ResolvedBoundarySegment {
  start: Point2D;
  end: Point2D;
  fromDistance: number;
  toDistance: number;
  length: number;
  sourceSegmentIndex: number;
}

export interface RemovedOpeningSpan {
  openingId: string;
  role: BoundaryOpeningRole;
  fromDistance: number;
  toDistance: number;
  length: number;
}

export interface VoidRailingOptions {
  voidId: string;
  floorId: string;
  ring: readonly Point2D[];
  openings?: readonly BoundaryOpening[];
  height?: number;
  thickness?: number;
  epsilon?: number;
  wallIdPrefix?: string;
  /** Coverage bu oranın altına düşerse warning (varsayılan 0.85). */
  minCoverageRatio?: number;
  /**
   * Tek bir opening çevrenin bu oranından fazlaysa heuristic/güvenilmez sayılır;
   * opening uygulanmaz, tam korkuluk korunur + warning.
   */
  maxSingleOpeningRatio?: number;
}

export interface VoidRailingBuildResult {
  walls: MapWall[];
  warnings: string[];
  segments: BoundarySegment[];
  coveredLength: number;
  openLength: number;
  coverageRatio: number;
  polylines: Point2D[][];
  keptSegments: ResolvedBoundarySegment[];
  removedSpans: RemovedOpeningSpan[];
  normalizedRing: Point2D[];
  perimeter: number;
}

const DEFAULT_EPSILON = 1e-4;

export function pointAtBoundaryDistance(
  segments: readonly BoundarySegment[],
  distance: number
): Point2D {
  if (segments.length === 0) return [0, 0];
  const total = perimeterLength(segments);
  let d = ((distance % total) + total) % total;
  for (const segment of segments) {
    if (d <= segment.length + 1e-12) {
      const t = segment.length < 1e-9 ? 0 : Math.min(1, d / segment.length);
      return [
        segment.start[0] + (segment.end[0] - segment.start[0]) * t,
        segment.start[1] + (segment.end[1] - segment.start[1]) * t
      ];
    }
    d -= segment.length;
  }
  const last = segments[segments.length - 1]!;
  return [...last.end] as Point2D;
}

/** Noktayı normalize edilmiş sınır üzerinde en yakın arc-length mesafesine projekte et. */
export function projectPointOntoBoundary(
  segments: readonly BoundarySegment[],
  point: Point2D
): { distance: number; point: Point2D; segmentIndex: number; planarDistance: number } {
  let bestDistance = 0;
  let bestPoint: Point2D = point;
  let bestSeg = 0;
  let bestPlanar = Number.POSITIVE_INFINITY;
  for (const segment of segments) {
    const ax = segment.start[0];
    const ay = segment.start[1];
    const bx = segment.end[0] - ax;
    const by = segment.end[1] - ay;
    const len2 = bx * bx + by * by || 1;
    const t = Math.max(0, Math.min(1, ((point[0] - ax) * bx + (point[1] - ay) * by) / len2));
    const qx = ax + bx * t;
    const qy = ay + by * t;
    const d = Math.hypot(point[0] - qx, point[1] - qy);
    if (d < bestPlanar) {
      bestPlanar = d;
      bestDistance = segment.fromDistance + segment.length * t;
      bestPoint = [qx, qy];
      bestSeg = segment.index;
    }
  }
  return { distance: bestDistance, point: bestPoint, segmentIndex: bestSeg, planarDistance: bestPlanar };
}

/**
 * Wrap-aware aralığı [0, perimeter) üzerinde doğrusal parçalara ayırır.
 * start==end → boş. start>end → wrap.
 */
export function splitBoundaryInterval(interval: BoundaryInterval): Array<{ start: number; end: number }> {
  const { perimeter } = interval;
  if (perimeter <= 0) return [];
  let start = ((interval.start % perimeter) + perimeter) % perimeter;
  let end = ((interval.end % perimeter) + perimeter) % perimeter;
  if (Math.abs(end - start) < 1e-10) return [];
  if (end > start) return [{ start, end }];
  return [
    { start, end: perimeter },
    { start: 0, end }
  ];
}

export function mergeBoundaryIntervals(
  intervals: readonly BoundaryInterval[],
  perimeter: number,
  epsilon = DEFAULT_EPSILON
): Array<{ start: number; end: number }> {
  const parts = intervals.flatMap((interval) =>
    splitBoundaryInterval({ ...interval, perimeter }).map((p) => ({
      start: Math.max(0, Math.min(perimeter, p.start)),
      end: Math.max(0, Math.min(perimeter, p.end))
    }))
  ).filter((p) => p.end - p.start > epsilon);

  if (parts.length === 0) return [];
  const sorted = [...parts].sort((a, b) => a.start - b.start || a.end - b.end);
  const merged: Array<{ start: number; end: number }> = [];
  for (const part of sorted) {
    const last = merged[merged.length - 1];
    if (last && part.start <= last.end + epsilon) {
      last.end = Math.max(last.end, part.end);
    } else {
      merged.push({ ...part });
    }
  }
  // Wrap birleşimi: ilk 0'dan ve son perimeter'a değiyorsa birleştirilemez lineer formda;
  // subtract bunları ayrı tutar — length hesabı için yeterli.
  return merged;
}

/**
 * Boundary segmentlerinden opening aralıklarını çıkarır.
 * Kısmi çakışmada segmenti böler; tamamını silmez.
 */
export function subtractBoundaryIntervals(
  boundarySegments: readonly BoundarySegment[],
  openingIntervals: readonly BoundaryInterval[],
  epsilon = DEFAULT_EPSILON
): ResolvedBoundarySegment[] {
  if (boundarySegments.length === 0) return [];
  const perimeter = perimeterLength(boundarySegments);
  if (perimeter <= 0) return [];

  const openings = mergeBoundaryIntervals(
    openingIntervals.map((o) => ({ ...o, perimeter })),
    perimeter,
    epsilon
  );

  const kept: ResolvedBoundarySegment[] = [];

  for (const segment of boundarySegments) {
    if (segment.length <= epsilon) continue;
    // Bu segment üzerinde kalan alt aralıklar (segment-lokal [0, length])
    let remainders: Array<{ start: number; end: number }> = [{ start: 0, end: segment.length }];

    for (const opening of openings) {
      const next: Array<{ start: number; end: number }> = [];
      for (const rem of remainders) {
        const remFrom = segment.fromDistance + rem.start;
        const remTo = segment.fromDistance + rem.end;
        // Opening ile [remFrom, remTo) kesişimi
        const cutStart = Math.max(remFrom, opening.start);
        const cutEnd = Math.min(remTo, opening.end);
        if (cutEnd - cutStart <= epsilon) {
          next.push(rem);
          continue;
        }
        const localCutStart = cutStart - segment.fromDistance;
        const localCutEnd = cutEnd - segment.fromDistance;
        if (localCutStart - rem.start > epsilon) {
          next.push({ start: rem.start, end: localCutStart });
        }
        if (rem.end - localCutEnd > epsilon) {
          next.push({ start: localCutEnd, end: rem.end });
        }
      }
      remainders = next;
    }

    for (const rem of remainders) {
      const length = rem.end - rem.start;
      if (length <= epsilon) continue;
      const t0 = rem.start / segment.length;
      const t1 = rem.end / segment.length;
      const start: Point2D = [
        segment.start[0] + (segment.end[0] - segment.start[0]) * t0,
        segment.start[1] + (segment.end[1] - segment.start[1]) * t0
      ];
      const end: Point2D = [
        segment.start[0] + (segment.end[0] - segment.start[0]) * t1,
        segment.start[1] + (segment.end[1] - segment.start[1]) * t1
      ];
      kept.push({
        start,
        end,
        fromDistance: segment.fromDistance + rem.start,
        toDistance: segment.fromDistance + rem.end,
        length,
        sourceSegmentIndex: segment.index
      });
    }
  }

  return kept;
}

function chainResolvedToPolylines(
  kept: readonly ResolvedBoundarySegment[],
  perimeter: number,
  epsilon: number
): Point2D[][] {
  if (kept.length === 0) return [];
  const ordered = [...kept].sort((a, b) => a.fromDistance - b.fromDistance);
  const polylines: Point2D[][] = [];
  let current: Point2D[] = [];
  let lastTo = -1;

  const flush = (): void => {
    if (current.length >= 2) polylines.push(current);
    current = [];
    lastTo = -1;
  };

  for (const seg of ordered) {
    if (current.length === 0) {
      current = [[...seg.start] as Point2D, [...seg.end] as Point2D];
      lastTo = seg.toDistance;
      continue;
    }
    if (Math.abs(seg.fromDistance - lastTo) <= epsilon * 4) {
      current.push([...seg.end] as Point2D);
      lastTo = seg.toDistance;
    } else {
      flush();
      current = [[...seg.start] as Point2D, [...seg.end] as Point2D];
      lastTo = seg.toDistance;
    }
  }
  flush();

  // Wrap: ilk zincir 0'da, son zincir perimeter'da bitiyorsa birleştir
  if (polylines.length >= 2) {
    const first = polylines[0]!;
    const last = polylines[polylines.length - 1]!;
    const firstSeg = ordered[0]!;
    const lastSeg = ordered[ordered.length - 1]!;
    if (firstSeg.fromDistance <= epsilon && lastSeg.toDistance >= perimeter - epsilon) {
      polylines[0] = [...last, ...first.slice(1)];
      polylines.pop();
    }
  }

  return polylines.filter((poly) => {
    let len = 0;
    for (let i = 0; i < poly.length - 1; i += 1) {
      len += Math.hypot(poly[i + 1]![0] - poly[i]![0], poly[i + 1]![1] - poly[i]![1]);
    }
    return len > epsilon;
  });
}

/**
 * İki noktayı normalize edilmiş ring üzerinde projekte ederek opening üretir.
 * En kısa arc seçilir; aşırı uzun sonuçlar çağıran tarafta reddedilmeli.
 */
export function openingAlongRing(
  ring: readonly Point2D[],
  a: Point2D,
  b: Point2D,
  meta: Omit<BoundaryOpening, 'fromDistance' | 'toDistance'>,
  epsilon = DEFAULT_EPSILON
): BoundaryOpening {
  const normalized = ensurePolygonWinding(normalizeClosedPolygon(ring, epsilon), 'ccw');
  const segments = buildClosedBoundarySegments(normalized, epsilon);
  const total = perimeterLength(segments);
  const da = projectPointOntoBoundary(segments, a).distance;
  const db = projectPointOntoBoundary(segments, b).distance;
  let from = da;
  let to = db;
  const forward = (to - from + total) % total;
  const backward = (from - to + total) % total;
  if (backward < forward) {
    from = db;
    to = da;
  }
  return { ...meta, fromDistance: from, toDistance: to };
}

/**
 * Opening uçlarını verilen (zaten normalize) ring üzerinde yeniden projekte eder.
 */
export function reprojectOpeningOnNormalizedRing(
  opening: BoundaryOpening,
  normalizedRing: readonly Point2D[],
  endpointA: Point2D,
  endpointB: Point2D,
  epsilon = DEFAULT_EPSILON
): BoundaryOpening {
  return openingAlongRing(normalizedRing, endpointA, endpointB, {
    id: opening.id,
    voidId: opening.voidId,
    role: opening.role
  }, epsilon);
}

/** Kenar ortasında lokal açıklık — köprü genişliği kadar, tam kenar değil. */
export function localizedOpeningOnEdge(
  ring: readonly Point2D[],
  edgeStart: Point2D,
  edgeEnd: Point2D,
  openingWidth: number,
  meta: Omit<BoundaryOpening, 'fromDistance' | 'toDistance'>,
  epsilon = DEFAULT_EPSILON
): BoundaryOpening {
  const normalized = ensurePolygonWinding(normalizeClosedPolygon(ring, epsilon), 'ccw');
  const segments = buildClosedBoundarySegments(normalized, epsilon);
  const total = perimeterLength(segments);
  const d0 = projectPointOntoBoundary(segments, edgeStart).distance;
  const d1 = projectPointOntoBoundary(segments, edgeEnd).distance;
  let from = d0;
  let to = d1;
  const forward = (to - from + total) % total;
  const backward = (from - to + total) % total;
  if (backward < forward) {
    from = d1;
    to = d0;
  }
  const edgeLen = (to - from + total) % total;
  const width = Math.min(openingWidth, edgeLen);
  const mid = (from + edgeLen / 2) % total;
  const half = width / 2;
  const start = (mid - half + total) % total;
  const end = (mid + half) % total;
  return { ...meta, fromDistance: start, toDistance: end };
}

export function buildVoidRailingWalls(options: VoidRailingOptions): VoidRailingBuildResult {
  const epsilon = options.epsilon ?? DEFAULT_EPSILON;
  const warnings: string[] = [];
  const minCoverage = options.minCoverageRatio ?? 0.85;
  const maxSingleRatio = options.maxSingleOpeningRatio ?? 0.28;

  const empty = (extraWarnings: string[] = []): VoidRailingBuildResult => ({
    walls: [],
    warnings: [...warnings, ...extraWarnings],
    segments: [],
    coveredLength: 0,
    openLength: 0,
    coverageRatio: 0,
    polylines: [],
    keptSegments: [],
    removedSpans: [],
    normalizedRing: [],
    perimeter: 0
  });

  const ring = ensurePolygonWinding(normalizeClosedPolygon(options.ring, epsilon), 'ccw');
  if (ring.length < 3) return empty(['Void ring degenerate after normalization.']);
  if (polygonHasSelfIntersection(ring, epsilon)) {
    return empty([`Void "${options.voidId}" self-intersects; railing skipped.`]);
  }

  const segments = buildClosedBoundarySegments(ring, epsilon);
  const perimeter = perimeterLength(segments);
  if (perimeter <= 0) return empty(['Void perimeter is zero.']);

  const voidOpenings = (options.openings ?? []).filter((o) => o.voidId === options.voidId);
  const accepted: BoundaryOpening[] = [];
  const removedSpans: RemovedOpeningSpan[] = [];

  for (const opening of voidOpenings) {
    const parts = splitBoundaryInterval({
      start: opening.fromDistance,
      end: opening.toDistance,
      perimeter
    });
    const length = parts.reduce((sum, p) => sum + (p.end - p.start), 0);
    if (length <= epsilon) {
      warnings.push(`Opening "${opening.id}" has zero length after normalize; ignored.`);
      continue;
    }
    if (length / perimeter > maxSingleRatio) {
      warnings.push(
        `Opening "${opening.id}" spans ${(length / perimeter * 100).toFixed(1)}% of void "${options.voidId}" (>${(maxSingleRatio * 100).toFixed(0)}%); treated as unreliable — full railing kept for this opening.`
      );
      continue;
    }
    accepted.push(opening);
    for (const part of parts) {
      removedSpans.push({
        openingId: opening.id,
        role: opening.role,
        fromDistance: part.start,
        toDistance: part.end,
        length: part.end - part.start
      });
    }
  }

  const openingIntervals: BoundaryInterval[] = accepted.map((o) => ({
    start: o.fromDistance,
    end: o.toDistance,
    perimeter
  }));

  const keptSegments = subtractBoundaryIntervals(segments, openingIntervals, epsilon);
  const openLength = removedSpans.reduce((sum, s) => sum + s.length, 0);
  const coveredLength = keptSegments.reduce((sum, s) => sum + s.length, 0);
  const coverageRatio = perimeter > 0 ? coveredLength / perimeter : 0;

  if (coverageRatio + 1e-6 < minCoverage) {
    warnings.push(
      `Void "${options.voidId}" railing coverage ${(coverageRatio * 100).toFixed(1)}% is below minimum ${(minCoverage * 100).toFixed(0)}%.`
    );
  }

  let polylines = chainResolvedToPolylines(keptSegments, perimeter, epsilon);

  // Açıklık yoksa kapalı halka
  if (accepted.length === 0 && keptSegments.length > 0) {
    const closed = sampleClosedPolyline(segments, epsilon);
    if (closed.length >= 2) polylines = [closed];
  }

  const prefix = options.wallIdPrefix ?? `void-rail-${options.voidId}`;
  const height = options.height ?? 0.42;
  const thickness = options.thickness ?? 0.05;
  const walls: MapWall[] = polylines
    .filter((points) => {
      if (points.length < 2) return false;
      let len = 0;
      for (let i = 0; i < points.length - 1; i += 1) {
        len += Math.hypot(points[i + 1]![0] - points[i]![0], points[i + 1]![1] - points[i]![1]);
      }
      return len > epsilon;
    })
    .map((points, index) => ({
      id: `${prefix}-${index + 1}`,
      floorId: options.floorId,
      type: 'railing' as const,
      height,
      thickness,
      points
    }));

  return {
    walls,
    warnings,
    segments,
    coveredLength,
    openLength,
    coverageRatio,
    polylines,
    keptSegments,
    removedSpans,
    normalizedRing: ring,
    perimeter
  };
}

function sampleClosedPolyline(segments: readonly BoundarySegment[], epsilon: number): Point2D[] {
  if (segments.length === 0) return [];
  const points: Point2D[] = segments.map((s) => [...s.start] as Point2D);
  const first = points[0]!;
  const lastSeg = segments[segments.length - 1]!;
  const last = lastSeg.end;
  if (Math.hypot(first[0] - last[0], first[1] - last[1]) > epsilon) {
    points.push([...last] as Point2D);
  }
  points.push([...first] as Point2D);
  return points;
}

/** Teşhis tablosu — sessiz kayıp yok. */
export interface VoidRailingDiagnosis {
  voidId: string;
  perimeter: number;
  boundarySegmentCount: number;
  railingSegmentCount: number;
  removedSegmentCount: number;
  removed: RemovedOpeningSpan[];
  coverageRatio: number;
  expectedOpenLength: number;
  warnings: string[];
}

export function diagnoseVoidRailing(options: VoidRailingOptions): VoidRailingDiagnosis {
  const result = buildVoidRailingWalls(options);
  return {
    voidId: options.voidId,
    perimeter: result.perimeter,
    boundarySegmentCount: result.segments.length,
    railingSegmentCount: result.keptSegments.length,
    removedSegmentCount: result.removedSpans.length,
    removed: result.removedSpans,
    coverageRatio: result.coverageRatio,
    expectedOpenLength: result.openLength,
    warnings: result.warnings
  };
}
