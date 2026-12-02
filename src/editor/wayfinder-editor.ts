import type { FloorArchitecturalDefaults, FloorSurface, MapDocument, MapWall, Point2D, PolygonGeometry, SpaceArchitecturalOverrides } from '../types';
import {
  DEFAULT_ARCHITECTURAL_VIEW_OPTIONS,
  mergeViewOptions,
  type ArchitecturalViewOptions,
  type PartialArchitecturalViewOptions
} from '../architectural-view-options';
import {
  ARCH_WALL_HEIGHT_MAX,
  ARCH_WALL_HEIGHT_MIN,
  ARCH_WALL_THICKNESS_MAX,
  ARCH_WALL_THICKNESS_MIN
} from '../architectural-overrides';
import { screenPointToPlan, naturalSizeToPlanSize, type PlanSize } from './coordinates';
import { ColorRegionDetector, detectRegions as findRegions, sampleImageColor } from './detect-regions';
import { EditorState } from './editor-state';
import { extractSvgTexts } from './extract-svg-text';
import { LineBoundaryDetector } from './line-boundary-detector';
import { analyzePlanImage } from './plan-analysis';
import { TextLayerState } from './text-layer';
import type { AcceptSemanticSuggestionOptions, BackgroundChangeOptions, DetectedText, DetectionCandidate, DetectionRequest, DetectionResult, EditorBackground, EditorBackgroundSource, EditorSessionMetadata, EditorSpace, EditorSpaceUpdate, EditorTool, PlanImageAnalysis, RecognizedTextInput, RegionDetectionOptions, SemanticSuggestion, SeparationLine, TextDictionaryEntry, TextRecognitionProvider, WayfinderEditorEvent, WayfinderEditorEventListener, WayfinderEditorOptions } from './types';

const SVG_NS = 'http://www.w3.org/2000/svg';

interface BackgroundRecord extends EditorBackground {
  objectUrl: boolean;
  planSize: PlanSize;
  imageData?: ImageData;
  analysis?: PlanImageAnalysis;
}

export class WayfinderEditor {
  private readonly state = new EditorState();
  private readonly listeners = new Set<WayfinderEditorEventListener>();
  private readonly backgrounds = new Map<string, BackgroundRecord>();
  private readonly root = document.createElement('div');
  private readonly svg = document.createElementNS(SVG_NS, 'svg');
  private readonly inspector = document.createElement('div');
  private readonly options: { planExtent: number; previewViewOptions?: PartialArchitecturalViewOptions };
  private drawingActive = false;
  private destroyed = false;
  private planSize: PlanSize = { width: 100, height: 100 };
  private view = { x: 0, y: 0, width: 100, height: 100 };
  private candidates: DetectionCandidate[] = [];
  private rejectedCandidateIds = new Set<string>();
  private selectedCandidateId: string | null = null;
  private visibleConfidences = new Set(['high']);
  private detectionDebug = false;
  private debugLayersVisible = new Set<string>();
  private debugRadius = 0;
  private drag: { spaceId: string; vertexIndex: number } | null = null;
  private candidateDrag: { candidateId: string; vertexIndex: number } | null = null;
  private pan: { x: number; y: number; viewX: number; viewY: number } | null = null;
  private scaleCalibration: { meters: number; points: Array<readonly [number, number]> } | null = null;
  private tool: EditorTool = 'select';
  private shapeDraft: { tool: 'rectangle' | 'ellipse'; start: readonly [number, number]; current: readonly [number, number]; constrain: boolean } | null = null;
  private detectionSampling: Omit<DetectionRequest, 'samplePoint'> | null = null;
  private lineSampling: Omit<DetectionRequest, 'samplePoint'> | null = null;
  private lastSeedCoordinates: { plan: Point2D; pixel: Point2D } | null = null;
  private lastDetectionRequest: Omit<DetectionRequest, 'samplePoint'> | null = null;
  private detectionMarker: Point2D | null = null;
  private detectionLoading = false;
  private lastDetectionResult: DetectionResult | null = null;
  private selectedSample: DetectionResult['sample'] | null = null;
  private detectionError: string | null = null;
  private seedHistory: Array<{plan:Point2D;pixel:Point2D;fingerprint:string;candidate:DetectionCandidate}> = [];
  private separationLines: SeparationLine[] = [];
  private separationDraft: {start:Point2D;current:Point2D;constrain:boolean}|null=null;
  private separationDrag:{id:string;last:Point2D;before:SeparationLine[]}|null=null;
  private selectedSeparationId:string|null=null;
  private separationUndo: SeparationLine[][]=[];
  private separationRedo: SeparationLine[][]=[];
  private suggestedLine:{start:Point2D;end:Point2D}|null=null;
  private drawingRole:'space'|'floor-footprint'|'walkable'|'common-area'|'void'|'restricted'|'service'='space';
  private readonly layerState=new Map<string,{visible:boolean;locked:boolean}>();
  private readonly textLayer = new TextLayerState();
  private textDrag: { textId: string; last: Point2D; originCenter: Point2D; originBox: DetectedText['boundingBox'] } | null = null;
  private acceptSuggestionUndo: Array<{ previous: SemanticSuggestion; touchedDocument: boolean }> = [];
  private lastSvgUnsupported: string[] = [];
  private historyLane: Array<'text' | 'separation' | 'document' | 'accept'> = [];
  /** Oturum önizleme görünümü — MapDocument’e yazılmaz. */
  private previewViewOptions: ArchitecturalViewOptions;

  constructor(private readonly container: HTMLElement, options: WayfinderEditorOptions = {}) {
    this.options = { planExtent: options.planExtent ?? 100, previewViewOptions: options.previewViewOptions };
    this.previewViewOptions = mergeViewOptions(
      DEFAULT_ARCHITECTURAL_VIEW_OPTIONS,
      {
        roofs: { mode: 'hidden' },
        units: { wallsVisible: true, wallHeight: 1, wallThickness: 0.14 },
        labels: { mode: 'adaptive' },
        floorPlate: { borderVisible: true },
        shadows: { enabled: true }
      },
      options.previewViewOptions
    );
    this.root.className = 'wayfinder-editor';
    this.root.tabIndex = 0;
    this.root.innerHTML = `
      <div class="wayfinder-editor__toolbar" role="toolbar" aria-label="Harita düzenleme araçları">
        <button type="button" data-tool="select">Seç</button><button type="button" data-tool="polygon">Poligon</button><button type="button" data-tool="rectangle">Dikdörtgen</button><button type="button" data-tool="ellipse">Elips</button><button type="button" data-tool="separation-line">Ayırma çizgisi</button><button type="button" data-tool="text-label">Metin etiketi</button><button type="button" data-tool="pan">Taşı</button>
        <button type="button" data-action="finish" aria-label="Poligonu tamamla">Tamamla</button>
        <button type="button" data-action="cancel" aria-label="Çizimi iptal et">İptal</button>
        <span class="wayfinder-editor__toolbar-spacer"></span>
        <button type="button" data-action="undo" aria-label="Son işlemi geri al">Geri al</button>
        <button type="button" data-action="redo" aria-label="İşlemi yinele">Yinele</button>
        <button type="button" data-action="delete" class="is-danger" aria-label="Seçili alanı sil">Sil</button>
      </div>
      <details class="wayfinder-editor__layers"><summary>Katmanlar</summary>
        <label><input type="checkbox" data-layer="spaces" checked> Mağazalar</label>
        <label><input type="checkbox" data-layer="candidates" checked> Algılama adayları</label>
        <label><input type="checkbox" data-layer="texts" checked> Metinler</label>
        <span>Kat sınırı · Yürünebilir alan · Servis alanları · Galeri boşlukları · Duvarlar</span>
        <div class="wayfinder-editor__floor-arch" data-floor-arch></div>
      </details>
      <div class="wayfinder-editor__guide" role="status"></div>
      <div class="wayfinder-editor__workspace">
        <div class="wayfinder-editor__surface-wrap"></div>
        <aside class="wayfinder-editor__inspector" aria-label="Selected area properties"></aside>
      </div>`;
    this.svg.classList.add('wayfinder-editor__surface');
    this.svg.setAttribute('role', 'application');
    this.svg.setAttribute('aria-label', 'Floor plan polygon editor');
    this.svg.setAttribute('preserveAspectRatio', 'none');
    this.root.querySelector('.wayfinder-editor__surface-wrap')!.append(this.svg);
    this.inspector = this.root.querySelector('.wayfinder-editor__inspector')!;
    this.container.append(this.root);
    this.root.addEventListener('click', this.onClick);
    this.root.addEventListener('change', this.onChange);
    this.root.addEventListener('keydown', this.onKeyDown);
    this.svg.addEventListener('pointerdown', this.onSurfacePointerDown);
    this.svg.addEventListener('pointermove', this.onPointerMove);
    this.svg.addEventListener('pointerup', this.onPointerUp);
    this.svg.addEventListener('wheel', this.onWheel, { passive: false });
    this.render();
  }

  load(document: MapDocument): void {
    this.assertActive();
    for (const background of this.backgrounds.values()) if (background.objectUrl) URL.revokeObjectURL(background.url);
    this.backgrounds.clear();
    this.state.load(document);
    this.textLayer.clear();
    this.acceptSuggestionUndo = [];
    this.historyLane = [];
    this.lastSvgUnsupported = [];
    this.drawingActive = false;
    this.applyFloorBackground();
    this.render();
    this.emit({ type: 'loaded', mapId: document.mapId });
  }

  setFloor(floorId: string): void {
    this.assertActive();
    this.state.setFloor(floorId);
    this.drawingActive = false;
    this.applyFloorBackground();
    this.render();
    this.emit({ type: 'floor-changed', floorId });
    this.emit({ type: 'selection-changed', spaceId: null });
  }

  async setBackground(source: EditorBackgroundSource, options: BackgroundChangeOptions = {}): Promise<void> {
    this.assertActive();
    if (!this.state.floorId) throw new Error('Load a map document first.');
    const floorId = this.state.floorId;
    const record = source instanceof File ? await this.backgroundFromFile(source) : this.backgroundFromDescriptor(source);
    if (this.destroyed) { if (record.objectUrl) URL.revokeObjectURL(record.url); return; }
    const previous = this.backgrounds.get(floorId);
    if (previous?.objectUrl) URL.revokeObjectURL(previous.url);
    this.backgrounds.set(floorId, record);
    if (options.spaces === 'clear') this.state.clearFloorSpaces();
    this.candidates = [];
    this.applyFloorBackground();
    this.render();
    this.emit({ type: 'background-changed', floorId, name: record.name ?? null });
    if (options.spaces === 'clear') this.emitDocumentChange();
  }

  async detectRegions(options: RegionDetectionOptions): Promise<readonly DetectionCandidate[]> {
    this.assertActive();
    const background = this.state.floorId ? this.backgrounds.get(this.state.floorId) : undefined;
    if (!background?.imageData) throw new Error('Otomatik algılama yalnız PNG/JPEG planlarda kullanılabilir.');
    return this.detectRegionsFromImageData(background.imageData, options, background);
  }

  async detectRegionsFromImageData(imageData: ImageData, options: RegionDetectionOptions, dimensions: { width: number; height: number; planSize: PlanSize } = { width: imageData.width, height: imageData.height, planSize: this.planSize }): Promise<readonly DetectionCandidate[]> {
    this.assertActive();
    const found = await findRegions(imageData, options);
    const scaleX = dimensions.planSize.width / dimensions.width, scaleY = dimensions.planSize.height / dimensions.height;
    this.candidates = found.map((candidate) => ({ ...candidate, polygon: candidate.polygon.map(([x, y]) => [x * scaleX, y * scaleY]) })); this.rejectedCandidateIds.clear();
    this.render();
    return structuredClone(this.candidates);
  }

