import { describe, expect, it } from 'vitest';
import { ColorRegionDetector, colorDistance, detectRegions, selectBestDetectionAttempt, simplifyContour } from '../src/editor';

function image(width: number, height: number, paint: (x: number, y: number) => readonly [number, number, number]): ImageData {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) { const [r, g, b] = paint(x, y); const i = (y * width + x) * 4; data.set([r, g, b, 255], i); }
  return { width, height, data, colorSpace: 'srgb' } as ImageData;
}

describe('color region detection', () => {
  it('measures RGB color similarity', () => { expect(colorDistance([100, 100, 100], [103, 104, 100])).toBe(5); });

  it('finds separately connected regions with similar colors', async () => {
    const input = image(12, 6, (x, y) => ((x >= 1 && x <= 4 && y >= 1 && y <= 4) || (x >= 7 && x <= 10 && y >= 1 && y <= 4)) ? [80 + (x % 2), 140, 100] : [255, 255, 255]);
    const regions = await detectRegions(input, { colorTolerance: 5, minimumArea: 8, ignoreWhite: true });
    expect(regions).toHaveLength(2);
    expect(regions.every(({ polygon }) => polygon.length >= 3)).toBe(true);
  });

  it('removes tiny noise components', async () => {
    const input = image(8, 8, (x, y) => (x === 1 && y === 1) ? [20, 20, 20] : (x >= 3 && x <= 6 && y >= 3 && y <= 6) ? [100, 150, 100] : [255, 255, 255]);
    expect(await detectRegions(input, { colorTolerance: 4, minimumArea: 5, ignoreWhite: true })).toHaveLength(1);
  });

  it('simplifies a contour while preserving its corners', () => {
    const simplified = simplifyContour([[0, 0], [1, 0], [2, 0], [3, 0], [3, 3], [0, 3]], .2);
    expect(simplified.length).toBeLessThan(6);
    expect(simplified).toContainEqual([3, 3]);
  });

  it('preserves a concave region instead of replacing it with a convex hull', async () => {
    const input = image(8, 8, (x, y) => (x >= 1 && x <= 5 && y >= 1 && y <= 2) || (x >= 1 && x <= 2 && y <= 6) ? [80, 130, 90] : [255, 255, 255]);
    const [region] = await detectRegions(input, { colorTolerance: 2, minimumArea: 5, ignoreWhite: true });
    expect(region?.polygon.length).toBeGreaterThanOrEqual(6);
  });

  it('marks boundary, relative-area and thin-line filters with reasons', async () => {
    const input = image(40, 20, (x, y) => x < 2 || (x >= 8 && x < 20 && y >= 5 && y < 15) ? [180, 160, 120] : [255, 255, 255]);
    const result = await new ColorRegionDetector().detect(input, { mode: 'store', samplePoint: [10, 8], colorTolerance: 3, minimumRelativeArea: .02, maximumRelativeArea: .1, maximumAspectRatio: 5, minimumCompactness: .05, maximumColorVariance: 20, ignoreWhite: true });
    expect(result.rawComponentCount).toBe(2);
    expect(result.candidates.some(({ touchesImageBoundary, rejectionReasons }) => touchesImageBoundary && rejectionReasons.includes('Planın dış kenarına değiyor'))).toBe(true);
    expect(result.candidates.some(({ rejectionReasons }) => rejectionReasons.includes('Mağaza olmak için çok büyük'))).toBe(true);
    expect(result.candidates.some(({ rejectionReasons }) => rejectionReasons.includes('Şekli çok ince veya uzun'))).toBe(true);
  });

  it('computes compactness from the outer contour, ignoring interior holes', async () => {
    const solid = image(30, 30, (x, y) => x >= 5 && x < 25 && y >= 5 && y < 25 ? [120, 150, 100] : [255, 255, 255]);
    const holed = image(30, 30, (x, y) => x >= 5 && x < 25 && y >= 5 && y < 25 && !(x >= 10 && x < 20 && y >= 10 && y < 20) ? [120, 150, 100] : [255, 255, 255]);
    const request = { mode: 'store', samplePoint: [6, 6] as const, colorTolerance: 4, minimumRelativeArea: .01, maximumRelativeArea: .8, maximumAspectRatio: 8, minimumCompactness: .1, maximumColorVariance: 20, ignoreWhite: true } as const;
    const a = await new ColorRegionDetector().detect(solid, request), b = await new ColorRegionDetector().detect(holed, request);
    expect(b.candidates[0]!.compactness).toBeCloseTo(a.candidates[0]!.compactness, 4); expect(b.candidates[0]!.confidence).not.toBe('low');
  });

  it('scores low compactness as one signal instead of a hard rejection', async () => {
    const input = image(30, 30, (x, y) => (x >= 5 && x < 25 && y >= 5 && y < 10) || (x >= 5 && x < 10 && y >= 5 && y < 25) ? [110, 150, 100] : [255, 255, 255]);
    const result = await new ColorRegionDetector().detect(input, { mode: 'store', samplePoint: [6, 6], colorTolerance: 3, minimumRelativeArea: .01, maximumRelativeArea: .8, maximumAspectRatio: 8, minimumCompactness: .8, maximumColorVariance: 20, ignoreWhite: true });
    expect(result.candidates[0]!.rejectionReasons).toContain('Dış sınırı düzensiz'); expect(result.candidates[0]!.confidenceScore).toBeGreaterThanOrEqual(.72);
  });

  it('compares bounded adaptive tolerance attempts and reports the chosen value', async () => {
    const input = image(40, 20, (x, y) => x >= 5 && x < 35 && y >= 4 && y < 16 ? [170 + (x % 5) * 4, 150, 115] : [250, 250, 250]);
    const result = await new ColorRegionDetector().detect(input, { mode: 'store', samplePoint: [8, 8], colorTolerance: 10, automaticTolerance: true, minimumRelativeArea: .01, maximumRelativeArea: .8, maximumAspectRatio: 8, minimumCompactness: .02, maximumColorVariance: 500, ignoreWhite: true });
    expect(result.attempts.map(({ tolerance }) => tolerance)).toEqual([12, 18, 24, 30, 36]); expect(result.attempts.some(({ tolerance }) => tolerance === result.effectiveTolerance)).toBe(true); expect(result.selectionReason).toContain(`tolerans ${result.effectiveTolerance} seçildi`);
  });

  it('selects tolerance 24 for the real-plan attempt metrics with deterministic precision-first scoring', () => {
    const source = [[12, 1008, 23, 158, 1], [18, 304, 23, 56, 0], [24, 142, 23, 27, 3], [30, 1064, 22, 19, 7], [36, 22266, 22, 355, 15]] as const;
    const attempts = source.map(([tolerance, rawComponentCount, high, review, low]) => ({ tolerance, rawComponentCount, high, review, low, qualityScore: high * 100 - review * 2 - low * 6 - rawComponentCount * .02 }));
    expect(attempts[selectBestDetectionAttempt(attempts)]?.tolerance).toBe(24);
    expect(selectBestDetectionAttempt([...attempts].reverse())).toBe(2);
    const tied = [{ tolerance: 24, rawComponentCount: 100, high: 20, review: 10, low: 2, qualityScore: 100 }, { tolerance: 18, rawComponentCount: 100, high: 20, review: 10, low: 2, qualityScore: 100 }]; expect(tied[selectBestDetectionAttempt(tied)]?.tolerance).toBe(18);
  });

  it('uses a sampled fill color instead of hard-coded plan colors', async () => {
    const input = image(20, 10, (x, y) => (x >= 2 && x < 7 && y >= 2 && y < 8) || (x >= 12 && x < 17 && y >= 2 && y < 8) ? [196 + x % 2, 174, 133] : [235, 240, 246]);
    const result = await new ColorRegionDetector().detect(input, { mode: 'store', samplePoint: [3, 3], colorTolerance: 5, minimumRelativeArea: .01, maximumRelativeArea: .3, maximumAspectRatio: 8, minimumCompactness: .02, maximumColorVariance: 30, ignoreWhite: false });
    expect(result.candidates.filter(({ meanColor }) => meanColor[0] < 210)).toHaveLength(2);
  });
});
