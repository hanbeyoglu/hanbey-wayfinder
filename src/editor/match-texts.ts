import type { Point2D } from '../types';
import { classifyText } from './classify-text';
import type { BoundingBox2D, DetectionCandidate, DetectedText, SemanticSuggestion, SemanticWarning, TextDictionary } from './types';

export interface MatchableArea {
  id: string;
  polygon: readonly Point2D[];
  kind: 'candidate' | 'space';
}

export interface MatchTextsResult {
  suggestions: SemanticSuggestion[];
  warnings: SemanticWarning[];
}

const DEFAULT_NEAR_DISTANCE = 8;

export function pointInPolygon(point: Point2D, polygon: readonly Point2D[]): boolean {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [xi, yi] = polygon[i]!;
    const [xj, yj] = polygon[j]!;
    const intersect = yi > point[1] !== yj > point[1] && point[0] < ((xj - xi) * (point[1] - yi)) / (yj - yi + Number.EPSILON) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

export function polygonBoundingBox(polygon: readonly Point2D[]): BoundingBox2D {
  const xs = polygon.map(([x]) => x);
  const ys = polygon.map(([, y]) => y);
  const minX = Math.min(...xs);
  const minY = Math.min(...ys);
  return { x: minX, y: minY, width: Math.max(...xs) - minX, height: Math.max(...ys) - minY };
}

export function boxIntersectionRatio(a: BoundingBox2D, b: BoundingBox2D): number {
  const area = a.width * a.height;
  if (area <= 0) return 0;
  const x = Math.max(a.x, b.x);
  const y = Math.max(a.y, b.y);
  const right = Math.min(a.x + a.width, b.x + b.width);
  const bottom = Math.min(a.y + a.height, b.y + b.height);
  const intersection = Math.max(0, right - x) * Math.max(0, bottom - y);
  return intersection / area;
}

export function distancePointToPolygon(point: Point2D, polygon: readonly Point2D[]): number {
  if (pointInPolygon(point, polygon)) return 0;
  let min = Infinity;
  for (let i = 0; i < polygon.length; i += 1) {
    const a = polygon[i]!;
    const b = polygon[(i + 1) % polygon.length]!;
    min = Math.min(min, distancePointToSegment(point, a, b));
  }
  return min;
}

function distancePointToSegment(point: Point2D, a: Point2D, b: Point2D): number {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  if (dx === 0 && dy === 0) return Math.hypot(point[0] - a[0], point[1] - a[1]);
  const t = Math.max(0, Math.min(1, ((point[0] - a[0]) * dx + (point[1] - a[1]) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(point[0] - (a[0] + t * dx), point[1] - (a[1] + t * dy));
}

interface AreaScore {
  area: MatchableArea;
  score: number;
  contained: boolean;
  intersection: number;
  distance: number;
  reasons: string[];
}

function scoreArea(text: DetectedText, area: MatchableArea): AreaScore {
  const contained = pointInPolygon(text.centerPoint, area.polygon);
  const box = polygonBoundingBox(area.polygon);
  const intersection = boxIntersectionRatio(text.boundingBox, box);
  const distance = distancePointToPolygon(text.centerPoint, area.polygon);
  const reasons: string[] = [];
  let score = 0;
  if (contained) {
    score += 0.7;
    reasons.push('Metin merkezi poligon içinde.');
  }
  if (intersection > 0) {
    score += Math.min(0.25, intersection * 0.25);
    reasons.push(`Kutu kesişimi ${(intersection * 100).toFixed(0)}%.`);
  }
  if (!contained && distance <= DEFAULT_NEAR_DISTANCE) {
    score += Math.max(0, 0.35 * (1 - distance / DEFAULT_NEAR_DISTANCE));
    reasons.push(`Yakın alan mesafesi ${distance.toFixed(1)}.`);
  }
  return { area, score, contained, intersection, distance, reasons };
}

export function matchTextsToAreas(
  texts: readonly DetectedText[],
  candidates: readonly DetectionCandidate[],
  spaces: ReadonlyArray<{ id: string; polygon: readonly Point2D[] }>,
  dictionary: TextDictionary,
  options: { nearDistance?: number } = {}
): MatchTextsResult {
  const nearDistance = options.nearDistance ?? DEFAULT_NEAR_DISTANCE;
  const areas: MatchableArea[] = [
    ...candidates.map((candidate) => ({ id: candidate.id, polygon: candidate.polygon, kind: 'candidate' as const })),
    ...spaces.map((space) => ({ id: space.id, polygon: space.polygon, kind: 'space' as const }))
  ];

  const suggestions: SemanticSuggestion[] = [];
  const areaLabels = new Map<string, string[]>();

  for (const text of texts) {
    const classification = classifyText(text.text, dictionary);
    const scored = areas
      .map((area) => {
        const result = scoreArea(text, area);
        if (!result.contained && result.distance > nearDistance && result.intersection <= 0) {
          return { ...result, score: 0 };
        }
        return result;
      })
      .filter((item) => item.score > 0)
      .sort((a, b) => b.score - a.score);

    const reasons = [...classification.reasons];
    let status: SemanticSuggestion['status'] = 'pending';
    let candidateId: string | undefined;
    let spaceId: string | undefined;
    let confidence = classification.confidence * text.confidence;

    const isPoiOrConnector = classification.kind === 'poi' || classification.kind === 'connector';

    if (isPoiOrConnector) {
      reasons.push('POI/bağlantı metni; mağaza poligonuna zorlanmadı.');
      status = 'pending';
      confidence *= 0.9;
    } else if (scored.length === 0) {
      reasons.push('Eşleşen alan bulunamadı.');
      status = 'pending';
      confidence *= 0.4;
    } else {
      const top = scored[0]!;
      const ties = scored.filter((item) => Math.abs(item.score - top.score) < 0.08 && item.score >= top.score * 0.9);
      if (ties.length > 1) {
        status = 'ambiguous';
        reasons.push('Birden fazla alana uyuyor; belirsiz.');
        confidence *= 0.5;
      } else {
        if (top.area.kind === 'candidate') candidateId = top.area.id;
        else spaceId = top.area.id;
        reasons.push(...top.reasons);
        confidence = Math.min(1, confidence * (0.6 + top.score * 0.4));
        if (classification.suggestedType && ['retail', 'cafe', 'fast-food', 'restaurant', 'supermarket', 'cinema'].includes(classification.suggestedType)) {
          const key = top.area.id;
          const list = areaLabels.get(key) ?? [];
          list.push(text.id);
          areaLabels.set(key, list);
        }
      }
    }

    suggestions.push({
      id: `suggestion-${text.id}`,
      textId: text.id,
      candidateId,
      spaceId,
      suggestedType: classification.suggestedType,
      suggestedLabel: classification.suggestedLabel,
      confidence: Math.round(confidence * 1000) / 1000,
      reasons,
      status,
      kind: classification.kind,
      visitorVisible: classification.visitorVisible
    });
  }

  const warnings: SemanticWarning[] = [];
  for (const [areaId, textIds] of areaLabels) {
    if (textIds.length < 2) continue;
    const isCandidate = candidates.some(({ id }) => id === areaId);
    warnings.push({
      id: `warning-multi-${areaId}`,
      type: 'multi-label-geometry',
      message: 'Bu geometri birden fazla bağımsız alan içeriyor olabilir.',
      candidateId: isCandidate ? areaId : undefined,
      spaceId: isCandidate ? undefined : areaId,
      textIds,
      action: 'separation-line'
    });
  }

  return { suggestions, warnings };
}