  async detectColorRegions(request: DetectionRequest): Promise<DetectionResult> {
    const background = this.state.floorId ? this.backgrounds.get(this.state.floorId) : undefined;
    if (!background?.imageData) throw new Error('Otomatik algılama yalnız PNG/JPEG planlarda kullanılabilir.');
    const result = await new ColorRegionDetector().detect(background.imageData, request), scaleX = background.planSize.width / background.width, scaleY = background.planSize.height / background.height;
    this.candidates = result.candidates.map((candidate) => ({ ...candidate, polygon: candidate.polygon.map(([x, y]) => [x * scaleX, y * scaleY]) })); this.rejectedCandidateIds.clear(); this.selectedCandidateId = null; this.lastDetectionResult = result; this.detectionLoading = false; this.render();
    const scaled = { ...result, candidates: structuredClone(this.candidates) }; this.emit({ type: 'detection-completed', result: scaled }); return scaled;
  }
  async detectLineRegions(request: DetectionRequest): Promise<DetectionResult> {
    const background=this.state.floorId?this.backgrounds.get(this.state.floorId):undefined;if(!background?.imageData)throw new Error('Çizgi sınırı algılama yalnız PNG/JPEG planlarda kullanılabilir.');
    const scaleX=background.planSize.width/background.width,scaleY=background.planSize.height/background.height,effectiveRequest={...request,separationLines:this.separationLines.filter(({floorId})=>floorId===this.state.floorId).map(({start,end})=>({start:[start[0]/scaleX,start[1]/scaleY] as Point2D,end:[end[0]/scaleX,end[1]/scaleY] as Point2D}))},result=await new LineBoundaryDetector().detect(background.imageData,effectiveRequest),rawCandidate=result.candidates[0];
    if(request.samplePoint&&rawCandidate&&this.lastSeedCoordinates){const radius=result.effectiveTolerance,mask=result.debugLayers?.radii.find((item)=>item.radius===radius)?.seedMask,fingerprint=this.regionMaskFingerprint(mask),collision=this.seedHistory.find((entry)=>Math.hypot(entry.pixel[0]-request.samplePoint![0],entry.pixel[1]-request.samplePoint![1])>20&&(entry.fingerprint===fingerprint||this.candidateIoU(entry.candidate,rawCandidate)>.82));if(collision){rawCandidate.confidence='review';rawCandidate.confidenceScore=Math.min(rawCandidate.confidenceScore,.65);rawCandidate.rejectionReasons=[...rawCandidate.rejectionReasons,'Bu alan başka bir seçimle birleşiyor; açık cephe veya eksik sınır olabilir.'];result.selectionReason='Bu alan başka bir seçimle birleşiyor; açık cephe veya eksik sınır olabilir.';const mx=(collision.plan[0]+this.lastSeedCoordinates.plan[0])/2,my=(collision.plan[1]+this.lastSeedCoordinates.plan[1])/2,dx=this.lastSeedCoordinates.plan[0]-collision.plan[0],dy=this.lastSeedCoordinates.plan[1]-collision.plan[1],length=Math.min(12,Math.hypot(dx,dy)*.35),normal=Math.hypot(dx,dy)||1;this.suggestedLine={start:[mx-dy/normal*length/2,my+dx/normal*length/2],end:[mx+dy/normal*length/2,my-dx/normal*length/2]};}if(!this.seedHistory.some((entry)=>entry.fingerprint===fingerprint))this.seedHistory.push({plan:this.lastSeedCoordinates.plan,pixel:request.samplePoint,fingerprint,candidate:structuredClone(rawCandidate)});}
    this.candidates=result.candidates.map((candidate)=>({...candidate,polygon:candidate.polygon.map(([x,y])=>[x*scaleX,y*scaleY])}));if(request.samplePoint)this.visibleConfidences=new Set(['high','review','low']);this.debugRadius=result.effectiveTolerance;this.rejectedCandidateIds.clear();this.selectedCandidateId=this.candidates[0]?.id??null;this.lastDetectionResult=result;this.detectionLoading=false;this.detectionError=result.candidates.length?null:result.selectionReason;this.render();const scaled={...result,candidates:structuredClone(this.candidates)};this.emit({type:'detection-completed',result:scaled});return scaled;
  }
  get planAnalysis(): PlanImageAnalysis | null { const background = this.state.floorId ? this.backgrounds.get(this.state.floorId) : undefined; return background?.analysis ? structuredClone(background.analysis) : null; }
  async startDetection(request: Omit<DetectionRequest, 'samplePoint'>): Promise<DetectionResult | null> { this.lastDetectionRequest = request; this.detectionError=null; const analysis = this.planAnalysis, useLine = request.detectorPreference === 'line' || request.detectorPreference !== 'color' && analysis?.kind === 'grayscale-line'; if (useLine) { this.startLineSeedSelection(request); return null; } if (request.mode === 'general') return this.detectColorRegions(request); this.detectionSampling = request; this.detectionMarker = null; this.selectedSample = null; this.lastDetectionResult = null; this.svg.classList.add('is-sampling'); this.render(); return null; }
  startLineSeedSelection(request: Omit<DetectionRequest,'samplePoint'>): void { this.lastDetectionRequest=request;this.lineSampling=request;this.detectionSampling=null;this.candidates=[];this.lastDetectionResult=null;this.lastSeedCoordinates=null;this.detectionMarker=null;this.detectionError=null;this.svg.classList.add('is-sampling');this.render(); }
  async scanEntirePlan(request: Omit<DetectionRequest,'samplePoint'> = this.lastDetectionRequest!): Promise<DetectionResult>{if(!request)throw new Error('Önce çizgi algılama ayarlarını başlatın.');this.lastDetectionRequest=request;this.lineSampling=null;this.detectionLoading=true;this.svg.classList.remove('is-sampling');this.render();return this.detectLineRegions(request);}
  repeatSampleSelection(): void { if (!this.lastDetectionRequest) throw new Error('Önce mağaza algılamasını başlatın.'); this.detectionSampling = this.lastDetectionRequest; this.candidates = []; this.rejectedCandidateIds.clear(); this.detectionMarker = null; this.selectedSample = null; this.lastDetectionResult = null; this.detectionLoading = false; this.svg.classList.add('is-sampling'); this.render(); }

  acceptCandidate(candidateId: string, properties: Pick<EditorSpaceUpdate, 'type' | 'categoryId' | 'label'> = {}): void {
    const candidate = this.candidates.find(({ id }) => id === candidateId); if (!candidate) throw new Error(`Unknown candidateId "${candidateId}".`);
    const space = this.state.addSpace(candidate.polygon, properties); this.candidates = this.candidates.filter(({ id }) => id !== candidateId);
    this.render(); this.emit({ type: 'space-created', space }); this.emitDocumentChange();
  }
  rejectCandidate(candidateId: string): void { this.rejectedCandidateIds.add(candidateId); this.selectedCandidateId = null; this.render(); }
  clearDetection(includeSeparationLines=false): void { this.candidates = []; this.rejectedCandidateIds.clear(); this.selectedCandidateId = null; this.lastDetectionResult = null; this.selectedSample = null; this.detectionMarker = null;this.seedHistory=[];if(includeSeparationLines){this.separationUndo.push(structuredClone(this.separationLines));this.separationLines=[];this.selectedSeparationId=null;} this.render(); }
  setCandidateConfidenceFilter(confidences: ReadonlyArray<DetectionCandidate['confidence']>): void { this.visibleConfidences = new Set(confidences); this.render(); }
  acceptAllCandidates(): void { const visible = this.visibleCandidates; if (visible.length > 100) throw new Error('100’den fazla aday topluca onaylanamaz. Filtreleri daraltın.'); for (const id of visible.map(({ id }) => id)) this.acceptCandidate(id); }
  get detectionCandidates(): readonly DetectionCandidate[] { return structuredClone(this.candidates.filter(({ id }) => !this.rejectedCandidateIds.has(id))); }
  private get visibleCandidates(): DetectionCandidate[] { return this.layerState.get('candidates')?.visible===false?[]:this.candidates.filter(({ id, confidence }) => !this.rejectedCandidateIds.has(id) && this.visibleConfidences.has(confidence)); }
  setScaleCalibration(pointA: readonly [number, number], pointB: readonly [number, number], meters: number): number { const value = this.state.setFloorScale(pointA, pointB, meters); this.emitDocumentChange(); this.render(); return value; }
  setDrawingRole(role:'space'|'floor-footprint'|'walkable'|'common-area'|'void'|'restricted'|'service'):void{this.drawingRole=role;}
  setLayerVisibility(layer:string,visible:boolean):void{this.layerState.set(layer,{visible,locked:this.layerState.get(layer)?.locked??false});this.render();}
  setLayerLocked(layer:string,locked:boolean):void{this.layerState.set(layer,{locked,visible:this.layerState.get(layer)?.visible??true});this.render();}
  setFloorFootprint(geometry:PolygonGeometry):void{this.state.setFloorFootprint(geometry);this.emitDocumentChange();this.render();}
  addSurface(surface:FloorSurface):void{this.state.addSurface(surface);this.emitDocumentChange();this.render();}
  addVoid(geometry:PolygonGeometry):void{this.state.addVoid(geometry);this.emitDocumentChange();this.render();}
  addWall(wall:MapWall):void{this.state.addWall(wall);this.emitDocumentChange();this.render();}
  startScaleCalibration(meters: number): void { if (!Number.isFinite(meters) || meters <= 0) throw new Error('Mesafe pozitif olmalıdır.'); this.scaleCalibration = { meters, points: [] }; this.render(); }

  startPolygon(): void {
    this.assertActive();
    const layer=this.drawingRole==='floor-footprint'?'footprint':this.drawingRole==='void'?'voids':this.drawingRole==='space'?'spaces':this.drawingRole==='walkable'||this.drawingRole==='common-area'?'walkable':'service';if(this.layerState.get(layer)?.locked)throw new Error('Bu katman kilitli; çizim için kilidi açın.');
    this.state.startPolygon();
    this.drawingActive = true;
    this.tool = 'polygon';
    this.render();
    this.emitDrawing();
  }

  finishPolygon(): void {
    this.assertActive();
    if (!this.drawingActive) throw new Error('Start polygon drawing first.');
    if(this.drawingRole!=='space'){const outer=structuredClone(this.state.drawing);if(outer.length<3)throw new Error('A polygon needs at least 3 points.');const geometry={outer,holes:[]};if(this.drawingRole==='floor-footprint')this.state.setFloorFootprint(geometry);else if(this.drawingRole==='void')this.state.addVoid(geometry);else this.state.addSurface({id:`surface-${Date.now()}`,floorId:this.state.floorId!,type:this.drawingRole,geometry});this.state.cancelDrawing();this.drawingActive=false;this.render();this.emitDocumentChange();return;}
    const space = this.state.finishPolygon();
    this.drawingActive = false;
    this.render();
    this.emit({ type: 'space-created', space });
    this.emit({ type: 'selection-changed', spaceId: space.id });
    this.emitDocumentChange();
  }

  cancelDrawing(): void {
    this.assertActive();
    this.state.cancelDrawing();
    this.drawingActive = false;
    this.shapeDraft = null;
    this.render();
    this.emitDrawing();
  }

  selectSpace(spaceId: string | null): void {
    this.assertActive();
    if(spaceId&&this.layerState.get('spaces')?.locked)return;
    this.state.selectSpace(spaceId);
    this.render();
    this.emit({ type: 'selection-changed', spaceId });
  }

  updateSpace(spaceId: string, update: EditorSpaceUpdate): void {
    this.assertActive();
    const space = this.state.updateSpace(spaceId, update);
    this.render();
    this.emit({ type: 'space-updated', space });
    if (space.id !== spaceId) this.emit({ type: 'selection-changed', spaceId: space.id });
    if (update.architectural !== undefined) {
      this.emit({
        type: 'space-architecture-changed',
        floorId: space.floorId,
        spaceId: space.id,
        overrides: space.architectural ?? null
      });
    }
    this.emitDocumentChange();
  }

  setSpaceArchitecture(spaceId: string, overrides: SpaceArchitecturalOverrides | null): void {
    this.updateSpace(spaceId, { architectural: overrides });
  }

  setFloorArchitecture(floorId: string, defaults: FloorArchitecturalDefaults | null): void {
    this.assertActive();
    const floor = this.state.setFloorArchitecture(floorId, defaults);
    this.render();
    this.emit({
      type: 'floor-architecture-changed',
      floorId,
      defaults: floor.architectural ?? null
    });
    this.emitDocumentChange();
  }

