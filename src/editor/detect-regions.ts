import type { Point2D } from '../types';
import type { DetectionAttempt, DetectionCandidate, DetectionMode, DetectionRequest, DetectionResult, RegionDetectionOptions } from './types';

interface Pixel { x: number; y: number }
export interface RegionDetector { readonly kind: DetectionMode; detect(image: ImageData, request: DetectionRequest): Promise<DetectionResult> }

export function colorDistance(a: readonly number[], b: readonly number[]): number { return Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!); }

export function selectBestDetectionAttempt(attempts: readonly DetectionAttempt[]): number {
  if (!attempts.length) throw new Error('En az bir algılama denemesi gerekli.');
  const maximumHigh = Math.max(...attempts.map(({ high }) => high)), minimumUsefulHigh = Math.max(Math.min(3, maximumHigh), maximumHigh - 2);
  const eligible = attempts.map((attempt, index) => ({ attempt, index })).filter(({ attempt }) => attempt.high >= minimumUsefulHigh && attempt.high + attempt.review >= Math.min(3, maximumHigh));
  return eligible.sort((a, b) => b.attempt.qualityScore - a.attempt.qualityScore || b.attempt.high - a.attempt.high || a.attempt.review - b.attempt.review || a.attempt.low - b.attempt.low || a.attempt.rawComponentCount - b.attempt.rawComponentCount || a.attempt.tolerance - b.attempt.tolerance)[0]!.index;
}

export function simplifyContour(points: readonly Point2D[], tolerance = 1): Point2D[] {
  if (points.length <= 3) return points.map(([x, y]) => [x, y]);
  const distance = (p: Point2D, a: Point2D, b: Point2D): number => { const dx = b[0] - a[0], dy = b[1] - a[1]; if (!dx && !dy) return Math.hypot(p[0] - a[0], p[1] - a[1]); const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy))); return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy); };
  const rdp = (items: readonly Point2D[]): Point2D[] => { let max = 0, index = 0; for (let i = 1; i < items.length - 1; i += 1) { const d = distance(items[i]!, items[0]!, items.at(-1)!); if (d > max) { max = d; index = i; } } return max <= tolerance ? [items[0]!, items.at(-1)!] : [...rdp(items.slice(0, index + 1)).slice(0, -1), ...rdp(items.slice(index))]; };
  return rdp([...points, points[0]!]).slice(0, -1);
}

export function traceContour(pixels: readonly Pixel[]): Point2D[] {
  const filled = new Set(pixels.map(({ x, y }) => `${x},${y}`)), edges = new Map<string, Point2D[]>();
  const add = (a: Point2D, b: Point2D) => { const key = `${a[0]},${a[1]}`, list = edges.get(key) ?? []; list.push(b); edges.set(key, list); };
  for (const { x, y } of pixels) { if (!filled.has(`${x},${y - 1}`)) add([x, y], [x + 1, y]); if (!filled.has(`${x + 1},${y}`)) add([x + 1, y], [x + 1, y + 1]); if (!filled.has(`${x},${y + 1}`)) add([x + 1, y + 1], [x, y + 1]); if (!filled.has(`${x - 1},${y}`)) add([x, y + 1], [x, y]); }
  const loops: Point2D[][] = [];
  while (edges.size) { const key = edges.keys().next().value as string, [sx, sy] = key.split(',').map(Number) as [number, number]; const loop: Point2D[] = [[sx, sy]]; let current = key; while (edges.has(current)) { const list = edges.get(current)!, next = list.shift()!; if (!list.length) edges.delete(current); if (next[0] === sx && next[1] === sy) break; loop.push(next); current = `${next[0]},${next[1]}`; } if (loop.length >= 3) loops.push(loop); }
  const signedArea = (loop: readonly Point2D[]) => loop.reduce((sum, [x, y], index) => { const next = loop[(index + 1) % loop.length]!; return sum + x * next[1] - next[0] * y; }, 0) / 2;
  return loops.sort((a, b) => Math.abs(signedArea(b)) - Math.abs(signedArea(a)))[0] ?? [];
}

