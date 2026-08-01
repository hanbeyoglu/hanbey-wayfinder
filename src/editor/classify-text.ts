import { isLowValueTechnicalText, looksLikeBrandOrProperName, normalizeText, ocrTolerantKey } from './normalize-text';
import type { TextDictionary, TextDictionaryEntry } from './types';

export interface TextClassification {
  suggestedType: string | null;
  suggestedLabel: string | null;
  kind: 'space' | 'poi' | 'connector';
  visitorVisible: boolean;
  genericLabel: boolean;
  confidence: number;
  reasons: string[];
  dictionaryHit: boolean;
}

function entryMatches(normalized: string, tolerant: string, entry: TextDictionaryEntry): boolean {
  for (const pattern of entry.patterns) {
    const key = normalizeText(pattern);
    const tolerantPattern = ocrTolerantKey(key);
    if (normalized === key || tolerant === tolerantPattern) return true;
    if (normalized.includes(key) || tolerant.includes(tolerantPattern)) {
      // Kısa kalıplar (wc, atm) yalnız tam eşleşme veya kelime sınırı ile.
      if (key.length <= 3) {
        const word = new RegExp(`(?:^|\\s)${escapeRegExp(key)}(?:\\s|$)`);
        if (word.test(normalized) || word.test(tolerant)) return true;
        continue;
      }
      return true;
    }
  }
  return false;
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function classifyText(raw: string, dictionary: TextDictionary): TextClassification {
  const normalized = normalizeText(raw);
  const tolerant = ocrTolerantKey(normalized);
  const reasons: string[] = [];

  if (isLowValueTechnicalText(normalized, raw)) {
    return {
      suggestedType: null,
      suggestedLabel: null,
      kind: 'space',
      visitorVisible: true,
      genericLabel: false,
      confidence: 0.15,
      reasons: ['Ölçü, pafta veya teknik metin olarak düşük güven atandı.'],
      dictionaryHit: false
    };
  }

  let best: TextDictionaryEntry | null = null;
  let bestScore = 0;
  for (const entry of dictionary.entries) {
    if (!entryMatches(normalized, tolerant, entry)) continue;
    const exact = entry.patterns.some((pattern) => normalizeText(pattern) === normalized);
    const score = exact ? 1 : 0.85;
    if (score > bestScore) {
      best = entry;
      bestScore = score;
    }
  }

  if (best) {
    const genericLabel = best.genericLabel === true;
    const kind = best.kind ?? 'space';
    const visitorVisible = best.visitorVisible !== false;
    reasons.push(`Sözlük eşleşmesi: ${best.type}`);
    if (genericLabel) reasons.push('Genel tür etiketi; alan adı olarak kullanılmaz.');
    if (kind !== 'space') reasons.push(`POI/bağlantı adayı (${kind}); mağaza poligonuna zorlanmaz.`);
    if (!visitorVisible) reasons.push('Ziyaretçi mağaza listesine varsayılan olarak dahil edilmez.');
    return {
      suggestedType: best.type,
      suggestedLabel: null,
      kind,
      visitorVisible,
      genericLabel,
      confidence: bestScore * 0.92,
      reasons,
      dictionaryHit: true
    };
  }

  if (looksLikeBrandOrProperName(normalized, false)) {
    reasons.push('Sözlükte yok; gerçek isim/marka etiketi olarak önerildi.');
    return {
      suggestedType: null,
      suggestedLabel: raw.trim().replace(/\s+/g, ' '),
      kind: 'space',
      visitorVisible: true,
      genericLabel: false,
      confidence: 0.55,
      reasons,
      dictionaryHit: false
    };
  }

  return {
    suggestedType: null,
    suggestedLabel: null,
    kind: 'space',
    visitorVisible: true,
    genericLabel: false,
    confidence: 0.25,
    reasons: ['Sınıflandırılamayan metin.'],
    dictionaryHit: false
  };
}