  setPreviewViewOptions(partial: PartialArchitecturalViewOptions): void {
    this.assertActive();
    this.previewViewOptions = mergeViewOptions(this.previewViewOptions, partial);
    this.emit({ type: 'view-options-changed', viewOptions: structuredClone(this.previewViewOptions) });
  }

  getPreviewViewOptions(): ArchitecturalViewOptions {
    return structuredClone(this.previewViewOptions);
  }

  deleteSpace(spaceId = this.state.selectedSpaceId): void {
    this.assertActive();
    if (this.textLayer.selectedTextId) {
      this.removeDetectedText(this.textLayer.selectedTextId);
      return;
    }
    if(this.selectedSeparationId){this.separationUndo.push(structuredClone(this.separationLines));this.separationRedo=[];this.separationLines=this.separationLines.filter(({id})=>id!==this.selectedSeparationId);this.selectedSeparationId=null;this.render();void this.rerunSelectedSeed();return;}
    if (!spaceId) return;
    this.state.deleteSpace(spaceId);
    this.render();
    this.emit({ type: 'space-deleted', spaceId });
    this.emit({ type: 'selection-changed', spaceId: null });
    this.emitDocumentChange();
  }

  undo(): void {
    this.assertActive();
    const lane = this.historyLane.pop();
    if (lane === 'text' || (!lane && this.textLayer.canUndo)) {
      if (this.textLayer.undo()) { this.render(); this.emitTexts(); }
      return;
    }
    if (lane === 'separation' || (!lane && this.separationUndo.length)) {
      const separation = this.separationUndo.pop();
      if (separation) { this.separationRedo.push(structuredClone(this.separationLines)); this.separationLines = separation; this.render(); }
      return;
    }
    if (lane === 'accept') {
      const accept = this.acceptSuggestionUndo.pop();
      if (accept?.touchedDocument) {
        this.state.undo();
        this.textLayer.restoreSuggestion(accept.previous);
        this.render();
        this.emitDocumentChange();
        this.emitTexts();
        return;
      }
      if (accept) {
        this.textLayer.restoreSuggestion(accept.previous);
        this.render();
        this.emitTexts();
      }
      return;
    }
    if (lane === 'document' || this.state.canUndo) {
      if (this.state.undo()) { this.render(); this.emitDocumentChange(); }
    }
  }
  redo(): void {
    this.assertActive();
    if (this.textLayer.canRedo) { this.textLayer.redo(); this.historyLane.push('text'); this.render(); this.emitTexts(); return; }
    const separation = this.separationRedo.pop();
    if (separation) { this.separationUndo.push(structuredClone(this.separationLines)); this.separationLines = separation; this.historyLane.push('separation'); this.render(); return; }
    if (this.state.redo()) { this.historyLane.push('document'); this.render(); this.emitDocumentChange(); }
  }
  exportDocument(): MapDocument { this.assertActive(); return this.state.exportDocument(); }
  exportSessionMetadata(): EditorSessionMetadata {
    return {
      separationLines: structuredClone(this.separationLines),
      detectedTexts: structuredClone(this.textLayer.texts),
      semanticSuggestions: structuredClone(this.textLayer.suggestions),
      semanticWarnings: structuredClone(this.textLayer.warnings)
    };
  }

  setTextRecognitionProvider(provider: TextRecognitionProvider | null): void {
    this.assertActive();
    this.textLayer.setProvider(provider);
  }

  setTextDictionary(entries: readonly TextDictionaryEntry[], replace = false): void {
    this.assertActive();
    this.textLayer.setDictionary(entries, replace);
  }

  async recognizeText(): Promise<readonly DetectedText[]> {
    this.assertActive();
    if (!this.textLayer.provider) return [];
    const floorId = this.state.floorId;
    if (!floorId) throw new Error('Load a map document first.');
    const background = this.backgrounds.get(floorId);
    if (!background) throw new Error('Metin tanıma için bir plan yükleyin.');
    const texts = await this.textLayer.recognize({
      imageData: background.imageData,
      imageUrl: background.url,
      planSize: background.planSize,
      imageSize: { width: background.width, height: background.height },
      floorId
    });
    this.historyLane.push('text');
    this.matchTexts();
    this.render();
    this.emitTexts();
    return texts;
  }

  setDetectedTexts(inputs: readonly RecognizedTextInput[], source: DetectedText['source'] = 'ocr'): readonly DetectedText[] {
    this.assertActive();
    if (!this.state.floorId) throw new Error('Load a map document first.');
    const texts = this.textLayer.setDetectedTexts(inputs, this.state.floorId, source);
    this.historyLane.push('text');
    this.matchTexts();
    this.render();
    this.emitTexts();
    return texts;
  }

  addManualText(point: Point2D, text: string): DetectedText {
    this.assertActive();
    if (!this.state.floorId) throw new Error('Load a map document first.');
    const detected = this.textLayer.addManualText(point, text, this.state.floorId);
    this.historyLane.push('text');
    this.matchTexts();
    this.render();
    this.emitTexts();
    return detected;
  }

  updateDetectedText(textId: string, update: Partial<Pick<DetectedText, 'text' | 'centerPoint' | 'boundingBox' | 'confidence'>>): DetectedText {
    this.assertActive();
    const updated = this.textLayer.updateDetectedText(textId, update);
    this.historyLane.push('text');
    this.matchTexts();
    this.render();
    this.emitTexts();
    return updated;
  }

  removeDetectedText(textId: string): void {
    this.assertActive();
    this.textLayer.removeDetectedText(textId);
    this.historyLane.push('text');
    this.render();
    this.emitTexts();
  }

  matchTexts(): { suggestions: readonly SemanticSuggestion[]; warnings: EditorSessionMetadata['semanticWarnings'] } {
    this.assertActive();
    const result = this.textLayer.matchTexts(this.candidates.filter(({ id }) => !this.rejectedCandidateIds.has(id)), this.state.visibleSpaces, this.state.floorId);
    this.emit({ type: 'semantic-suggestions-changed', suggestions: result.suggestions });
    return result;
  }

  acceptSemanticSuggestion(suggestionId: string, options: AcceptSemanticSuggestionOptions = {}): void {
    this.assertActive();
    const { spaceUpdate, previous } = this.textLayer.acceptSuggestion(suggestionId, options, false);
    let touchedDocument = false;
    if (spaceUpdate.spaceId) {
      const update: EditorSpaceUpdate = {};
      if (spaceUpdate.type) update.type = spaceUpdate.type;
      if (spaceUpdate.label) update.label = spaceUpdate.label;
      if (Object.keys(update).length) {
        this.updateSpace(spaceUpdate.spaceId, update);
        touchedDocument = true;
      }
    } else if (spaceUpdate.candidateId) {
      const properties: Pick<EditorSpaceUpdate, 'type' | 'label'> = {};
      if (spaceUpdate.type) properties.type = spaceUpdate.type;
      if (spaceUpdate.label) properties.label = spaceUpdate.label;
      this.acceptCandidate(spaceUpdate.candidateId, properties);
      touchedDocument = true;
    }
    this.acceptSuggestionUndo.push({ previous, touchedDocument });
    this.historyLane.push('accept');
    if (!touchedDocument) this.render();
    this.emitTexts();
  }

  rejectSemanticSuggestion(suggestionId: string): void {
    this.assertActive();
    this.textLayer.rejectSuggestion(suggestionId);
    this.historyLane.push('text');
    this.render();
    this.emitTexts();
  }

  get detectedTexts(): readonly DetectedText[] { return structuredClone(this.textLayer.texts); }
  get semanticSuggestions(): readonly SemanticSuggestion[] { return structuredClone(this.textLayer.suggestions); }
  get svgTextUnsupported(): readonly string[] { return [...this.lastSvgUnsupported]; }

  onEvent(listener: WayfinderEditorEventListener): () => void {
    this.assertActive();
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.root.removeEventListener('click', this.onClick);
    this.root.removeEventListener('change', this.onChange);
    this.root.removeEventListener('keydown', this.onKeyDown);
    this.svg.removeEventListener('pointerdown', this.onSurfacePointerDown);
    this.svg.removeEventListener('pointermove', this.onPointerMove);
    this.svg.removeEventListener('pointerup', this.onPointerUp);
    this.svg.removeEventListener('wheel', this.onWheel);
    for (const background of this.backgrounds.values()) if (background.objectUrl) URL.revokeObjectURL(background.url);
    this.backgrounds.clear();
    this.listeners.clear();
    this.root.remove();
  }

  private readonly onClick = (event: MouseEvent): void => {
    const target = event.target;
    if (!(target instanceof Element)) return;
    const textElement = target.closest<SVGElement>('[data-text-id]');
    if (textElement?.dataset.textId && this.tool === 'select') { this.textLayer.selectedTextId = textElement.dataset.textId; this.selectedSeparationId = null; this.render(); return; }
    const separationElement=target.closest<SVGElement>('[data-separation-id]');if(separationElement?.dataset.separationId){this.selectedSeparationId=separationElement.dataset.separationId;this.render();return;}
    const spaceElement = target.closest<SVGElement>('[data-space-id]');
    if (spaceElement?.dataset.spaceId) { this.textLayer.selectedTextId = null; this.selectSpace(spaceElement.dataset.spaceId); return; }
    const candidateElement = target.closest<SVGElement>('[data-candidate-id]'); if (candidateElement?.dataset.candidateId) { this.selectedCandidateId = candidateElement.dataset.candidateId; this.render(); return; }
    const action = target.closest<HTMLButtonElement>('button[data-action]')?.dataset.action;
    const tool = target.closest<HTMLButtonElement>('button[data-tool]')?.dataset.tool as EditorTool | undefined; if (tool) { this.setTool(tool); return; }
    if (action === 'finish' && this.drawingActive && this.state.drawing.length >= 3) this.finishPolygon();
    if (action === 'cancel') this.cancelDrawing();
    if (action === 'undo') this.undo();
    if (action === 'redo') this.redo();
    if (action === 'delete') this.deleteSpace();
    if (action === 'clear-detection') this.clearDetection(window.confirm('Ayırma çizgileri de temizlensin mi?\n\nTamam: adaylar ve ayırma çizgileri\nİptal: yalnız adaylar'));
    if (action === 'toggle-detection-debug') { this.detectionDebug = !this.detectionDebug; if(this.detectionDebug&&!this.debugLayersVisible.size)this.debugLayersVisible.add('contour'); this.render(); }
    if (action === 'repeat-sample') this.repeatSampleSelection();
    if (action === 'show-low-confidence') this.setCandidateConfidenceFilter(['high', 'review', 'low']);
    if (action === 'repeat-line-seed' && this.lastDetectionRequest) this.startLineSeedSelection(this.lastDetectionRequest);
    if (action === 'scan-similar' && this.lastDetectionRequest) void this.scanEntirePlan(this.lastDetectionRequest);
    if(action==='accept-separation-suggestion'&&this.suggestedLine){const expanded=this.expandedCollisionLine()??this.suggestedLine;this.addSeparationLine(expanded.start,expanded.end,'suggested');this.suggestedLine=null;void this.rerunSelectedSeed();}
    if(action==='split-candidate'){this.setTool('separation-line');this.detectionError='Birleşmiş alanı bölmek için iki sınır noktası arasında çizgi çizin.';}
    if (action === 'accept-all') this.acceptAllCandidates();
    if (action === 'accept-candidate' && target.closest<HTMLButtonElement>('button')?.dataset.candidateId) this.acceptCandidate(target.closest<HTMLButtonElement>('button')!.dataset.candidateId!, { type: this.root.querySelector<HTMLInputElement>('[data-candidate-property="type"]')?.value, categoryId: this.root.querySelector<HTMLSelectElement>('[data-candidate-property="categoryId"]')?.value });
    if (action === 'reject-candidate' && target.closest<HTMLButtonElement>('button')?.dataset.candidateId) this.rejectCandidate(target.closest<HTMLButtonElement>('button')!.dataset.candidateId!);
    if (action === 'match-texts') { this.matchTexts(); this.render(); }
    if (action === 'recognize-text') void this.recognizeText().catch((error: unknown) => { this.detectionError = error instanceof Error ? error.message : 'Metin tanıma başarısız'; this.render(); });
    if (action === 'accept-suggestion' && target.closest<HTMLButtonElement>('button')?.dataset.suggestionId) {
      const id = target.closest<HTMLButtonElement>('button')!.dataset.suggestionId!;
      const type = this.root.querySelector<HTMLInputElement>(`[data-suggestion-type="${id}"]`)?.value;
      const label = this.root.querySelector<HTMLInputElement>(`[data-suggestion-label="${id}"]`)?.value;
      const spaceId = this.root.querySelector<HTMLSelectElement>(`[data-suggestion-space="${id}"]`)?.value || undefined;
      this.acceptSemanticSuggestion(id, {
        type: type === '' ? null : type,
        label: label === '' ? null : label,
        spaceId: spaceId === '__none__' ? undefined : spaceId
      });
    }
    if (action === 'reject-suggestion' && target.closest<HTMLButtonElement>('button')?.dataset.suggestionId) this.rejectSemanticSuggestion(target.closest<HTMLButtonElement>('button')!.dataset.suggestionId!);
    if (action === 'apply-multi-label-warning') { this.setTool('separation-line'); this.detectionError = 'Bu geometri birden fazla bağımsız alan içeriyor olabilir. Ayırma çizgisi çizin.'; this.render(); }
  };

