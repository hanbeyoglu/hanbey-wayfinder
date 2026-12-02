import type {
  FloorArchitecturalDefaults,
  MapDocument,
  MapSpace,
  Point2D,
  SpaceArchitecturalOverrides
} from '../types';
import type { ArchitecturalViewOptions, PartialArchitecturalViewOptions } from '../architectural-view-options';

export interface EditorSpace extends MapSpace {
  type: string;
  externalStoreId?: string;
}

export type EditorSpaceUpdate = Partial<
  Pick<
    EditorSpace,
    'id' | 'label' | 'type' | 'categoryId' | 'externalStoreId' | 'height' | 'entrances'
  >
> & {
  /** `null` = mimari override kaldır (varsayılanı kullan). */
  architectural?: SpaceArchitecturalOverrides | null;
};

export interface EditorBackground {
  url: string;
  width: number;
  height: number;
  name?: string;
  mimeType?: string;
}

export type EditorBackgroundSource = File | EditorBackground;

export type WayfinderEditorEvent =
  | { type: 'loaded'; mapId: string }
  | { type: 'floor-changed'; floorId: string }
  | { type: 'background-changed'; floorId: string; name: string | null }
  | { type: 'drawing-changed'; points: readonly Point2D[] }
  | { type: 'space-created'; space: EditorSpace }
  | { type: 'selection-changed'; spaceId: string | null }
  | { type: 'space-updated'; space: EditorSpace }
  | { type: 'space-deleted'; spaceId: string }
  | { type: 'history-changed'; canUndo: boolean; canRedo: boolean }
  | { type: 'detection-completed'; result: DetectionResult }
  | { type: 'document-changed'; document: MapDocument }
  | { type: 'texts-changed'; texts: readonly DetectedText[] }
  | { type: 'semantic-suggestions-changed'; suggestions: readonly SemanticSuggestion[] }
  | { type: 'view-options-changed'; viewOptions: ArchitecturalViewOptions }
  | {
      type: 'space-architecture-changed';
      floorId: string;
      spaceId: string;
      overrides: SpaceArchitecturalOverrides | null;
    }
  | {
      type: 'floor-architecture-changed';
      floorId: string;
      defaults: FloorArchitecturalDefaults | null;
    };

export type WayfinderEditorEventListener = (event: WayfinderEditorEvent) => void;

export interface WayfinderEditorOptions {
  planExtent?: number;
  /** SDK → tenant → bu değer; yalnız önizleme oturumu. */
  previewViewOptions?: PartialArchitecturalViewOptions;
}

export interface BackgroundChangeOptions { spaces?: 'keep' | 'clear' }

export type DetectionMode = 'store' | 'service' | 'general' | 'color-region' | 'line-boundary';
export type PlanImageKind = 'colored-fill' | 'grayscale-line' | 'uncertain';
export type DetectorPreference = 'auto' | 'color' | 'line';
export interface PlanImageAnalysis { kind: PlanImageKind; colorDiversity: number; averageChroma: number; grayscaleRatio: number }
export type DetectionConfidence = 'high' | 'review' | 'low';
export type EditorTool = 'select' | 'polygon' | 'rectangle' | 'ellipse' | 'separation-line' | 'text-label' | 'pan';
export type EditorDrawingRole='space'|'floor-footprint'|'walkable'|'common-area'|'void'|'restricted'|'service';
export type EditorLayerId='footprint'|'walkable'|'spaces'|'service'|'voids'|'walls'|'candidates'|'texts';
export interface EditorLayerState { visible:boolean; locked:boolean }
export interface SeparationLine { id: string; floorId: string; start: Point2D; end: Point2D; source: 'manual' | 'suggested' }

export type DetectedTextSource = 'vector' | 'ocr' | 'manual';
export type SemanticSuggestionStatus = 'pending' | 'accepted' | 'rejected' | 'ambiguous';
export type SemanticTargetKind = 'space' | 'poi' | 'connector';

export interface BoundingBox2D { x: number; y: number; width: number; height: number }

export interface DetectedText {
  id: string;
  text: string;
  normalizedText: string;
  boundingBox: BoundingBox2D;
  centerPoint: Point2D;
  confidence: number;
  source: DetectedTextSource;
  floorId: string;
}

