import type { Point2D } from '../types';
import { classifyText } from './classify-text';
import { matchTextsToAreas } from './match-texts';
import { normalizeText } from './normalize-text';
import { createDefaultTextDictionary, mergeTextDictionary } from './text-dictionary';
import type {
  AcceptSemanticSuggestionOptions,
  DetectedText,
  DetectionCandidate,
  RecognizedTextInput,
  SemanticSuggestion,
  SemanticWarning,
  TextDictionary,
  TextDictionaryEntry,
  TextRecognitionProvider,
  TextRecognitionRequest
} from './types';

interface TextSnapshot {
  texts: DetectedText[];
  suggestions: SemanticSuggestion[];
  warnings: SemanticWarning[];
  selectedTextId: string | null;
}

export class TextLayerState {
  texts: DetectedText[] = [];
  suggestions: SemanticSuggestion[] = [];
  warnings: SemanticWarning[] = [];
  selectedTextId: string | null = null;
  provider: TextRecognitionProvider | null = null;
  dictionary: TextDictionary = createDefaultTextDictionary();
  private undoStack: TextSnapshot[] = [];
  private redoStack: TextSnapshot[] = [];
  private textSeq = 0;

  clear(): void {
    this.texts = [];
    this.suggestions = [];
    this.warnings = [];
    this.selectedTextId = null;
    this.undoStack = [];
    this.redoStack = [];
    this.textSeq = 0;
  }

  setProvider(provider: TextRecognitionProvider | null): void {
    this.provider = provider;
  }

  setDictionary(entries: readonly TextDictionaryEntry[], replace = false): void {
    this.dictionary = replace ? { entries: [...entries] } : mergeTextDictionary(createDefaultTextDictionary(), entries);
  }

  get canUndo(): boolean { return this.undoStack.length > 0; }
  get canRedo(): boolean { return this.redoStack.length > 0; }

  undo(): boolean {
    const previous = this.undoStack.pop();
    if (!previous) return false;
    this.redoStack.push(this.snapshot());
    this.restore(previous);
    return true;
  }

  redo(): boolean {
    const next = this.redoStack.pop();
    if (!next) return false;
    this.undoStack.push(this.snapshot());
    this.restore(next);
    return true;
  }

  setDetectedTexts(inputs: readonly RecognizedTextInput[], floorId: string, source: DetectedText['source'] = 'ocr'): DetectedText[] {
    const before = this.snapshot();
    const mapped = inputs.map((input) => this.toDetectedText(input, floorId, source));
    this.texts = mapped;
    this.suggestions = [];
    this.warnings = [];
    this.selectedTextId = null;
    this.commit(before);
    return structuredClone(this.texts);
  }

  appendDetectedTexts(texts: readonly DetectedText[], recordHistory = true): void {
    const before = recordHistory ? this.snapshot() : null;
    const existing = new Set(this.texts.map(({ id }) => id));
    for (const text of texts) {
      if (existing.has(text.id)) continue;
      this.texts.push(structuredClone(text));
    }
    if (before) this.commit(before);
  }

  addManualText(point: Point2D, text: string, floorId: string): DetectedText {
    const trimmed = text.trim();
    if (!trimmed) throw new Error('Metin boş olamaz.');
    const before = this.snapshot();
    const size = Math.max(2, trimmed.length * 0.9);
    const detected: DetectedText = {
      id: this.nextId('manual'),
      text: trimmed,
      normalizedText: normalizeText(trimmed),
      boundingBox: { x: point[0] - size / 2, y: point[1] - 1, width: size, height: 2 },
      centerPoint: [point[0], point[1]],
      confidence: 1,
      source: 'manual',
      floorId
    };
    this.texts.push(detected);
    this.selectedTextId = detected.id;
    this.commit(before);
    return structuredClone(detected);
  }

  updateDetectedText(textId: string, update: Partial<Pick<DetectedText, 'text' | 'centerPoint' | 'boundingBox' | 'confidence'>>): DetectedText {
    const index = this.texts.findIndex(({ id }) => id === textId);
    if (index < 0) throw new Error(`Unknown textId "${textId}".`);
    const before = this.snapshot();
    const current = this.texts[index]!;
    const next: DetectedText = {
      ...current,
      ...update,
      text: update.text ?? current.text,
      normalizedText: update.text !== undefined ? normalizeText(update.text) : current.normalizedText,
      centerPoint: update.centerPoint ? [update.centerPoint[0], update.centerPoint[1]] as const : current.centerPoint,
      boundingBox: update.boundingBox ? { ...update.boundingBox } : current.boundingBox
    };
    this.texts[index] = next;
    this.selectedTextId = textId;
    this.commit(before);
    return structuredClone(next);
  }

  removeDetectedText(textId: string): void {
    const index = this.texts.findIndex(({ id }) => id === textId);
    if (index < 0) throw new Error(`Unknown textId "${textId}".`);
    const before = this.snapshot();
    this.texts.splice(index, 1);
    this.suggestions = this.suggestions.filter(({ textId: id }) => id !== textId);
    this.warnings = this.warnings
      .map((warning) => ({ ...warning, textIds: warning.textIds.filter((id) => id !== textId) }))
      .filter((warning) => warning.textIds.length > 0);
    if (this.selectedTextId === textId) this.selectedTextId = null;
    this.commit(before);
  }

