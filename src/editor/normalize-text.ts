/** Türkçe karakterleri koruyarak büyük/küçük harf ve boşluk/noktalama normalizasyonu. */

const PUNCTUATION = /[.,;:!?…·•|/\\"'`´^~_=+*()[\]{}<>«»„""''–—-]+/g;
const WHITESPACE = /\s+/g;

/** OCR'da sık görülen tek karakter bozulmaları (kontrollü). */
const OCR_CHAR_MAP: Readonly<Record<string, string>> = {
  '0': 'o',
  '1': 'i',
  '|': 'i',
  '!': 'i',
  '5': 's',
  '@': 'a',
  '€': 'e'
};

export function normalizeText(raw: string): string {
  return raw
    .normalize('NFC')
    .replace(WHITESPACE, ' ')
    .trim()
    .toLocaleLowerCase('tr-TR')
    .replace(PUNCTUATION, ' ')
    .replace(WHITESPACE, ' ')
    .trim();
}

/** Sözlük eşlemesi için OCR toleranslı anahtar (normalize edilmiş metin üzerinde). */
export function ocrTolerantKey(normalized: string): string {
  let result = '';
  for (const char of normalized) {
    result += OCR_CHAR_MAP[char] ?? char;
  }
  return result.replace(WHITESPACE, ' ').trim();
}

const MEASURE_PATTERN = /^(?:\d+(?:[.,]\d+)?\s*(?:m2|m²|m|cm|mm|ha)|ölçek|scale|1\s*[:/]\s*\d+)$/i;
const SHEET_PATTERN = /^(?:pafta|sheet|levha|plan)\s*[\dA-Za-z.-]+$/i;
const COORD_PATTERN = /^(?:[xy]\s*[=:]?\s*-?\d|[ns]\s*\d+[°º]|koordinat|coord)/i;
const TECHNICAL_NOISE = /^(?:rev\.?|revizyon|drawing|dwg|cad|layer|katman|a\d{1,2}|n\/a|-+|\.+|\*+)$/i;

export function isMeasureOrSheetOrCoordinate(normalized: string, original = ''): boolean {
  const compact = normalized.replace(/\s/g, '');
  const source = original.trim() || normalized;
  if (MEASURE_PATTERN.test(source) || MEASURE_PATTERN.test(normalized)) return true;
  if (SHEET_PATTERN.test(source) || SHEET_PATTERN.test(normalized)) return true;
  if (COORD_PATTERN.test(source) || COORD_PATTERN.test(normalized)) return true;
  if (/^\d+[.,]?\d*$/.test(compact) && compact.length <= 6) return true;
  if (/^\d+\s*[x×]\s*\d+/.test(normalized)) return true;
  return false;
}

export function isLowValueTechnicalText(normalized: string, original = ''): boolean {
  if (!normalized || normalized.length <= 1) return true;
  if (TECHNICAL_NOISE.test(original.trim()) || TECHNICAL_NOISE.test(normalized)) return true;
  if (/^[a-z0-9]{1,2}$/i.test(normalized) && !['wc', 'atm'].includes(normalized)) return true;
  return isMeasureOrSheetOrCoordinate(normalized, original);
}

export function looksLikeBrandOrProperName(normalized: string, dictionaryHit: boolean): boolean {
  if (dictionaryHit || isLowValueTechnicalText(normalized)) return false;
  if (normalized.length < 2) return false;
  if (/^\d+$/.test(normalized)) return false;
  // En az bir harf içeren, sözlükte olmayan metin marka/isim adayıdır.
  return /[a-zçğıöşü]/i.test(normalized);
}