export interface SemanticSuggestion {
  id: string;
  textId: string;
  candidateId?: string;
  spaceId?: string;
  suggestedType: string | null;
  suggestedLabel: string | null;
  confidence: number;
  reasons: readonly string[];
  status: SemanticSuggestionStatus;
  kind: SemanticTargetKind;
  visitorVisible: boolean;
}

export interface SemanticWarning {
  id: string;
  type: 'multi-label-geometry';
  message: string;
  spaceId?: string;
  candidateId?: string;
  textIds: readonly string[];
  action?: 'separation-line';
}

export interface TextDictionaryEntry {
  patterns: readonly string[];
  type: string;
  kind?: SemanticTargetKind;
  visitorVisible?: boolean;
  /** Genel tür etiketi (ör. MAĞAZA); space label olarak kullanılmaz. */
  genericLabel?: boolean;
}

export interface TextDictionary {
  entries: readonly TextDictionaryEntry[];
}

export interface TextRecognitionRequest {
  imageData?: ImageData;
  imageUrl?: string;
  planSize: { width: number; height: number };
  imageSize: { width: number; height: number };
  floorId: string;
}

/** Sağlayıcının döndürdüğü ham OCR/metin sonucu; editor id ve normalize üretir. */
export interface RecognizedTextInput {
  text: string;
  boundingBox: BoundingBox2D;
  centerPoint?: Point2D;
  confidence?: number;
}

export interface TextRecognitionProvider {
  recognize(request: TextRecognitionRequest): Promise<readonly RecognizedTextInput[]>;
}

export interface SvgTextExtractionResult {
  texts: readonly DetectedText[];
  unsupported: readonly string[];
}

export interface AcceptSemanticSuggestionOptions {
  type?: string | null;
  label?: string | null;
  spaceId?: string;
  candidateId?: string;
}

export interface EditorSessionMetadata {
  separationLines: SeparationLine[];
  detectedTexts: DetectedText[];
  semanticSuggestions: SemanticSuggestion[];
  semanticWarnings: SemanticWarning[];
}
export interface DetectionCandidate { id: string; polygon: readonly Point2D[]; pixelArea: number; relativeArea: number; perimeter: number; outerPerimeter?: number; aspectRatio?: number; closureRadius?: number; stabilityScore?: number; boundingBox: { x: number; y: number; width: number; height: number }; meanColor: readonly [number, number, number]; colorVariance: number; touchesImageBoundary: boolean; compactness: number; confidenceScore: number; confidence: DetectionConfidence; rejectionReasons: readonly string[] }
export interface DetectionRequest { mode: Exclude<DetectionMode, 'color-region' | 'line-boundary'>; detectorPreference?: DetectorPreference; samplePoint?: Point2D; sampleRadius?: number; separationLines?: ReadonlyArray<{start:Point2D;end:Point2D}>; colorTolerance: number; automaticTolerance?: boolean; minimumRelativeArea: number; maximumRelativeArea: number; maximumAspectRatio: number; minimumCompactness: number; maximumColorVariance: number; ignoreWhite: boolean; whiteThreshold?: number }
export interface DetectionAttempt { tolerance: number; rawComponentCount: number; high: number; review: number; low: number; qualityScore: number }
export interface DetectionDebugRadius { radius: number; wallMask: Uint8Array; addedMask: Uint8Array; freeMask: Uint8Array; seedMask?: Uint8Array }
export interface DetectionDebugLayers { width: number; height: number; scale: number; radii: DetectionDebugRadius[] }
export interface DetectionResult { rawComponentCount: number; candidates: DetectionCandidate[]; effectiveTolerance: number; attempts: DetectionAttempt[]; selectionReason: string; detectorKind?: 'color-region' | 'line-boundary'; seedPoint?: Point2D; regionFingerprint?: string; suggestedSeparationLine?: {start:Point2D;end:Point2D}; wallComponentCount?: number; freeAreaComponentCount?: number; closureRadiusDistribution?: Record<string, number>; closureAttempts?: Array<{ radius: number; total: number; high: number; review: number; low: number }>; leakingCandidateCount?: number; processingTimeMs?: number; debugLayers?: DetectionDebugLayers; sample?: { mean: [number, number, number]; variance: number; point?: Point2D } }
export interface RegionDetectionOptions { colorTolerance: number; minimumArea: number; ignoreWhite: boolean; whiteThreshold?: number }
