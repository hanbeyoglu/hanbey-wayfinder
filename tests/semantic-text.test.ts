import { describe, expect, it } from 'vitest';
import {
  classifyText,
  createDefaultTextDictionary,
  createEmptyMapDocument,
  extractSvgTexts,
  isLowValueTechnicalText,
  matchTextsToAreas,
  normalizeText,
  ocrTolerantKey,
  pointInPolygon,
  boxIntersectionRatio,
  WayfinderEditor
} from '../src/editor';
import type { DetectionCandidate, TextRecognitionProvider } from '../src/editor';

const dictionary = createDefaultTextDictionary();

function squareCandidate(id: string, x: number, y: number, size = 20): DetectionCandidate {
  return {
    id,
    polygon: [[x, y], [x + size, y], [x + size, y + size], [x, y + size]],
    pixelArea: size * size,
    relativeArea: 0.05,
    perimeter: size * 4,
    boundingBox: { x, y, width: size, height: size },
    meanColor: [100, 140, 100],
    colorVariance: 1,
    touchesImageBoundary: false,
    compactness: 0.8,
    confidenceScore: 0.9,
    confidence: 'high',
    rejectionReasons: []
  };
}

describe('text normalization', () => {
  it('keeps Turkish characters while lowercasing', () => {
    expect(normalizeText('MAĞAZA')).toBe('mağaza');
    expect(normalizeText('SİNEMA')).toBe('sinema');
    expect(normalizeText('  CAFE\nKAFE  ')).toBe('cafe kafe');
  });

  it('normalizes punctuation and applies controlled OCR tolerance', () => {
    expect(normalizeText('Fast-Food!!!')).toBe('fast food');
    expect(ocrTolerantKey(normalizeText('WС'))).toContain('w');
    expect(isLowValueTechnicalText(normalizeText('12.5 m2'), '12.5 m2')).toBe(true);
    expect(isLowValueTechnicalText(normalizeText('PAFTA A-12'), 'PAFTA A-12')).toBe(true);
  });
});

describe('dictionary classification', () => {
  it('maps dictionary labels to types without forcing generic labels', () => {
    const result = classifyText('MAĞAZA', dictionary);
    expect(result.suggestedType).toBe('retail');
    expect(result.suggestedLabel).toBeNull();
    expect(result.genericLabel).toBe(true);
  });

  it('suggests real names as labels', () => {
    const result = classifyText('Zara Home', dictionary);
    expect(result.suggestedType).toBeNull();
    expect(result.suggestedLabel).toBe('Zara Home');
  });

  it('classifies POI/connectors and non-visitor types', () => {
    expect(classifyText('WC', dictionary)).toMatchObject({ suggestedType: 'restroom', kind: 'poi' });
    expect(classifyText('ASANSÖR', dictionary)).toMatchObject({ suggestedType: 'elevator', kind: 'connector' });
    expect(classifyText('DEPO', dictionary)).toMatchObject({ suggestedType: 'storage', visitorVisible: false });
    expect(classifyText('TEKNİK HACİM', dictionary)).toMatchObject({ suggestedType: 'technical', visitorVisible: false });
  });
});

describe('geometry matching', () => {
  it('matches text centers with point-in-polygon and intersection signals', () => {
    const candidate = squareCandidate('candidate-1', 0, 0, 20);
    const texts = [{
      id: 't1', text: 'MAĞAZA', normalizedText: 'mağaza', boundingBox: { x: 4, y: 4, width: 6, height: 3 },
      centerPoint: [10, 10] as const, confidence: 1, source: 'manual' as const, floorId: 'floor-1'
    }];
    expect(pointInPolygon([10, 10], candidate.polygon)).toBe(true);
    expect(boxIntersectionRatio(texts[0]!.boundingBox, candidate.boundingBox)).toBeGreaterThan(0);
    const { suggestions } = matchTextsToAreas(texts, [candidate], [], dictionary);
    expect(suggestions[0]).toMatchObject({ suggestedType: 'retail', candidateId: 'candidate-1', suggestedLabel: null, status: 'pending' });
  });

  it('marks multi-area matches as ambiguous', () => {
    const a = squareCandidate('a', 0, 0, 20);
    const b = squareCandidate('b', 5, 5, 20);
    const texts = [{
      id: 't1', text: 'Cafe', normalizedText: 'cafe', boundingBox: { x: 8, y: 8, width: 4, height: 2 },
      centerPoint: [12, 12] as const, confidence: 1, source: 'ocr' as const, floorId: 'floor-1'
    }];
    const { suggestions } = matchTextsToAreas(texts, [a, b], [], dictionary);
    expect(suggestions[0]?.status).toBe('ambiguous');
  });

  it('warns when one geometry has multiple store labels', () => {
    const candidate = squareCandidate('merged', 0, 0, 40);
    const texts = [
      { id: 't1', text: 'MAĞAZA', normalizedText: 'mağaza', boundingBox: { x: 2, y: 2, width: 4, height: 2 }, centerPoint: [5, 5] as const, confidence: 1, source: 'manual' as const, floorId: 'f' },
      { id: 't2', text: 'CAFE', normalizedText: 'cafe', boundingBox: { x: 20, y: 20, width: 4, height: 2 }, centerPoint: [22, 22] as const, confidence: 1, source: 'manual' as const, floorId: 'f' }
    ];
    const { warnings } = matchTextsToAreas(texts, [candidate], [], dictionary);
    expect(warnings[0]?.message).toContain('birden fazla bağımsız alan');
    expect(warnings[0]?.action).toBe('separation-line');
  });

  it('does not force POI text onto store polygons', () => {
    const candidate = squareCandidate('shop', 0, 0, 20);
    const texts = [{
      id: 't1', text: 'GİRİŞ', normalizedText: 'giriş', boundingBox: { x: 8, y: 8, width: 4, height: 2 },
      centerPoint: [10, 10] as const, confidence: 1, source: 'vector' as const, floorId: 'f'
    }];
    const { suggestions } = matchTextsToAreas(texts, [candidate], [], dictionary);
    expect(suggestions[0]).toMatchObject({ suggestedType: 'entrance', kind: 'connector', candidateId: undefined, spaceId: undefined });
  });
});