function contourPerimeter(points: readonly Point2D[]): number { return points.reduce((sum, [x, y], index) => { const next = points[(index + 1) % points.length]!; return sum + Math.hypot(next[0] - x, next[1] - y); }, 0); }
function contourArea(points: readonly Point2D[]): number { return Math.abs(points.reduce((sum, [x, y], index) => { const next = points[(index + 1) % points.length]!; return sum + x * next[1] - next[0] * y; }, 0) / 2); }

export function sampleImageColor(image: ImageData, point: Point2D, radius: number): { mean: [number, number, number]; variance: number } {
  let values: number[][] = []; const cx = Math.round(point[0]), cy = Math.round(point[1]), centerIndex = (Math.max(0, Math.min(image.height - 1, cy)) * image.width + Math.max(0, Math.min(image.width - 1, cx))) * 4, center = [image.data[centerIndex]!, image.data[centerIndex + 1]!, image.data[centerIndex + 2]!];
  for (let y = Math.max(0, cy - radius); y <= Math.min(image.height - 1, cy + radius); y += 1) for (let x = Math.max(0, cx - radius); x <= Math.min(image.width - 1, cx + radius); x += 1) { const i = (y * image.width + x) * 4; values.push([image.data[i]!, image.data[i + 1]!, image.data[i + 2]!]); }
  const localFill = values.filter((value) => colorDistance(value, center) <= 30); if (localFill.length) values = localFill;
  const mean = [0, 1, 2].map((channel) => values.reduce((sum, value) => sum + value[channel]!, 0) / values.length) as [number, number, number];
  const variance = values.reduce((sum, value) => sum + colorDistance(value, mean) ** 2, 0) / values.length;
  return { mean, variance };
}

export class ColorRegionDetector implements RegionDetector {
  readonly kind = 'color-region' as const;
  async detect(image: ImageData, request: DetectionRequest): Promise<DetectionResult> {
    const sample = request.samplePoint ? { ...sampleImageColor(image, request.samplePoint, request.sampleRadius ?? 3), point: request.samplePoint } : undefined;
    if (sample && request.ignoreWhite && sample.mean.every((value) => value >= (request.whiteThreshold ?? 245) - 5)) throw new Error('Seçilen örnek beyaz bir iç alan. Bu plan için Çizgi sınırları yöntemini kullanın.');
    const tolerances = request.automaticTolerance && sample ? [12, 18, 24, 30, 36] : [Math.max(request.colorTolerance, sample ? Math.min(36, Math.ceil(request.colorTolerance + Math.sqrt(sample.variance))) : request.colorTolerance)];
    const results = [];
    for (const tolerance of tolerances) { results.push(await this.detectOnce(image, request, tolerance, sample)); await new Promise<void>((resolve) => setTimeout(resolve, 0)); }
    const attempts = results.map(({ rawComponentCount, candidates, effectiveTolerance }) => { const high = candidates.filter(({ confidence }) => confidence === 'high').length, review = candidates.filter(({ confidence }) => confidence === 'review').length, low = candidates.length - high - review; return { tolerance: effectiveTolerance, rawComponentCount, high, review, low, qualityScore: high * 100 - review * 2 - low * 6 - rawComponentCount * .02 }; });
    const bestIndex = selectBestDetectionAttempt(attempts), best = attempts[bestIndex]!;
    return { ...results[bestIndex]!, attempts, detectorKind: 'color-region', selectionReason: `${best.high} yüksek güvenli alan ve daha az inceleme yükü nedeniyle tolerans ${best.tolerance} seçildi.` };
  }

