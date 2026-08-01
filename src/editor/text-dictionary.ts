import type { TextDictionary, TextDictionaryEntry } from './types';

/** Varsayılan eşleşmeler; sabit sektör listesi değil — tenant/CMS genişletebilir. */
const DEFAULT_ENTRIES: TextDictionaryEntry[] = [
  { patterns: ['magaza', 'mağaza'], type: 'retail', genericLabel: true },
  { patterns: ['dukkan', 'dükkan'], type: 'retail', genericLabel: true },
  { patterns: ['cafe', 'kafe'], type: 'cafe', genericLabel: true },
  { patterns: ['fastfood', 'fast food'], type: 'fast-food', genericLabel: true },
  { patterns: ['restaurant', 'restoran'], type: 'restaurant', genericLabel: true },
  { patterns: ['market', 'supermarket', 'süpermarket', 'super market'], type: 'supermarket', genericLabel: true },
  { patterns: ['sinema'], type: 'cinema', genericLabel: true },
  { patterns: ['danisma', 'danışma', 'bilgi'], type: 'information', kind: 'poi', genericLabel: true },
  { patterns: ['wc', 'tuvalet'], type: 'restroom', kind: 'poi', genericLabel: true },
  { patterns: ['mescit'], type: 'prayer-room', kind: 'poi', genericLabel: true },
  { patterns: ['atm', 'banka'], type: 'banking', kind: 'poi', genericLabel: true },
  { patterns: ['depo'], type: 'storage', visitorVisible: false, genericLabel: true },
  { patterns: ['teknik', 'teknik hacim'], type: 'technical', visitorVisible: false, genericLabel: true },
  { patterns: ['fuaye'], type: 'common-area', visitorVisible: false, genericLabel: true },
  { patterns: ['koridor'], type: 'common-area', visitorVisible: false, genericLabel: true },
  { patterns: ['giris', 'giriş', 'entrance'], type: 'entrance', kind: 'connector', genericLabel: true },
  { patterns: ['cikis', 'çıkış', 'exit'], type: 'exit', kind: 'connector', genericLabel: true },
  { patterns: ['asansor', 'asansör', 'elevator'], type: 'elevator', kind: 'connector', genericLabel: true },
  { patterns: ['merdiven', 'stairs'], type: 'stairs', kind: 'connector', genericLabel: true },
  { patterns: ['yuruyen merdiven', 'yürüyen merdiven', 'escalator'], type: 'escalator', kind: 'connector', genericLabel: true }
];

export function createDefaultTextDictionary(extra: readonly TextDictionaryEntry[] = []): TextDictionary {
  return { entries: [...DEFAULT_ENTRIES, ...extra] };
}

export function mergeTextDictionary(base: TextDictionary, extra: readonly TextDictionaryEntry[]): TextDictionary {
  return { entries: [...base.entries, ...extra] };
}
