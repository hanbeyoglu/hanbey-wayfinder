import type { Point2D, SpaceEntrance } from './types';
import { polygonCentroid } from './architectural-geometry';

export interface WallSegment {
  a: Point2D;
  b: Point2D;
  /** Orijinal kenar indeksi. */
  edgeIndex: number;
  /** Bu parça giriş açıklığı mı (duvar üretilmez). */
  isOpening: boolean;
}

export interface StorefrontOpeningResult {
  segments: WallSegment[];
  openings: Array<{ edgeIndex: number; width: number; center: Point2D }>;
  warnings: string[];
}

const DEFAULT_OPENING_WIDTH = 1.8;
const MIN_EDGE_FOR_OPENING = 1.2;
const MIN_REMNANT = 0.25;

/**
 * Poligon kenarlarını entrance noktalarına göre böler.
 * Giriş bölümünde unit wall üretilmez — storefront açıklığı.
 */
export function buildStorefrontWallSegments(
  ring: readonly Point2D[],
  entrances: readonly SpaceEntrance[] | undefined,
  options: { openingWidth?: number } = {}
): StorefrontOpeningResult {
  const openingWidth = options.openingWidth ?? DEFAULT_OPENING_WIDTH;
  const warnings: string[] = [];
  const openings: StorefrontOpeningResult['openings'] = [];
  const segments: WallSegment[] = [];

  if (ring.length < 3) {
    return { segments, openings, warnings: ['invalid-ring'] };
  }

  const edgeCount = ring.length;
  const openingEdges = new Map<number, { t: number; width: number; center: Point2D }>();

  for (const entrance of entrances ?? []) {
    const nearest = nearestEdge(ring, entrance.point);
    if (!nearest) {
      warnings.push(`entrance-unmatched:${entrance.id}`);
      continue;
    }
    const edgeLen = nearest.length;
    if (edgeLen < MIN_EDGE_FOR_OPENING) {
      warnings.push(`entrance-edge-too-short:${entrance.id}`);
      continue;
    }
    const width = Math.min(openingWidth, edgeLen - MIN_REMNANT * 2);
    if (width < 0.8) {
      warnings.push(`entrance-opening-too-narrow:${entrance.id}`);
      continue;
    }
    // Aynı kenarda birden fazla giriş: geniş olanı tut
    const existing = openingEdges.get(nearest.index);
    if (!existing || width > existing.width) {
      openingEdges.set(nearest.index, { t: nearest.t, width, center: nearest.closest });
    }
  }

  for (let i = 0; i < edgeCount; i += 1) {
    const a = ring[i]!;
    const b = ring[(i + 1) % edgeCount]!;
    const opening = openingEdges.get(i);
    if (!opening) {
      segments.push({ a, b, edgeIndex: i, isOpening: false });
      continue;
    }

    const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const half = opening.width / (2 * len);
    let t0 = opening.t - half;
    let t1 = opening.t + half;
    if (t0 < 0.02) {
      t1 = Math.min(0.98, t1 - t0 + 0.02);
      t0 = 0.02;
    }
    if (t1 > 0.98) {
      t0 = Math.max(0.02, t0 - (t1 - 0.98));
      t1 = 0.98;
    }

    const p0 = lerp(a, b, t0);
    const p1 = lerp(a, b, t1);

    if (t0 > 0.04) segments.push({ a, b: p0, edgeIndex: i, isOpening: false });
    segments.push({ a: p0, b: p1, edgeIndex: i, isOpening: true });
    if (t1 < 0.96) segments.push({ a: p1, b, edgeIndex: i, isOpening: false });

    openings.push({
      edgeIndex: i,
      width: opening.width,
      center: [(p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2]
    });
  }

  return { segments, openings, warnings };
}

/**
 * Giriş noktasının koridor tarafında olup olmadığını kabaca denetler.
 * Poligon centroid’inden uzaklaşan yön “dışarı” kabul edilir.
 */
export function entranceFacesOutward(
  ring: readonly Point2D[],
  entrance: Point2D,
  tolerance = 0.15
): boolean {
  const nearest = nearestEdge(ring, entrance);
  if (!nearest) return false;
  const centroid = polygonCentroid(ring);
  const mid = nearest.closest;
  const outwardX = mid[0] - centroid[0];
  const outwardY = mid[1] - centroid[1];
  const toEntranceX = entrance[0] - mid[0];
  const toEntranceY = entrance[1] - mid[1];
  const dot = outwardX * toEntranceX + outwardY * toEntranceY;
  // Giriş kenarın dışında veya kenara çok yakın dışarıda olmalı
  return dot >= -tolerance || nearest.distance <= tolerance;
}

function nearestEdge(
  ring: readonly Point2D[],
  point: Point2D
): { index: number; t: number; length: number; closest: Point2D; distance: number } | null {
  let best: { index: number; t: number; length: number; closest: Point2D; distance: number } | null =
    null;
  for (let i = 0; i < ring.length; i += 1) {
    const a = ring[i]!;
    const b = ring[(i + 1) % ring.length]!;
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const length = Math.hypot(dx, dy) || 1;
    let t = ((point[0] - a[0]) * dx + (point[1] - a[1]) * dy) / (length * length);
    t = Math.min(1, Math.max(0, t));
    const closest: Point2D = [a[0] + dx * t, a[1] + dy * t];
    const distance = Math.hypot(point[0] - closest[0], point[1] - closest[1]);
    if (!best || distance < best.distance) {
      best = { index: i, t, length, closest, distance };
    }
  }
  return best;
}

function lerp(a: Point2D, b: Point2D, t: number): Point2D {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
}