  private async detectOnce(image: ImageData, request: DetectionRequest, tolerance: number, target?: ReturnType<typeof sampleImageColor> & { point?: Point2D }): Promise<DetectionResult> {
    const { width, height, data } = image, total = width * height, visited = new Uint8Array(total), candidates: DetectionCandidate[] = [];
    const color = (index: number): [number, number, number] => [data[index * 4]!, data[index * 4 + 1]!, data[index * 4 + 2]!];
    const matches = (index: number) => { const c = color(index); if (request.ignoreWhite && c.every((v) => v >= (request.whiteThreshold ?? 245))) return false; return !target || colorDistance(c, target.mean) <= tolerance; };
    let rawComponentCount = 0, work = 0;
    for (let start = 0; start < total; start += 1) {
      if (visited[start] || !matches(start)) { visited[start] = 1; continue; }
      rawComponentCount += 1; const queue = [start], pixels: Pixel[] = []; let touches = false, minX = width, maxX = 0, minY = height, maxY = 0, sumR = 0, sumG = 0, sumB = 0;
      for (let cursor = 0; cursor < queue.length; cursor += 1) { const current = queue[cursor]!, x = current % width, y = Math.floor(current / width), c = color(current); pixels.push({ x, y }); minX = Math.min(minX, x); maxX = Math.max(maxX, x); minY = Math.min(minY, y); maxY = Math.max(maxY, y); sumR += c[0]; sumG += c[1]; sumB += c[2]; for (const [nx, ny] of [[x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]]) { if (nx! < 0 || ny! < 0 || nx! >= width || ny! >= height) { touches = true; continue; } const next = ny! * width + nx!; if (matches(next) && !visited[next]) { visited[next] = 1; queue.push(next); } } work += 1; if (work % 25000 === 0) await new Promise<void>((resolve) => setTimeout(resolve, 0)); }
      const pixelArea = pixels.length, relativeArea = pixelArea / total;
      if (pixelArea < 3) continue;
      const boxWidth = maxX - minX + 1, boxHeight = maxY - minY + 1;
      const mean: [number, number, number] = [sumR / pixelArea, sumG / pixelArea, sumB / pixelArea];
      const variance = pixels.reduce((sum, { x, y }) => sum + colorDistance(color(y * width + x), mean) ** 2, 0) / pixelArea;
      const polygon = simplifyContour(traceContour(pixels), Math.max(1, Math.sqrt(pixelArea) * .008));
      const perimeter = contourPerimeter(polygon), compactness = perimeter ? Math.min(1, 4 * Math.PI * contourArea(polygon) / (perimeter * perimeter)) : 0, aspect = Math.max(boxWidth / boxHeight, boxHeight / boxWidth), reasons: string[] = [];
      let score = 1;
      if (touches) { score -= .55; reasons.push('Planın dış kenarına değiyor'); }
      if (relativeArea < request.minimumRelativeArea) { score -= .55; reasons.push('Mağaza olmak için çok küçük'); }
      if (relativeArea > request.maximumRelativeArea) { score -= .5; reasons.push('Mağaza olmak için çok büyük'); }
      if (aspect > request.maximumAspectRatio) { score -= .55; reasons.push('Şekli çok ince veya uzun'); }
      if (compactness < request.minimumCompactness) { score -= .2; reasons.push('Dış sınırı düzensiz'); }
      if (variance > request.maximumColorVariance) { score -= .3; reasons.push('Dolgu rengi yeterince tutarlı değil'); }
      const confidenceScore = Math.max(0, Math.min(1, score)), confidence = confidenceScore >= .72 ? 'high' : confidenceScore >= .42 ? 'review' : 'low';
      if (polygon.length >= 3) candidates.push({ id: `candidate-${candidates.length + 1}`, polygon, pixelArea, relativeArea, perimeter, boundingBox: { x: minX, y: minY, width: boxWidth, height: boxHeight }, meanColor: mean.map(Math.round) as [number, number, number], colorVariance: variance, touchesImageBoundary: touches, compactness, confidenceScore, confidence, rejectionReasons: reasons });
    }
    return { rawComponentCount, candidates, effectiveTolerance: tolerance, attempts: [], selectionReason: `Tolerans ${tolerance} kullanıcı ayarıyla seçildi.`, sample: target };
  }
}

export async function detectRegions(image: ImageData, options: RegionDetectionOptions): Promise<DetectionCandidate[]> {
  const detector = new ColorRegionDetector();
  return (await detector.detect(image, { mode: 'general', colorTolerance: options.colorTolerance, minimumRelativeArea: options.minimumArea / (image.width * image.height), maximumRelativeArea: 1, maximumAspectRatio: 100, minimumCompactness: 0, maximumColorVariance: Infinity, ignoreWhite: options.ignoreWhite, whiteThreshold: options.whiteThreshold })).candidates;
}