  setTool(tool: EditorTool): void { this.tool = tool; this.shapeDraft = null; if (tool === 'polygon') { this.startPolygon(); return; } if (this.drawingActive) { this.state.cancelDrawing(); this.drawingActive = false; } this.render(); }
  private addSeparationLine(start:Point2D,end:Point2D,source:SeparationLine['source']='manual'):void{if(Math.hypot(end[0]-start[0],end[1]-start[1])<.1){this.detectionError='Ayırma çizgisi çok kısa; iki farklı nokta seçin.';this.render();return;}this.separationUndo.push(structuredClone(this.separationLines));this.separationRedo=[];this.separationLines.push({id:`separation-${Date.now()}-${this.separationLines.length+1}`,floorId:this.state.floorId!,start,end,source});this.historyLane.push('separation');this.render();}
  private async rerunSelectedSeed():Promise<void>{if(!this.lastDetectionRequest||!this.lastSeedCoordinates)return;const previousCandidates=structuredClone(this.candidates),previousResult=this.lastDetectionResult;this.detectionLoading=true;this.render();const result=await this.detectLineRegions({...this.lastDetectionRequest,samplePoint:this.lastSeedCoordinates.pixel});if(!result.candidates.length){const previousLines=this.separationUndo.pop();if(previousLines)this.separationLines=previousLines;this.candidates=previousCandidates;this.lastDetectionResult=previousResult;this.detectionError='Bölme geçerli kapalı bölgeler üretmedi; önceki aday korundu.';this.render();}}

  private readonly onChange = (event: Event): void => {
    const input = event.target;
    if (input instanceof HTMLInputElement && input.dataset.layer) {
      this.setLayerVisibility(input.dataset.layer, input.checked);
      return;
    }
    if (input instanceof HTMLInputElement && input.dataset.debugLayer) {
      input.checked ? this.debugLayersVisible.add(input.dataset.debugLayer) : this.debugLayersVisible.delete(input.dataset.debugLayer);
      this.render();
      return;
    }
    if (input instanceof HTMLSelectElement && input.dataset.debugRadius) {
      this.debugRadius = Number(input.value);
      this.render();
      return;
    }
    if (input instanceof HTMLInputElement && input.dataset.confidenceFilter) {
      const selected = [...this.root.querySelectorAll<HTMLInputElement>('[data-confidence-filter]:checked')].map(({ dataset }) => dataset.confidenceFilter as DetectionCandidate['confidence']);
      this.setCandidateConfidenceFilter(selected);
      return;
    }
    if (input instanceof HTMLInputElement && input.dataset.textField === 'text' && this.textLayer.selectedTextId) {
      this.updateDetectedText(this.textLayer.selectedTextId, { text: input.value });
      return;
    }
    if (input instanceof HTMLInputElement || input instanceof HTMLSelectElement) {
      if (input.dataset.floorArch) {
        this.handleFloorArchChange(input);
        return;
      }
      if (input.dataset.spaceArch) {
        this.handleSpaceArchChange(input);
        return;
      }
    }
    if (!(input instanceof HTMLInputElement) || !input.dataset.field || !this.state.selectedSpaceId) return;
    const value = input.dataset.field === 'height' ? Number(input.value) : input.value;
    this.updateSpace(this.state.selectedSpaceId, { [input.dataset.field]: value } as EditorSpaceUpdate);
  };

