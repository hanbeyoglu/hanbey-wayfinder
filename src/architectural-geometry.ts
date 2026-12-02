import type { Point2D, PolygonGeometry } from './types';
import type { LabelMode } from './architectural-view-options';

export function polygonArea(ring: readonly Point2D[]): number {
  let sum = 0;
  for (let i = 0; i < ring.length; i += 1) {
    const [x0, y0] = ring[i]!;
    const [x1, y1] = ring[(i + 1) % ring.length]!;
    sum += x0 * y1 - x1 * y0;
  }
  return sum / 2;
}

export function isValidSpacePolygon(geometry: PolygonGeometry): boolean {
  if (geometry.outer.length < 3) return false;
  return Math.abs(polygonArea(geometry.outer)) >= 0.0001;
}

export function polygonCentroid(ring: readonly Point2D[]): Point2D {
  const area = polygonArea(ring);
  if (Math.abs(area) < 1e-8) {
    const sx = ring.reduce((s, [x]) => s + x, 0) / ring.length;
    const sy = ring.reduce((s, [, y]) => s + y, 0) / ring.length;
    return [sx, sy];
  }
  let cx = 0;
  let cy = 0;
  for (let i = 0; i < ring.length; i += 1) {
    const [x0, y0] = ring[i]!;
    const [x1, y1] = ring[(i + 1) % ring.length]!;
    const cross = x0 * y1 - x1 * y0;
    cx += (x0 + x1) * cross;
    cy += (y0 + y1) * cross;
  }
  return [cx / (6 * area), cy / (6 * area)];
}

/** Kenarı poligon içine doğru half-thickness kadar kaydırır; paylaşılan kenarlarda çift çizimi azaltır. */
export function insetEdgeMidpoint(a: Point2D, b: Point2D, ring: readonly Point2D[], inset: number): Point2D {
  const mid: Point2D = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const len = Math.hypot(dx, dy) || 1;
  let nx = -dy / len;
  let ny = dx / len;
  const centroid = polygonCentroid(ring);
  const toCenterX = centroid[0] - mid[0];
  const toCenterY = centroid[1] - mid[1];
  if (nx * toCenterX + ny * toCenterY < 0) {
    nx = -nx;
    ny = -ny;
  }
  return [mid[0] + nx * inset, mid[1] + ny * inset];
}

/** 1 selected … 6 secondary POI */
export type LabelPriorityKind = 'selected' | 'focused' | 'poi' | 'large' | 'other' | 'secondary-poi';

export interface LabelCandidate {
  id: string;
  x: number;
  y: number;
  /** NDC z; ekran dışı / kamera arkası elemesi için. */
  ndcZ?: number;
  priority: LabelPriorityKind;
  area: number;
  isPoi?: boolean;
}

const PRIORITY_RANK: Record<LabelPriorityKind, number> = {
  selected: 0,
  focused: 1,
  poi: 2,
  large: 3,
  other: 4,
  'secondary-poi': 5
};

export interface DeclutterOptions {
  mode: LabelMode;
  maxVisible: number;
  minZoom: number;
  capsuleWidth: number;
  capsuleHeight: number;
  cameraDistance: number;
  collisionDetection: boolean;
  showPois: boolean;
  showUnits: boolean;
  /** Uzak mesafede en az kaç etiket (adaptive). */
  farMinVisible?: number;
  farDistance?: number;
}

function inFrustum(candidate: LabelCandidate): boolean {
  if (Math.abs(candidate.x) > 1.08 || Math.abs(candidate.y) > 1.08) return false;
  if (candidate.ndcZ !== undefined && (candidate.ndcZ < -0.05 || candidate.ndcZ > 1.05)) return false;
  return true;
}

/**
 * Deterministik etiket declutter.
 * Adaptive modda varsayılan kamera mesafesinde birkaç büyük/orta mağaza etiketi görünür kalır.
 */
export function declutterLabels(candidates: readonly LabelCandidate[], options: DeclutterOptions): Set<string> {
  const {
    mode,
    maxVisible,
    minZoom,
    capsuleWidth,
    capsuleHeight,
    cameraDistance,
    collisionDetection,
    showPois,
    showUnits,
    farMinVisible = 5,
    farDistance = 55
  } = options;

  if (mode === 'hidden') return new Set();

  const filtered = candidates.filter((candidate) => {
    if (!inFrustum(candidate)) return false;
    if (candidate.priority === 'selected' || candidate.priority === 'focused') return true;
    if (candidate.isPoi || candidate.priority === 'poi' || candidate.priority === 'secondary-poi') return showPois;
    return showUnits;
  });

  if (mode === 'selected-only') {
    return new Set(filtered.filter((c) => c.priority === 'selected' || c.priority === 'focused').map((c) => c.id));
  }

  const sorted = [...filtered].sort((a, b) => {
    const rank = PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority];
    if (rank !== 0) return rank;
    return b.area - a.area || a.id.localeCompare(b.id);
  });

  if (mode === 'all') {
    if (!collisionDetection) return new Set(sorted.map((c) => c.id));
    return pickWithoutOverlap(sorted, Number.POSITIVE_INFINITY, capsuleWidth, capsuleHeight, true);
  }

  // adaptive: yakınlaşınca art, uzaklaşınca azalma — ama farMinVisible tabanı koru
  const near = Math.min(minZoom, farDistance - 1);
  const t = Math.min(1, Math.max(0, (farDistance - cameraDistance) / Math.max(farDistance - near, 1e-6)));
  const budget = Math.max(farMinVisible, Math.round(farMinVisible + t * (maxVisible - farMinVisible)));
  return pickWithoutOverlap(sorted, budget, capsuleWidth, capsuleHeight, collisionDetection);
}

function pickWithoutOverlap(
  sorted: LabelCandidate[],
  budget: number,
  capsuleWidth: number,
  capsuleHeight: number,
  collisionDetection: boolean
): Set<string> {
  const visible = new Set<string>();
  const boxes: Array<{ left: number; right: number; top: number; bottom: number }> = [];
  for (const candidate of sorted) {
    const alwaysKeep = candidate.priority === 'selected' || candidate.priority === 'focused';
    if (!alwaysKeep && visible.size >= budget) continue;
    const box = {
      left: candidate.x - capsuleWidth / 2,
      right: candidate.x + capsuleWidth / 2,
      top: candidate.y - capsuleHeight / 2,
      bottom: candidate.y + capsuleHeight / 2
    };
    if (collisionDetection && !alwaysKeep) {
      const overlaps = boxes.some((other) => box.left < other.right && box.right > other.left && box.top < other.bottom && box.bottom > other.top);
      if (overlaps) continue;
    }
    visible.add(candidate.id);
    boxes.push(box);
  }
  for (const candidate of sorted) {
    if (candidate.priority === 'selected') visible.add(candidate.id);
  }
  return visible;
}

export function spaceArea(geometry: PolygonGeometry): number {
  return Math.abs(polygonArea(geometry.outer));
}

export function classifyLabelKind(type: string | undefined, area: number): LabelPriorityKind {
  if (type === 'entrance' || type === 'information') return 'poi';
  if (type === 'restroom' || type === 'elevator' || type === 'stairs' || type === 'escalator' || type === 'exit') return 'secondary-poi';
  if (area >= 40) return 'large';
  if (area >= 22) return 'large';
  return 'other';
}
