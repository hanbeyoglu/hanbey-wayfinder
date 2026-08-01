import type { MapDocument, MapSpace, Point2D } from '../types';

export interface EditorSpace extends MapSpace {
  type: string;
  externalStoreId?: string;
}

export type EditorSpaceUpdate = Partial<Pick<EditorSpace, 'id' | 'label' | 'type' | 'categoryId' | 'externalStoreId' | 'height'>>;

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
  | { type: 'document-changed'; document: MapDocument };

export type WayfinderEditorEventListener = (event: WayfinderEditorEvent) => void;

export interface WayfinderEditorOptions {
  planExtent?: number;
}

export interface BackgroundChangeOptions { spaces?: 'keep' | 'clear' }

export type DetectionMode = 'store' | 'service' | 'general' | 'color-region' | 'line-boundary';
export type PlanImageKind = 'colored-fill' | 'grayscale-line' | 'uncertain';
export type DetectorPreference = 'auto' | 'color' | 'line';
export interface PlanImageAnalysis { kind: PlanImageKind; colorDiversity: number; averageChroma: number; grayscaleRatio: number }
export type DetectionConfidence = 'high' | 'review' | 'low';
export type EditorTool = 'select' | 'polygon' | 'rectangle' | 'ellipse' | 'separation-line' | 'pan';
export interface SeparationLine { id: string; floorId: string; start: Point2D; end: Point2D; source: 'manual' | 'suggested' }
export interface EditorSessionMetadata { separationLines: SeparationLine[] }
export interface DetectionCandidate { id: string; polygon: readonly Point2D[]; pixelArea: number; relativeArea: number; perimeter: number; outerPerimeter?: number; aspectRatio?: number; closureRadius?: number; stabilityScore?: number; boundingBox: { x: number; y: number; width: number; height: number }; meanColor: readonly [number, number, number]; colorVariance: number; touchesImageBoundary: boolean; compactness: number; confidenceScore: number; confidence: DetectionConfidence; rejectionReasons: readonly string[] }
export interface DetectionRequest { mode: Exclude<DetectionMode, 'color-region' | 'line-boundary'>; detectorPreference?: DetectorPreference; samplePoint?: Point2D; sampleRadius?: number; separationLines?: ReadonlyArray<{start:Point2D;end:Point2D}>; colorTolerance: number; automaticTolerance?: boolean; minimumRelativeArea: number; maximumRelativeArea: number; maximumAspectRatio: number; minimumCompactness: number; maximumColorVariance: number; ignoreWhite: boolean; whiteThreshold?: number }
export interface DetectionAttempt { tolerance: number; rawComponentCount: number; high: number; review: number; low: number; qualityScore: number }
export interface DetectionDebugRadius { radius: number; wallMask: Uint8Array; addedMask: Uint8Array; freeMask: Uint8Array; seedMask?: Uint8Array }
export interface DetectionDebugLayers { width: number; height: number; scale: number; radii: DetectionDebugRadius[] }
export interface DetectionResult { rawComponentCount: number; candidates: DetectionCandidate[]; effectiveTolerance: number; attempts: DetectionAttempt[]; selectionReason: string; detectorKind?: 'color-region' | 'line-boundary'; seedPoint?: Point2D; regionFingerprint?: string; suggestedSeparationLine?: {start:Point2D;end:Point2D}; wallComponentCount?: number; freeAreaComponentCount?: number; closureRadiusDistribution?: Record<string, number>; closureAttempts?: Array<{ radius: number; total: number; high: number; review: number; low: number }>; leakingCandidateCount?: number; processingTimeMs?: number; debugLayers?: DetectionDebugLayers; sample?: { mean: [number, number, number]; variance: number; point?: Point2D } }
export interface RegionDetectionOptions { colorTolerance: number; minimumArea: number; ignoreWhite: boolean; whiteThreshold?: number }