  private readonly onKeyDown = (event: KeyboardEvent): void => {
    const editingText = event.target instanceof HTMLInputElement;
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'z') {
      event.preventDefault();
      event.shiftKey ? this.redo() : this.undo();
      return;
    }
    if (!editingText && event.target instanceof SVGElement && event.target.dataset.spaceId && (event.key === 'Enter' || event.key === ' ')) {
      event.preventDefault(); this.selectSpace(event.target.dataset.spaceId); return;
    }
    if (editingText) return;
    if (event.key === 'Escape') { event.preventDefault(); this.cancelDrawing(); }
    if (event.key === 'Enter' && this.drawingActive && this.state.drawing.length >= 3) { event.preventDefault(); this.finishPolygon(); }
    if (event.key === 'Delete' || event.key === 'Backspace') { event.preventDefault(); this.deleteSpace(); }
  };

  private readonly onSurfacePointerDown = (event: PointerEvent): void => {
    const target = event.target instanceof Element ? event.target : null;
    if (target?.hasAttribute('data-text-id') && (this.tool === 'select' || this.tool === 'text-label') && event.button === 0) {
      const textId = target.getAttribute('data-text-id')!;
      const text = this.textLayer.texts.find(({ id }) => id === textId);
      if (!text) return;
      this.textLayer.selectedTextId = textId;
      this.textDrag = { textId, last: this.eventPlanPoint(event), originCenter: [...text.centerPoint] as Point2D, originBox: { ...text.boundingBox } };
      this.svg.setPointerCapture?.(event.pointerId);
      this.render();
      return;
    }
    if(target?.hasAttribute('data-separation-id')){const id=target.getAttribute('data-separation-id')!;this.selectedSeparationId=id;this.separationDrag={id,last:this.eventPlanPoint(event),before:structuredClone(this.separationLines)};this.svg.setPointerCapture?.(event.pointerId);return;}
    if (target?.hasAttribute('data-candidate-vertex')) { this.candidateDrag = { candidateId: target.getAttribute('data-candidate-id')!, vertexIndex: Number(target.getAttribute('data-candidate-vertex')) }; this.svg.setPointerCapture?.(event.pointerId); return; }
    if (target?.getAttribute('data-drawing-index') === '0' && this.state.drawing.length >= 3) { this.finishPolygon(); return; }
    if (target?.hasAttribute('data-vertex-index')) { this.drag = { spaceId: target.getAttribute('data-space-id')!, vertexIndex: Number(target.getAttribute('data-vertex-index')) }; this.svg.setPointerCapture?.(event.pointerId); return; }
    if (event.button === 1 || event.altKey || (this.tool === 'pan' && event.button === 0)) { this.pan = { x: event.clientX, y: event.clientY, viewX: this.view.x, viewY: this.view.y }; this.svg.setPointerCapture?.(event.pointerId); event.preventDefault(); return; }
    if (this.scaleCalibration && event.button === 0) { this.scaleCalibration.points.push(this.eventPlanPoint(event)); if (this.scaleCalibration.points.length === 2) { const [a, b] = this.scaleCalibration.points; this.setScaleCalibration(a!, b!, this.scaleCalibration.meters); this.scaleCalibration = null; } this.render(); return; }
    if(this.lineSampling&&event.button===0){const background=this.state.floorId?this.backgrounds.get(this.state.floorId):undefined,planPoint=this.eventPlanPoint(event),request=this.lineSampling;this.lineSampling=null;this.detectionMarker=planPoint;this.detectionLoading=true;this.svg.classList.remove('is-sampling');if(background){const pixelPoint:Point2D=[planPoint[0]*background.width/background.planSize.width,planPoint[1]*background.height/background.planSize.height];this.lastSeedCoordinates={plan:planPoint,pixel:pixelPoint};void this.detectLineRegions({...request,samplePoint:pixelPoint}).catch((error:unknown)=>{this.detectionLoading=false;this.detectionError=error instanceof Error?error.message:'Çizgi algılama başarısız';this.render();});}this.render();return;}
    if (this.detectionSampling && event.button === 0) { const background = this.state.floorId ? this.backgrounds.get(this.state.floorId) : undefined, planPoint = this.eventPlanPoint(event), request = this.detectionSampling; this.detectionSampling = null; this.detectionMarker = planPoint; this.detectionLoading = true; this.svg.classList.remove('is-sampling'); if (background) { const samplePoint: Point2D = [planPoint[0] * background.width / background.planSize.width, planPoint[1] * background.height / background.planSize.height]; if (background.imageData) this.selectedSample = { ...sampleImageColor(background.imageData, samplePoint, request.sampleRadius ?? 3), point: samplePoint }; void this.detectColorRegions({ ...request, samplePoint }).catch((error:unknown)=>{this.detectionLoading=false;this.detectionError=error instanceof Error?error.message:'Algılama başarısız';this.render();}); } this.render(); return; }
    if (this.tool === 'text-label' && event.button === 0) {
      const point = this.eventPlanPoint(event);
      const value = window.prompt('Plan üzerinde görünen metni yazın:');
      if (value?.trim()) this.addManualText(point, value);
      return;
    }
    if ((this.tool === 'rectangle' || this.tool === 'ellipse') && event.button === 0) { const point = this.eventPlanPoint(event); this.shapeDraft = { tool: this.tool, start: point, current: point, constrain: event.shiftKey }; this.svg.setPointerCapture?.(event.pointerId); this.render(); return; }
    if(this.tool==='separation-line'&&event.button===0){const point=this.eventPlanPoint(event);this.separationDraft={start:point,current:point,constrain:event.shiftKey};this.svg.setPointerCapture?.(event.pointerId);this.render();return;}
    if (!this.drawingActive || this.tool !== 'polygon' || event.button !== 0 || target?.closest('[data-space-id]')) return;
    const rect = this.svg.getBoundingClientRect();
    const point = screenPointToPlan(event.clientX, event.clientY, rect, { width: this.view.width, height: this.view.height }).map((value, index) => value + (index === 0 ? this.view.x : this.view.y)) as [number, number];
    this.state.addPoint(point);
    this.render();
    this.emitDrawing();
  };

  private readonly onPointerMove = (event: PointerEvent): void => {
    if (this.textDrag) {
      const point = this.eventPlanPoint(event);
      const dx = point[0] - this.textDrag.last[0];
      const dy = point[1] - this.textDrag.last[1];
      const text = this.textLayer.texts.find(({ id }) => id === this.textDrag!.textId);
      if (text) {
        text.centerPoint = [text.centerPoint[0] + dx, text.centerPoint[1] + dy];
        text.boundingBox = { ...text.boundingBox, x: text.boundingBox.x + dx, y: text.boundingBox.y + dy };
        this.textDrag.last = point;
        this.render();
      }
      return;
    }
    if(this.separationDrag){const point=this.eventPlanPoint(event),dx=point[0]-this.separationDrag.last[0],dy=point[1]-this.separationDrag.last[1],line=this.separationLines.find(({id})=>id===this.separationDrag!.id);if(line){line.start=[line.start[0]+dx,line.start[1]+dy];line.end=[line.end[0]+dx,line.end[1]+dy];this.separationDrag.last=point;this.render();}return;}
    if (this.pan) { const rect = this.svg.getBoundingClientRect(); this.view.x = this.pan.viewX - (event.clientX - this.pan.x) / rect.width * this.view.width; this.view.y = this.pan.viewY - (event.clientY - this.pan.y) / rect.height * this.view.height; this.renderViewBox(); return; }
    if (this.shapeDraft) { this.shapeDraft.current = this.eventPlanPoint(event); this.shapeDraft.constrain = event.shiftKey; this.render(); return; }
    if(this.separationDraft){let point=this.eventPlanPoint(event);if(event.shiftKey){const dx=point[0]-this.separationDraft.start[0],dy=point[1]-this.separationDraft.start[1];point=Math.abs(dx)>=Math.abs(dy)?[point[0],this.separationDraft.start[1]]:[this.separationDraft.start[0],point[1]];}this.separationDraft.current=point;this.separationDraft.constrain=event.shiftKey;this.render();return;}
    if (this.candidateDrag) { const candidate = this.candidates.find(({ id }) => id === this.candidateDrag!.candidateId), point = this.eventPlanPoint(event); if (candidate) candidate.polygon = candidate.polygon.map((p, index) => index === this.candidateDrag!.vertexIndex ? point : p); this.render(); return; }
    if (!this.drag) return;
    const point = this.eventPlanPoint(event); const space = this.state.selectedSpace; if (!space || space.id !== this.drag.spaceId) return;
    const polygon = space.polygon.map((p, i) => i === this.drag!.vertexIndex ? point : p);
    this.svg.querySelector<SVGPolygonElement>(`[data-space-id="${space.id}"]`)?.setAttribute('points', polygon.map(([x, y]) => `${x},${y}`).join(' '));
    const handle = this.svg.querySelector<SVGCircleElement>(`[data-space-id="${space.id}"][data-vertex-index="${this.drag.vertexIndex}"]`); handle?.setAttribute('cx', String(point[0])); handle?.setAttribute('cy', String(point[1]));
  };
  private readonly onPointerUp = (event: PointerEvent): void => {
    if (this.textDrag) {
      const drag = this.textDrag;
      const text = this.textLayer.texts.find(({ id }) => id === drag.textId);
      this.textDrag = null;
      if (text) {
        const finalCenter = text.centerPoint;
        const finalBox = { ...text.boundingBox };
        text.centerPoint = [drag.originCenter[0], drag.originCenter[1]];
        text.boundingBox = { ...drag.originBox };
        if (Math.hypot(finalCenter[0] - drag.originCenter[0], finalCenter[1] - drag.originCenter[1]) > 0.01) {
          this.updateDetectedText(text.id, { centerPoint: finalCenter, boundingBox: finalBox });
        } else this.render();
      }
      this.svg.releasePointerCapture?.(event.pointerId);
      return;
    }
    if(this.separationDrag){this.separationUndo.push(this.separationDrag.before);this.separationRedo=[];this.separationDrag=null;void this.rerunSelectedSeed();}if (this.drag) { const updated = this.state.moveVertex(this.drag.spaceId, this.drag.vertexIndex, this.eventPlanPoint(event)); this.drag = null; this.render(); this.emit({ type: 'space-updated', space: updated }); this.emitDocumentChange(); } this.candidateDrag = null; if (this.shapeDraft) { const polygon = this.shapePolygon(this.shapeDraft); this.shapeDraft = null; if (Math.abs(polygon[1]![0] - polygon[0]![0]) > .01) { const space = this.state.addSpace(polygon); this.emit({ type: 'space-created', space }); this.emitDocumentChange(); } this.render(); }if(this.separationDraft){const {start,current}=this.separationDraft;this.separationDraft=null;this.addSeparationLine(start,current);void this.rerunSelectedSeed();} this.pan = null; this.svg.releasePointerCapture?.(event.pointerId);
  };
  private readonly onWheel = (event: WheelEvent): void => { event.preventDefault(); const point = this.eventPlanPoint(event); const factor = event.deltaY > 0 ? 1.15 : 0.87; const width = Math.min(this.planSize.width * 4, Math.max(this.planSize.width * .08, this.view.width * factor)); const height = width * this.view.height / this.view.width; const rx = (point[0] - this.view.x) / this.view.width, ry = (point[1] - this.view.y) / this.view.height; this.view = { x: point[0] - rx * width, y: point[1] - ry * height, width, height }; this.renderViewBox(); };
  private eventPlanPoint(event: Pick<PointerEvent, 'clientX' | 'clientY'>): [number, number] { const rect = this.svg.getBoundingClientRect(); const local = screenPointToPlan(event.clientX, event.clientY, rect, { width: this.view.width, height: this.view.height }); return [local[0] + this.view.x, local[1] + this.view.y]; }

  private render(): void {
    this.renderViewBox();
    this.svg.style.aspectRatio = `${this.planSize.width} / ${this.planSize.height}`;
    const nodes: SVGElement[] = [];
    const background = this.state.floorId ? this.backgrounds.get(this.state.floorId) : undefined;
    if (background) {
      const image = document.createElementNS(SVG_NS, 'image');
      image.setAttribute('href', background.url);
      image.setAttribute('width', String(this.planSize.width));
      image.setAttribute('height', String(this.planSize.height));
      image.setAttribute('preserveAspectRatio', 'none');
      nodes.push(image);
    }
    const debug=this.lastDetectionResult?.debugLayers,debugRadius=debug?.radii.find(({radius})=>radius===this.debugRadius)??debug?.radii[0];if(this.detectionDebug&&debug&&debugRadius){for(const [key,mask,color] of [['wall',debugRadius.wallMask,[220,38,38,150]],['added',debugRadius.addedMask,[245,158,11,150]],['free',debugRadius.freeMask,[37,99,235,45]],['seed',debugRadius.seedMask,[16,185,129,130]]] as const){if(mask&&this.debugLayersVisible.has(key)){const image=document.createElementNS(SVG_NS,'image');image.setAttribute('href',this.maskDataUrl(mask,debug.width,debug.height,color));image.setAttribute('width',String(this.planSize.width));image.setAttribute('height',String(this.planSize.height));image.setAttribute('preserveAspectRatio','none');image.setAttribute('class','wayfinder-editor__debug-mask');nodes.push(image);}}}
    for(const line of this.separationLines.filter(({floorId})=>floorId===this.state.floorId)){const element=document.createElementNS(SVG_NS,'line');element.setAttribute('x1',String(line.start[0]));element.setAttribute('y1',String(line.start[1]));element.setAttribute('x2',String(line.end[0]));element.setAttribute('y2',String(line.end[1]));element.setAttribute('class',`wayfinder-editor__separation${line.id===this.selectedSeparationId?' is-selected':''}`);element.dataset.separationId=line.id;nodes.push(element);}
    if(this.suggestedLine){const shown=this.expandedCollisionLine()??this.suggestedLine,line=document.createElementNS(SVG_NS,'line');line.setAttribute('x1',String(shown.start[0]));line.setAttribute('y1',String(shown.start[1]));line.setAttribute('x2',String(shown.end[0]));line.setAttribute('y2',String(shown.end[1]));line.setAttribute('class','wayfinder-editor__separation-suggestion');nodes.push(line);}
    if(this.detectionDebug)for(const entry of this.seedHistory){const marker=document.createElementNS(SVG_NS,'circle');marker.setAttribute('cx',String(entry.plan[0]));marker.setAttribute('cy',String(entry.plan[1]));marker.setAttribute('r','.9');marker.setAttribute('class','wayfinder-editor__history-seed');nodes.push(marker);}
    if (this.detectionMarker) { const marker = document.createElementNS(SVG_NS, 'circle'); marker.setAttribute('cx', String(this.detectionMarker[0])); marker.setAttribute('cy', String(this.detectionMarker[1])); marker.setAttribute('r', '1.2'); marker.setAttribute('class', 'wayfinder-editor__sample-marker'); nodes.push(marker); }
    if (this.detectionSampling||this.lineSampling) { const overlay = document.createElementNS(SVG_NS, 'text'); overlay.setAttribute('x', String(this.view.x + this.view.width / 2)); overlay.setAttribute('y', String(this.view.y + this.view.height * .08)); overlay.setAttribute('text-anchor', 'middle'); overlay.setAttribute('class', 'wayfinder-editor__sample-overlay'); overlay.textContent = this.lineSampling?'Bulmak istediğiniz mağazanın boş iç kısmına tıklayın. Duvar, yazı veya kolon seçmeyin.':'Örnek mağazanın boş dolgu alanına tıklayın'; nodes.push(overlay); }
    const floorGeometry=this.state.document?.floorGeometries.find(item=>item.floorId===this.state.floorId);
    if(floorGeometry&&this.layerState.get('footprint')?.visible!==false){const semantic=document.createElementNS(SVG_NS,'polygon');semantic.setAttribute('points',floorGeometry.footprint.outer.map(([x,y])=>`${x},${y}`).join(' '));semantic.setAttribute('fill','none');semantic.setAttribute('stroke','#0f766e');semantic.setAttribute('stroke-width','.35');nodes.push(semantic);}
    if(floorGeometry&&this.layerState.get('voids')?.visible!==false)for(const item of floorGeometry.voids){const semantic=document.createElementNS(SVG_NS,'polygon');semantic.setAttribute('points',item.outer.map(([x,y])=>`${x},${y}`).join(' '));semantic.setAttribute('fill','rgba(30,41,59,.18)');semantic.setAttribute('stroke','#334155');semantic.setAttribute('stroke-dasharray','1 1');nodes.push(semantic);}
    for(const surface of this.state.document?.surfaces.filter(item=>item.floorId===this.state.floorId)??[]){const layer=surface.type==='walkable'||surface.type==='common-area'?'walkable':'service';if(this.layerState.get(layer)?.visible===false)continue;const semantic=document.createElementNS(SVG_NS,'polygon');semantic.setAttribute('points',surface.geometry.outer.map(([x,y])=>`${x},${y}`).join(' '));semantic.setAttribute('fill',layer==='walkable'?'rgba(14,165,233,.13)':'rgba(100,116,139,.15)');semantic.setAttribute('stroke',layer==='walkable'?'#0284c7':'#64748b');semantic.setAttribute('stroke-width','.25');nodes.push(semantic);}
    for (const space of (this.layerState.get('spaces')?.visible===false?[]:this.state.visibleSpaces)) {
      const polygon = document.createElementNS(SVG_NS, 'polygon');
      polygon.setAttribute('points', space.polygon.map(([x, y]) => `${x},${y}`).join(' '));
      polygon.setAttribute('class', `wayfinder-editor__space${space.id === this.state.selectedSpaceId ? ' is-selected' : ''}`);
      polygon.dataset.spaceId = space.id;
      polygon.setAttribute('tabindex', '0');
      polygon.setAttribute('role', 'button');
      polygon.setAttribute('aria-label', `Select ${space.label}`);
      nodes.push(polygon);
      if (space.id === this.state.selectedSpaceId) space.polygon.forEach(([x, y], index) => { const handle = document.createElementNS(SVG_NS, 'circle'); handle.setAttribute('cx', String(x)); handle.setAttribute('cy', String(y)); handle.setAttribute('r', '0.8'); handle.setAttribute('class', 'wayfinder-editor__vertex'); handle.setAttribute('data-space-id', space.id); handle.setAttribute('data-vertex-index', String(index)); nodes.push(handle); });
    }
    for (const candidate of this.visibleCandidates) { const polygon = document.createElementNS(SVG_NS, 'polygon'); polygon.setAttribute('points', candidate.polygon.map(([x, y]) => `${x},${y}`).join(' ')); polygon.setAttribute('class', `wayfinder-editor__candidate confidence-${candidate.confidence}${candidate.id === this.selectedCandidateId ? ' is-selected' : ''}`); polygon.setAttribute('data-candidate-id', candidate.id); nodes.push(polygon); if (candidate.id === this.selectedCandidateId) candidate.polygon.forEach(([x, y], index) => { const point = document.createElementNS(SVG_NS, 'circle'); point.setAttribute('cx', String(x)); point.setAttribute('cy', String(y)); point.setAttribute('r', '.65'); point.setAttribute('class', 'wayfinder-editor__candidate-vertex'); point.setAttribute('data-candidate-id', candidate.id); point.setAttribute('data-candidate-vertex', String(index)); nodes.push(point); }); }
    if(this.detectionDebug&&this.debugLayersVisible.has('contour'))for(const candidate of this.visibleCandidates){const contour=document.createElementNS(SVG_NS,'polygon');contour.setAttribute('points',candidate.polygon.map(([x,y])=>`${x},${y}`).join(' '));contour.setAttribute('class','wayfinder-editor__debug-contour');nodes.push(contour);}
    if (this.shapeDraft) { const preview = document.createElementNS(SVG_NS, 'polygon'); preview.setAttribute('points', this.shapePolygon(this.shapeDraft).map(([x, y]) => `${x},${y}`).join(' ')); preview.setAttribute('class', 'wayfinder-editor__shape-preview'); nodes.push(preview); }
    if(this.separationDraft){const preview=document.createElementNS(SVG_NS,'line');preview.setAttribute('x1',String(this.separationDraft.start[0]));preview.setAttribute('y1',String(this.separationDraft.start[1]));preview.setAttribute('x2',String(this.separationDraft.current[0]));preview.setAttribute('y2',String(this.separationDraft.current[1]));preview.setAttribute('class','wayfinder-editor__separation-preview');nodes.push(preview);}
    if (this.drawingActive && this.state.drawing.length) {
      const polyline = document.createElementNS(SVG_NS, 'polyline');
      polyline.setAttribute('points', this.state.drawing.map(([x, y]) => `${x},${y}`).join(' '));
      polyline.setAttribute('class', 'wayfinder-editor__active-line');
      nodes.push(polyline);
      this.state.drawing.forEach(([x, y], index) => {
        const point = document.createElementNS(SVG_NS, 'circle');
        point.setAttribute('cx', String(x)); point.setAttribute('cy', String(y)); point.setAttribute('r', '0.75');
        point.setAttribute('class', `wayfinder-editor__point${index === 0 && this.state.drawing.length >= 3 ? ' can-finish' : ''}`);
        point.setAttribute('data-drawing-index', String(index));
        nodes.push(point);
      });
    }
    for (const text of this.textLayer.texts.filter(({ floorId }) => floorId === this.state.floorId)) {
      const group = document.createElementNS(SVG_NS, 'g');
      group.setAttribute('class', `wayfinder-editor__text source-${text.source}${text.id === this.textLayer.selectedTextId ? ' is-selected' : ''}`);
      group.dataset.textId = text.id;
      const marker = document.createElementNS(SVG_NS, 'circle');
      marker.setAttribute('cx', String(text.centerPoint[0]));
      marker.setAttribute('cy', String(text.centerPoint[1]));
      marker.setAttribute('r', '0.7');
      marker.setAttribute('class', 'wayfinder-editor__text-marker');
      marker.dataset.textId = text.id;
      const label = document.createElementNS(SVG_NS, 'text');
      label.setAttribute('x', String(text.centerPoint[0] + 1));
      label.setAttribute('y', String(text.centerPoint[1] - 0.4));
      label.setAttribute('class', 'wayfinder-editor__text-label');
      label.dataset.textId = text.id;
      label.textContent = text.text.length > 24 ? `${text.text.slice(0, 23)}…` : text.text;
      group.append(marker, label);
      nodes.push(group);
    }
    this.svg.replaceChildren(...nodes);
    this.renderInspector();
    this.setButtonState('finish', !this.drawingActive || this.state.drawing.length < 3);
    this.setButtonState('cancel', !this.drawingActive);
    this.setButtonState('undo', !this.state.canUndo && !this.separationUndo.length && !this.textLayer.canUndo);
    this.setButtonState('redo', !this.state.canRedo && !this.separationRedo.length && !this.textLayer.canRedo);
    this.setButtonState('delete', !this.state.selectedSpaceId && !this.selectedSeparationId && !this.textLayer.selectedTextId);
    const guide = this.root.querySelector<HTMLElement>('.wayfinder-editor__guide')!;
    guide.textContent = this.drawingActive ? `Mağazanın köşelerine sırayla tıklayın · ${this.state.drawing.length} nokta · İlk noktaya tıklayarak veya Tamamla ile bitirin.` : `Tekerlekle yakınlaştırın, Alt+sürükle ile planı taşıyın. ${this.state.floorId && this.state.document?.floors.find(({ id }) => id === this.state.floorId)?.unitsPerMeter ? 'Ölçek metre olarak tanımlı.' : 'Ölçek tanımlı değil; koordinatlar plan birimidir.'}`;
    if (this.scaleCalibration) guide.textContent = `Gerçek mesafesi ${this.scaleCalibration.meters} m olan iki noktayı seçin · ${this.scaleCalibration.points.length}/2 nokta.`;
    if (this.detectionSampling) guide.textContent = 'Örnek bir mağaza/alan dolgusunun içine tıklayın. Teknik çizgi veya yazı seçmeyin.';
    if(this.lineSampling)guide.textContent='Bulmak istediğiniz mağazanın boş iç kısmına tıklayın. Duvar, yazı veya kolon seçmeyin.';
    if (this.detectionLoading) guide.textContent = this.lastDetectionRequest?.detectorPreference === 'line' || this.planAnalysis?.kind === 'grayscale-line' && this.lastDetectionRequest?.detectorPreference !== 'color' ? 'Çizgi sınırları ve kapalı alanlar analiz ediliyor…' : 'Renk seçildi, alanlar analiz ediliyor…';
    if (this.detectionError) guide.textContent = this.detectionError;
    if (this.shapeDraft) { const dx = Math.abs(this.shapeDraft.current[0] - this.shapeDraft.start[0]), dy = Math.abs(this.shapeDraft.current[1] - this.shapeDraft.start[1]); guide.textContent = `${this.shapeDraft.tool === 'rectangle' ? 'Dikdörtgen' : 'Elips'} · ${dx.toFixed(1)} × ${dy.toFixed(1)} plan birimi${this.shapeDraft.constrain ? ' · Shift oranı kilitli' : ''}`; }
    if(this.separationDraft)guide.textContent=`Ayırma çizgisi · ${Math.hypot(this.separationDraft.current[0]-this.separationDraft.start[0],this.separationDraft.current[1]-this.separationDraft.start[1]).toFixed(1)} plan birimi${this.separationDraft.constrain?' · Shift açı kilitli':''}`;
    if (this.tool === 'text-label') guide.textContent = 'Metin etiketi: plan üzerinde görünen yazının konumuna tıklayıp metni girin.';
    this.root.querySelectorAll<HTMLButtonElement>('[data-tool]').forEach((button) => button.classList.toggle('is-active', button.dataset.tool === this.tool));
  }

  private shapePolygon(draft: NonNullable<WayfinderEditor['shapeDraft']>): Array<readonly [number, number]> { let dx = draft.current[0] - draft.start[0], dy = draft.current[1] - draft.start[1]; if (draft.constrain) { const size = Math.max(Math.abs(dx), Math.abs(dy)); dx = Math.sign(dx || 1) * size; dy = Math.sign(dy || 1) * size; } if (draft.tool === 'rectangle') return [draft.start, [draft.start[0] + dx, draft.start[1]], [draft.start[0] + dx, draft.start[1] + dy], [draft.start[0], draft.start[1] + dy]]; const cx = draft.start[0] + dx / 2, cy = draft.start[1] + dy / 2, rx = Math.abs(dx / 2), ry = Math.abs(dy / 2); return Array.from({ length: 16 }, (_, i) => [cx + Math.cos(i / 16 * Math.PI * 2) * rx, cy + Math.sin(i / 16 * Math.PI * 2) * ry] as const); }

  private renderViewBox(): void { this.svg.setAttribute('viewBox', `${this.view.x} ${this.view.y} ${this.view.width} ${this.view.height}`); }

  private handleSpaceArchChange(input: HTMLInputElement | HTMLSelectElement): void {
    const spaceId = this.state.selectedSpaceId;
    if (!spaceId) return;
    const key = input.dataset.spaceArch!;
    const space = this.state.selectedSpace;
    if (!space) return;
    if (key === 'use-default') {
      if ((input as HTMLInputElement).checked) {
        this.setSpaceArchitecture(spaceId, null);
        return;
      }
      const defaults = this.previewViewOptions.units;
      const floorDefaults = this.state.floorId ? this.state.getFloorArchitecture(this.state.floorId) : undefined;
      this.setSpaceArchitecture(spaceId, {
        wallHeight: floorDefaults?.unitWallHeight ?? defaults.wallHeight,
        wallThickness: floorDefaults?.unitWallThickness ?? defaults.wallThickness
      });
      return;
    }
    const current = { ...(space.architectural ?? {}) };
    if (key === 'wallHeight' || key === 'wallThickness') {
      current[key] = Number((input as HTMLInputElement).value);
    } else if (key === 'roofMode') {
      const value = input.value as SpaceArchitecturalOverrides['roofMode'];
      if (value === 'inherit') delete current.roofMode;
      else current.roofMode = value;
    }
    this.setSpaceArchitecture(spaceId, current);
  }

  private handleFloorArchChange(input: HTMLInputElement | HTMLSelectElement): void {
    const floorId = this.state.floorId;
    if (!floorId) return;
    const key = input.dataset.floorArch!;
    const current = { ...(this.state.getFloorArchitecture(floorId) ?? {}) };
    if (key === 'unitWallHeight' || key === 'unitWallThickness' || key === 'borderHeight' || key === 'borderThickness') {
      current[key] = Number((input as HTMLInputElement).value);
    } else if (key === 'borderVisible') {
      current.borderVisible = (input as HTMLInputElement).checked;
    } else if (key === 'roofMode') {
      current.roofMode = input.value as FloorArchitecturalDefaults['roofMode'];
    }
    this.setFloorArchitecture(floorId, current);
  }

  private buildSpaceArchitectureSection(space: EditorSpace): HTMLElement {
    const details = document.createElement('details');
    details.className = 'wayfinder-editor__arch';
    details.open = true;
    const summary = document.createElement('summary');
    summary.textContent = '3D görünüm';
    details.append(summary);

    const defaults = this.previewViewOptions.units;
    const floorDefaults = this.state.floorId ? this.state.getFloorArchitecture(this.state.floorId) : undefined;
    const wallHeightDefault = floorDefaults?.unitWallHeight ?? defaults.wallHeight;
    const wallThicknessDefault = floorDefaults?.unitWallThickness ?? defaults.wallThickness;
    const arch = space.architectural;
    const wallHeight = arch?.wallHeight ?? wallHeightDefault;
    const wallThickness = arch?.wallThickness ?? wallThicknessDefault;

    const useDefault = document.createElement('label');
    useDefault.className = 'wayfinder-editor__arch-check';
    const useDefaultInput = document.createElement('input');
    useDefaultInput.type = 'checkbox';
    useDefaultInput.dataset.spaceArch = 'use-default';
    useDefaultInput.checked = !arch;
    useDefault.append(useDefaultInput, ' Varsayılanı kullan');
    details.append(useDefault);

    const heightLabel = document.createElement('label');
    heightLabel.textContent = `Duvar yüksekliği (varsayılan ${wallHeightDefault})`;
    const heightNumber = document.createElement('input');
    heightNumber.type = 'number';
    heightNumber.min = String(ARCH_WALL_HEIGHT_MIN);
    heightNumber.max = String(ARCH_WALL_HEIGHT_MAX);
    heightNumber.step = '0.05';
    heightNumber.value = String(wallHeight);
    heightNumber.dataset.spaceArch = 'wallHeight';
    heightNumber.disabled = !arch && useDefaultInput.checked;
    const heightRange = document.createElement('input');
    heightRange.type = 'range';
    heightRange.min = String(ARCH_WALL_HEIGHT_MIN);
    heightRange.max = String(ARCH_WALL_HEIGHT_MAX);
    heightRange.step = '0.05';
    heightRange.value = String(wallHeight);
    heightRange.dataset.spaceArch = 'wallHeight';
    heightRange.disabled = heightNumber.disabled;
    heightLabel.append(heightNumber, heightRange);
    details.append(heightLabel);

    const thickLabel = document.createElement('label');
    thickLabel.textContent = `Duvar kalınlığı (varsayılan ${wallThicknessDefault})`;
    const thickNumber = document.createElement('input');
    thickNumber.type = 'number';
    thickNumber.min = String(ARCH_WALL_THICKNESS_MIN);
    thickNumber.max = String(ARCH_WALL_THICKNESS_MAX);
    thickNumber.step = '0.01';
    thickNumber.value = String(wallThickness);
    thickNumber.dataset.spaceArch = 'wallThickness';
    thickNumber.disabled = heightNumber.disabled;
    const thickRange = document.createElement('input');
    thickRange.type = 'range';
    thickRange.min = String(ARCH_WALL_THICKNESS_MIN);
    thickRange.max = String(ARCH_WALL_THICKNESS_MAX);
    thickRange.step = '0.01';
    thickRange.value = String(wallThickness);
    thickRange.dataset.spaceArch = 'wallThickness';
    thickRange.disabled = heightNumber.disabled;
    thickLabel.append(thickNumber, thickRange);
    details.append(thickLabel);

    const roofLabel = document.createElement('label');
    roofLabel.textContent = 'Üst yüzey';
    const roofSelect = document.createElement('select');
    roofSelect.dataset.spaceArch = 'roofMode';
    roofSelect.disabled = heightNumber.disabled;
    for (const [value, text, title] of [
      ['inherit', 'Varsayılanı kullan', ''],
      ['hidden', 'Gizli', 'Mağazanın içi görünür'],
      ['transparent', 'Yarı saydam', 'Üst yüzey yarı saydam'],
      ['solid', 'Kapalı — mağaza renginde', 'Mağaza üstten kapanır']
    ] as const) {
      const option = new Option(text, value, false, (arch?.roofMode ?? 'inherit') === value);
      if (title) option.title = title;
      roofSelect.add(option);
    }
    roofLabel.append(roofSelect);
    details.append(roofLabel);

    return details;
  }

  private renderFloorArchitectureSection(): void {
    const host = this.root.querySelector<HTMLElement>('[data-floor-arch]');
    if (!host) return;
    host.replaceChildren();
    const floorId = this.state.floorId;
    if (!floorId) return;
    const arch = this.state.getFloorArchitecture(floorId) ?? {};
    const base = this.previewViewOptions;
    const details = document.createElement('details');
    details.className = 'wayfinder-editor__arch';
    const summary = document.createElement('summary');
    summary.textContent = '3D kat ayarları';
    details.append(summary);

    const addNumber = (key: string, labelText: string, value: number, min: number, max: number, step: number): void => {
      const label = document.createElement('label');
      label.textContent = labelText;
      const number = document.createElement('input');
      number.type = 'number';
      number.min = String(min);
      number.max = String(max);
      number.step = String(step);
      number.value = String(value);
      number.dataset.floorArch = key;
      const range = document.createElement('input');
      range.type = 'range';
      range.min = String(min);
      range.max = String(max);
      range.step = String(step);
      range.value = String(value);
      range.dataset.floorArch = key;
      label.append(number, range);
      details.append(label);
    };

    addNumber('unitWallHeight', 'Varsayılan duvar yüksekliği', arch.unitWallHeight ?? base.units.wallHeight, ARCH_WALL_HEIGHT_MIN, ARCH_WALL_HEIGHT_MAX, 0.05);
    addNumber('unitWallThickness', 'Varsayılan duvar kalınlığı', arch.unitWallThickness ?? base.units.wallThickness, ARCH_WALL_THICKNESS_MIN, ARCH_WALL_THICKNESS_MAX, 0.01);

    const borderCheck = document.createElement('label');
    borderCheck.className = 'wayfinder-editor__arch-check';
    borderCheck.title = 'Katın çevresindeki yükseltilmiş sınırı gösterir.';
    const borderInput = document.createElement('input');
    borderInput.type = 'checkbox';
    borderInput.dataset.floorArch = 'borderVisible';
    borderInput.checked = arch.borderVisible ?? base.floorPlate.borderVisible;
    borderCheck.append(borderInput, ' Kat dış duvarı');
    details.append(borderCheck);

    addNumber('borderHeight', 'Dış duvar yüksekliği', arch.borderHeight ?? base.floorPlate.borderHeight, 0.05, 2, 0.05);
    addNumber('borderThickness', 'Dış duvar kalınlığı', arch.borderThickness ?? base.floorPlate.borderThickness, 0.05, 1, 0.05);

    const roofLabel = document.createElement('label');
    roofLabel.textContent = 'Varsayılan üst yüzey';
    const roofSelect = document.createElement('select');
    roofSelect.dataset.floorArch = 'roofMode';
    for (const [value, text] of [
      ['hidden', 'Gizli'],
      ['transparent', 'Yarı saydam'],
      ['solid', 'Kapalı — mağaza renginde']
    ] as const) {
      roofSelect.add(new Option(text, value, false, (arch.roofMode ?? base.roofs.mode) === value));
    }
    roofLabel.append(roofSelect);
    details.append(roofLabel);
    host.append(details);
  }

  private renderInspector(): void {
    const space = this.state.selectedSpace;
    if (!space) this.inspector.innerHTML = '<p class="wayfinder-editor__empty"><strong>Alan seçilmedi</strong><span>Düzenlemek için bir alan çizin veya seçin.</span></p>';
    else {
      const fields: Array<['id' | 'label' | 'type' | 'categoryId' | 'externalStoreId' | 'height', string, string]> = [
        ['id', 'ID', 'text'], ['label', 'Label', 'text'], ['type', 'Type', 'text'], ['categoryId', 'Category ID', 'text'],
        ['externalStoreId', 'External store ID', 'text'], ['height', 'Alan yüksekliği (legacy)', 'number']
      ];
      this.inspector.replaceChildren();
      const heading = document.createElement('h2');
      heading.textContent = 'Alan bilgileri';
      this.inspector.append(heading);
      for (const [field, labelText, type] of fields) {
        const label = document.createElement('label');
        label.textContent = labelText;
        const input = document.createElement('input');
        input.type = type;
        input.dataset.field = field;
        input.value = String(space[field as keyof typeof space] ?? '');
        input.setAttribute('aria-label', labelText);
        if (type === 'number') { input.min = '0.1'; input.step = '0.1'; }
        label.append(input);
        this.inspector.append(label);
      }
      this.inspector.append(this.buildSpaceArchitectureSection(space));
    }
    this.renderFloorArchitectureSection();
    if (this.detectionCandidates.length || this.lastDetectionResult || this.selectedSample) {
      const section = document.createElement('section'); section.className = 'wayfinder-editor__candidates';
      const visible = this.visibleCandidates, heading = document.createElement('h2'); heading.textContent = `Önerilen alanlar (${visible.length}/${this.detectionCandidates.length})`; section.append(heading);
      const selectedSample = this.lastDetectionResult?.sample ?? this.selectedSample; if (selectedSample) { const summary = document.createElement('p'), swatch = document.createElement('span'); swatch.className = 'wayfinder-editor__swatch'; swatch.style.backgroundColor = `rgb(${selectedSample.mean.join(',')})`; summary.append(swatch, ` RGB ${selectedSample.mean.map(Math.round).join(', ')} · varyans ${selectedSample.variance.toFixed(1)}${this.lastDetectionResult ? ` · etkili tolerans ${this.lastDetectionResult.effectiveTolerance}` : ' · analiz ediliyor…'}`); section.append(summary); }
      if (this.lastDetectionResult) { const result = this.lastDetectionResult, summary = document.createElement('p'), high = result.candidates.filter(({ confidence }) => confidence === 'high').length, review = result.candidates.filter(({ confidence }) => confidence === 'review').length; summary.textContent = `${high} doğrudan incelenecek aday · ${review} ek kontrol adayı · düşük güvenliler gizli. ${result.selectionReason}`; section.append(summary); }
      if(this.lastSeedCoordinates){const coordinates=document.createElement('code');coordinates.textContent=`Plan: ${this.lastSeedCoordinates.plan.map((value)=>value.toFixed(2)).join(', ')} · Piksel: ${this.lastSeedCoordinates.pixel.map((value)=>value.toFixed(1)).join(', ')}`;section.append(coordinates);const repeat=document.createElement('button');repeat.type='button';repeat.dataset.action='repeat-line-seed';repeat.textContent='Başka nokta seç';section.append(repeat);if(this.candidates.length){const scan=document.createElement('button');scan.type='button';scan.dataset.action='scan-similar';scan.textContent='Benzer kapalı alanları tüm planda tara';section.append(scan);}}
      if(this.suggestedLine){const accept=document.createElement('button');accept.type='button';accept.dataset.action='accept-separation-suggestion';accept.textContent='Önerilen cephe çizgisini uygula';section.append(accept);}
      if(this.lastSeedCoordinates&&this.candidates.length){const split=document.createElement('button');split.type='button';split.dataset.action='split-candidate';split.textContent='Bu alanı böl';section.append(split);}
      const reliable = this.candidates.filter(({ confidence }) => confidence !== 'low').length; if (!reliable) { const empty = document.createElement('p'); empty.className = 'wayfinder-editor__detection-empty'; empty.textContent = 'Güvenilir mağaza alanı bulunamadı. Örnek noktayı boş dolgu alanından tekrar seçin veya otomatik toleransı kullanın.'; section.append(empty); for (const [action, text] of [['repeat-sample', 'Örnek seçimini tekrarla'], ['show-low-confidence', 'Düşük güvenlileri göster']] as const) { const button = document.createElement('button'); button.type = 'button'; button.dataset.action = action; button.textContent = text; section.append(button); } }
      const filters = document.createElement('div'); filters.className = 'wayfinder-editor__confidence-filters'; for (const [confidence, label] of [['high', 'Yüksek'], ['review', 'Kontrol gerekli'], ['low', 'Düşük']] as const) { const chip = document.createElement('label'), input = document.createElement('input'); input.type = 'checkbox'; input.dataset.confidenceFilter = confidence; input.checked = this.visibleConfidences.has(confidence); chip.append(input, label); filters.append(chip); } section.append(filters);
      const typeLabel = document.createElement('label'); typeLabel.textContent = 'Onay türü'; const typeInput = document.createElement('input'); typeInput.dataset.candidateProperty = 'type'; typeInput.value = 'retail'; typeLabel.append(typeInput); section.append(typeLabel);
      const categoryLabel = document.createElement('label'); categoryLabel.textContent = 'Kategori'; const categorySelect = document.createElement('select'); categorySelect.dataset.candidateProperty = 'categoryId'; for (const category of this.state.document?.categories ?? []) categorySelect.add(new Option(category.label, category.id)); categoryLabel.append(categorySelect); section.append(categoryLabel);
      const all = document.createElement('button'); all.type = 'button'; all.dataset.action = 'accept-all'; all.textContent = visible.length > 100 ? 'Filtreyi daraltın (100+)' : 'Görünenleri onayla'; all.disabled = visible.length > 100; section.append(all);
      const clear = document.createElement('button'); clear.type = 'button'; clear.dataset.action = 'clear-detection'; clear.textContent = 'Algılamayı temizle'; section.append(clear);
      const debug = document.createElement('button'); debug.type = 'button'; debug.dataset.action = 'toggle-detection-debug'; debug.setAttribute('aria-pressed', String(this.detectionDebug)); debug.textContent = this.detectionDebug ? 'Teknik nedenleri gizle' : 'Teknik nedenleri göster'; section.append(debug);
      if(this.detectionDebug&&this.lastDetectionResult?.debugLayers){const technical=document.createElement('fieldset'),legend=document.createElement('legend');legend.textContent='Teknik görünüm';technical.append(legend);const radius=document.createElement('select');radius.dataset.debugRadius='true';for(const item of this.lastDetectionResult.debugLayers.radii)radius.add(new Option(`${item.radius} px kapatma`,String(item.radius),false,item.radius===this.debugRadius));technical.append(radius);for(const [key,label] of [['wall','Eşiklenmiş duvar maskesi'],['added','Kapatma ile eklenen pikseller'],['free','Serbest alan maskesi'],['seed','Seed flood-fill bölgesi'],['contour','Son dış kontur']] as const){const item=document.createElement('label'),input=document.createElement('input');input.type='checkbox';input.dataset.debugLayer=key;input.checked=this.debugLayersVisible.has(key);item.append(input,label);technical.append(item);}section.append(technical);}
      for (const candidate of visible) { const row = document.createElement('div'); row.textContent = `${candidate.id} · ${candidate.pixelArea} px · ${candidate.confidence === 'high' ? 'yüksek' : candidate.confidence === 'review' ? 'kontrol gerekli' : 'düşük'}`; const reasons = candidate.rejectionReasons.join(' · ') || 'Filtre sorunu yok'; row.title = reasons; if (this.detectionDebug) { const detail = document.createElement('small'); detail.textContent = ` · ${reasons}`; row.append(detail); } for (const [action, text] of [['accept-candidate', 'Onayla'], ['reject-candidate', 'Reddet']] as const) { const button = document.createElement('button'); button.type = 'button'; button.dataset.action = action; button.dataset.candidateId = candidate.id; button.textContent = text; row.append(button); } section.append(row); }
      this.inspector.append(section);
    }
    this.renderTextInspector();
  }

  private renderTextInspector(): void {
    const selectedText = this.textLayer.texts.find(({ id }) => id === this.textLayer.selectedTextId);
    if (selectedText) {
      const panel = document.createElement('section');
      panel.className = 'wayfinder-editor__texts';
      const heading = document.createElement('h2');
      heading.textContent = 'Metin etiketi';
      panel.append(heading);
      const source = document.createElement('p');
      source.textContent = `Kaynak: ${selectedText.source === 'vector' ? 'SVG' : selectedText.source === 'ocr' ? 'OCR' : 'manuel'}`;
      panel.append(source);
      const label = document.createElement('label');
      label.textContent = 'Metin';
      const input = document.createElement('input');
      input.dataset.textField = 'text';
      input.value = selectedText.text;
      label.append(input);
      panel.append(label);
      this.inspector.append(panel);
    }

    const suggestions = this.textLayer.suggestions.filter(({ status }) => status === 'pending' || status === 'ambiguous');
    const warnings = this.textLayer.warnings;
    if (!suggestions.length && !warnings.length && !this.textLayer.texts.length) return;

    const section = document.createElement('section');
    section.className = 'wayfinder-editor__texts';
    const heading = document.createElement('h2');
    heading.textContent = `Semantik metin (${suggestions.length})`;
    section.append(heading);

    const actions = document.createElement('div');
    const matchButton = document.createElement('button');
    matchButton.type = 'button';
    matchButton.dataset.action = 'match-texts';
    matchButton.textContent = 'Metinleri eşleştir';
    actions.append(matchButton);
    if (this.textLayer.provider) {
      const recognize = document.createElement('button');
      recognize.type = 'button';
      recognize.dataset.action = 'recognize-text';
      recognize.textContent = 'OCR çalıştır';
      actions.append(recognize);
    }
    section.append(actions);

    if (this.lastSvgUnsupported.length) {
      const note = document.createElement('p');
      note.className = 'wayfinder-editor__detection-empty';
      note.textContent = `Desteklenmeyen SVG metin: ${this.lastSvgUnsupported.slice(0, 3).join(' · ')}`;
      section.append(note);
    }

    for (const warning of warnings) {
      const row = document.createElement('div');
      row.className = 'wayfinder-editor__semantic-warning';
      row.textContent = warning.message;
      if (warning.action === 'separation-line') {
        const button = document.createElement('button');
        button.type = 'button';
        button.dataset.action = 'apply-multi-label-warning';
        button.textContent = 'Ayırma çizgisi';
        row.append(button);
      }
      section.append(row);
    }

    for (const suggestion of suggestions) {
      const text = this.textLayer.texts.find(({ id }) => id === suggestion.textId);
      const row = document.createElement('article');
      row.className = 'wayfinder-editor__suggestion';
      const title = document.createElement('strong');
      title.textContent = text?.text ?? suggestion.textId;
      row.append(title);
      const meta = document.createElement('p');
      meta.textContent = [
        suggestion.suggestedType ? `Tür: ${suggestion.suggestedType}` : 'Tür önerilmedi',
        suggestion.suggestedLabel ? `Etiket: ${suggestion.suggestedLabel}` : null,
        suggestion.spaceId ? `Alan: ${suggestion.spaceId}` : suggestion.candidateId ? `Aday: ${suggestion.candidateId}` : 'Alan yok',
        `Güven: ${(suggestion.confidence * 100).toFixed(0)}%`,
        suggestion.status === 'ambiguous' ? 'Belirsiz' : null,
        suggestion.kind !== 'space' ? suggestion.kind : null,
        !suggestion.visitorVisible ? 'Ziyaretçi listesi dışı' : null
      ].filter(Boolean).join(' · ');
      row.append(meta);
      const reasons = document.createElement('small');
      reasons.textContent = suggestion.reasons.join(' ');
      row.append(reasons);

      const typeLabel = document.createElement('label');
      typeLabel.textContent = 'Tür';
      const typeInput = document.createElement('input');
      typeInput.dataset.suggestionType = suggestion.id;
      typeInput.value = suggestion.suggestedType ?? '';
      typeLabel.append(typeInput);
      row.append(typeLabel);

      const labelField = document.createElement('label');
      labelField.textContent = 'Etiket';
      const labelInput = document.createElement('input');
      labelInput.dataset.suggestionLabel = suggestion.id;
      labelInput.value = suggestion.suggestedLabel ?? '';
      labelField.append(labelInput);
      row.append(labelField);

      const spaceLabel = document.createElement('label');
      spaceLabel.textContent = 'Alan';
      const spaceSelect = document.createElement('select');
      spaceSelect.dataset.suggestionSpace = suggestion.id;
      spaceSelect.add(new Option('—', '__none__'));
      for (const space of this.state.visibleSpaces) spaceSelect.add(new Option(`${space.label} (${space.id})`, space.id, false, space.id === suggestion.spaceId));
      spaceLabel.append(spaceSelect);
      row.append(spaceLabel);

      for (const [action, textLabel] of [['accept-suggestion', 'Kabul'], ['reject-suggestion', 'Reddet']] as const) {
        const button = document.createElement('button');
        button.type = 'button';
        button.dataset.action = action;
        button.dataset.suggestionId = suggestion.id;
        button.textContent = textLabel;
        row.append(button);
      }
      section.append(row);
    }
    this.inspector.append(section);
  }

  private applyFloorBackground(): void {
    const background = this.state.floorId ? this.backgrounds.get(this.state.floorId) : undefined;
    this.planSize = background?.planSize ?? this.documentPlanSize();
    this.view = { x: 0, y: 0, width: this.planSize.width, height: this.planSize.height };
  }

  private documentPlanSize(): PlanSize {
    const points = this.state.visibleSpaces.flatMap((space) => space.polygon);
    return { width: Math.max(this.options.planExtent, ...points.map(([x]) => x)), height: Math.max(this.options.planExtent, ...points.map(([, y]) => y)) };
  }

  private async backgroundFromFile(file: File): Promise<BackgroundRecord> {
    if (!['image/png', 'image/jpeg', 'image/svg+xml'].includes(file.type)) throw new Error('Background must be a PNG, JPEG, or SVG image.');
    const url = URL.createObjectURL(file);
    try {
      const loaded = await this.loadImage(url);
      const planSize = naturalSizeToPlanSize(loaded.width, loaded.height, this.options.planExtent);
      let imageData: ImageData | undefined;
      if (file.type !== 'image/svg+xml') { const canvas = document.createElement('canvas'); canvas.width = loaded.width; canvas.height = loaded.height; const context = canvas.getContext('2d'); context?.drawImage(loaded.image, 0, 0); imageData = context?.getImageData(0, 0, canvas.width, canvas.height); }
      else if (this.state.floorId) {
        try {
          const markup = typeof file.text === 'function' ? await file.text() : await new Response(file).text();
          const extracted = extractSvgTexts(markup, this.state.floorId, { planWidth: planSize.width, planHeight: planSize.height });
          this.lastSvgUnsupported = [...extracted.unsupported];
          if (extracted.texts.length) {
            this.textLayer.appendDetectedTexts(extracted.texts, true);
            this.historyLane.push('text');
            this.matchTexts();
            this.emitTexts();
          }
        } catch {
          this.lastSvgUnsupported = ['SVG metin içeriği okunamadı'];
        }
      }
      return { url, name: file.name, mimeType: file.type, width: loaded.width, height: loaded.height, objectUrl: true, planSize, imageData, analysis: imageData ? analyzePlanImage(imageData) : undefined };
    } catch (error) { URL.revokeObjectURL(url); throw error; }
  }

  private backgroundFromDescriptor(source: EditorBackground): BackgroundRecord {
    return { ...source, objectUrl: false, planSize: naturalSizeToPlanSize(source.width, source.height, this.options.planExtent) };
  }

  private loadImage(url: string): Promise<{ width: number; height: number; image: HTMLImageElement }> {
    return new Promise((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve({ width: image.naturalWidth, height: image.naturalHeight, image });
      image.onerror = () => reject(new Error('Could not read background image dimensions.'));
      image.src = url;
    });
  }

  private setButtonState(action: string, disabled: boolean): void { const button = this.root.querySelector<HTMLButtonElement>(`button[data-action="${action}"]`); if (button) button.disabled = disabled; }
  private maskDataUrl(mask:Uint8Array,width:number,height:number,color:readonly[number,number,number,number]):string{const canvas=document.createElement('canvas');canvas.width=width;canvas.height=height;const context=canvas.getContext('2d');if(!context)return'';const image=context.createImageData(width,height);for(let index=0;index<mask.length;index+=1)if(mask[index])image.data.set(color,index*4);context.putImageData(image,0,0);return canvas.toDataURL();}
  private regionMaskFingerprint(mask:Uint8Array|undefined):string{if(!mask)return'none';let hash=2166136261,count=0;for(let index=0;index<mask.length;index++)if(mask[index]){hash^=index;hash=Math.imul(hash,16777619);count++;}return`${count}:${(hash>>>0).toString(16)}`;}
  private candidateIoU(a:DetectionCandidate,b:DetectionCandidate):number{const x=Math.max(a.boundingBox.x,b.boundingBox.x),y=Math.max(a.boundingBox.y,b.boundingBox.y),right=Math.min(a.boundingBox.x+a.boundingBox.width,b.boundingBox.x+b.boundingBox.width),bottom=Math.min(a.boundingBox.y+a.boundingBox.height,b.boundingBox.y+b.boundingBox.height),intersection=Math.max(0,right-x)*Math.max(0,bottom-y),union=a.boundingBox.width*a.boundingBox.height+b.boundingBox.width*b.boundingBox.height-intersection;return union?intersection/union:0;}
  private expandedCollisionLine():{start:Point2D;end:Point2D}|null{const candidate=this.candidates[0],current=this.lastSeedCoordinates?.plan,previous=this.seedHistory.at(-1)?.plan;if(!candidate||!current||!previous)return null;const xs=candidate.polygon.map(([x])=>x),ys=candidate.polygon.map(([,y])=>y),dx=Math.abs(current[0]-previous[0]),dy=Math.abs(current[1]-previous[1]);if(dy>=dx){const y=(current[1]+previous[1])/2;return{start:[Math.min(...xs),y],end:[Math.max(...xs),y]};}const x=(current[0]+previous[0])/2;return{start:[x,Math.min(...ys)],end:[x,Math.max(...ys)]};}
  private emitDrawing(): void { this.emit({ type: 'drawing-changed', points: structuredClone(this.state.drawing) }); }
  private emitDocumentChange(): void { const document = this.exportDocument(); this.emit({ type: 'history-changed', canUndo: this.state.canUndo || this.textLayer.canUndo, canRedo: this.state.canRedo || this.textLayer.canRedo }); this.emit({ type: 'document-changed', document }); }
  private emitTexts(): void {
    this.emit({ type: 'texts-changed', texts: structuredClone(this.textLayer.texts) });
    this.emit({ type: 'semantic-suggestions-changed', suggestions: structuredClone(this.textLayer.suggestions) });
    this.emit({ type: 'history-changed', canUndo: this.state.canUndo || this.textLayer.canUndo || this.separationUndo.length > 0, canRedo: this.state.canRedo || this.textLayer.canRedo || this.separationRedo.length > 0 });
  }
  private emit(event: WayfinderEditorEvent): void { this.listeners.forEach((listener) => listener(event)); }
  private assertActive(): void { if (this.destroyed) throw new Error('This WayfinderEditor has been destroyed.'); }
}