describe('SVG text extraction', () => {
  it('extracts basic text with viewBox plan mapping', () => {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 100"><text x="100" y="50">Zara</text></svg>`;
    const result = extractSvgTexts(svg, 'floor-1', { planWidth: 100, planHeight: 50 });
    expect(result.unsupported).toEqual([]);
    expect(result.texts[0]).toMatchObject({ text: 'Zara', source: 'vector', centerPoint: [50, 25] });
  });

  it('reports unsupported transforms without inventing coordinates', () => {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><text x="10" y="10" transform="rotate(45)">WC</text></svg>`;
    const result = extractSvgTexts(svg, 'floor-1', { planWidth: 100, planHeight: 100 });
    expect(result.texts).toHaveLength(0);
    expect(result.unsupported[0]).toMatch(/rotate|desteklenmiyor/i);
  });
});

describe('WayfinderEditor semantic text API', () => {
  it('keeps unapproved suggestions out of MapDocument and updates spaces on accept', () => {
    const container = document.createElement('div');
    document.body.append(container);
    const editor = new WayfinderEditor(container);
    editor.load(createEmptyMapDocument());
    editor.startPolygon();
    (editor as unknown as { state: { addPoint(p: [number, number]): void } }).state.addPoint([0, 0]);
    (editor as unknown as { state: { addPoint(p: [number, number]): void } }).state.addPoint([30, 0]);
    (editor as unknown as { state: { addPoint(p: [number, number]): void } }).state.addPoint([30, 30]);
    (editor as unknown as { state: { addPoint(p: [number, number]): void } }).state.addPoint([0, 30]);
    editor.finishPolygon();
    const spaceId = editor.exportDocument().spaces[0]!.id;

    editor.addManualText([15, 15], 'MAĞAZA');
    expect(editor.exportDocument().spaces[0]?.type).toBe('space');
    expect(editor.exportSessionMetadata().detectedTexts).toHaveLength(1);
    expect(editor.exportSessionMetadata().semanticSuggestions[0]?.suggestedLabel).toBeNull();

    const suggestionId = editor.semanticSuggestions[0]!.id;
    editor.acceptSemanticSuggestion(suggestionId);
    expect(editor.exportDocument().spaces[0]).toMatchObject({ id: spaceId, type: 'retail' });
    expect(editor.exportDocument().spaces[0]?.label).not.toBe('MAĞAZA');

    editor.undo();
    expect(editor.exportDocument().spaces[0]?.type).toBe('space');
    editor.destroy();
    container.remove();
  });

  it('supports brand label suggestions, manual edit/move/delete and undo', () => {
    const container = document.createElement('div');
    document.body.append(container);
    const editor = new WayfinderEditor(container);
    editor.load(createEmptyMapDocument());
    const created = editor.addManualText([10, 10], 'Nike');
    expect(editor.semanticSuggestions[0]?.suggestedLabel).toBe('Nike');
    editor.updateDetectedText(created.id, { centerPoint: [12, 14], text: 'Nike Store' });
    expect(editor.detectedTexts[0]).toMatchObject({ text: 'Nike Store', centerPoint: [12, 14] });
    editor.undo();
    expect(editor.detectedTexts[0]?.text).toBe('Nike');
    editor.redo();
    editor.removeDetectedText(editor.detectedTexts[0]!.id);
    expect(editor.detectedTexts).toHaveLength(0);
    editor.undo();
    expect(editor.detectedTexts).toHaveLength(1);
    editor.destroy();
    container.remove();
  });

  it('remains compatible when no OCR provider is configured', async () => {
    const container = document.createElement('div');
    document.body.append(container);
    const editor = new WayfinderEditor(container);
    editor.load(createEmptyMapDocument());
    expect(await editor.recognizeText()).toEqual([]);
    editor.setDetectedTexts([{ text: 'ATM', boundingBox: { x: 1, y: 1, width: 2, height: 1 }, confidence: 0.8 }]);
    expect(editor.detectedTexts[0]?.source).toBe('ocr');
    expect(editor.semanticSuggestions[0]?.kind).toBe('poi');
    editor.destroy();
    container.remove();
  });

  it('uses an external TextRecognitionProvider when provided', async () => {
    const container = document.createElement('div');
    document.body.append(container);
    const editor = new WayfinderEditor(container);
    editor.load(createEmptyMapDocument());
    await editor.setBackground({ url: 'plan.png', width: 100, height: 100 });
    const provider: TextRecognitionProvider = {
      async recognize() {
        return [{ text: 'RESTORAN', boundingBox: { x: 10, y: 10, width: 8, height: 2 }, confidence: 0.88 }];
      }
    };
    editor.setTextRecognitionProvider(provider);
    const texts = await editor.recognizeText();
    expect(texts[0]).toMatchObject({ text: 'RESTORAN', source: 'ocr' });
    expect(editor.semanticSuggestions[0]?.suggestedType).toBe('restaurant');
    editor.destroy();
    container.remove();
  });
});