  matchTexts(
    candidates: readonly DetectionCandidate[],
    spaces: ReadonlyArray<{ id: string; polygon: readonly Point2D[] }>,
    floorId: string | null
  ): { suggestions: SemanticSuggestion[]; warnings: SemanticWarning[] } {
    const floorTexts = this.texts.filter((text) => !floorId || text.floorId === floorId);
    const result = matchTextsToAreas(floorTexts, candidates, spaces, this.dictionary);
    this.suggestions = result.suggestions;
    this.warnings = result.warnings;
    return { suggestions: structuredClone(this.suggestions), warnings: structuredClone(this.warnings) };
  }

  acceptSuggestion(
    suggestionId: string,
    options: AcceptSemanticSuggestionOptions = {},
    recordHistory = false
  ): { suggestion: SemanticSuggestion; spaceUpdate: { spaceId?: string; candidateId?: string; type?: string; label?: string | null }; previous: SemanticSuggestion } {
    const index = this.suggestions.findIndex(({ id }) => id === suggestionId);
    if (index < 0) throw new Error(`Unknown suggestionId "${suggestionId}".`);
    const suggestion = this.suggestions[index]!;
    if (suggestion.status === 'accepted') throw new Error('Öneri zaten kabul edildi.');
    if (suggestion.status === 'rejected') throw new Error('Reddedilmiş öneri kabul edilemez.');

    const previous = structuredClone(suggestion);
    const before = recordHistory ? this.snapshot() : null;
    const spaceId = options.spaceId ?? suggestion.spaceId;
    const candidateId = options.candidateId ?? suggestion.candidateId;
    const type = options.type !== undefined ? options.type : suggestion.suggestedType;
    const label = options.label !== undefined ? options.label : suggestion.suggestedLabel;

    const next: SemanticSuggestion = {
      ...suggestion,
      status: 'accepted',
      spaceId,
      candidateId,
      suggestedType: type,
      suggestedLabel: label,
      reasons: [...suggestion.reasons, 'Kullanıcı tarafından kabul edildi.']
    };
    this.suggestions[index] = next;
    if (before) this.commit(before);

    const spaceUpdate: { spaceId?: string; candidateId?: string; type?: string; label?: string | null } = {};
    if (spaceId) spaceUpdate.spaceId = spaceId;
    if (candidateId) spaceUpdate.candidateId = candidateId;
    if (type) spaceUpdate.type = type;
    if (label) spaceUpdate.label = label;
    return { suggestion: structuredClone(next), spaceUpdate, previous };
  }

  restoreSuggestion(previous: SemanticSuggestion): void {
    const index = this.suggestions.findIndex(({ id }) => id === previous.id);
    if (index >= 0) this.suggestions[index] = structuredClone(previous);
    else this.suggestions.push(structuredClone(previous));
  }

  rejectSuggestion(suggestionId: string): SemanticSuggestion {
    const suggestion = this.suggestions.find(({ id }) => id === suggestionId);
    if (!suggestion) throw new Error(`Unknown suggestionId "${suggestionId}".`);
    const before = this.snapshot();
    suggestion.status = 'rejected';
    suggestion.reasons = [...suggestion.reasons, 'Kullanıcı tarafından reddedildi.'];
    this.commit(before);
    return structuredClone(suggestion);
  }

  async recognize(request: TextRecognitionRequest): Promise<DetectedText[]> {
    if (!this.provider) return [];
    const inputs = await this.provider.recognize(request);
    return this.setDetectedTexts(inputs, request.floorId, 'ocr');
  }

  classifyPreview(text: string) {
    return classifyText(text, this.dictionary);
  }

  private toDetectedText(input: RecognizedTextInput, floorId: string, source: DetectedText['source']): DetectedText {
    const center = input.centerPoint ?? [
      input.boundingBox.x + input.boundingBox.width / 2,
      input.boundingBox.y + input.boundingBox.height / 2
    ] as const;
    return {
      id: this.nextId(source),
      text: input.text,
      normalizedText: normalizeText(input.text),
      boundingBox: { ...input.boundingBox },
      centerPoint: [center[0], center[1]],
      confidence: input.confidence ?? (source === 'ocr' ? 0.7 : 0.9),
      source,
      floorId
    };
  }

  private nextId(prefix: string): string {
    this.textSeq += 1;
    return `${prefix}-${this.textSeq}`;
  }

  private snapshot(): TextSnapshot {
    return {
      texts: structuredClone(this.texts),
      suggestions: structuredClone(this.suggestions),
      warnings: structuredClone(this.warnings),
      selectedTextId: this.selectedTextId
    };
  }

  private commit(before: TextSnapshot): void {
    this.undoStack.push(before);
    this.redoStack = [];
  }

  private restore(snapshot: TextSnapshot): void {
    this.texts = structuredClone(snapshot.texts);
    this.suggestions = structuredClone(snapshot.suggestions);
    this.warnings = structuredClone(snapshot.warnings);
    this.selectedTextId = snapshot.selectedTextId;
  }
}
