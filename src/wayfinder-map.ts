import { createKioskMesh } from './kiosk-mesh';
import { normalizeMapDocument } from './map-document';
import { MapState } from './map-state';
import { layoutPoiMarkers } from './poi-layout';
import { createPoiMarkerDom, refreshPoiMarkerIcon, type PoiMarkerDom } from './poi-markers';
import { resolveDocumentConnectors, resolveDocumentPois, poiTypeVisible } from './poi-resolve';
import { isPoiSpaceType, poiCategory, type MapConnector, type MapPoi, type PoiType } from './poi-types';
import { resolvePoiDestination, resolveSpaceRouteDestination } from './route-destination';
import { validatePortalSegment } from './space-entrance';
import { buildRouteInstructions } from './route-instructions';
import { RouteAnimator } from './route-animator';
import {
  applyCameraReducedMotionGuard,
  cameraOptionsForAnimationPreset,
  computeTravelDurationMs,
  normalizeRouteAnimation,
  normalizeRouteCamera,
  resolveRouteAnimationPreset,
  type PartialRouteAnimationOptions,
  type PartialRouteCameraAnimationOptions,
  type RouteAnimationOptions,
  type RouteAnimationPresetId,
  type RouteCameraAnimationOptions,
  type RouteCameraProximity,
  type RouteGuidanceSpeed,
  type RouteOrientationMode,
  type CameraPadding,
  type CameraPose
} from './route-animation-options';
import {
  applyCameraPose,
  RouteCameraController,
  activeInstructionIndex,
  captureCameraPose,
  type RouteCameraPhase
} from './route-camera-controller';
import { buildRoutingDebugGroup } from './route-mesh';
import { prepareRoutePolylineDetailed } from './route-polyline';
import { findRoute } from './routing';
import { activeWalkableGraph, auditRoutingGraph, listInvalidEdgeIds } from './routing-audit';
import {
  buildNavigableFloorGeometry,
  validateNavigableSegment
} from './navigable-geometry';
import { resolveConnectorPlacement, resolvePoiIconAnchor } from './connector-placement';
import {
  resolveEscalatorBandByConnectorId,
  type ResolvedEscalatorBand
} from './escalator-band';
import {
  applyVerticalTransferReducedMotion,
  normalizeVerticalTransferAnimation,
  DEFAULT_VERTICAL_TRANSFER_ANIMATION,
  type VerticalTransferAnimationOptions
} from './vertical-transfer-options';
import {
  sampleElevatorTransfer,
  sampleEscalatorTransfer,
  computeEscalatorBoardingFocusPose,
  type VerticalTransferSample
} from './vertical-transfer-controller';
import {
  shouldSkipBoardingSettle,
  type CameraHandoffTimelineEntry,
  type RouteCameraEndBehavior
} from './route-camera-handoff';
import type {
  ActiveRouteSnapshot,
  MapKiosk,
  RouteResult,
  RoutingGraph
} from './routing-types';
import { buildWalkableContext } from './walkable';
import {
  resolveUnitBaseColor,
  softenUnitRoofColor,
  type SemanticRenderRole
} from './unit-color';
import { fitPerspectiveCamera, mapPointToWorld, DEFAULT_ARCHITECTURAL_FIT_PADDING, DEFAULT_LEGACY_FIT_PADDING } from './scene-math';
import {
  createPointerGesture,
  markGestureCameraDragIfNeeded,
  shouldActivateDomPointerGesture,
  shouldActivatePointerGesture,
  updatePointerGestureMove,
  type GestureCameraPose,
  type PointerGestureState,
  type PointerHitTarget
} from './pointer-gesture';
import { ensurePolygonWinding, normalizeClosedPolygon } from './polygon-normalize';
import {
  buildVoidRailingWalls,
  pointAtBoundaryDistance,
  type BoundaryOpening,
  type BoundaryOpeningRole
} from './void-railing';
import type {
  MapDocument,
  MapDocumentV2,
  MapFilter,
  MapSpace,
  MapWall,
  Point2D,
  PolygonGeometry,
  WayfinderCameraFitOptions,
  WayfinderEvent,
  WayfinderEventListener,
  WayfinderInteractionOptions,
  WayfinderOptions
} from './types';
import { CSS2DObject, CSS2DRenderer } from 'three/examples/jsm/renderers/CSS2DRenderer.js';
import {
  DebugObjectRegistry,
  VisibleLineCaptureRecorder,
  inventorySceneLines,
  type DebugRegistrySnapshotEntry,
  type LineLifecycleTimelineEntry,
  type SceneLineInventoryEntry,
  type VisibleLineCapture
} from './scene-line-inventory';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import {
  ACESFilmicToneMapping,
  AmbientLight,
  BoxGeometry,
  Box3,
  BufferGeometry,
  Color,
  DirectionalLight,
  DoubleSide,
  ExtrudeGeometry,
  Float32BufferAttribute,
  Group,
  HemisphereLight,
  Line,
  LineBasicMaterial,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  MathUtils,
  Object3D,
  PCFSoftShadowMap,
  PerspectiveCamera,
  PlaneGeometry,
  Raycaster,
  Scene,
  Shape,
  SRGBColorSpace,
  Vector2,
  Vector3,
  WebGLRenderer
} from 'three';
import {
  classifyLabelKind,
  declutterLabels,
  insetEdgeMidpoint,
  isValidSpacePolygon,
  spaceArea,
  type LabelPriorityKind
} from './architectural-geometry';
import {
  resolveArchitecturalObjectKind,
  usesFacilityModel,
  usesRetailUnitRender,
  usesServiceRoomRender,
  type ArchitecturalObjectKind
} from './architectural-object-kind';
import { buildFacilityModel, facilityMarkerElevation } from './facility-geometry';
import { buildStorefrontWallSegments } from './storefront-walls';
import { resolveArchitecturalTheme, wallDefaultsForType, type ArchitecturalTheme } from './architectural-theme';
import {
  DEFAULT_ARCHITECTURAL_VIEW_OPTIONS,
  mergeViewOptions,
  shadowMapSizeForQuality,
  VIEW_PRESETS,
  type ArchitecturalViewOptions,
  type LabelMode,
  type PartialArchitecturalViewOptions,
  type PoiLabelMode,
  type RoofMode,
  type ViewPresetId,
  type WallMode
} from './architectural-view-options';
import {
  resolveSpaceRoofMode,
  resolveUnitWallHeight,
  resolveUnitWallThickness
} from './architectural-overrides';
import { IconRegistry, type WayfinderIconDefinition } from './icons';
import {
  DEFAULT_FLOOR_HEIGHT_M,
  floorElevationMap,
  resolveFloorElevation,
  sortFloorsByElevation
} from './floor-elevation';
import {
  FloorTransitionController,
  type FloorVisualState
} from './floor-transition';
import {
  applyFloorTransitionPreset,
  DEFAULT_FLOOR_TRANSITION,
  mergeFloorTransitionOptions,
  normalizeFloorTransitionOptions,
  type FloorStackMode,
  type FloorTransitionMode,
  type FloorTransitionOptions,
  type FloorTransitionPresetId,
  type PartialFloorTransitionOptions,
  type SetFloorOptions
} from './floor-transition-options';
import {
  cameraAzimuthFromPose,
  cameraPolarFromPose,
  fitCameraToFloorBounds,
  type FloorFootprintBoundsInput
} from './floor-transition-camera';
import { FloorGhostAppearance } from './floor-ghost';
import {
  planRouteJourneyWithAlternatives,
  buildMultiFloorRoutingGraph
} from './vertical-routing';
import {
  resolveVerticalRoutingCosts,
  resolveVerticalRoutingPolicy,
  type RouteAlternativeSummary,
  type TenantVerticalRoutingRules,
  type VerticalRoutingCosts,
  type VerticalRoutingPolicy
} from './vertical-routing-policy';
import { RouteJourneyPlaybackController, type JourneyPlaybackTick } from './route-journey-playback';
import { auditMultiFloorRouting } from './routing-multifloor-audit';
import {
  DEFAULT_ROUTE_JOURNEY_PLAYBACK,
  type RouteJourney,
  type RoutePreference,
  type RouteJourneyPlaybackOptions,
  type FloorWalkingLeg,
  type VerticalTransferLeg
} from './route-journey-types';
import {
  buildJourneySemanticInstructions,
  journeyHasMultipleFloors
} from './route-journey-instructions';
import {
  buildPlannedRouteJourney,
  validateJourneyLegContinuity,
  type PlannedRouteJourney
} from './route-journey-plan';
import {
  RouteJourneyOrchestrator,
  type JourneyOrchestratorSnapshot
} from './route-journey-orchestrator';
import {
  applyFloorOverviewPreset,
  DEFAULT_FLOOR_OVERVIEW,
  mergeFloorOverviewOptions,
  normalizeFloorOverviewOptions,
  type FloorDisplayMode,
  type FloorOverviewOptions,
  type FloorOverviewPresetId,
  type FloorOverviewState,
  type PartialFloorOverviewOptions
} from './floor-overview-options';
import {
  resolveAllFloorRenderStates,
  type FloorRenderContext,
  type ResolvedFloorRenderState
} from './floor-render-state';
import {
  computeBuildingOverviewBounds,
  computeOverviewFloorYs,
  fitCameraToBuildingOverview,
  FloorOverviewController,
  overviewBadgeLocalOffset,
  overviewEnterDurationMs,
  overviewExitDurationMs,
  type OverviewFloorPose
} from './floor-overview';
import {
  collectOverviewFloorRoles,
  formatOverviewBadgeContent,
  resolveLocationFloorId,
  type CurrentLocation,
  type CurrentLocationSource
} from './floor-location';

export interface WayfinderLoadOptions {
  /** true ise kamera/framing korunur (editör canlı önizleme). */
  preserveCamera?: boolean;
}

export type RenderInvalidationReason =
  | 'set-floor'
  | 'floor-visibility'
  | 'document-load'
  | 'selection'
  | 'filter'
  | 'label-poi'
  | 'view-options'
  | 'route'
  | 'resize'
  | 'floor-transition'
  | 'floor-overview'
  | 'controls'
  | 'manual';

type SpaceMesh = Mesh & { userData: { spaceId?: string; role?: string; [key: string]: unknown } };

interface OverviewBadgeVisual {
  floorId: string;
  object: CSS2DObject;
  button: HTMLButtonElement;
}

interface ControlsLimitsSnapshot {
  minDistance: number;
  maxDistance: number;
  minPolarAngle: number;
  maxPolarAngle: number;
}

interface SpaceVisual {
  group: Group;
  floor: SpaceMesh;
  walls: SpaceMesh[];
  roof: SpaceMesh | null;
  floorMaterial: MeshStandardMaterial;
  roofMaterial: MeshStandardMaterial | null;
  label: CSS2DObject;
  area: number;
  kind: LabelPriorityKind;
  objectKind: ArchitecturalObjectKind;
  ring: Point2D[];
  geometryData: PolygonGeometry;
  facilityMeshes: Mesh[];
}

interface MaterialCache {
  wallTop: MeshStandardMaterial;
  wallSide: MeshStandardMaterial;
  wallTopSelected: MeshStandardMaterial;
  wallSideSelected: MeshStandardMaterial;
  floorPlate: MeshStandardMaterial;
  floorBorder: MeshStandardMaterial;
  walkable: MeshStandardMaterial;
  service: MeshStandardMaterial;
  structural: MeshStandardMaterial;
  partition: MeshStandardMaterial;
  railing: MeshStandardMaterial;
  railingGlass: MeshStandardMaterial;
  railingHandrail: MeshStandardMaterial;
  voidBackdrop: MeshStandardMaterial;
  serviceRoomFloor: MeshStandardMaterial;
  serviceRoomWall: MeshStandardMaterial;
  categoryFloors: Map<string, MeshStandardMaterial>;
  categoryRoofs: Map<string, MeshStandardMaterial>;
  facility: Map<string, MeshStandardMaterial>;
}

interface SceneLayerGroups {
  floorPlate: Group;
  floorPerimeter: Group;
  structuralWalls: Group;
  voidRailings: Group;
  partitionWalls: Group;
  units: Group;
  pois: Group;
  kiosks: Group;
  routes: Group;
  routingDebug: Group;
  atriumDebug: Group;
}

interface FloorScene {
  root: Group;
  layers: SceneLayerGroups;
}

interface SharedSceneLayers {
  routes: Group;
  routingDebug: Group;
  atriumDebug: Group;
}

function createSemanticLayerGroups(): SceneLayerGroups {
  const groups: SceneLayerGroups = {
    floorPlate: new Group(),
    floorPerimeter: new Group(),
    structuralWalls: new Group(),
    voidRailings: new Group(),
    partitionWalls: new Group(),
    units: new Group(),
    pois: new Group(),
    kiosks: new Group(),
    routes: new Group(),
    routingDebug: new Group(),
    atriumDebug: new Group()
  };
  groups.floorPlate.userData.semanticGroup = 'floorPlateGroup';
  groups.floorPerimeter.userData.semanticGroup = 'floorPerimeterGroup';
  groups.structuralWalls.userData.semanticGroup = 'structuralWallsGroup';
  groups.voidRailings.userData.semanticGroup = 'voidRailingsGroup';
  groups.partitionWalls.userData.semanticGroup = 'partitionWallsGroup';
  groups.units.userData.semanticGroup = 'unitsGroup';
  groups.pois.userData.semanticGroup = 'poiGroup';
  groups.kiosks.userData.semanticGroup = 'kioskGroup';
  groups.routes.userData.semanticGroup = 'routeGroup';
  groups.routingDebug.userData.semanticGroup = 'routingDebugGroup';
  groups.atriumDebug.userData.semanticGroup = 'atriumDebugGroup';
  groups.atriumDebug.visible = false;
  return groups;
}

interface PoiVisual {
  poi: MapPoi;
  object: CSS2DObject;
  dom: PoiMarkerDom;
}

interface KioskVisual {
  kiosk: MapKiosk;
  group: Group;
  label: CSS2DObject;
}

export interface RouteOptions {
  accessible?: boolean;
  focus?: boolean;
  /** Çok katlı tercih; accessible:true ile 'accessible' eşlenir. */
  preference?: import('./route-journey-types').RoutePreference;
  /** Journey playback başlat (varsayılan true). */
  play?: boolean;
  /** Request-only override; does not mutate instance policy or MapDocument. */
  verticalRouting?: Partial<VerticalRoutingPolicy>;
}

export interface JourneyPhaseTimelineEntry {
  generation: number;
  journeyId: string;
  legIndex: number;
  phase: string;
  startedAt: number;
  endedAt: number | null;
  durationMs: number | null;
  cameraOwner: string | null;
  floorId: string | null;
}

export class WayfinderMap {
  private readonly state = new MapState();
  private readonly scene = new Scene();
  private readonly camera: PerspectiveCamera;
  private readonly renderer: WebGLRenderer;
  private readonly labelRenderer = new CSS2DRenderer();
  private verticalTransferOverlay: HTMLDivElement | null = null;
  private verticalTransferArrow: HTMLSpanElement | null = null;
  private verticalTransferCurrentFloor: HTMLSpanElement | null = null;
  private verticalTransferTargetFloor: HTMLSpanElement | null = null;
  private verticalTransferCaption: HTMLParagraphElement | null = null;
  private readonly controls: OrbitControls;
  private readonly raycaster = new Raycaster();
  private readonly pointer = new Vector2();
  private readonly root = new Group();
  private readonly listeners = new Set<WayfinderEventListener>();
  private readonly visuals = new Map<string, SpaceVisual>();
  private readonly poiVisuals = new Map<string, PoiVisual>();
  private readonly iconRegistry = new IconRegistry();
  private resolvedPois: MapPoi[] = [];
  private resolvedConnectors: MapConnector[] = [];
  private selectedPoiId: string | null = null;
  private readonly selectableMeshes: SpaceMesh[] = [];
  private readonly kioskMeshes: Mesh[] = [];
  private readonly structuralMeshes: Mesh[] = [];
  private readonly floorBorderMeshes: Mesh[] = [];
  /** @deprecated per-floor scenes; shared routes/debug burada. */
  private layerGroups: SceneLayerGroups | null = null;
  private readonly floorScenes = new Map<string, FloorScene>();
  private floorStack: Group | null = null;
  private sharedLayers: SharedSceneLayers | null = null;
  private floorTransitionOptions: FloorTransitionOptions = { ...DEFAULT_FLOOR_TRANSITION };
  private readonly floorTransition = new FloorTransitionController();
  private readonly floorGhost = new FloorGhostAppearance();
  private floorElevations = new Map<string, number>();
  private orderedFloorIds: string[] = [];
  private raycastSuspended = false;
  /** Floor transition generation — eski reveal callback’lerini iptal eder. */
  private floorTransitionGeneration = 0;
  private labelsSuspended = false;
  private labelRevealPhase: 'idle' | 'awaiting-stable-frame' | 'revealing' = 'idle';
  private labelRevealToken = 0;
  private labelStableFramesLeft = 0;
  private labelRevealElapsedMs = 0;
  private labelRevealFrozenIds: ReadonlySet<string> | null = null;
  private controlsDampingSuspended = false;
  private floorOverviewOptions: FloorOverviewOptions = { ...DEFAULT_FLOOR_OVERVIEW };
  private floorDisplayMode: FloorDisplayMode = 'single';
  private overviewHoveredFloorId: string | null = null;
  /** Overview’dan seçilen / çıkış hedefi — fiziksel konum değil. */
  private overviewSelectedFloorId: string | null = null;
  private currentLocation: CurrentLocation | null = null;
  private followJourneyLocation = false;
  private overviewGeneration = 0;
  private readonly floorOverview = new FloorOverviewController();
  private overviewYs = new Map<string, number>();
  private readonly overviewBadges = new Map<string, OverviewBadgeVisual>();
  private readonly overviewHitProxies = new Map<string, Mesh>();
  private overviewHoverCandidate: string | null = null;
  private overviewHoverCandidateSince = 0;
  private controlsLimitsSnapshot: ControlsLimitsSnapshot | null = null;
  private overviewFitDistance = 40;
  private readonly kioskVisuals = new Map<string, KioskVisual>();
  private activeKioskId: string | null = null;
  private activeRoute: ActiveRouteSnapshot | null = null;
  private activeJourney: RouteJourney | null = null;
  private verticalRoutingPolicy: VerticalRoutingPolicy;
  private readonly verticalRoutingCosts: VerticalRoutingCosts;
  private readonly tenantRoutingRules?: TenantVerticalRoutingRules;
  private routeAlternatives: RouteAlternativeSummary[] = [];
  private plannedJourney: PlannedRouteJourney | null = null;
  private readonly journeyPlayback = new RouteJourneyPlaybackController();
  private readonly journeyOrchestrator = new RouteJourneyOrchestrator();
  private journeyPlaybackOptions: RouteJourneyPlaybackOptions = { ...DEFAULT_ROUTE_JOURNEY_PLAYBACK };
  private journeyPhaseKey = '';
  private journeyInOverview = false;
  private journeyPlayAfterReady = true;
  private journeyFocusAfterReady = true;
  private journeyPendingSnapshot: ActiveRouteSnapshot | null = null;
  private journeyWalkNotified = false;
  private journeyDebugTraces: Record<string, unknown>[] = [];
  private journeyPhaseTimeline: JourneyPhaseTimelineEntry[] = [];
  private activeJourneyTimelinePhase: JourneyPhaseTimelineEntry | null = null;
  private readonly visibleLineRecorder = new VisibleLineCaptureRecorder();
  private readonly debugObjectRegistry = new DebugObjectRegistry();
  private renderedFrameId = 0;
  private pendingFloorChangeSource: 'user' | 'journey' | 'api' | 'overview' = 'api';
  private verticalTransferGroup: Group | null = null;
  private verticalTransferSample: VerticalTransferSample | null = null;
  private verticalTransferCameraSeed: CameraPose | null = null;
  private verticalTransferBand: ResolvedEscalatorBand | null = null;
  private verticalTransferCommittedFloor: string | null = null;
  private verticalTransferCueKey = '';
  private selectedJourneyConnectorId: string | null = null;
  /** Route travel bitti; vertical aynı frame yazmasın. */
  private routeCameraHandoffPending = false;
  private routeCameraHandoffReady = false;
  private verticalTransferSkipBoardingSettle = false;
  private verticalTransferSkipBoardingChecked = false;
  private walkLegEndBehavior: RouteCameraEndBehavior = 'arrival-focus';
  private cameraHandoffTimeline: CameraHandoffTimelineEntry[] = [];
  private cameraHandoffRecording = false;
  private cameraHandoffRecordUntil = 0;
  private lastHandoffCaller: string | null = null;
  private routeGroup: Group | null = null;
  private routeAnimator: RouteAnimator | null = null;
  private readonly routeCamera = new RouteCameraController();
  private routeSessionPose: CameraPose | null = null;
  private routeCameraUserInterrupted = false;
  private cameraDriving = false;
  private restoringPose: {
    from: CameraPose;
    to: CameraPose;
    elapsed: number;
    duration: number;
  } | null = null;
  private activePointerGesture: PointerGestureState | null = null;
  private activePointerCount = 0;
  private controlsGestureActive = false;
  private suppressNextClickSelection = false;
  private readonly cameraFitOverrides: WayfinderCameraFitOptions;
  private routeCameraPadding: { top: number; right: number; bottom: number; left: number } = {
    top: 24,
    right: 24,
    bottom: 24,
    left: 24
  };
  private userMovedCamera = false;
  private compassEl: HTMLButtonElement | null = null;
  private compassNeedle: HTMLSpanElement | null = null;
  private routingDebugVisible = false;
  private connectorPlacementDebugVisible = false;
  private atriumGeometryDebugVisible = false;
  private atriumDebugSource: Array<{
    voidId: string;
    floorId: string;
    ring: readonly Point2D[];
    openings?: readonly BoundaryOpening[];
  }> = [];
  private needsRender = true;
  private renderLoopActive = false;
  private lastFrameTime = 0;
  private pageVisible = true;
  private reducedMotionQuery: MediaQueryList | null = null;
  private prefersReducedMotion = false;
  private readonly resizeObserver: ResizeObserver;
  private poiUpdateAt = 0;
  private facilityUpdateAt = 0;
  private readonly options: Required<Omit<WayfinderOptions, 'architectural' | 'enableShadows' | 'tenantTheme' | 'viewOptions' | 'camera' | 'interaction' | 'floorTransition' | 'floorOverview' | 'tenantRoutingOptions' | 'routingOptions' | 'tenantRoutingRules'>> & {
    architectural: ArchitecturalTheme;
    enableShadows: boolean;
  };
  private readonly interaction: Required<WayfinderInteractionOptions>;
  private readonly hasExplicitRenderStyle: boolean;
  private readonly theme: ArchitecturalTheme;
  private readonly isMobile: boolean;
  private viewOptions: ArchitecturalViewOptions;
  private lastAppliedWallHeight: number;
  private lastAppliedWallThickness: number;
  /** Preview wall mode — belge wallHeight değerlerini silmeden düşük/gizli uygular. */
  private previewWallMode: WallMode = 'full';
  private materials: MaterialCache | null = null;
  private sun: DirectionalLight | null = null;
  private frameId = 0;
  private destroyed = false;
  private framedBounds: Box3 | null = null;
  private readonly cameraDirection = new Vector3();
  private labelUpdateAt = 0;
  private focusedSpaceId: string | null = null;
  private readonly projected = new Vector3();

  constructor(private readonly container: HTMLElement, options: WayfinderOptions = {}) {
    this.tenantRoutingRules = options.tenantRoutingRules
      ? structuredClone(options.tenantRoutingRules)
      : undefined;
    const tenantPolicy = {
      ...options.tenantRoutingOptions?.vertical,
      ...(options.tenantRoutingRules?.defaultMode
        ? { mode: options.tenantRoutingRules.defaultMode }
        : undefined),
      ...(options.tenantRoutingRules?.accessibleOnly ? { requireAccessible: true } : undefined)
    };
    this.verticalRoutingPolicy = resolveVerticalRoutingPolicy(
      tenantPolicy,
      options.routingOptions?.vertical
    );
    this.verticalRoutingCosts = resolveVerticalRoutingCosts(
      options.tenantRoutingOptions?.costs,
      options.routingOptions?.costs
    );
    this.hasExplicitRenderStyle = options.renderStyle !== undefined;
    this.theme = resolveArchitecturalTheme(options.architectural);
    this.viewOptions = mergeViewOptions(
      DEFAULT_ARCHITECTURAL_VIEW_OPTIONS,
      options.tenantTheme,
      options.viewOptions
    );
    this.floorTransitionOptions = normalizeFloorTransitionOptions({
      ...DEFAULT_FLOOR_TRANSITION,
      ...(options.tenantTheme as { floorTransition?: PartialFloorTransitionOptions } | undefined)?.floorTransition,
      ...options.floorTransition
    });
    // tenantTheme.floorTransition viewOptions içinde olmayabilir — options.floorTransition öncelikli
    if (options.floorTransition) {
      this.floorTransitionOptions = mergeFloorTransitionOptions(
        this.floorTransitionOptions,
        options.floorTransition
      );
    }
    this.floorTransition.setEvents({
      onStarted: (payload) => this.emit({ type: 'floor-transition-started', ...payload }),
      onProgress: (payload) => this.emit({ type: 'floor-transition-progress', ...payload }),
      onCompleted: (payload) => this.emit({ type: 'floor-transition-completed', ...payload }),
      onInterrupted: (payload) => this.emit({ type: 'floor-transition-interrupted', ...payload })
    });
    this.journeyPlayback.setEvents({
      onLegStarted: (payload) => this.emit({ type: 'route-leg-started', ...payload }),
      onLegCompleted: (payload) => this.emit({ type: 'route-leg-completed', ...payload }),
      onVerticalStarted: (payload) => {
        const generation = this.journeyOrchestrator.activeJourneyGeneration;
        this.routeCamera.cancel('floor-change');
        this.journeyOrchestrator.releaseCameraOwner('route', generation);
        this.journeyOrchestrator.setCameraOwner('vertical-transfer', generation);
        this.floorTransitionGeneration += 1;
        this.suspendFloorLabels(this.floorTransitionGeneration);
        this.clearRoutingDebugObjects();
        this.clearVerticalTransferVisualization();
        this.emit({ type: 'vertical-transfer-started', ...payload });
      },
      onFloorPassed: (payload) => {
        const floor = this.state.document?.floors.find((item) => item.id === payload.floorId);
        this.emit({
          type: 'vertical-transfer-floor-passed',
          ...payload,
          floorLabel: floor?.label
        });
      },
      onVerticalArrived: (payload) => {
        this.emit({ type: 'vertical-transfer-arrived', ...payload });
      },
      onPaused: (payload) => this.emit({ type: 'route-journey-paused', ...payload }),
      onResumed: (payload) => this.emit({ type: 'route-journey-resumed', ...payload }),
      onCompleted: (payload) => {
        this.emit({ type: 'route-journey-completed', ...payload });
        this.journeyOrchestrator.markCompleted(this.journeyOrchestrator.activeJourneyGeneration);
        this.clearVerticalTransferVisualization();
        this.highlightRouteDestination();
      }
    });
    this.journeyOrchestrator.setHost({
      prepareForJourneyPlayback: (generation) => this.prepareForJourneyPlayback(generation),
      requestOriginFloor: (floorId, generation, animate) =>
        this.requestJourneyOriginFloor(floorId, generation, animate),
      isOriginFloorReady: (floorId) => this.isJourneyOriginFloorReady(floorId),
      beginPlayingLegs: (generation) => this.beginJourneyPlayingLegs(generation),
      onPreflightFailed: (generation, message) => {
        if (!this.journeyOrchestrator.isGenerationCurrent(generation)) return;
        this.emit({
          type: 'route-journey-failed',
          reason: 'preflight-failed',
          message
        });
      },
      logTrace: (entry) => {
        this.journeyDebugTraces.push(entry);
        if (this.journeyDebugTraces.length > 80) this.journeyDebugTraces.shift();
      }
    });
    this.floorOverviewOptions = normalizeFloorOverviewOptions({
      ...DEFAULT_FLOOR_OVERVIEW,
      ...(options.tenantTheme as { floorOverview?: PartialFloorOverviewOptions } | undefined)?.floorOverview,
      ...(options as { floorOverview?: PartialFloorOverviewOptions }).floorOverview
    });
    if ((options as { floorOverview?: PartialFloorOverviewOptions }).floorOverview) {
      this.floorOverviewOptions = mergeFloorOverviewOptions(
        this.floorOverviewOptions,
        (options as { floorOverview?: PartialFloorOverviewOptions }).floorOverview
      );
    }
    this.lastAppliedWallHeight = this.viewOptions.units.wallHeight;
    this.lastAppliedWallThickness = this.viewOptions.units.wallThickness;
    const enableShadows = this.viewOptions.shadows.enabled ?? options.enableShadows ?? true;
    this.options = {
      backgroundColor: options.backgroundColor ?? '#e8ebe4',
      selectedColor: options.selectedColor ?? '#e35a38',
      floorColor: options.floorColor ?? this.viewOptions.floorPlate.color,
      wallColor: options.wallColor ?? this.viewOptions.units.wallColor,
      walkableColor: options.walkableColor ?? '#ece8e0',
      renderStyle: options.renderStyle ?? 'legacy-blocks',
      architectural: this.theme,
      enableShadows
    };
    this.interaction = {
      focusOnSpaceClick: options.interaction?.focusOnSpaceClick ?? true,
      spaceFocusDurationMs: options.interaction?.spaceFocusDurationMs ?? 550,
      spaceFocusZoom: options.interaction?.spaceFocusZoom ?? 1.15,
      clickMovementThresholdPx: options.interaction?.clickMovementThresholdPx ?? 6
    };
    this.cameraFitOverrides = {
      initialFitPadding: options.camera?.initialFitPadding,
      maxInitialDistance: options.camera?.maxInitialDistance
    };
    this.isMobile = typeof navigator !== 'undefined' && /Mobi|Android/i.test(navigator.userAgent);
    this.prefersReducedMotion =
      typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (typeof matchMedia !== 'undefined') {
      this.reducedMotionQuery = matchMedia('(prefers-reduced-motion: reduce)');
      this.reducedMotionQuery.addEventListener?.('change', this.onReducedMotionChange);
    }
    this.syncGhostConfigFromOptions();
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', this.onVisibilityChange);
    }
    this.camera = new PerspectiveCamera(this.theme.cameraFov, 1, 0.1, 1000);
    // Ghost katlar layer 1’de; raycast yalnız 0, kamera her ikisini de çizer
    this.camera.layers.enable(0);
    this.camera.layers.enable(1);
    this.cameraDirection.set(...this.theme.cameraDirection).normalize();
    this.renderer = new WebGLRenderer({ antialias: true, alpha: false });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.isMobile ? 1.5 : 2));
    this.renderer.setClearColor(this.options.backgroundColor);
    this.renderer.outputColorSpace = SRGBColorSpace;
    this.renderer.toneMapping = ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = this.theme.toneMappingExposure;
    if (this.options.enableShadows && !this.isMobile && this.renderer.shadowMap) {
      this.renderer.shadowMap.enabled = true;
      this.renderer.shadowMap.type = PCFSoftShadowMap;
    }
    this.renderer.domElement.className = 'wayfinder-canvas';
    this.labelRenderer.domElement.className = 'wayfinder-label-layer';
    this.labelRenderer.domElement.style.pointerEvents = 'none';
    this.container.classList.add('wayfinder-container');
    this.container.append(this.renderer.domElement, this.labelRenderer.domElement);
    this.createVerticalTransferOverlay();
    this.createCompassControl();
    this.camera.position.set(18, 14, 20);
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.minDistance = 4;
    this.controls.maxDistance = 120;
    // Aktif kat plakasının altına bakmayı engelle (π/2 = ufuk)
    this.controls.minPolarAngle = 0.12;
    this.controls.maxPolarAngle = Math.PI / 2.12;
    this.controls.addEventListener('start', this.onControlsStart);
    this.controls.addEventListener('change', this.onControlsChange);
    this.controls.addEventListener('end', this.onControlsEnd);
    this.scene.add(this.root);
    this.setupLighting();
    const canvas = this.renderer.domElement;
    canvas.addEventListener('pointerdown', this.onPointerDown);
    canvas.addEventListener('pointermove', this.onPointerMove);
    canvas.addEventListener('pointerup', this.onPointerUp);
    canvas.addEventListener('pointercancel', this.onPointerCancel);
    canvas.addEventListener('click', this.onCanvasClickCapture, true);
    window.addEventListener('blur', this.onWindowBlur);
    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(this.container);
    this.resize();
    this.requestRender();
  }

  load(document: MapDocument, options: WayfinderLoadOptions = {}): void {
    this.assertActive();
    if (!this.hasExplicitRenderStyle) this.options.renderStyle = document.schemaVersion === '2.0' ? 'architectural' : 'legacy-blocks';
    if (this.options.renderStyle === 'architectural') this.camera.fov = this.theme.cameraFov;
    else this.camera.fov = 45;
    this.camera.updateProjectionMatrix();
    this.floorTransition.cancel();
    this.floorOverview.cancel();
    this.clearOverviewHitProxies();
    for (const badge of this.overviewBadges.values()) {
      badge.object.parent?.remove(badge.object);
      badge.button.remove();
    }
    this.overviewBadges.clear();
    this.restoreControlsLimits();
    this.floorDisplayMode = 'single';
    this.overviewHoveredFloorId = null;
    this.overviewSelectedFloorId = null;
    this.currentLocation = null;
    this.floorGhost.restoreAll();
    this.raycastSuspended = false;
    this.state.load(document);
    const normalized = normalizeMapDocument(document).document;
    this.clearMapResources();
    this.materials = this.createMaterialCache();
    this.rebuildFloorScenes(normalized);
    this.resolvedPois = resolveDocumentPois(normalized);
    this.resolvedConnectors = resolveDocumentConnectors(normalized, this.resolvedPois);
    for (const space of normalized.spaces) this.createSpace(space, normalized);
    this.createFloorSlabs(normalized);
    if (this.options.renderStyle === 'architectural') this.createDocumentWalls(normalized);
    for (const poi of this.resolvedPois) this.createPoiMarker(poi);
    this.createKiosks(normalized);
    this.rebuildRoutingDebug(normalized);
    this.lastAppliedWallHeight = this.viewOptions.units.wallHeight;
    this.lastAppliedWallThickness = this.viewOptions.units.wallThickness;
    this.applyFloorArchitecturalToView(this.state.floorId, false);
    this.applyFloorStackVisibility();
    this.updateVisibility();
    this.applyViewAppearance();
    if (!options.preserveCamera) this.resetCamera();
    else {
      this.updateLabelLod(true);
      this.updatePoiLod(true);
      this.updateFacilityLod(true);
    }
    this.emit({ type: 'loaded', mapId: document.mapId });
    this.invalidate('document-load');
  }

  getActiveFloorId(): string | null {
    this.assertActive();
    return this.state.floorId;
  }

  setFloor(floorId: string, options: SetFloorOptions = {}): void {
    this.assertActive();
    const source = options.source ?? 'api';
    this.pendingFloorChangeSource = source;
    if (this.floorDisplayMode === 'building-overview' || this.floorOverview.isPlaying) {
      this.selectFloorFromOverview(floorId, options);
      return;
    }
    const previous = this.state.floorId;
    if (!previous) {
      this.state.setFloor(floorId);
      this.applyFloorArchitecturalToView(floorId, true);
      this.applyFloorStackVisibility();
      this.updateVisibility();
      this.emit({ type: 'floor-changed', floorId, source });
      this.invalidate('set-floor');
      return;
    }

    const animate =
      options.animate !== false &&
      this.floorTransitionOptions.enabled &&
      (options.transition ?? this.floorTransitionOptions.mode) !== 'instant' &&
      previous !== floorId;

    if (previous && previous !== floorId && this.routeCamera.isPlaying) {
      this.routeCamera.cancel('floor-change');
      this.routeCameraUserInterrupted = true;
      this.cameraDriving = false;
      this.routeAnimator?.setRevealExternallyDriven(false);
      this.routeSessionPose = null;
    }

    if (!animate || previous === floorId) {
      if (this.floorTransition.isPlaying) {
        this.finalizeFloorTransition(floorId, 'interrupt', { skipCamera: true });
      }
      this.state.setFloor(floorId);
      this.applyFloorArchitecturalToView(floorId, true);
      this.floorGhost.restoreAll();
      this.applyFloorStackVisibility();
      this.updateVisibility();
      this.raycastSuspended = false;
      this.activePointerGesture = null;
      this.suppressNextClickSelection = true;
      this.emit({ type: 'floor-changed', floorId, source });
      this.invalidate('set-floor');
      return;
    }

    const mode = options.transition ?? this.floorTransitionOptions.mode;
    this.beginFloorTransition(previous, floorId, mode);
  }

  setFloorTransitionOptions(partial: PartialFloorTransitionOptions): void {
    this.assertActive();
    this.floorTransitionOptions = mergeFloorTransitionOptions(this.floorTransitionOptions, partial);
    this.syncGhostConfigFromOptions();
    if (!this.floorTransition.isPlaying) this.applyFloorStackVisibility();
    this.invalidate('floor-transition');
  }

  getFloorTransitionOptions(): FloorTransitionOptions {
    this.assertActive();
    return structuredClone(this.floorTransitionOptions);
  }

  applyFloorTransitionPreset(preset: FloorTransitionPresetId): void {
    this.assertActive();
    this.floorTransitionOptions = applyFloorTransitionPreset(this.floorTransitionOptions, preset);
    this.syncGhostConfigFromOptions();
    if (!this.floorTransition.isPlaying) this.applyFloorStackVisibility();
    this.invalidate('floor-transition');
  }

  playFloorTransition(fromFloorId: string, toFloorId: string): void {
    this.assertActive();
    this.beginFloorTransition(fromFloorId, toFloorId, this.floorTransitionOptions.mode);
  }

  cancelFloorTransition(): void {
    this.assertActive();
    if (!this.floorTransition.isPlaying) return;
    this.finalizeFloorTransition(this.state.floorId ?? '', 'cancel');
  }

  setFloorStackMode(mode: FloorStackMode): void {
    this.assertActive();
    this.floorTransitionOptions = mergeFloorTransitionOptions(this.floorTransitionOptions, { stackMode: mode });
    if (!this.floorTransition.isPlaying) this.applyFloorStackVisibility();
    this.invalidate('floor-visibility');
  }

  getFloorStackMode(): FloorStackMode {
    this.assertActive();
    return this.floorTransitionOptions.stackMode;
  }

  showAllFloors(options: { animate?: boolean } = {}): void {
    this.assertActive();
    if (!this.floorOverviewOptions.enabled) return;
    if (!this.state.document?.floors.length) return;
    if (this.floorDisplayMode === 'building-overview' && !this.floorOverview.isPlaying) {
      this.frameBuildingOverviewCamera(true);
      return;
    }
    this.beginEnterFloorOverview(options.animate !== false);
  }

  exitAllFloors(options: { floorId?: string; animate?: boolean } = {}): void {
    this.assertActive();
    const target =
      options.floorId ??
      this.overviewSelectedFloorId ??
      this.state.floorId ??
      this.orderedFloorIds[this.orderedFloorIds.length - 1] ??
      '';
    if (!target) return;
    if (this.floorDisplayMode !== 'building-overview' && !this.floorOverview.isPlaying) {
      this.setFloor(target, { animate: options.animate });
      return;
    }
    this.beginExitFloorOverview(target, options.animate !== false);
  }

  isAllFloorsVisible(): boolean {
    this.assertActive();
    return this.floorDisplayMode === 'building-overview' || this.floorOverview.kind === 'enter';
  }

  setFloorOverviewOptions(partial: PartialFloorOverviewOptions): void {
    this.assertActive();
    this.floorOverviewOptions = mergeFloorOverviewOptions(this.floorOverviewOptions, partial);
    if (this.floorDisplayMode === 'building-overview' && !this.floorOverview.isPlaying) {
      this.refreshOverviewLayout();
    }
    this.invalidate('floor-overview');
  }

  getFloorOverviewOptions(): FloorOverviewOptions {
    this.assertActive();
    return structuredClone(this.floorOverviewOptions);
  }

  applyFloorOverviewPreset(preset: FloorOverviewPresetId): void {
    this.assertActive();
    this.floorOverviewOptions = applyFloorOverviewPreset(this.floorOverviewOptions, preset);
    if (this.floorDisplayMode === 'building-overview' && !this.floorOverview.isPlaying) {
      this.refreshOverviewLayout();
    }
    this.invalidate('floor-overview');
  }

  getFloorDisplayMode(): FloorDisplayMode {
    this.assertActive();
    return this.floorDisplayMode;
  }

  getFloorOverviewState(): FloorOverviewState {
    this.assertActive();
    const locationFloorId = this.resolveLocationFloorIdInternal();
    const destinationFloorId = this.resolveDestinationFloorIdInternal();
    return {
      mode: this.floorDisplayMode,
      locationFloorId,
      activeFloorId: this.state.floorId,
      hoveredFloorId: this.overviewHoveredFloorId,
      selectedFloorId: this.overviewSelectedFloorId,
      destinationFloorId,
      focusedFloorId: locationFloorId ?? this.overviewSelectedFloorId
    };
  }

  setCurrentLocation(input: {
    floorId: string;
    point: Point2D;
    source: CurrentLocationSource;
  }): void {
    this.assertActive();
    if (!this.state.document?.floors.some((f) => f.id === input.floorId)) {
      throw new Error(`Unknown floorId "${input.floorId}".`);
    }
    this.currentLocation = {
      floorId: input.floorId,
      point: [input.point[0], input.point[1]],
      source: input.source
    };
    this.emit({
      type: 'current-location-changed',
      floorId: input.floorId,
      point: [...input.point] as Point2D,
      source: input.source,
      locationFloorId: input.floorId,
      activeFloorId: this.state.floorId
    });
    if (this.floorDisplayMode === 'building-overview') {
      this.applyResolvedOverviewStates();
      this.invalidate('floor-overview');
    }
  }

  getCurrentLocation(): CurrentLocation | null {
    this.assertActive();
    return this.currentLocation
      ? {
          floorId: this.currentLocation.floorId,
          point: [...this.currentLocation.point] as Point2D,
          source: this.currentLocation.source
        }
      : null;
  }

  clearCurrentLocation(): void {
    this.assertActive();
    if (!this.currentLocation) return;
    this.currentLocation = null;
    this.emit({
      type: 'current-location-changed',
      floorId: null,
      point: null,
      source: null,
      locationFloorId: null,
      activeFloorId: this.state.floorId
    });
    if (this.floorDisplayMode === 'building-overview') {
      this.applyResolvedOverviewStates();
      this.invalidate('floor-overview');
    }
  }

  /** Overview’da fiziksel konum katına kamerayı / highlight’ı odakla; activeFloor değişmez. */
  focusLocationFloor(): void {
    this.assertActive();
    const locationFloorId = this.resolveLocationFloorIdInternal();
    if (!locationFloorId) return;
    if (this.floorDisplayMode === 'building-overview') {
      this.applyResolvedOverviewStates();
      this.frameBuildingOverviewCamera(true);
      this.emit({
        type: 'floor-overview-location-highlighted',
        locationFloorId,
        activeFloorId: this.state.floorId
      });
    } else {
      this.setFloor(locationFloorId, { animate: true, source: 'api' });
    }
  }

  setFollowJourneyLocation(enabled: boolean): void {
    this.assertActive();
    this.followJourneyLocation = enabled;
  }

  /** Merkezi render invalidation — idle RAF’ı uyandırır. */
  invalidate(reason: RenderInvalidationReason = 'manual'): void {
    void reason;
    this.requestRender();
  }

  setFilter(filter: MapFilter): void {
    this.assertActive();
    this.state.setFilter(filter);
    this.updateMaterials();
    this.applyViewVisibility();
    this.emit({ type: 'filter-changed', filter: this.state.filter });
    this.invalidate('filter');
  }

  clearFilter(): void {
    this.assertActive();
    this.state.clearFilter();
    this.updateMaterials();
    this.applyViewVisibility();
    this.emit({ type: 'filter-changed', filter: null });
    this.invalidate('filter');
  }

  showStore(storeId: string): void {
    const space = this.state.findByStoreId(storeId);
    if (!space) throw new Error(`Unknown storeId "${storeId}".`);
    this.selectSpace(space, { focus: 'instant' });
  }

  showSpace(spaceId: string): void {
    const space = this.state.findBySpaceId(spaceId);
    if (!space) throw new Error(`Unknown spaceId "${spaceId}".`);
    if (isPoiSpaceType(space.type)) {
      const linked = this.resolvedPois.find((poi) => poi.spaceId === space.id);
      if (linked) {
        this.showPoi(linked.id);
        return;
      }
    }
    this.selectSpace(space, { focus: 'instant' });
  }

  clearSelection(): void {
    this.assertActive();
    this.state.selectedSpaceId = null;
    this.focusedSpaceId = null;
    this.selectedPoiId = null;
    this.updateMaterials();
    this.updateLabelLod(true);
    this.updatePoiLod(true);
    this.emit({ type: 'selection-changed', spaceId: null, storeId: null });
    this.invalidate('selection');
  }

  registerIcon(name: string, definition: WayfinderIconDefinition): void {
    this.assertActive();
    this.iconRegistry.registerIcon(name, definition);
    this.refreshPoiIcons();
  }

  setPoiIcon(poiType: string, iconName: string): void {
    this.assertActive();
    this.iconRegistry.setPoiIcon(poiType, iconName);
    this.refreshPoiIcons();
  }

  setPoiVisibility(visible: boolean): void {
    this.setViewOptions({ pois: { visible } });
  }

  setPoiLabelMode(mode: PoiLabelMode): void {
    this.setViewOptions({ pois: { labelMode: mode } });
  }

  setPoiTypeVisibility(poiType: PoiType | string, visible: boolean): void {
    this.setViewOptions({ pois: { typeVisibility: { [poiType]: visible } } });
  }

  selectPoi(poiId: string): void {
    this.assertActive();
    const visual = this.poiVisuals.get(poiId);
    if (!visual) throw new Error(`Unknown poiId "${poiId}".`);
    this.applyPoiSelection(visual.poi, false);
  }

  showPoi(poiId: string): void {
    this.assertActive();
    const visual = this.poiVisuals.get(poiId);
    if (!visual) throw new Error(`Unknown poiId "${poiId}".`);
    this.applyPoiSelection(visual.poi, true);
  }

  clearPoiSelection(): void {
    this.assertActive();
    if (!this.selectedPoiId) return;
    this.selectedPoiId = null;
    this.updatePoiLod(true);
  }

  getResolvedPois(): readonly MapPoi[] {
    return this.resolvedPois.map((poi) => structuredClone(poi));
  }

  getResolvedConnectors(): readonly MapConnector[] {
    return this.resolvedConnectors.map((connector) => structuredClone(connector));
  }

  setActiveKiosk(kioskId: string, options: { updateCurrentLocation?: boolean } = {}): void {
    this.assertActive();
    const document = this.state.document;
    if (!document) throw new Error('Load a map document first.');
    const kiosk = (document.kiosks ?? []).find((item) => item.id === kioskId);
    if (!kiosk) throw new Error(`Unknown kioskId "${kioskId}".`);
    if (kiosk.status === 'inactive') throw new Error(`Kiosk "${kioskId}" is inactive.`);
    this.activeKioskId = kioskId;
    const updateLocation = options.updateCurrentLocation !== false;
    if (updateLocation) {
      this.setCurrentLocation({
        floorId: kiosk.floorId,
        point: [...kiosk.position] as Point2D,
        source: 'kiosk'
      });
    } else {
      this.updateKioskVisibility();
    }
    this.updateKioskVisibility();
  }

  getActiveKiosk(): MapKiosk | null {
    this.assertActive();
    const document = this.state.document;
    if (!document || !this.activeKioskId) return null;
    const kiosk = (document.kiosks ?? []).find((item) => item.id === this.activeKioskId);
    return kiosk ? structuredClone(kiosk) : null;
  }

  routeFromKioskToStore(storeId: string, options: RouteOptions = {}): RouteResult {
    this.assertActive();
    const document = this.state.document;
    if (!document?.routingGraph) {
      return this.failRoute('Routing graph is missing.', { type: 'store', storeId, label: storeId });
    }
    const resolved = resolveSpaceRouteDestination(document, storeId, {
      accessible: options.accessible || options.preference === 'accessible'
    });
    if (resolved.status !== 'success') {
      this.emit({
        type: 'route-journey-failed',
        reason: resolved.reason,
        message: resolved.message,
        destination: { type: 'store', storeId, label: storeId }
      });
      return this.failRoute(
        resolved.reason === 'destination-entrance-missing'
          ? 'Hedef mağaza girişi tanımlı değil'
          : 'Hedef mağaza girişi geçersiz',
        { type: 'store', storeId, label: storeId }
      );
    }
    const space = document.spaces.find((item) => item.id === resolved.destination.spaceId)!;
    const destination = {
      nodeId: resolved.destination.routeNodeId,
      label: space.label,
      spaceId: space.id,
      storeId: space.externalStoreId ?? space.storeId,
      entranceId: resolved.destination.entranceId,
      entrancePoint: resolved.destination.entrancePoint,
      floorId: resolved.destination.floorId,
      resolution: resolved.destination.resolution,
      warnings: [] as string[]
    };
    return this.routeFromActiveKiosk(destination, options);
  }

  routeFromKioskToPoi(poiId: string, options: RouteOptions = {}): RouteResult {
    this.assertActive();
    const document = this.state.document;
    if (!document?.routingGraph) {
      return this.failRoute('Routing graph is missing.', { type: 'poi', poiId, label: poiId });
    }
    const destination = resolvePoiDestination(document, poiId);
    if (!destination) {
      return this.failRoute(`Unknown POI destination "${poiId}".`, { type: 'poi', poiId, label: poiId });
    }
    return this.routeFromActiveKiosk(destination, options);
  }

  routeBetweenNodes(fromNodeId: string, toNodeId: string, options: RouteOptions = {}): RouteResult {
    this.assertActive();
    const document = this.state.document;
    if (!document?.routingGraph) {
      return this.failRoute('Bu hedef için geçerli rota bulunamadı', { type: 'node', nodeId: toNodeId, label: toNodeId });
    }
    const graph = this.routingGraphForNavigation(document);
    if (!graph) {
      return this.failRoute('Bu hedef için geçerli rota bulunamadı', { type: 'node', nodeId: toNodeId, label: toNodeId });
    }
    const result = findRoute(graph, {
      fromNodeId,
      toNodeId,
      accessible: options.accessible
    });
    if (result.status !== 'success') {
      return this.failRoute('Bu hedef için geçerli rota bulunamadı', { type: 'node', nodeId: toNodeId, label: toNodeId });
    }
    const destNode = document.routingGraph.nodes.find((node) => node.id === toNodeId);
    const prepared = this.finalizeRouteResult(document, result, destNode?.id ?? toNodeId);
    if (prepared.status !== 'success') {
      return this.failRoute(prepared.reason ?? 'Bu hedef için geçerli rota bulunamadı', {
        type: 'node',
        nodeId: toNodeId,
        label: toNodeId
      });
    }
    const originNode = document.routingGraph.nodes.find((node) => node.id === fromNodeId);
    const snapshot: ActiveRouteSnapshot = {
      result: prepared,
      origin: { type: 'node', nodeId: fromNodeId },
      destination: {
        type: 'node',
        nodeId: toNodeId,
        label: destNode?.id ?? toNodeId,
        spaceId: destNode?.spaceId,
        poiId: destNode?.poiId
      }
    };
    if (originNode?.kind === 'kiosk') {
      const kiosk = (document.kiosks ?? []).find((item) => item.routeNodeId === fromNodeId);
      if (kiosk) snapshot.origin = { type: 'kiosk', kioskId: kiosk.id, nodeId: fromNodeId };
    }
    this.applyRoute(snapshot, options.focus !== false);
    return prepared;
  }

  getActiveRoute(): ActiveRouteSnapshot | null {
    this.assertActive();
    return this.activeRoute ? structuredClone(this.activeRoute) : null;
  }

  getActiveRouteJourney(): RouteJourney | null {
    this.assertActive();
    return this.activeJourney ? structuredClone(this.activeJourney) : null;
  }

  setVerticalRoutingPolicy(policy: Partial<VerticalRoutingPolicy>): void {
    this.assertActive();
    this.verticalRoutingPolicy = resolveVerticalRoutingPolicy(this.verticalRoutingPolicy, policy);
    this.emit({
      type: 'vertical-route-policy-changed',
      policy: structuredClone(this.verticalRoutingPolicy)
    });
  }

  getVerticalRoutingPolicy(): VerticalRoutingPolicy {
    this.assertActive();
    return structuredClone(this.verticalRoutingPolicy);
  }

  getRouteAlternatives(): RouteAlternativeSummary[] {
    this.assertActive();
    return structuredClone(this.routeAlternatives);
  }

  routeJourneyBetweenNodes(
    fromNodeId: string,
    toNodeId: string,
    options: RouteOptions = {}
  ): RouteJourney | null {
    this.assertActive();
    const document = this.state.document;
    if (!document?.routingGraph) return null;
    const preference = this.resolveRoutePreference(options);
    const fromNode = document.routingGraph.nodes.find((node) => node.id === fromNodeId);
    const toNode = document.routingGraph.nodes.find((node) => node.id === toNodeId);
    if (!fromNode || !toNode) return null;
    const routePolicy = resolveVerticalRoutingPolicy(
      this.verticalRoutingPolicy,
      options.accessible && !options.verticalRouting?.mode
        ? { mode: 'accessible', requireAccessible: true }
        : undefined,
      options.verticalRouting
    );
    const planned = planRouteJourneyWithAlternatives({
      document,
      fromNodeId,
      toNodeId,
      preference,
      verticalRouting: routePolicy,
      verticalCosts: this.verticalRoutingCosts,
      tenantRules: this.tenantRoutingRules,
      start: { type: 'node', nodeId: fromNodeId, floorId: fromNode.floorId },
      destination: {
        type: 'node',
        nodeId: toNodeId,
        floorId: toNode.floorId,
        label: toNode.id
      }
    });
    if (planned.status !== 'success') {
      this.emit({
        type: 'route-journey-failed',
        reason: planned.reason,
        message: planned.message,
        destination: { type: 'node', nodeId: toNodeId, label: toNodeId }
      });
      return null;
    }
    this.commitJourney(planned.journey, options);
    return structuredClone(planned.journey);
  }

  setRouteJourneyPlaybackOptions(partial: Partial<RouteJourneyPlaybackOptions>): void {
    this.assertActive();
    this.journeyPlaybackOptions = { ...this.journeyPlaybackOptions, ...partial };
    if (partial.verticalTransfer) {
      const vt = applyVerticalTransferReducedMotion(
        normalizeVerticalTransferAnimation(
          this.journeyPlaybackOptions.verticalTransfer,
          DEFAULT_VERTICAL_TRANSFER_ANIMATION
        ),
        this.prefersReducedMotion
      );
      this.journeyPlaybackOptions.verticalTransfer = vt;
      if (partial.connectorArrivalPauseMs === undefined) {
        this.journeyPlaybackOptions.connectorArrivalPauseMs =
          vt.approachDurationMs + vt.directionCueDurationMs * 0.45;
      }
      if (
        partial.verticalTravelMsPerFloor === undefined &&
        partial.verticalTransfer.travelDurationMsPerFloor !== undefined
      ) {
        this.journeyPlaybackOptions.verticalTravelMsPerFloor = vt.travelDurationMsPerFloor;
      }
      if (partial.destinationFloorPauseMs === undefined) {
        this.journeyPlaybackOptions.destinationFloorPauseMs = vt.arrivalDurationMs;
      }
    }
    this.journeyPlayback.setOptions(this.journeyPlaybackOptions);
  }

  getRouteJourneyPlaybackOptions(): RouteJourneyPlaybackOptions {
    this.assertActive();
    return { ...this.journeyPlaybackOptions };
  }

  restartRouteJourney(): void {
    this.assertActive();
    this.restartJourneyFromOrigin();
  }

  pauseRouteJourney(): void {
    this.assertActive();
    const generation = this.journeyOrchestrator.activeJourneyGeneration;
    this.journeyPlayback.pause();
    this.journeyOrchestrator.markPaused(generation);
    this.routeAnimator?.pause();
    this.routeCamera.cancel('user-input');
    this.requestRender();
  }

  resumeRouteJourney(): void {
    this.assertActive();
    const generation = this.journeyOrchestrator.activeJourneyGeneration;
    this.journeyPlayback.resume();
    this.journeyOrchestrator.markResumed(generation);
    this.routeAnimator?.play();
    this.requestRender();
  }

  restartRouteJourneyLeg(): void {
    this.assertActive();
    this.journeyPhaseKey = '';
    this.journeyPlayback.restartCurrentLeg();
    this.requestRender();
  }

  nextRouteJourneyLeg(): void {
    this.assertActive();
    this.journeyPlayback.nextLeg();
    this.requestRender();
  }

  previousRouteJourneyLeg(): void {
    this.assertActive();
    this.journeyPhaseKey = '';
    this.journeyPlayback.previousLeg();
    this.requestRender();
  }

  auditMultiFloorRouting(): ReturnType<typeof auditMultiFloorRouting> {
    this.assertActive();
    const document = this.state.document;
    if (!document) return { valid: false, issues: [{ code: 'missing-document', message: 'No document' }] };
    return auditMultiFloorRouting(document);
  }

  clearRoute(): void {
    this.assertActive();
    if (!this.activeRoute && !this.routeGroup && !this.routeAnimator && !this.activeJourney) return;
    const shouldRestore = this.viewOptions.route.camera.restoreOnClear && this.routeSessionPose;
    const poseToRestore = shouldRestore ? this.routeSessionPose : null;
    this.routeCamera.cancel('clear');
    this.journeyPlayback.cancel();
    this.journeyOrchestrator.invalidateGeneration();
    this.activeJourney = null;
    this.plannedJourney = null;
    this.journeyPendingSnapshot = null;
    this.journeyPhaseKey = '';
    if (this.journeyInOverview) {
      this.journeyInOverview = false;
      this.exitAllFloors({ animate: false });
    }
    this.clearVerticalTransferVisualization();
    this.disposeRouteGroup();
    this.activeRoute = null;
    this.routeSessionPose = null;
    this.routeCameraUserInterrupted = false;
    this.cameraDriving = false;
    if (poseToRestore) this.beginPoseRestore(poseToRestore);
    this.updateMaterials();
    this.applyViewVisibility();
    this.emit({ type: 'route-cleared' });
    this.updateCompassVisibility();
    this.requestRender();
  }

  setRouteAnimation(partial: PartialRouteAnimationOptions): void {
    this.assertActive();
    const next = normalizeRouteAnimation(partial, this.viewOptions.route.animation);
    this.viewOptions = mergeViewOptions(this.viewOptions, { route: { animation: next } });
    this.routeAnimator?.setOptions(this.viewOptions.route.animation, this.prefersReducedMotion);
    this.requestRender();
  }

  getRouteAnimation(): RouteAnimationOptions {
    this.assertActive();
    return structuredClone(this.viewOptions.route.animation);
  }

  setRouteCameraOptions(partial: PartialRouteCameraAnimationOptions): void {
    this.assertActive();
    const next = normalizeRouteCamera(partial, this.viewOptions.route.camera);
    this.viewOptions = mergeViewOptions(this.viewOptions, { route: { camera: next } });
    this.applyLiveCameraOptions();
    this.requestRender();
  }

  getRouteCameraOptions(): RouteCameraAnimationOptions {
    this.assertActive();
    return structuredClone(this.viewOptions.route.camera);
  }

  setRouteGuidanceSpeed(speed: RouteGuidanceSpeed): void {
    this.assertActive();
    this.setRouteCameraOptions({
      guidanceSpeed: speed,
      explicitTravelDuration: false
    });
  }

  getRouteGuidanceSpeed(): RouteGuidanceSpeed {
    this.assertActive();
    return this.viewOptions.route.camera.guidanceSpeed;
  }

  setRouteCameraProximity(proximity: RouteCameraProximity): void {
    this.assertActive();
    this.setRouteCameraOptions({ proximity });
  }

  getRouteCameraProximity(): RouteCameraProximity {
    this.assertActive();
    return this.viewOptions.route.camera.proximity;
  }

  setRouteOrientation(orientation: RouteOrientationMode): void {
    this.assertActive();
    this.setRouteCameraOptions({ orientation });
    if (orientation === 'heading-up' && this.activeRoute && !this.routeCameraUserInterrupted) {
      this.routeCamera.resumeOrientation();
    }
    this.updateCompassVisibility();
    this.requestRender();
  }

  getRouteOrientation(): RouteOrientationMode {
    this.assertActive();
    return this.viewOptions.route.camera.orientation;
  }

  suspendRouteOrientation(): void {
    this.assertActive();
    this.routeCamera.suspendOrientation();
    this.requestRender();
  }

  resumeRouteOrientation(): void {
    this.assertActive();
    this.routeCameraUserInterrupted = false;
    this.routeCamera.resumeOrientation();
    if (this.activeRoute && !this.routeCamera.isPlaying) {
      this.playRouteCameraAnimation();
    }
    this.updateCompassVisibility();
    this.requestRender();
  }

  getRouteCameraPhase(): RouteCameraPhase {
    this.assertActive();
    return this.routeCamera.currentPhase;
  }

  isRouteCameraAnimating(): boolean {
    this.assertActive();
    return this.routeCamera.isPlaying;
  }

  wasRouteCameraInterrupted(): boolean {
    this.assertActive();
    return this.routeCameraUserInterrupted || this.routeCamera.wasInterrupted;
  }

  getRouteCameraProgress(): number {
    this.assertActive();
    return this.routeCamera.getCurrentRouteProgress();
  }

  getActiveRouteInstructionIndex(): number {
    this.assertActive();
    if (!this.activeRoute) return -1;
    return activeInstructionIndex(
      this.activeRoute.result.instructions ?? [],
      this.routeCamera.getCurrentRouteProgress(),
      this.activeRoute.result.distance
    );
  }

  setCameraPadding(padding: Partial<CameraPadding>): void {
    this.assertActive();
    this.routeCameraPadding = {
      ...this.routeCameraPadding,
      ...padding
    };
    this.setRouteCameraOptions({ cameraPadding: padding });
    if (this.routeCamera.isPlaying && !this.routeCameraUserInterrupted) {
      this.routeCamera.updateViewport(
        this.container.clientWidth,
        this.container.clientHeight,
        this.viewOptions.route.camera.cameraPadding
      );
      this.routeCamera.reframeIfGuiding(this.camera, this.controls.target);
      syncOrbitControlsPose(this.controls, this.camera, this.controls.target);
      this.requestRender();
    }
  }

  playRouteCameraAnimation(): void {
    this.assertActive();
    if (!this.activeRoute) return;
    this.routeCameraUserInterrupted = false;
    this.routeCamera.resumeOrientation();
    if (this.routeCamera.currentPhase !== 'idle' && this.routeCamera.currentPhase !== 'interrupted' && !this.routeCamera.isPlaying) {
      this.routeCamera.resume();
      this.routeAnimator?.play();
      this.requestRender();
      return;
    }
    this.startRouteCameraForActiveRoute(true);
  }

  pauseRouteCameraAnimation(): void {
    this.assertActive();
    this.routeCamera.pause();
    this.requestRender();
  }

  cancelRouteCameraAnimation(): void {
    this.assertActive();
    if (this.routeCamera.isPlaying || this.routeCamera.isActive) {
      this.routeCamera.interrupt('user-input');
      this.routeCameraUserInterrupted = true;
      this.cameraDriving = false;
      this.routeAnimator?.setRevealExternallyDriven(false);
      this.requestRender();
    }
  }

  focusRouteStart(): void {
    this.assertActive();
    if (!this.activeRoute) return;
    this.ensureRouteCameraBound();
    this.routeCameraUserInterrupted = true;
    this.cameraDriving = false;
    this.routeCamera.focusStart(this.camera, this.controls.target);
    this.framedBounds = null;
    syncOrbitControlsPose(this.controls, this.camera, this.controls.target);
    this.updateLabelLod(true);
    this.updatePoiLod(true);
    this.requestRender();
  }

  focusRouteDestination(): void {
    this.assertActive();
    if (!this.activeRoute) return;
    this.ensureRouteCameraBound();
    this.routeCameraUserInterrupted = true;
    this.cameraDriving = false;
    this.routeCamera.focusDestination(this.camera, this.controls.target);
    this.framedBounds = null;
    syncOrbitControlsPose(this.controls, this.camera, this.controls.target);
    this.updateLabelLod(true);
    this.updatePoiLod(true);
    this.requestRender();
  }

  /** Tüm rotayı güvenli overview kadrajına al — geometry yeniden hesaplanmaz. */
  focusRouteOverview(): void {
    this.assertActive();
    if (!this.activeRoute) return;
    this.ensureRouteCameraBound();
    this.routeCameraUserInterrupted = true;
    this.cameraDriving = false;
    this.routeCamera.focusOverview(this.camera, this.controls.target);
    this.framedBounds = null;
    syncOrbitControlsPose(this.controls, this.camera, this.controls.target);
    this.updateLabelLod(true);
    this.updatePoiLod(true);
    this.requestRender();
  }

  playRouteAnimation(): void {
    this.assertActive();
    this.routeAnimator?.play();
    this.requestRender();
  }

  pauseRouteAnimation(): void {
    this.assertActive();
    this.routeAnimator?.pause();
    this.requestRender();
  }

  restartRouteAnimation(): void {
    this.assertActive();
    this.routeAnimator?.restart();
    this.requestRender();
  }

  applyRouteAnimationPreset(id: RouteAnimationPresetId): void {
    this.assertActive();
    const animation = resolveRouteAnimationPreset(id);
    const camera = cameraOptionsForAnimationPreset(id);
    this.viewOptions = mergeViewOptions(this.viewOptions, {
      route: { animation, camera }
    });
    this.routeAnimator?.setOptions(this.viewOptions.route.animation, this.prefersReducedMotion);
    this.applyLiveCameraOptions();
    this.requestRender();
  }

  setRoutingDebugVisible(visible: boolean): void {
    this.assertActive();
    this.routingDebugVisible = visible;
    if (this.state.document) this.rebuildRoutingDebug(this.state.document);
    this.updateRoutingLayerVisibility();
  }

  /** Escalator band placement debug — varsayılan kapalı. */
  setConnectorPlacementDebugVisible(visible: boolean): void {
    this.assertActive();
    this.connectorPlacementDebugVisible = visible;
    if (this.state.document) this.rebuildRoutingDebug(this.state.document);
    this.updateRoutingLayerVisibility();
  }

  /**
   * Atrium void/railing debug kaynağı — varsayılan boş; production görünümünü etkilemez.
   * Opening renkleri için voidId + openings verilmeli.
   */
  setAtriumDebugSource(
    specs: readonly {
      voidId: string;
      floorId: string;
      ring: readonly Point2D[];
      openings?: readonly BoundaryOpening[];
    }[]
  ): void {
    this.assertActive();
    this.atriumDebugSource = specs.map((spec) => ({
      voidId: spec.voidId,
      floorId: spec.floorId,
      ring: spec.ring.map((p) => [p[0], p[1]] as Point2D),
      openings: spec.openings ? [...spec.openings] : undefined
    }));
    if (this.atriumGeometryDebugVisible) this.rebuildAtriumGeometryDebug();
    this.requestRender();
  }

  /** Normalize void / railing / opening debug katmanı — varsayılan kapalı. */
  setAtriumGeometryDebugVisible(visible: boolean): void {
    this.assertActive();
    this.atriumGeometryDebugVisible = visible;
    if (visible) this.rebuildAtriumGeometryDebug();
    else this.disposeDebugOwner('atrium-geometry');
    const layers = this.sharedLayers ?? this.layerGroups;
    if (layers) layers.atriumDebug.visible = visible;
    this.requestRender();
  }

  focusRoute(): void {
    this.assertActive();
    if (!this.activeRoute) return;
    // Guided replay — kullanıcı “kamerayı rotaya odakla” için
    if (
      this.viewOptions.route.camera.enabled &&
      this.viewOptions.route.camera.mode !== 'none' &&
      this.viewOptions.route.camera.mode !== 'overview'
    ) {
      this.playRouteCameraAnimation();
      return;
    }
    this.ensureRouteCameraBound();
    this.routeCamera.focusOverview(this.camera, this.controls.target);
    this.framedBounds = null;
    syncOrbitControlsPose(this.controls, this.camera, this.controls.target);
    this.updateLabelLod(true);
    this.updatePoiLod(true);
    this.requestRender();
  }

  /** Graph kalite denetimi — editor / CMS doğrulama için. */
  auditRouting(floorId?: string) {
    this.assertActive();
    const document = this.state.document;
    if (!document) throw new Error('Load a map document first.');
    return auditRoutingGraph(document, floorId ?? this.state.floorId ?? undefined);
  }

  resetCamera(): void {
    this.assertActive();
    const visible = this.root.children.filter((child) => child.visible);
    if (!visible.length) return;
    const bounds = new Box3();
    visible.forEach((child) => bounds.expandByObject(child));
    if (bounds.isEmpty()) return;
    const direction = this.options.renderStyle === 'architectural'
      ? new Vector3(...this.theme.cameraDirection)
      : new Vector3(0.75, 1, 1);
    const padding =
      this.cameraFitOverrides.initialFitPadding ??
      (this.options.renderStyle === 'architectural'
        ? DEFAULT_ARCHITECTURAL_FIT_PADDING
        : DEFAULT_LEGACY_FIT_PADDING);
    this.userMovedCamera = false;
    this.frameBounds(bounds, direction, padding, true);
  }

  onEvent(listener: WayfinderEventListener): () => void {
    this.assertActive();
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    cancelAnimationFrame(this.frameId);
    this.renderLoopActive = false;
    this.floorTransition.cancel();
    this.floorOverview.cancel();
    this.clearOverviewHitProxies();
    for (const badge of this.overviewBadges.values()) {
      badge.object.parent?.remove(badge.object);
      badge.button.remove();
    }
    this.overviewBadges.clear();
    this.restoreControlsLimits();
    this.floorGhost.dispose();
    this.resizeObserver.disconnect();
    const canvas = this.renderer.domElement;
    canvas.removeEventListener('pointerdown', this.onPointerDown);
    canvas.removeEventListener('pointermove', this.onPointerMove);
    canvas.removeEventListener('pointerup', this.onPointerUp);
    canvas.removeEventListener('pointercancel', this.onPointerCancel);
    canvas.removeEventListener('click', this.onCanvasClickCapture, true);
    window.removeEventListener('blur', this.onWindowBlur);
    this.controls.removeEventListener('start', this.onControlsStart);
    this.controls.removeEventListener('change', this.onControlsChange);
    this.controls.removeEventListener('end', this.onControlsEnd);
    this.reducedMotionQuery?.removeEventListener?.('change', this.onReducedMotionChange);
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this.onVisibilityChange);
    }
    this.controls.dispose();
    this.routeCamera.dispose();
    this.restoringPose = null;
    this.routeSessionPose = null;
    this.compassEl?.remove();
    this.compassEl = null;
    this.compassNeedle = null;
    this.verticalTransferOverlay?.remove();
    this.verticalTransferOverlay = null;
    this.verticalTransferArrow = null;
    this.verticalTransferCurrentFloor = null;
    this.verticalTransferTargetFloor = null;
    this.verticalTransferCaption = null;
    this.disposeRouteGroup();
    this.disposeAllDebugObjects();
    this.visibleLineRecorder.reset();
    this.clearMapResources();
    this.renderer.dispose();
    this.renderer.domElement.remove();
    this.labelRenderer.domElement.remove();
    this.container.classList.remove('wayfinder-container');
    this.listeners.clear();
    this.selectedPoiId = null;
    this.resolvedPois = [];
    this.resolvedConnectors = [];
  }

  setViewOptions(partial: PartialArchitecturalViewOptions): void {
    this.assertActive();
    this.viewOptions = mergeViewOptions(this.viewOptions, partial);
    if (partial.route) {
      this.routeAnimator?.setOptions(this.viewOptions.route.animation, this.prefersReducedMotion);
      this.routeAnimator?.setAppearance(this.viewOptions.route);
      this.routeCamera.setOptions(
        this.viewOptions.route.camera,
        this.prefersReducedMotion,
        this.viewOptions.route.animation.respectReducedMotion
      );
    }
    this.applyViewAppearance();
    this.updatePoiLod(true);
    this.requestRender();
  }

  getViewOptions(): ArchitecturalViewOptions {
    return structuredClone(this.viewOptions);
  }

  setWallMode(mode: WallMode): void {
    this.assertActive();
    this.previewWallMode = mode;
    this.viewOptions = mergeViewOptions(this.viewOptions, {
      units: { wallsVisible: mode !== 'hidden' }
    });
    if (this.options.renderStyle === 'architectural') {
      for (const visual of this.visuals.values()) this.rebuildSpaceWalls(visual);
    }
    this.applyViewAppearance();
  }

  getWallMode(): WallMode {
    if (!this.viewOptions.units.wallsVisible) return 'hidden';
    if (this.previewWallMode === 'low') return 'low';
    return 'full';
  }

  /** Belge mimarisi değişince tek space duvar/çatı yenile (tam load’suz). */
  refreshSpaceArchitecture(spaceId: string): void {
    this.assertActive();
    const visual = this.visuals.get(spaceId);
    if (!visual || this.options.renderStyle !== 'architectural') return;
    this.rebuildSpaceWalls(visual);
    const onFloor = this.state.document?.spaces.find((s) => s.id === spaceId)?.floorId === this.state.floorId;
    this.applyRoofAppearance(visual, Boolean(onFloor && visual.group.visible));
  }

  rebuildAllUnitArchitecture(): void {
    this.assertActive();
    if (this.options.renderStyle !== 'architectural') return;
    for (const visual of this.visuals.values()) {
      this.rebuildSpaceWalls(visual);
      const spaceId = visual.group.userData.spaceId as string;
      const onFloor = this.state.document?.spaces.find((s) => s.id === spaceId)?.floorId === this.state.floorId;
      this.applyRoofAppearance(visual, Boolean(onFloor && visual.group.visible));
    }
  }

  setRoofMode(mode: RoofMode): void {
    this.setViewOptions({ roofs: { mode } });
  }

  setLabelMode(mode: LabelMode): void {
    this.setViewOptions({ labels: { mode } });
  }

  applyViewPreset(id: ViewPresetId): void {
    this.setViewOptions(VIEW_PRESETS[id]);
  }

  getSpaceVisualParts(spaceId: string): {
    hasFloor: boolean;
    wallCount: number;
    hasRoof: boolean;
    roofVisible: boolean;
    objectKind?: ArchitecturalObjectKind;
    facilityPartCount?: number;
  } | null {
    const visual = this.visuals.get(spaceId);
    if (!visual) return null;
    const facilityParts = visual.facilityMeshes.length;
    return {
      hasFloor: Boolean(visual.floor),
      wallCount: visual.walls.length + (facilityParts > 0 ? facilityParts : 0),
      hasRoof: Boolean(visual.roof),
      roofVisible: Boolean(visual.roof?.visible),
      objectKind: visual.objectKind,
      facilityPartCount: facilityParts
    };
  }

  get structuralWallCount(): number { return this.structuralMeshes.length; }

  getSemanticMeshCount(role: SemanticRenderRole): number {
    let count = 0;
    this.root.traverse((object) => {
      if (object instanceof Mesh && object.userData.semanticRole === role) count += 1;
    });
    return count;
  }

  getSpaceRoofColor(spaceId: string): string | null {
    const visual = this.visuals.get(spaceId);
    if (!visual?.roofMaterial) return null;
    return `#${visual.roofMaterial.color.getHexString()}`;
  }

  private setupLighting(): void {
    this.scene.add(new AmbientLight(0xffffff, this.theme.ambientIntensity));
    this.scene.add(new HemisphereLight(this.theme.hemiSkyColor, this.theme.hemiGroundColor, this.theme.hemiIntensity));
    const sun = new DirectionalLight(0xfff6ea, this.theme.sunIntensity);
    sun.position.set(...this.theme.sunPosition);
    const shadowsEnabled = this.options.enableShadows && !this.isMobile;
    if (shadowsEnabled) {
      sun.castShadow = true;
      const mapSize = shadowMapSizeForQuality(this.viewOptions.shadows.quality);
      sun.shadow.mapSize.set(mapSize, mapSize);
      sun.shadow.camera.near = 1;
      sun.shadow.camera.far = 120;
      sun.shadow.camera.left = -40;
      sun.shadow.camera.right = 40;
      sun.shadow.camera.top = 40;
      sun.shadow.camera.bottom = -40;
      sun.shadow.bias = -0.00025;
    }
    this.sun = sun;
    this.scene.add(sun);
  }

  private createMaterialCache(): MaterialCache {
    const wallTop = new MeshStandardMaterial({ color: this.theme.wallTopColor, roughness: this.theme.wallRoughness, metalness: 0.02 });
    const wallSide = new MeshStandardMaterial({
      color: this.viewOptions.units.wallColor,
      roughness: this.theme.wallRoughness,
      metalness: 0.02,
      transparent: this.viewOptions.units.wallOpacity < 1,
      opacity: this.viewOptions.units.wallOpacity
    });
    return {
      wallTop,
      wallSide,
      wallTopSelected: new MeshStandardMaterial({ color: this.theme.selectedWallTopColor, roughness: this.theme.wallRoughness, metalness: 0.02, emissive: this.options.selectedColor, emissiveIntensity: 0.12 }),
      wallSideSelected: new MeshStandardMaterial({ color: this.theme.selectedWallSideColor, roughness: this.theme.wallRoughness, metalness: 0.02, emissive: this.options.selectedColor, emissiveIntensity: 0.08 }),
      floorPlate: new MeshStandardMaterial({ color: this.viewOptions.floorPlate.color, roughness: this.theme.plateRoughness, metalness: 0 }),
      floorBorder: new MeshStandardMaterial({ color: this.viewOptions.floorPlate.borderColor, roughness: this.theme.plateRoughness, metalness: 0 }),
      walkable: new MeshStandardMaterial({ color: this.options.walkableColor, roughness: 0.94, metalness: 0 }),
      service: new MeshStandardMaterial({ color: this.viewOptions.floorPlate.color, roughness: 0.95, metalness: 0, transparent: true, opacity: 0.72 }),
      structural: new MeshStandardMaterial({ color: this.theme.structuralWallColor, roughness: 0.9, metalness: 0.02 }),
      partition: new MeshStandardMaterial({ color: this.theme.partitionWallColor, roughness: 0.9, metalness: 0.02 }),
      railing: new MeshStandardMaterial({ color: this.theme.railingWallColor, roughness: 0.85, metalness: 0.05 }),
      railingGlass: new MeshStandardMaterial({
        color: this.theme.railingGlassColor,
        roughness: 0.12,
        metalness: 0.05,
        transparent: true,
        opacity: this.theme.railingGlassOpacity,
        depthWrite: false
      }),
      railingHandrail: new MeshStandardMaterial({
        color: this.theme.railingHandrailColor,
        roughness: 0.35,
        metalness: 0.45
      }),
      voidBackdrop: new MeshStandardMaterial({
        color: this.theme.voidBackdropColor,
        roughness: 0.94,
        metalness: 0,
        transparent: this.theme.voidBackdropOpacity < 1,
        opacity: this.theme.voidBackdropOpacity,
        side: DoubleSide,
        depthWrite: true
      }),
      serviceRoomFloor: new MeshStandardMaterial({
        color: this.theme.facilities.serviceRoomColor ?? '#c5cad0',
        roughness: 0.94,
        metalness: 0.02
      }),
      serviceRoomWall: new MeshStandardMaterial({
        color: this.theme.facilities.serviceRoomColor ?? '#b5bac1',
        roughness: 0.9,
        metalness: 0.04
      }),
      categoryFloors: new Map(),
      categoryRoofs: new Map(),
      facility: new Map()
    };
  }

  private rebuildFloorScenes(document: MapDocumentV2): void {
    this.disposeFloorScenes();
    this.floorStack = new Group();
    this.floorStack.userData.isFloorStack = true;
    this.root.add(this.floorStack);

    this.floorElevations = floorElevationMap(document.floors, {
      defaultFloorHeightM: DEFAULT_FLOOR_HEIGHT_M,
      floors: document.floors
    });
    this.orderedFloorIds = sortFloorsByElevation(document.floors, {
      defaultFloorHeightM: DEFAULT_FLOOR_HEIGHT_M,
      floors: document.floors
    }).map((floor) => floor.id);

    for (const floor of document.floors) {
      const root = new Group();
      root.name = `floor:${floor.id}`;
      root.userData.floorId = floor.id;
      root.userData.isFloorRoot = true;
      root.position.y = this.floorElevations.get(floor.id) ?? 0;
      const layers = createSemanticLayerGroups();
      // shared debug/routes floor kökünde değil
      layers.routes.visible = false;
      layers.routingDebug.visible = false;
      layers.atriumDebug.visible = false;
      for (const group of Object.values(layers)) {
        if (group === layers.routes || group === layers.routingDebug || group === layers.atriumDebug) continue;
        root.add(group);
      }
      this.floorStack.add(root);
      this.floorScenes.set(floor.id, { root, layers });
    }

    const sharedRoutes = new Group();
    sharedRoutes.userData.semanticGroup = 'routeGroup';
    const sharedDebug = new Group();
    sharedDebug.userData.semanticGroup = 'routingDebugGroup';
    const sharedAtrium = new Group();
    sharedAtrium.userData.semanticGroup = 'atriumDebugGroup';
    sharedAtrium.visible = false;
    this.root.add(sharedRoutes, sharedDebug, sharedAtrium);
    this.sharedLayers = {
      routes: sharedRoutes,
      routingDebug: sharedDebug,
      atriumDebug: sharedAtrium
    };

    // Geriye uyumluluk: layerGroups aktif kat veya ilk kat katmanlarına işaret eder
    const activeId = this.state.floorId ?? document.floors[0]?.id;
    const active = activeId ? this.floorScenes.get(activeId) : undefined;
    if (active && this.sharedLayers) {
      this.layerGroups = {
        ...active.layers,
        routes: this.sharedLayers.routes,
        routingDebug: this.sharedLayers.routingDebug,
        atriumDebug: this.sharedLayers.atriumDebug
      };
    }
  }

  private disposeFloorScenes(): void {
    this.floorGhost.dispose();
    for (const scene of this.floorScenes.values()) {
      scene.root.removeFromParent();
    }
    this.floorScenes.clear();
    if (this.floorStack) {
      this.floorStack.removeFromParent();
      this.floorStack = null;
    }
    if (this.sharedLayers) {
      this.sharedLayers.routes.removeFromParent();
      this.sharedLayers.routingDebug.removeFromParent();
      this.sharedLayers.atriumDebug.removeFromParent();
      this.sharedLayers = null;
    }
    this.layerGroups = null;
    this.floorElevations.clear();
    this.orderedFloorIds = [];
  }

  private ensureFloorScene(floorId: string): FloorScene {
    const existing = this.floorScenes.get(floorId);
    if (existing) return existing;
    // Belgede olmayan floorId — geçici kök
    const root = new Group();
    root.userData.floorId = floorId;
    root.userData.isFloorRoot = true;
    root.position.y = 0;
    const layers = createSemanticLayerGroups();
    for (const group of Object.values(layers)) {
      if (group === layers.routes || group === layers.routingDebug || group === layers.atriumDebug) continue;
      root.add(group);
    }
    this.floorStack?.add(root);
    const scene = { root, layers };
    this.floorScenes.set(floorId, scene);
    return scene;
  }

  private ensureLayerGroups(floorId?: string | null): SceneLayerGroups {
    const id = floorId ?? this.state.floorId ?? this.orderedFloorIds[0];
    if (!id) {
      // Fallback boş gruplar (load öncesi)
      if (!this.layerGroups) {
        const layers = createSemanticLayerGroups();
        for (const group of Object.values(layers)) this.root.add(group);
        this.layerGroups = layers;
      }
      return this.layerGroups;
    }
    const scene = this.ensureFloorScene(id);
    const shared = this.sharedLayers ?? {
      routes: scene.layers.routes,
      routingDebug: scene.layers.routingDebug,
      atriumDebug: scene.layers.atriumDebug
    };
    this.layerGroups = {
      ...scene.layers,
      routes: shared.routes,
      routingDebug: shared.routingDebug,
      atriumDebug: shared.atriumDebug
    };
    return this.layerGroups;
  }

  private getFloorElevation(floorId: string | null | undefined): number {
    if (!floorId) return 0;
    return this.floorElevations.get(floorId) ?? 0;
  }

  private syncGhostConfigFromOptions(): void {
    const o = this.floorTransitionOptions;
    this.floorGhost.setConfig({
      floorOpacity: o.ghostFloorOpacity,
      wallOpacity: o.ghostWallOpacity,
      unitOpacity: o.ghostUnitOpacity
    });
  }

  private footprintInputForFloor(floorId: string): FloorFootprintBoundsInput | null {
    const document = this.state.document;
    if (!document) return null;
    const floor = document.floors.find((item) => item.id === floorId);
    const geom = document.floorGeometries.find((item) => item.floorId === floorId);
    if (!floor || !geom) return null;
    return {
      floorId,
      elevation: this.getFloorElevation(floorId),
      footprint: geom.footprint,
      voids: geom.voids
    };
  }

  private unitsPerMeterForFloor(floorId: string): number {
    const floor = this.state.document?.floors.find((item) => item.id === floorId);
    return floor?.unitsPerMeter && floor.unitsPerMeter > 0 ? floor.unitsPerMeter : 1;
  }

  private orderedFloorsAscending(): string[] {
    return [...this.orderedFloorIds];
  }

  private refreshOverviewYs(): void {
    const upm = this.unitsPerMeterForFloor(this.state.floorId ?? this.orderedFloorIds[0] ?? '');
    this.overviewYs = computeOverviewFloorYs(
      this.orderedFloorsAscending(),
      this.floorElevations,
      this.floorOverviewOptions,
      upm
    );
  }

  private hoverOffsetDirection(): { x: number; z: number } {
    const dir = new Vector3().subVectors(this.camera.position, this.controls.target);
    dir.y = 0;
    if (dir.lengthSq() < 1e-6) return { x: 0, z: 1 };
    dir.normalize();
    return { x: dir.x, z: dir.z };
  }

  private selectFloorFromOverview(floorId: string, options: SetFloorOptions = {}): void {
    if (!this.state.document?.floors.some((f) => f.id === floorId)) return;
    this.overviewSelectedFloorId = floorId;
    // Fiziksel konum değişmez — yalnız görüntülenecek kat seçilir
    this.emit({
      type: 'floor-overview-floor-selected',
      floorId,
      locationFloorId: this.resolveLocationFloorIdInternal(),
      activeFloorId: this.state.floorId
    });
    this.beginExitFloorOverview(floorId, options.animate !== false);
  }

  private beginEnterFloorOverview(animate: boolean): void {
    if (this.floorTransition.isPlaying) {
      this.finalizeFloorTransition(this.state.floorId ?? '', 'interrupt', { skipCamera: true });
    }
    this.overviewGeneration += 1;
    const fromFloorId = this.state.floorId ?? this.orderedFloorIds[0] ?? '';
    if (!fromFloorId) return;

    this.floorTransitionGeneration += 1;
    this.suspendFloorLabels(this.floorTransitionGeneration);
    this.clearSelectionQuiet();
    this.overviewHoveredFloorId = null;
    this.overviewSelectedFloorId = null;
    // Primary highlight = location; selected yalnız kullanıcı tıklayınca
    const locationFloorId = this.resolveLocationFloorIdInternal();
    this.floorDisplayMode = 'building-overview';

    // 1) Tüm floor group’lar hazır
    this.ensureAllFloorGroupsReady();
    this.refreshOverviewYs();
    this.ensureOverviewHitProxies();
    this.ensureOverviewBadges();
    this.setOverviewBadgesVisible(false);

    // 2) Render state uygula → matrix → bounds → kamera
    this.applyResolvedOverviewStates();
    this.root.updateMatrixWorld(true);
    const cameraFrom = captureCameraPose(this.camera, this.controls.target);
    const cameraTo = this.computeOverviewCameraPoseFromVisibleGeometry();
    this.overviewFitDistance = Math.hypot(
      cameraTo.position[0] - cameraTo.target[0],
      cameraTo.position[1] - cameraTo.target[1],
      cameraTo.position[2] - cameraTo.target[2]
    );
    this.snapshotControlsLimits();
    this.applyOverviewControlLimits();

    const reduced = this.prefersReducedMotion;
    if (!animate || reduced) {
      this.floorOverview.cancel();
      this.applyResolvedOverviewStates();
      this.root.updateMatrixWorld(true);
      this.applyCameraPoseImmediate(cameraTo);
      this.setOverviewBadgesVisible(this.floorOverviewOptions.showFloorBadges);
      this.syncOverviewBadgeVisibilityToGeometry();
      this.raycastSuspended = false;
      this.emit({
        type: 'floor-overview-opened',
        floorIds: [...this.orderedFloorIds],
        locationFloorId,
        activeFloorId: fromFloorId
      });
      if (locationFloorId) {
        this.emit({
          type: 'floor-overview-location-highlighted',
          locationFloorId,
          activeFloorId: fromFloorId
        });
      }
      this.invalidate('floor-overview');
      return;
    }

    this.raycastSuspended = true;
    this.floorOverview.start({
      kind: 'enter',
      fromFloorId,
      toFloorId: null,
      orderedAsc: this.orderedFloorsAscending(),
      baseElevations: this.floorElevations,
      overviewYs: this.overviewYs,
      options: this.floorOverviewOptions,
      cameraFrom,
      cameraTo,
      hoverFloorId: null,
      reducedMotion: reduced,
      durationMs: overviewEnterDurationMs(false),
      easing: 'ease-in-out'
    });
    this.emit({
      type: 'floor-overview-opened',
      floorIds: [...this.orderedFloorIds],
      locationFloorId,
      activeFloorId: fromFloorId
    });
    if (locationFloorId) {
      this.emit({
        type: 'floor-overview-location-highlighted',
        locationFloorId,
        activeFloorId: fromFloorId
      });
    }
    this.cameraDriving = true;
    this.invalidate('floor-overview');
  }

  private beginExitFloorOverview(toFloorId: string, animate: boolean): void {
    this.overviewGeneration += 1;
    const token = this.overviewGeneration;
    this.overviewSelectedFloorId = toFloorId;
    this.overviewHoveredFloorId = null;
    this.refreshOverviewYs();
    this.floorTransitionGeneration += 1;
    this.suspendFloorLabels(this.floorTransitionGeneration);

    this.state.setFloor(toFloorId);
    this.applyFloorArchitecturalToView(toFloorId, true);
    this.emit({ type: 'floor-changed', floorId: toFloorId, source: this.pendingFloorChangeSource });

    const cameraFrom = captureCameraPose(this.camera, this.controls.target);
    const fp = this.footprintInputForFloor(toFloorId);
    const cameraTo = fp
      ? fitCameraToFloorBounds({
          source: fp,
          target: fp,
          progress: 1,
          separationOffset: 0,
          cameraFov: this.camera.fov,
          aspect: this.camera.aspect,
          azimuth: cameraAzimuthFromPose(cameraFrom),
          polar: Math.min(1.15, Math.max(0.7, cameraPolarFromPose(cameraFrom))),
          fillRatio: 0.78,
          maxDistance: this.cameraFitOverrides.maxInitialDistance ?? 95,
          minDistance: 6,
          viewportPadding: this.routeCameraPadding,
          viewportWidth: this.container.clientWidth,
          viewportHeight: this.container.clientHeight
        })
      : cameraFrom;

    const reduced = this.prefersReducedMotion;
    if (!animate || reduced) {
      this.floorOverview.cancel();
      this.finalizeFloorOverviewState({
        mode: 'single',
        activeFloorId: toFloorId,
        reason: 'exit-instant',
        camera: cameraTo,
        token
      });
      return;
    }

    this.raycastSuspended = true;
    this.setOverviewBadgesVisible(true);
    this.floorOverview.start({
      kind: 'exit',
      fromFloorId: this.state.floorId ?? toFloorId,
      toFloorId,
      orderedAsc: this.orderedFloorsAscending(),
      baseElevations: this.floorElevations,
      overviewYs: this.overviewYs,
      options: this.floorOverviewOptions,
      cameraFrom,
      cameraTo,
      hoverFloorId: null,
      reducedMotion: false,
      durationMs: overviewExitDurationMs(false),
      easing: 'ease-in-out'
    });
    this.cameraDriving = true;
    this.invalidate('floor-overview');
  }

  private finalizeFloorOverviewState(input: {
    mode: FloorDisplayMode;
    activeFloorId: string;
    reason: string;
    camera?: CameraPose | null;
    token?: number;
  }): void {
    void input.reason;
    if (input.token !== undefined && input.token !== this.overviewGeneration) return;

    this.floorOverview.cancel();
    this.overviewHoveredFloorId = null;
    this.overviewHoverCandidate = null;
    this.cameraDriving = false;
    this.raycastSuspended = false;
    this.controlsDampingSuspended = true;

    if (input.activeFloorId) {
      this.state.setFloor(input.activeFloorId);
      this.applyFloorArchitecturalToView(input.activeFloorId, true);
    }

    this.floorDisplayMode = input.mode;
    if (input.mode !== 'building-overview') {
      this.overviewSelectedFloorId = null;
    }

    if (input.mode === 'building-overview') {
      this.refreshOverviewYs();
      this.ensureOverviewHitProxies();
      this.ensureOverviewBadges();
      this.applyResolvedOverviewStates();
      this.root.updateMatrixWorld(true);
      this.applyOverviewControlLimits();
      this.labelsSuspended = true;
      this.applyLabelLayerSuspendedDom(false);
      this.labelRenderer.domElement.style.opacity = '1';
      this.setOverviewBadgesVisible(this.floorOverviewOptions.showFloorBadges);
      this.syncOverviewBadgeVisibilityToGeometry();
      if (input.camera) this.applyCameraPoseImmediate(input.camera);
      else {
        this.applyCameraPoseImmediate(this.computeOverviewCameraPoseFromVisibleGeometry());
      }
    } else {
      this.setOverviewBadgesVisible(false);
      this.clearOverviewHitProxies();
      this.restoreControlsLimits();
      this.floorGhost.restoreAll();
      for (const [floorId, scene] of this.floorScenes) {
        scene.root.position.set(0, this.getFloorElevation(floorId), 0);
        scene.root.scale.set(1, 1, 1);
      }
      this.applyFloorStackVisibility();
      this.updateVisibility();
      this.updateKioskVisibility();
      this.updateRoutingLayerVisibility();
      if (input.camera) this.applyCameraPoseImmediate(input.camera);
      else syncOrbitControlsPose(this.controls, this.camera, this.controls.target);

      // after-settle labels
      this.labelsSuspended = true;
      this.applyLabelLayerSuspendedDom(true);
      this.labelRevealPhase = 'awaiting-stable-frame';
      this.labelRevealToken = this.floorTransitionGeneration;
      this.labelStableFramesLeft = Math.max(1, this.floorTransitionOptions.labelRevealDelayFrames) + 1;
      this.labelRevealFrozenIds = null;

      this.emit({
        type: 'floor-overview-closed',
        floorId: input.activeFloorId
      });
    }

    this.invalidate('floor-overview');
  }

  private applyIdleOverviewPoses(): void {
    this.applyResolvedOverviewStates();
  }

  private refreshOverviewLayout(): void {
    this.refreshOverviewYs();
    this.applyResolvedOverviewStates();
    this.root.updateMatrixWorld(true);
    this.frameBuildingOverviewCamera(false);
  }

  private buildOverviewRenderContext(): FloorRenderContext {
    const highlight = this.buildOverviewHighlightState();
    return {
      mode: 'building-overview',
      visibleFloorIds: this.orderedFloorsAscending().filter((id) => this.floorScenes.has(id)),
      hoveredFloorId: highlight.hoveredFloorId,
      focusedFloorId: highlight.locationFloorId,
      highlight,
      overviewYs: this.overviewYs,
      options: this.floorOverviewOptions
    };
  }

  private buildOverviewHighlightState(): import('./floor-location').FloorOverviewHighlightState {
    return {
      locationFloorId: this.resolveLocationFloorIdInternal(),
      activeFloorId: this.state.floorId,
      hoveredFloorId: this.overviewHoveredFloorId,
      selectedFloorId: this.overviewSelectedFloorId,
      destinationFloorId: this.resolveDestinationFloorIdInternal()
    };
  }

  private resolveLocationFloorIdInternal(): string | null {
    const kiosk = this.getActiveKioskUnsafe();
    const journeyOrigin =
      this.activeJourney?.start && 'floorId' in this.activeJourney.start
        ? this.activeJourney.start.floorId
        : null;
    const journeyCurrent =
      this.followJourneyLocation && this.journeyOrchestrator.runtimeState
        ? this.journeyOrchestrator.runtimeState.currentPhysicalFloorId ?? null
        : null;
    return resolveLocationFloorId({
      currentLocationFloorId: this.currentLocation?.floorId ?? null,
      journeyOriginFloorId: journeyOrigin,
      activeKioskFloorId: kiosk?.floorId ?? null,
      followJourneyLocation: this.followJourneyLocation,
      journeyCurrentFloorId: journeyCurrent
    });
  }

  private resolveDestinationFloorIdInternal(): string | null {
    if (this.activeJourney?.destination && 'floorId' in this.activeJourney.destination) {
      return this.activeJourney.destination.floorId;
    }
    return this.activeRoute?.destination.floorId ?? null;
  }

  private getActiveKioskUnsafe(): MapKiosk | null {
    const document = this.state.document;
    if (!document || !this.activeKioskId) return null;
    return (document.kiosks ?? []).find((item) => item.id === this.activeKioskId) ?? null;
  }

  private applyResolvedOverviewStates(): void {
    const upm = this.unitsPerMeterForFloor(this.state.floorId ?? this.orderedFloorIds[0] ?? '');
    const states = resolveAllFloorRenderStates(
      this.orderedFloorsAscending(),
      this.floorElevations,
      this.buildOverviewRenderContext(),
      this.hoverOffsetDirection(),
      upm
    );
    this.applyResolvedFloorStates(states);
    this.updateOverviewBadgePositions();
    this.syncOverviewBadgeActiveState();
    this.syncOverviewBadgeVisibilityToGeometry();
  }

  /** Tek apply yolu — resolver çıktısını sahneye yazar. */
  private applyResolvedFloorStates(states: readonly ResolvedFloorRenderState[]): void {
    this.floorGhost.restoreAll();
    for (const state of states) {
      const scene = this.floorScenes.get(state.floorId);
      if (!scene) continue;

      scene.root.visible = state.groupVisible;
      scene.root.position.set(state.offsetX, state.worldY, state.offsetZ);
      scene.root.scale.setScalar(state.scale);
      scene.root.userData.interactive = state.interactive;
      scene.root.userData.ghost = state.applyGhostMaterial;
      scene.root.userData.showOverlay = state.labelsVisible;
      scene.root.userData.visualMode = state.visualMode;

      scene.layers.pois.visible = state.poisVisible;
      scene.layers.kiosks.visible = state.poisVisible;
      scene.layers.floorPlate.visible = state.groupVisible && state.showFloorPlate;
      scene.layers.floorPerimeter.visible = state.groupVisible;
      scene.layers.structuralWalls.visible = state.groupVisible;
      scene.layers.voidRailings.visible = state.groupVisible;
      scene.layers.partitionWalls.visible = state.groupVisible;
      scene.layers.units.visible = state.groupVisible && state.showUnits;

      for (const child of scene.layers.floorPlate.children) {
        child.visible = state.groupVisible && state.showFloorPlate;
      }
      for (const child of scene.layers.floorPerimeter.children) {
        child.visible = state.groupVisible;
      }
      for (const child of scene.layers.structuralWalls.children) {
        child.visible = state.groupVisible;
      }
      for (const child of scene.layers.voidRailings.children) {
        child.visible = state.groupVisible;
      }
      for (const child of scene.layers.partitionWalls.children) {
        child.visible = state.groupVisible;
      }

      // Unit mesh görünürlüğü — legacy applyViewVisibility bayraklarını ez
      const document = this.state.document;
      if (document) {
        for (const space of document.spaces) {
          if (space.floorId !== state.floorId) continue;
          const visual = this.visuals.get(space.id);
          if (!visual) continue;
          visual.group.visible = state.groupVisible && state.showUnits;
          const unitOn = state.groupVisible && state.showUnits;
          visual.floor.visible = unitOn && this.viewOptions.units.floorsVisible;
          for (const wall of visual.walls) {
            wall.visible = unitOn && this.viewOptions.units.wallsVisible;
          }
          if (visual.roof) {
            visual.roof.visible = unitOn && state.showRoofs;
          }
          for (const facility of visual.facilityMeshes) {
            facility.visible = unitOn && state.showFacilities;
          }
        }
      }

      if (state.groupVisible && state.applyGhostMaterial) {
        const prev = this.floorGhost.getConfig();
        if (state.visualMode === 'overview') {
          this.floorGhost.setConfig({
            floorOpacity: Math.max(0.62, Math.min(0.78, state.opacity)),
            wallOpacity: Math.max(0.35, Math.min(0.55, state.opacity * 0.85)),
            unitOpacity: Math.max(0.35, Math.min(0.55, state.opacity * 0.8)),
            roofOpacity: 0.08,
            desaturate: 0.45
          });
        }
        this.floorGhost.apply(state.floorId, scene.root, 1, true);
        if (state.visualMode === 'overview') this.floorGhost.setConfig(prev);
      }

      if (state.visualMode === 'overview' && state.groupVisible) {
        scene.root.traverse((obj) => {
          const mesh = obj as Mesh;
          if (!mesh.isMesh) return;
          const role = mesh.userData?.semanticRole as string | undefined;
          if (role === 'unit-roof' || role === 'facility' || role === 'route') {
            mesh.visible = false;
          }
        });
      }

      const proxy = this.overviewHitProxies.get(state.floorId);
      if (proxy) {
        proxy.visible = state.groupVisible && this.floorDisplayMode === 'building-overview';
        proxy.position.set(state.offsetX, state.worldY, state.offsetZ);
        proxy.scale.setScalar(state.scale);
      }
    }

    if (this.floorDisplayMode === 'building-overview' || this.floorOverview.isPlaying) {
      for (const visual of this.visuals.values()) {
        visual.label.visible = false;
        visual.label.element.style.pointerEvents = 'none';
      }
      for (const visual of this.poiVisuals.values()) {
        visual.object.visible = false;
        visual.dom.caption.hidden = true;
      }
      for (const visual of this.kioskVisuals.values()) {
        visual.label.visible = false;
      }
      if (this.routeGroup) this.routeGroup.visible = false;
    }
  }

  private applyOverviewPoses(poses: readonly OverviewFloorPose[]): void {
    // Animasyon tick’leri OverviewFloorPose üretir — Resolved state’e map et
    const mapped: ResolvedFloorRenderState[] = poses.map((pose) => ({
      floorId: pose.floorId,
      groupVisible: pose.visible,
      visualMode: 'overview' as const,
      interactive: false,
      labelsVisible: false,
      poisVisible: false,
      worldY: pose.worldY,
      opacity: pose.opacity,
      scale: pose.scale,
      offsetX: pose.offsetX,
      offsetZ: pose.offsetZ,
      applyGhostMaterial: pose.ghost || pose.visible,
      showFloorPlate: pose.visible,
      showUnits: pose.visible,
      showRoofs: false,
      showFacilities: false
    }));
    this.applyResolvedFloorStates(mapped);
    this.updateOverviewBadgePositions();
  }

  private ensureAllFloorGroupsReady(): void {
    const document = this.state.document;
    if (!document) return;
    for (const floor of document.floors) {
      this.ensureLayerGroups(floor.id);
    }
  }

  private floorGroupHasRenderableGeometry(floorId: string): boolean {
    const scene = this.floorScenes.get(floorId);
    if (!scene || !scene.root.visible) return false;
    let count = 0;
    const countVisible = (group: Group): void => {
      for (const child of group.children) {
        const mesh = child as Mesh;
        if (mesh.isMesh && mesh.visible) count += 1;
      }
    };
    countVisible(scene.layers.floorPlate);
    countVisible(scene.layers.floorPerimeter);
    countVisible(scene.layers.structuralWalls);
    countVisible(scene.layers.units);
    countVisible(scene.layers.voidRailings);
    countVisible(scene.layers.partitionWalls);
    return count > 0;
  }

  private syncOverviewBadgeVisibilityToGeometry(): void {
    const show = this.floorOverviewOptions.showFloorBadges && this.floorDisplayMode === 'building-overview';
    for (const [floorId, badge] of this.overviewBadges) {
      const ok = show && this.floorGroupHasRenderableGeometry(floorId);
      badge.object.visible = ok;
      badge.button.tabIndex = ok ? 0 : -1;
      badge.button.style.pointerEvents = ok ? 'auto' : 'none';
    }
  }

  private computeOverviewCameraPoseFromVisibleGeometry(): CameraPose {
    const bounds = this.computeVisibleOverviewBounds();
    const azimuth = MathUtils.degToRad(this.floorOverviewOptions.cameraAzimuthDeg);
    const elevDeg = this.floorOverviewOptions.cameraElevationDeg;
    const polar = MathUtils.degToRad(90 - elevDeg);
    // fitPadding 1.12 → fill ≈ 0.89; hedef %68–80 → fillRatio ~0.72–0.78
    const fillRatio = Math.min(0.78, Math.max(0.68, 1 / this.floorOverviewOptions.fitPadding));
    return fitCameraToBuildingOverview({
      bounds,
      cameraFov: this.camera.fov,
      aspect: this.camera.aspect,
      azimuth,
      polar,
      fillRatio,
      maxDistance: this.cameraFitOverrides.maxInitialDistance ?? 140,
      minDistance: 10,
      viewportPadding: this.routeCameraPadding,
      viewportWidth: this.container.clientWidth,
      viewportHeight: this.container.clientHeight
    });
  }

  /** Yalnız görünür + renderable floor geometry — badge/CSS2D yok. */
  private computeVisibleOverviewBounds(): Box3 {
    const clean = new Box3();
    let has = false;
    for (const [floorId, scene] of this.floorScenes) {
      if (!scene.root.visible || !this.floorGroupHasRenderableGeometry(floorId)) continue;
      for (const layer of [
        scene.layers.floorPlate,
        scene.layers.floorPerimeter,
        scene.layers.structuralWalls,
        scene.layers.partitionWalls,
        scene.layers.voidRailings,
        scene.layers.units
      ]) {
        if (!layer.visible) continue;
        layer.updateWorldMatrix(true, true);
        const layerBox = new Box3().setFromObject(layer);
        if (layerBox.isEmpty()) continue;
        if (!has) {
          clean.copy(layerBox);
          has = true;
        } else {
          clean.union(layerBox);
        }
      }
    }
    if (!has) {
      const footprints = new Map<string, FloorFootprintBoundsInput>();
      for (const id of this.orderedFloorIds) {
        const fp = this.footprintInputForFloor(id);
        if (fp) footprints.set(id, fp);
      }
      return computeBuildingOverviewBounds(footprints, this.overviewYs);
    }
    return clean;
  }

  private frameBuildingOverviewCamera(animate: boolean): void {
    const pose = this.computeOverviewCameraPoseFromVisibleGeometry();
    this.overviewFitDistance = Math.hypot(
      pose.position[0] - pose.target[0],
      pose.position[1] - pose.target[1],
      pose.position[2] - pose.target[2]
    );
    if (animate) {
      this.beginPoseRestore(pose, this.prefersReducedMotion ? 200 : 520);
    } else {
      this.applyCameraPoseImmediate(pose);
    }
  }

  private applyCameraPoseImmediate(pose: CameraPose): void {
    this.camera.position.set(...pose.position);
    this.controls.target.set(...pose.target);
    this.camera.up.set(0, 1, 0);
    this.camera.lookAt(this.controls.target);
    syncOrbitControlsPose(this.controls, this.camera, this.controls.target);
  }

  private snapshotControlsLimits(): void {
    if (this.controlsLimitsSnapshot) return;
    this.controlsLimitsSnapshot = {
      minDistance: this.controls.minDistance,
      maxDistance: this.controls.maxDistance,
      minPolarAngle: this.controls.minPolarAngle,
      maxPolarAngle: this.controls.maxPolarAngle
    };
  }

  private applyOverviewControlLimits(): void {
    const fit = Math.max(8, this.overviewFitDistance);
    this.controls.minPolarAngle = this.floorOverviewOptions.minPolarAngle;
    this.controls.maxPolarAngle = this.floorOverviewOptions.maxPolarAngle;
    this.controls.minDistance = fit * this.floorOverviewOptions.minDistanceFactor;
    this.controls.maxDistance = fit * this.floorOverviewOptions.maxDistanceFactor;
  }

  private restoreControlsLimits(): void {
    const snap = this.controlsLimitsSnapshot;
    if (!snap) return;
    this.controls.minDistance = snap.minDistance;
    this.controls.maxDistance = snap.maxDistance;
    this.controls.minPolarAngle = snap.minPolarAngle;
    this.controls.maxPolarAngle = snap.maxPolarAngle;
    this.controlsLimitsSnapshot = null;
  }

  private ensureOverviewHitProxies(): void {
    for (const floorId of this.orderedFloorIds) {
      if (this.overviewHitProxies.has(floorId)) continue;
      const fp = this.footprintInputForFloor(floorId);
      if (!fp) continue;
      const shape = this.shape(fp.footprint);
      const geom = new ExtrudeGeometry(shape, { depth: 0.4, bevelEnabled: false });
      geom.rotateX(-Math.PI / 2);
      const mat = new MeshBasicMaterial({
        transparent: true,
        opacity: 0,
        depthWrite: false
      });
      const mesh = new Mesh(geom, mat);
      mesh.name = `overview-hit:${floorId}`;
      mesh.userData = { overviewFloorId: floorId, skipGhost: true };
      mesh.layers.set(0);
      this.root.add(mesh);
      this.overviewHitProxies.set(floorId, mesh);
    }
  }

  private clearOverviewHitProxies(): void {
    for (const mesh of this.overviewHitProxies.values()) {
      this.root.remove(mesh);
      mesh.geometry.dispose();
      const mat = mesh.material;
      if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
      else mat.dispose();
    }
    this.overviewHitProxies.clear();
  }

  private ensureOverviewBadges(): void {
    const document = this.state.document;
    if (!document) return;
    for (const floor of document.floors) {
      if (this.overviewBadges.has(floor.id)) continue;
      const button = globalThis.document.createElement('button');
      button.type = 'button';
      button.className = 'wayfinder-floor-badge';
      button.textContent = floor.label.toLocaleUpperCase('tr-TR');
      button.setAttribute('aria-label', `${floor.label}ı aç`);
      button.dataset.floorId = floor.id;
      let gesture: PointerGestureState | null = null;
      button.addEventListener('pointerdown', (event: PointerEvent) => {
        if (event.button !== 0) return;
        gesture = createPointerGesture(event, { kind: 'background', id: null }, floor.id);
      });
      button.addEventListener('pointermove', (event: PointerEvent) => {
        if (!gesture || gesture.pointerId !== event.pointerId) return;
        updatePointerGestureMove(gesture, event);
      });
      button.addEventListener('pointerup', (event: PointerEvent) => {
        const g = gesture;
        gesture = null;
        if (!shouldActivateDomPointerGesture(g, event)) return;
        event.preventDefault();
        event.stopPropagation();
        if (!this.destroyed && this.floorOverviewOptions.interactive) {
          this.selectFloorFromOverview(floor.id);
        }
      });
      button.addEventListener('pointercancel', () => {
        if (gesture) gesture.cancelled = true;
        gesture = null;
      });
      button.addEventListener('keydown', (event: KeyboardEvent) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          if (!this.destroyed && this.floorOverviewOptions.interactive) {
            this.selectFloorFromOverview(floor.id);
          }
        }
      });
      button.addEventListener('pointerenter', () => {
        if (this.floorDisplayMode === 'building-overview' && !this.floorOverview.isPlaying) {
          this.setOverviewHoveredFloor(floor.id);
        }
      });
      button.addEventListener('pointerleave', () => {
        if (this.overviewHoveredFloorId === floor.id) {
          this.setOverviewHoveredFloor(null);
        }
      });
      const object = new CSS2DObject(button);
      object.visible = false;
      const scene = this.floorScenes.get(floor.id);
      if (scene) scene.root.add(object);
      else this.root.add(object);
      this.overviewBadges.set(floor.id, { floorId: floor.id, object, button });
    }
    this.updateOverviewBadgePositions();
  }

  private updateOverviewBadgePositions(): void {
    const azimuth = cameraAzimuthFromPose(captureCameraPose(this.camera, this.controls.target));
    for (const [floorId, badge] of this.overviewBadges) {
      const fp = this.footprintInputForFloor(floorId);
      if (!fp) continue;
      const [x, y, z] = overviewBadgeLocalOffset(fp, azimuth);
      badge.object.position.set(x, y, z);
    }
  }

  private setOverviewBadgesVisible(visible: boolean): void {
    const show = visible && this.floorOverviewOptions.showFloorBadges;
    for (const badge of this.overviewBadges.values()) {
      badge.object.visible = show;
      badge.button.tabIndex = show ? 0 : -1;
      badge.button.style.pointerEvents = show ? 'auto' : 'none';
    }
  }

  private syncOverviewBadgeActiveState(): void {
    const highlight = this.buildOverviewHighlightState();
    const document = this.state.document;
    for (const badge of this.overviewBadges.values()) {
      const floor = document?.floors.find((f) => f.id === badge.floorId);
      const roles = collectOverviewFloorRoles(badge.floorId, highlight);
      const content = formatOverviewBadgeContent(floor?.label ?? badge.floorId, roles);
      badge.button.textContent = content.text;
      badge.button.setAttribute('aria-label', content.ariaLabel);
      const isHovered = highlight.hoveredFloorId === badge.floorId;
      const isLocation = roles.includes('location');
      const isDestination = roles.includes('destination');
      const isSelectedOnly =
        roles.includes('selected') && !isLocation && !isDestination;
      badge.button.classList.toggle('is-hovered', isHovered);
      badge.button.classList.toggle('is-location', isLocation);
      badge.button.classList.toggle('is-destination', isDestination);
      badge.button.classList.toggle('is-focused', isSelectedOnly);
      badge.button.classList.remove('is-last-viewed');
    }
  }

  private setOverviewHoveredFloor(floorId: string | null): void {
    if (this.overviewHoveredFloorId === floorId) return;
    this.overviewHoveredFloorId = floorId;
    this.emit({ type: 'floor-overview-hover-changed', floorId });
    if (this.floorDisplayMode === 'building-overview' && !this.floorOverview.isPlaying) {
      this.applyResolvedOverviewStates();
      this.invalidate('floor-overview');
    }
  }

  private clearSelectionQuiet(): void {
    if (this.state.selectedSpaceId) {
      this.state.selectedSpaceId = null;
      this.focusedSpaceId = null;
      this.updateMaterials();
      this.emit({ type: 'selection-changed', spaceId: null, storeId: null });
    }
    if (this.selectedPoiId) {
      this.selectedPoiId = null;
      this.updatePoiLod(true);
    }
  }

  private hitOverviewFloorId(clientX: number, clientY: number): string | null {
    if (!this.floorOverviewOptions.interactive) return null;
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointer.set(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1
    );
    this.raycaster.setFromCamera(this.pointer, this.camera);
    this.raycaster.layers.set(0);
    const proxies = [...this.overviewHitProxies.values()].filter((m) => m.visible);
    const hits = this.raycaster.intersectObjects(proxies, false);
    const floorId = hits[0]?.object.userData.overviewFloorId as string | undefined;
    return floorId ?? null;
  }

  private beginFloorTransition(fromFloorId: string, toFloorId: string, mode: FloorTransitionMode): void {
    const document = this.state.document;
    if (!document) return;

    // Önceki transition’ı temiz finalizasyonla kes
    if (this.floorTransition.isPlaying) {
      this.finalizeFloorTransition(toFloorId, 'interrupt', { skipEmit: true, skipCamera: true });
    }

    this.activePointerGesture = null;
    this.suppressNextClickSelection = true;
    this.raycastSuspended = true;
    this.floorTransitionGeneration += 1;
    const transitionToken = this.floorTransitionGeneration;
    this.suspendFloorLabels(transitionToken);
    this.clearRoutingDebugObjects();

    // State’i hedefe al — mimari ayarlar; visibility henüz transition state ile
    this.state.setFloor(toFloorId);
    this.applyFloorArchitecturalToView(toFloorId, true);

    const fromElev = this.getFloorElevation(fromFloorId);
    const toElev = this.getFloorElevation(toFloorId);
    const cameraFrom = captureCameraPose(this.camera, this.controls.target);
    const options = mergeFloorTransitionOptions(this.floorTransitionOptions, { mode });
    const upm = this.unitsPerMeterForFloor(toFloorId);
    const separationUnits = options.transitionSeparationMeters * upm;

    const sourceFp = this.footprintInputForFloor(fromFloorId);
    const targetFp = this.footprintInputForFloor(toFloorId);
    const azimuth = options.preserveAzimuth
      ? cameraAzimuthFromPose(cameraFrom)
      : cameraAzimuthFromPose(cameraFrom);
    const polar = Math.min(1.15, Math.max(0.7, cameraPolarFromPose(cameraFrom)));

    let cameraLift = cameraFrom;
    let cameraTo: typeof cameraFrom = {
      position: [
        cameraFrom.position[0],
        cameraFrom.position[1] + (toElev - fromElev),
        cameraFrom.position[2]
      ],
      target: [
        cameraFrom.target[0],
        cameraFrom.target[1] + (toElev - fromElev),
        cameraFrom.target[2]
      ]
    };

    if (sourceFp && targetFp) {
      const common = {
        source: sourceFp,
        target: targetFp,
        cameraFov: this.camera.fov,
        aspect: this.camera.aspect,
        azimuth,
        polar,
        maxDistance: this.cameraFitOverrides.maxInitialDistance ?? 95,
        minDistance: 6,
        viewportPadding: this.routeCameraPadding,
        viewportWidth: this.container.clientWidth,
        viewportHeight: this.container.clientHeight
      };
      cameraLift = fitCameraToFloorBounds({
        ...common,
        progress: 0.35,
        separationOffset: separationUnits,
        fillRatio: options.liftFillRatio
      });
      if (options.fitTargetOnArrival) {
        cameraTo = fitCameraToFloorBounds({
          ...common,
          progress: 1,
          separationOffset: 0,
          fillRatio: options.settleFillRatio
        });
      }
    }

    this.syncGhostConfigFromOptions();

    const result = this.floorTransition.start({
      fromFloorId,
      toFloorId,
      fromElevation: fromElev,
      toElevation: toElev,
      orderedFloorIds: this.orderedFloorIds,
      elevations: this.floorElevations,
      cameraFrom,
      cameraLift,
      cameraTo,
      separationUnits,
      options,
      prefersReducedMotion: this.prefersReducedMotion
    });

    // Doğru sıra: önce her iki katı hazırla + invalidate, sonra animasyon
    this.applyFloorVisualStates(result.floors);
    this.hideOverlaysDuringTransition(result.floors);
    this.invalidate('floor-transition');

    if (result.completed) {
      this.finalizeFloorTransition(toFloorId, 'complete', {
        cameraPosition: result.cameraPosition,
        cameraTarget: result.cameraTarget
      });
    } else {
      this.cameraDriving = true;
    }

    this.emit({ type: 'floor-changed', floorId: toFloorId, source: this.pendingFloorChangeSource });
  }

  /**
   * Completion / cancel / interrupt / supersede — tek finalizasyon yolu.
   */
  private finalizeFloorTransition(
    targetFloorId: string,
    _reason: 'complete' | 'cancel' | 'interrupt',
    options: {
      skipEmit?: boolean;
      skipCamera?: boolean;
      cameraPosition?: [number, number, number] | null;
      cameraTarget?: [number, number, number] | null;
    } = {}
  ): void {
    void options.skipEmit;
    const token = this.floorTransitionGeneration;
    this.floorTransition.cancel();
    this.floorGhost.restoreAll();
    this.raycastSuspended = false;
    this.cameraDriving = false;
    this.activePointerGesture = null;
    this.suppressNextClickSelection = true;

    if (targetFloorId && this.state.document?.floors.some((f) => f.id === targetFloorId)) {
      this.state.setFloor(targetFloorId);
    }

    for (const [floorId, scene] of this.floorScenes) {
      scene.root.position.y = this.getFloorElevation(floorId);
      scene.root.scale.set(1, 1, 1);
    }

    this.applyFloorStackVisibility();
    this.updateVisibility();
    // Label LOD burada ÇALIŞMAZ — stabil frame sonrası
    this.updatePoiLod(true);
    this.updateKioskVisibility();
    this.updateRoutingLayerVisibility();

    if (!options.skipCamera && options.cameraPosition && options.cameraTarget) {
      this.camera.position.set(...options.cameraPosition);
      this.controls.target.set(...options.cameraTarget);
      this.camera.up.set(0, 1, 0);
      this.camera.lookAt(this.controls.target);
      syncOrbitControlsPose(this.controls, this.camera, this.controls.target);
    } else if (!options.skipCamera) {
      syncOrbitControlsPose(this.controls, this.camera, this.controls.target);
    }

    // Damping artığını kes: bir frame controls.update atlanır
    this.controlsDampingSuspended = true;

    const behavior = this.floorTransitionOptions.labelBehavior;
    if (behavior === 'hidden') {
      this.suspendFloorLabels(token);
      this.labelRevealPhase = 'idle';
      this.labelRevealFrozenIds = null;
    } else if (behavior === 'cross-fade') {
      this.resumeFloorLabelsImmediate(token);
    } else {
      // after-settle: hâlâ gizli; stabil frame bekle
      this.labelsSuspended = true;
      this.applyLabelLayerSuspendedDom(true);
      this.labelRevealPhase = 'awaiting-stable-frame';
      this.labelRevealToken = token;
      // +1: finalize frame’deki WebGL final render sayılmaz; sonraki RAF’ta layout
      this.labelStableFramesLeft = Math.max(1, this.floorTransitionOptions.labelRevealDelayFrames) + 1;
      this.labelRevealElapsedMs = 0;
      this.labelRevealFrozenIds = null;
    }

    this.invalidate('floor-transition');
  }

  /** Transition başında bütün mağaza/POI metin label’larını kapat. */
  private suspendFloorLabels(token: number): void {
    this.labelRevealToken = token;
    this.labelsSuspended = true;
    this.labelRevealPhase = 'idle';
    this.labelRevealFrozenIds = null;
    this.labelRevealElapsedMs = 0;
    this.labelStableFramesLeft = 0;
    this.applyLabelLayerSuspendedDom(true);
    for (const visual of this.visuals.values()) {
      visual.label.visible = false;
      visual.label.element.style.pointerEvents = 'none';
      visual.label.element.style.opacity = '';
    }
    for (const visual of this.poiVisuals.values()) {
      visual.object.visible = false;
      visual.dom.root.style.pointerEvents = 'none';
      visual.dom.caption.hidden = true;
    }
  }

  private applyLabelLayerSuspendedDom(suspended: boolean): void {
    const layer = this.labelRenderer.domElement;
    if (suspended) {
      layer.style.visibility = 'hidden';
      layer.style.opacity = '0';
      layer.dataset.labelSuspended = '1';
      delete layer.dataset.labelRevealing;
    } else {
      layer.style.visibility = '';
      delete layer.dataset.labelSuspended;
    }
  }

  private resumeFloorLabelsImmediate(token: number): void {
    if (token !== this.floorTransitionGeneration) return;
    this.labelsSuspended = false;
    this.labelRevealPhase = 'idle';
    this.labelRevealFrozenIds = null;
    this.applyLabelLayerSuspendedDom(false);
    this.labelRenderer.domElement.style.opacity = '1';
    this.updateLabelLod(true);
    this.updatePoiLod(true);
    for (const visual of this.visuals.values()) {
      const space = this.state.document?.spaces.find((s) => s.id === visual.group.userData.spaceId);
      if (space?.floorId === this.state.floorId) {
        visual.label.element.style.pointerEvents = 'auto';
      }
    }
    for (const visual of this.poiVisuals.values()) {
      if (visual.poi.floorId === this.state.floorId) {
        visual.dom.root.style.pointerEvents = '';
      }
    }
  }

  /** Stabil frame sonrası tek sefer LOD + opacity fade. */
  private beginLabelReveal(token: number): void {
    if (token !== this.floorTransitionGeneration) return;
    if (this.floorTransitionOptions.labelBehavior === 'hidden') return;

    this.labelsSuspended = false;
    // Layout’a izin ver (awaiting early-return’ü kaldır)
    this.labelRevealPhase = 'idle';
    this.labelRevealFrozenIds = null;
    // Layout bir kez — layer hâlâ opacity 0
    this.applyLabelLayerSuspendedDom(false);
    this.labelRenderer.domElement.style.opacity = '0';
    this.labelRenderer.domElement.dataset.labelRevealing = '1';
    this.updateLabelLod(true);
    this.updatePoiLod(true);

    const frozen = new Set<string>();
    for (const [id, visual] of this.visuals) {
      if (visual.label.visible) frozen.add(id);
      visual.label.element.style.pointerEvents = 'none';
    }
    this.labelRevealFrozenIds = frozen;
    this.labelRevealPhase = 'revealing';
    this.labelRevealElapsedMs = 0;
    // İlk projection opacity 0 iken yazılsın
    this.labelRenderer.render(this.scene, this.camera);

    const duration = this.prefersReducedMotion
      ? Math.min(40, this.floorTransitionOptions.labelRevealDurationMs)
      : this.floorTransitionOptions.labelRevealDurationMs;
    if (duration <= 0) {
      this.completeLabelReveal(token);
      return;
    }
    this.invalidate('label-poi');
  }

  private completeLabelReveal(token: number): void {
    if (token !== this.floorTransitionGeneration) return;
    this.labelRevealPhase = 'idle';
    this.labelRevealFrozenIds = null;
    this.labelRevealElapsedMs = 0;
    this.labelRenderer.domElement.style.opacity = '1';
    delete this.labelRenderer.domElement.dataset.labelRevealing;
    for (const visual of this.visuals.values()) {
      const space = this.state.document?.spaces.find((s) => s.id === visual.group.userData.spaceId);
      if (space?.floorId === this.state.floorId) {
        visual.label.element.style.pointerEvents = 'auto';
      }
    }
    for (const visual of this.poiVisuals.values()) {
      if (visual.poi.floorId === this.state.floorId) {
        visual.dom.root.style.pointerEvents = '';
      }
    }
    // Normal adaptive LOD tekrar açık
    this.updateLabelLod(true);
    this.updatePoiLod(true);
    if (this.state.document && (this.routingDebugVisible || this.connectorPlacementDebugVisible)) {
      this.rebuildRoutingDebug(this.state.document);
    }
    this.invalidate('label-poi');
  }

  private tickLabelReveal(dtSeconds: number): boolean {
    if (this.labelRevealPhase === 'awaiting-stable-frame') {
      if (this.labelRevealToken !== this.floorTransitionGeneration) {
        this.labelRevealPhase = 'idle';
        return false;
      }
      // Bu frame WebGL final render sonrası sayılıyor
      this.labelStableFramesLeft -= 1;
      if (this.labelStableFramesLeft <= 0) {
        this.beginLabelReveal(this.labelRevealToken);
        return true;
      }
      return true;
    }

    if (this.labelRevealPhase === 'revealing') {
      if (this.labelRevealToken !== this.floorTransitionGeneration) {
        this.labelRevealPhase = 'idle';
        return false;
      }
      const duration = this.prefersReducedMotion
        ? Math.min(40, this.floorTransitionOptions.labelRevealDurationMs)
        : Math.max(1, this.floorTransitionOptions.labelRevealDurationMs);
      this.labelRevealElapsedMs += dtSeconds * 1000;
      const t = Math.min(1, this.labelRevealElapsedMs / duration);
      this.labelRenderer.domElement.style.opacity = String(t);
      // Reveal sırasında set dondurulmuş — LOD çalışmaz
      if (t >= 1) {
        this.completeLabelReveal(this.labelRevealToken);
      }
      return t < 1;
    }

    return false;
  }

  private finishFloorTransitionInterrupt(): void {
    const result = this.floorTransition.interrupt();
    this.finalizeFloorTransition(this.state.floorId ?? '', 'interrupt', {
      cameraPosition: result.cameraPosition,
      cameraTarget: result.cameraTarget
    });
  }

  private currentStackStates(): FloorVisualState[] {
    const upm = this.unitsPerMeterForFloor(this.state.floorId ?? '');
    return FloorTransitionController.buildStackStates({
      activeFloorId: this.state.floorId ?? '',
      orderedFloorIds: this.orderedFloorIds,
      elevations: this.floorElevations,
      options: this.floorTransitionOptions,
      restingSeparationUnits: this.floorTransitionOptions.restingSeparationMeters * upm
    });
  }

  private applyFloorStackVisibility(): void {
    if (this.floorDisplayMode === 'building-overview') {
      this.applyIdleOverviewPoses();
      return;
    }
    this.applyFloorVisualStates(this.currentStackStates());
  }

  private applyFloorVisualStates(states: readonly FloorVisualState[]): void {
    if (!states.length) return;
    this.floorGhost.restoreAll();
    for (const state of states) {
      const scene = this.floorScenes.get(state.floorId);
      if (!scene) continue;
      scene.root.visible = state.visible;
      scene.root.position.y = state.worldY;
      scene.root.userData.interactive = state.interactive;
      scene.root.userData.ghost = state.ghost;
      scene.root.userData.showOverlay = state.showOverlay;

      scene.layers.pois.visible = Boolean(state.showOverlay);
      scene.layers.kiosks.visible = Boolean(state.showOverlay);

      // Floor plate katmanı ghost’ta da açık kalsın — child flag’lerini de senkronla
      scene.layers.floorPlate.visible = state.visible;
      scene.layers.floorPerimeter.visible = state.visible;
      scene.layers.structuralWalls.visible = state.visible;
      scene.layers.voidRailings.visible = state.visible;
      scene.layers.partitionWalls.visible = state.visible;
      scene.layers.units.visible = state.visible;
      for (const child of scene.layers.floorPlate.children) child.visible = state.visible;
      for (const child of scene.layers.floorPerimeter.children) child.visible = state.visible;
      for (const child of scene.layers.structuralWalls.children) child.visible = state.visible;
      for (const child of scene.layers.voidRailings.children) child.visible = state.visible;
      for (const child of scene.layers.partitionWalls.children) child.visible = state.visible;

      if (state.ghost && state.visible) {
        this.floorGhost.apply(state.floorId, scene.root, state.opacity, true);
      }
    }
    this.hideOverlaysDuringTransition(states);
    this.syncRouteToActiveFloor();
  }

  /** Ghost / non-overlay katlarda CSS2D label ve POI’leri kapat. */
  private hideOverlaysDuringTransition(states: readonly FloorVisualState[]): void {
    // after-settle: yalnız suspend / transition / awaiting sırasında hard-hide
    const hardHideLabels =
      this.labelsSuspended ||
      this.floorTransition.isPlaying ||
      this.labelRevealPhase === 'awaiting-stable-frame' ||
      this.floorDisplayMode === 'building-overview' ||
      this.floorOverview.isPlaying;
    if (hardHideLabels) {
      for (const visual of this.visuals.values()) {
        visual.label.visible = false;
        visual.label.element.style.pointerEvents = 'none';
      }
      for (const visual of this.poiVisuals.values()) {
        visual.object.visible = false;
        visual.dom.root.style.pointerEvents = 'none';
        visual.dom.caption.hidden = true;
      }
      for (const visual of this.kioskVisuals.values()) {
        visual.label.visible = false;
      }
      if (this.routeGroup && this.floorTransition.isPlaying) {
        this.routeGroup.visible = false;
      }
      return;
    }

    // Reveal sırasında frozen set’i bozma
    if (this.labelRevealPhase === 'revealing' && this.labelRevealFrozenIds) {
      for (const [id, visual] of this.visuals) {
        visual.label.visible = this.labelRevealFrozenIds.has(id);
        visual.label.element.style.pointerEvents = 'none';
      }
      return;
    }

    const showByFloor = new Map(states.map((s) => [s.floorId, s.showOverlay && s.visible && !s.ghost]));
    const document = this.state.document;
    if (!document) return;

    for (const space of document.spaces) {
      const visual = this.visuals.get(space.id);
      if (!visual) continue;
      const show = showByFloor.get(space.floorId) === true;
      if (!show) {
        visual.label.visible = false;
        visual.label.element.style.pointerEvents = 'none';
      } else {
        visual.label.element.style.pointerEvents = 'auto';
      }
    }

    for (const visual of this.poiVisuals.values()) {
      const show = showByFloor.get(visual.poi.floorId) === true;
      if (!show) {
        visual.object.visible = false;
        visual.dom.root.style.pointerEvents = 'none';
        visual.dom.caption.hidden = true;
      } else {
        visual.dom.root.style.pointerEvents = '';
      }
    }

    for (const visual of this.kioskVisuals.values()) {
      const show = showByFloor.get(visual.kiosk.floorId) === true;
      if (!show) {
        visual.label.visible = false;
      }
    }

    if (this.routeGroup && this.floorTransition.isPlaying) {
      this.routeGroup.visible = false;
    }
  }

  private syncRouteToActiveFloor(): void {
    if (!this.routeGroup || !this.sharedLayers) return;
    const elev = this.getFloorElevation(this.state.floorId);
    this.routeGroup.position.y = elev;
    this.sharedLayers.routes.position.y = 0;
  }

  private categoryRoofMaterial(baseColor: string): MeshStandardMaterial {
    const softened = softenUnitRoofColor(baseColor);
    const cache = this.materials!;
    let material = cache.categoryRoofs.get(softened);
    if (!material) {
      material = new MeshStandardMaterial({
        color: softened,
        roughness: this.theme.unitFloorRoughness,
        metalness: 0.01
      });
      cache.categoryRoofs.set(softened, material);
    }
    return material;
  }

  private resolveRoofDisplayColor(space: MapSpace, selected: boolean): string {
    if (selected) {
      return resolveUnitBaseColor(space, this.state.document?.categories ?? [], {
        selected: true,
        selectedColor: this.options.selectedColor
      });
    }
    const mode = this.viewOptions.roofs.colorMode ?? 'unit';
    if (mode === 'custom' || mode === 'neutral') return this.viewOptions.roofs.color;
    const base = resolveUnitBaseColor(space, this.state.document?.categories ?? []);
    return softenUnitRoofColor(base);
  }

  private categoryFloorMaterial(color: string): MeshStandardMaterial {
    const cache = this.materials!;
    let material = cache.categoryFloors.get(color);
    if (!material) {
      material = new MeshStandardMaterial({ color, roughness: this.theme.unitFloorRoughness, metalness: 0.01 });
      cache.categoryFloors.set(color, material);
    }
    return material;
  }

  private shape(geometry: PolygonGeometry): Shape {
    const outer = ensurePolygonWinding(normalizeClosedPolygon(geometry.outer), 'ccw');
    const shape = new Shape();
    const [first, ...rest] = outer;
    shape.moveTo(first![0], first![1]);
    rest.forEach(([x, y]) => shape.lineTo(x, y));
    shape.closePath();
    for (const ring of geometry.holes) {
      const holeRing = ensurePolygonWinding(normalizeClosedPolygon(ring), 'cw');
      const hole = new Shape();
      const [h, ...tail] = holeRing;
      hole.moveTo(h![0], h![1]);
      tail.forEach(([x, y]) => hole.lineTo(x, y));
      hole.closePath();
      shape.holes.push(hole);
    }
    return shape;
  }

  private createSpace(space: MapSpace, mapDocument: MapDocumentV2): void {
    const geometryData = space.geometry ?? { outer: space.polygon, holes: [] };
    if (!isValidSpacePolygon(geometryData)) return;
    const layers = this.ensureLayerGroups(space.floorId);
    const objectKind = resolveArchitecturalObjectKind(space);
    const architectural = this.options.renderStyle === 'architectural';
    const ring = [...geometryData.outer] as Point2D[];
    const linkedPoi = this.resolvedPois.find((poi) => poi.spaceId === space.id);
    const linkedConnector = this.resolvedConnectors.find(
      (c) => c.poiId === linkedPoi?.id || (linkedPoi?.connectorId && c.id === linkedPoi.connectorId)
    );

    // Facility modelleri için ayrı düşük poligon yol
    if (architectural && usesFacilityModel(objectKind)) {
      this.createFacilitySpace(space, mapDocument, geometryData, ring, objectKind, linkedPoi?.id, linkedConnector?.id);
      return;
    }

    const depth = architectural ? this.theme.unitFloorThickness : space.height;
    const geometry = new ExtrudeGeometry(this.shape(geometryData), {
      depth,
      bevelEnabled: !architectural,
      bevelSize: 0.08,
      bevelThickness: 0.08,
      bevelSegments: 2
    });
    geometry.rotateX(-Math.PI / 2);

    const isService = architectural && usesServiceRoomRender(objectKind);
    const color = isService
      ? this.theme.facilities.serviceRoomColor ?? '#c5cad0'
      : resolveUnitBaseColor(space, mapDocument.categories);
    const floorMaterial = architectural
      ? isService
        ? this.materials!.serviceRoomFloor.clone()
        : this.categoryFloorMaterial(color).clone()
      : new MeshStandardMaterial({ color, roughness: 0.76, metalness: 0.02 });
    const floor = new Mesh(geometry, floorMaterial) as SpaceMesh;
    floor.userData = {
      spaceId: space.id,
      role: 'floor',
      semanticRole: (isService ? 'service-floor' : 'unit-floor') as SemanticRenderRole,
      poiId: linkedPoi?.id ?? null
    };
    if (architectural) {
      floor.position.y = this.theme.unitFloorY;
      floor.castShadow = this.renderer.shadowMap.enabled;
      floor.receiveShadow = true;
    }

    const group = new Group();
    group.userData = { spaceId: space.id, isSpaceGroup: true, objectKind };
    group.add(floor);
    this.selectableMeshes.push(floor);

    const walls: SpaceMesh[] = [];
    if (architectural) {
      const wallMeshes =
        usesRetailUnitRender(objectKind)
          ? this.buildStorefrontWalls(ring, space)
          : this.buildServiceWalls(ring, space.id, linkedPoi?.id ?? null);
      for (const wall of wallMeshes) {
        walls.push(wall);
        this.selectableMeshes.push(wall);
        group.add(wall);
      }
    }

    let roof: SpaceMesh | null = null;
    let roofMaterial: MeshStandardMaterial | null = null;
    if (architectural && usesRetailUnitRender(objectKind)) {
      const roofGeom = new ExtrudeGeometry(this.shape(geometryData), { depth: 0.035, bevelEnabled: false });
      roofGeom.rotateX(-Math.PI / 2);
      roofMaterial = this.categoryRoofMaterial(color).clone();
      roof = new Mesh(roofGeom, roofMaterial) as SpaceMesh;
      const wallH = resolveUnitWallHeight(
        space,
        mapDocument.floors.find((item) => item.id === space.floorId),
        this.viewOptions.units.wallHeight
      );
      roof.position.y = this.theme.unitFloorY + this.theme.unitFloorThickness + wallH + 0.02;
      roof.userData = { spaceId: space.id, role: 'roof', semanticRole: 'unit-roof' as SemanticRenderRole };
      roof.castShadow = this.renderer.shadowMap.enabled;
      roof.receiveShadow = true;
      this.selectableMeshes.push(roof);
      group.add(roof);
    }

    const entrance = space.entrances?.[0]?.point;
    const point = entrance
      ? ([
          (entrance[0] + (space.labelPoint?.[0] ?? entrance[0])) / 2,
          (entrance[1] + (space.labelPoint?.[1] ?? entrance[1])) / 2
        ] as Point2D)
      : (space.labelPoint ?? this.polygonCenter(space));
    const element = document.createElement('div');
    element.className = 'wayfinder-label';
    element.textContent = space.label;
    element.dataset.spaceId = space.id;
    element.style.cursor = 'pointer';
    const label = new CSS2DObject(element);
    const labelY = architectural ? this.theme.labelBaseElevation : space.height + 0.35;
    label.position.copy(mapPointToWorld(point, labelY));
    const isFacilityPoi = isPoiSpaceType(space.type);
    label.visible = !isFacilityPoi;
    if (isFacilityPoi) element.style.display = 'none';
    else this.bindSpaceLabelPointer(element, space.id);
    group.add(label);
    layers.units.add(group);

    const area = spaceArea(geometryData);
    const kind = isFacilityPoi ? 'other' : classifyLabelKind(space.type, area);

    this.visuals.set(space.id, {
      group,
      floor,
      walls,
      roof,
      floorMaterial,
      roofMaterial,
      label,
      area,
      kind,
      objectKind,
      ring,
      geometryData,
      facilityMeshes: []
    });
  }

  private createFacilitySpace(
    space: MapSpace,
    mapDocument: MapDocumentV2,
    geometryData: PolygonGeometry,
    ring: Point2D[],
    objectKind: ArchitecturalObjectKind,
    poiId: string | undefined,
    connectorId: string | undefined
  ): void {
    const layers = this.ensureLayerGroups(space.floorId);
    const isVertical = objectKind === 'stairs' || objectKind === 'escalator';
    const group = new Group();
    group.userData = {
      spaceId: space.id,
      isSpaceGroup: true,
      objectKind,
      semanticRole: objectKind,
      poiId: poiId ?? null,
      connectorId: connectorId ?? null
    };

    // Merdiven/escalator: kat plakasını örten dolu unit floor yok — opening ile bütünleşir
    let floor: SpaceMesh;
    let floorMaterial: MeshStandardMaterial;
    if (isVertical) {
      floorMaterial = this.materials!.serviceRoomFloor.clone();
      floorMaterial.transparent = true;
      floorMaterial.opacity = 0;
      floorMaterial.depthWrite = false;
      const stub = new Mesh(new BoxGeometry(0.01, 0.01, 0.01), floorMaterial) as SpaceMesh;
      stub.visible = false;
      stub.userData = {
        spaceId: space.id,
        role: 'floor',
        semanticRole: 'facility' as SemanticRenderRole,
        poiId: poiId ?? null,
        connectorId: connectorId ?? null
      };
      floor = stub;
      group.add(floor);
    } else {
      const depth = this.theme.unitFloorThickness * 0.6;
      const geometry = new ExtrudeGeometry(this.shape(geometryData), { depth, bevelEnabled: false });
      geometry.rotateX(-Math.PI / 2);
      floorMaterial = this.materials!.serviceRoomFloor.clone();
      floor = new Mesh(geometry, floorMaterial) as SpaceMesh;
      floor.position.y = this.theme.unitFloorY;
      floor.userData = {
        spaceId: space.id,
        role: 'floor',
        semanticRole: 'facility' as SemanticRenderRole,
        poiId: poiId ?? null,
        connectorId: connectorId ?? null
      };
      floor.receiveShadow = true;
      floor.castShadow = false;
      group.add(floor);
      this.selectableMeshes.push(floor);
    }

    const connector = this.resolvedConnectors.find((c) => c.id === connectorId)
      ?? this.resolvedConnectors.find((c) => c.poiId === poiId);
    const floorMeta = mapDocument.floors.find((f) => f.id === space.floorId);
    const upConn = this.resolvedConnectors.find((c) => c.id === 'conn-esc-up' || (c.type === 'escalator' && c.direction === 'up'));
    const downConn = this.resolvedConnectors.find((c) => c.id === 'conn-esc-down' || (c.type === 'escalator' && c.direction === 'down'));

    const built = buildFacilityModel(
      {
        kind: objectKind,
        spaceId: space.id,
        floorId: space.floorId,
        ring,
        entrances: space.entrances,
        poiId: poiId ?? null,
        connectorId: connectorId ?? connector?.id ?? null,
        accessible: space.type === 'accessible-elevator' || space.type === 'accessible-restroom',
        direction: connector?.direction ?? (objectKind === 'stairs' ? 'both' : 'up'),
        floorY: this.theme.unitFloorY,
        plateTopY: this.theme.floorPlateY + this.theme.floorPlateThickness,
        castShadow: this.renderer.shadowMap.enabled,
        colors: this.theme.facilities,
        detailLevel: 1,
        unitsPerMeter: floorMeta?.unitsPerMeter ?? 1,
        stairLayout: objectKind === 'stairs' ? 'u-shaped' : undefined,
        displayMode: this.viewOptions.verticalConnectors?.displayMode ?? 'cutaway',
        connector: connector ?? null,
        upConnectorId: objectKind === 'escalator' ? (upConn?.id ?? connectorId ?? null) : null,
        downConnectorId: objectKind === 'escalator' ? (downConn?.id ?? null) : null,
        upPoiId: objectKind === 'escalator' ? (upConn?.poiId ?? poiId ?? null) : null,
        downPoiId: objectKind === 'escalator' ? (downConn?.poiId ?? poiId ?? null) : null,
        pairedConnectorId: downConn?.id ?? null
      },
      this.materials!.facility
    );
    group.add(built.group);
    for (const mesh of built.selectable) this.selectableMeshes.push(mesh as SpaceMesh);

    const element = document.createElement('div');
    element.className = 'wayfinder-label';
    element.textContent = space.label;
    element.style.display = 'none';
    const label = new CSS2DObject(element);
    label.visible = false;
    const markerPt = built.approachPoint ?? space.entrances?.[0]?.point ?? this.polygonCenter(space);
    label.position.copy(
      mapPointToWorld(markerPt, facilityMarkerElevation(objectKind, this.theme.labelBaseElevation))
    );
    group.add(label);
    layers.units.add(group);

    this.visuals.set(space.id, {
      group,
      floor,
      walls: [],
      roof: null,
      floorMaterial,
      roofMaterial: null,
      label,
      area: spaceArea(geometryData),
      kind: 'other',
      objectKind,
      ring,
      geometryData,
      facilityMeshes: built.selectable
    });
  }

  private facilityDetailLevel(): number {
    const distance = this.camera.position.distanceTo(this.controls.target);
    if (distance > 55) return 0.2;
    if (distance > 32) return 0.45;
    return 0.85;
  }

  /** Mesafe ile tesis detay görünürlüğü — throttle’lı, yeniden geometri yok. */
  private updateFacilityLod(force = false): void {
    const now = performance.now();
    if (!force && now - this.facilityUpdateAt < 100) return;
    this.facilityUpdateAt = now;
    const level = this.facilityDetailLevel();
    for (const visual of this.visuals.values()) {
      if (!usesFacilityModel(visual.objectKind)) continue;
      for (const mesh of visual.facilityMeshes) {
        const lodMin = typeof mesh.userData.lodMin === 'number' ? mesh.userData.lodMin : 0;
        mesh.visible = level >= lodMin;
      }
    }
  }

  private buildStorefrontWalls(ring: readonly Point2D[], space: MapSpace): SpaceMesh[] {
    const document = this.state.document;
    const floor = document?.floors.find((item) => item.id === space.floorId);
    const resolvedHeight = resolveUnitWallHeight(space, floor, this.viewOptions.units.wallHeight);
    const resolvedThickness = resolveUnitWallThickness(space, floor, this.viewOptions.units.wallThickness);
    const wallHeight = this.previewWallMode === 'low' ? Math.min(resolvedHeight, 0.42) : resolvedHeight;
    const wallThickness = resolvedThickness;
    const inset = wallThickness * 0.45;
    const wallMaterials = [
      this.materials!.wallSide,
      this.materials!.wallSide,
      this.materials!.wallTop,
      this.materials!.wallSide,
      this.materials!.wallSide,
      this.materials!.wallSide
    ];
    const { segments } = buildStorefrontWallSegments(ring, space.entrances);
    const walls: SpaceMesh[] = [];
    for (const segment of segments) {
      if (segment.isOpening) continue;
      const length = Math.hypot(segment.b[0] - segment.a[0], segment.b[1] - segment.a[1]);
      if (length < 0.05) continue;
      const mid = insetEdgeMidpoint(segment.a, segment.b, ring, inset);
      const wallGeom = new BoxGeometry(length, wallHeight, wallThickness);
      const wall = new Mesh(wallGeom, wallMaterials) as SpaceMesh;
      const dx = segment.b[0] - segment.a[0];
      const dy = segment.b[1] - segment.a[1];
      wall.position.set(mid[0], this.theme.unitFloorY + this.theme.unitFloorThickness + wallHeight / 2, -mid[1]);
      wall.rotation.y = Math.atan2(dy, dx);
      wall.userData = { spaceId: space.id, role: 'wall', semanticRole: 'unit-wall' as SemanticRenderRole };
      wall.castShadow = this.renderer.shadowMap.enabled;
      wall.receiveShadow = true;
      walls.push(wall);
    }
    return walls;
  }

  private buildServiceWalls(ring: readonly Point2D[], spaceId: string, poiId: string | null): SpaceMesh[] {
    const document = this.state.document;
    const space = document?.spaces.find((item) => item.id === spaceId);
    if (!space) return [];
    // Servis odası: storefront mantığıyla kapı açıklığı
    return this.buildStorefrontWalls(ring, space).map((wall) => {
      wall.material = this.materials!.serviceRoomWall;
      wall.userData = {
        ...wall.userData,
        semanticRole: 'service-wall' as SemanticRenderRole,
        poiId
      };
      return wall;
    });
  }

  private rebuildSpaceWalls(visual: SpaceVisual): void {
    if (usesFacilityModel(visual.objectKind)) return;
    for (const wall of visual.walls) {
      wall.geometry.dispose();
      wall.removeFromParent();
      const index = this.selectableMeshes.indexOf(wall);
      if (index >= 0) this.selectableMeshes.splice(index, 1);
    }
    const spaceId = visual.group.userData.spaceId as string;
    const space = this.state.document?.spaces.find((item) => item.id === spaceId);
    if (!space) return;
    visual.walls =
      usesRetailUnitRender(visual.objectKind)
        ? this.buildStorefrontWalls(visual.ring, space)
        : this.buildServiceWalls(visual.ring, spaceId, (visual.floor.userData.poiId as string | null) ?? null);
    for (const wall of visual.walls) {
      this.selectableMeshes.push(wall);
      visual.group.add(wall);
    }
    if (visual.roof) {
      const floor = this.state.document?.floors.find((item) => item.id === space?.floorId);
      const height = this.previewWallMode === 'low'
        ? Math.min(resolveUnitWallHeight(space, floor, this.viewOptions.units.wallHeight), 0.42)
        : resolveUnitWallHeight(space, floor, this.viewOptions.units.wallHeight);
      visual.roof.position.y = this.theme.unitFloorY + this.theme.unitFloorThickness + height + 0.02;
    }
  }

  private createFloorSlabs(document: MapDocumentV2): void {
    const architectural = this.options.renderStyle === 'architectural';
    for (const floor of document.floors) {
      const layers = this.ensureLayerGroups(floor.id);
      const floorGeometry = document.floorGeometries.find((g) => g.floorId === floor.id);
      if (architectural && floorGeometry) {
        const footprint = {
          outer: ensurePolygonWinding(normalizeClosedPolygon(floorGeometry.footprint.outer), 'ccw'),
          holes: [
            ...floorGeometry.footprint.holes.map((hole) =>
              ensurePolygonWinding(normalizeClosedPolygon(hole), 'cw')
            ),
            ...floorGeometry.voids.map((v) => ensurePolygonWinding(normalizeClosedPolygon(v.outer), 'cw'))
          ]
        };
        const geometry = new ExtrudeGeometry(this.shape(footprint), { depth: this.theme.floorPlateThickness, bevelEnabled: false });
        geometry.rotateX(-Math.PI / 2);
        const plateSide = new MeshStandardMaterial({
          color: new Color(this.viewOptions.floorPlate.color).offsetHSL(0, 0, -0.07),
          roughness: this.theme.plateRoughness
        });
        const slab = new Mesh(geometry, [plateSide, this.materials!.floorPlate]);
        slab.position.y = this.theme.floorPlateY;
        slab.userData = {
          floorId: floor.id,
          isFloor: true,
          semanticRole: 'floor-plate' as SemanticRenderRole,
          disposeExtraMaterials: [plateSide]
        };
        slab.receiveShadow = true;
        slab.castShadow = this.renderer.shadowMap.enabled;
        layers.floorPlate.add(slab);

        // Void backdrop — tek katlı demoda sentetik alt ton; void konturuyla birebir.
        // Raycast/walkable değil; floor-plate ile z-fight yapmaz.
        for (let voidIndex = 0; voidIndex < floorGeometry.voids.length; voidIndex += 1) {
          const voidGeom = floorGeometry.voids[voidIndex]!;
          const ring = ensurePolygonWinding(normalizeClosedPolygon(voidGeom.outer), 'ccw');
          if (ring.length < 3) continue;
          const backdropShape = new Shape();
          const [vf, ...vrest] = ring;
          backdropShape.moveTo(vf![0], vf![1]);
          vrest.forEach(([x, y]) => backdropShape.lineTo(x, y));
          backdropShape.closePath();
          const backdropGeom = new ExtrudeGeometry(backdropShape, { depth: 0.03, bevelEnabled: false });
          backdropGeom.rotateX(-Math.PI / 2);
          const backdrop = new Mesh(backdropGeom, this.materials!.voidBackdrop);
          const plateTop = this.theme.floorPlateY + this.theme.floorPlateThickness;
          backdrop.position.y = plateTop - this.theme.voidBackdropDepth;
          backdrop.userData = {
            floorId: floor.id,
            voidIndex,
            isVoidBackdrop: true,
            semanticRole: 'void-backdrop' as SemanticRenderRole,
            raycast: false
          };
          // Seçim/raycast listesine eklenmez
          backdrop.raycast = () => {};
          layers.floorPlate.add(backdrop);
        }

        const borderRing = floorGeometry.footprint.outer;
        const { borderHeight, borderThickness } = this.viewOptions.floorPlate;
        for (let index = 0; index < borderRing.length; index += 1) {
          const a = borderRing[index]!;
          const b = borderRing[(index + 1) % borderRing.length]!;
          const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
          if (length < 0.05) continue;
          const midX = (a[0] + b[0]) / 2;
          const midY = (a[1] + b[1]) / 2;
          const borderGeom = new BoxGeometry(length, borderHeight, borderThickness);
          const border = new Mesh(borderGeom, this.materials!.floorBorder);
          border.position.set(midX, this.theme.floorPlateY + this.theme.floorPlateThickness + borderHeight / 2, -midY);
          border.rotation.y = Math.atan2(b[1] - a[1], b[0] - a[0]);
          border.userData = {
            floorId: floor.id,
            isFloorBorder: true,
            isFloor: true,
            semanticRole: 'floor-perimeter' as SemanticRenderRole
          };
          border.castShadow = this.renderer.shadowMap.enabled;
          border.receiveShadow = true;
          this.floorBorderMeshes.push(border);
          layers.floorPerimeter.add(border);
        }

        for (const surface of document.surfaces.filter((s) => s.floorId === floor.id)) {
          const sg = new ExtrudeGeometry(this.shape(surface.geometry), { depth: this.theme.surfaceThickness, bevelEnabled: false });
          sg.rotateX(-Math.PI / 2);
          const material = surface.type === 'walkable' || surface.type === 'common-area'
            ? this.materials!.walkable
            : this.materials!.service;
          const sm = new Mesh(sg, material);
          sm.position.y = this.theme.surfaceY;
          sm.userData = { floorId: floor.id, isFloor: true, semanticRole: 'floor-plate' as SemanticRenderRole };
          sm.receiveShadow = true;
          layers.floorPlate.add(sm);
        }
        continue;
      }

      const floorMeshes = document.spaces
        .filter((space) => space.floorId === floor.id)
        .map((space) => this.visuals.get(space.id)?.floor)
        .filter((mesh): mesh is SpaceMesh => Boolean(mesh));
      if (!floorMeshes.length) continue;
      const bounds = new Box3();
      floorMeshes.forEach((mesh) => bounds.expandByObject(mesh));
      const size = bounds.getSize(new Vector3());
      const center = bounds.getCenter(new Vector3());
      const legacyGeometry = new PlaneGeometry(size.x + 2, size.z + 2);
      legacyGeometry.rotateX(-Math.PI / 2);
      const slab = new Mesh(legacyGeometry, this.materials?.floorPlate ?? new MeshStandardMaterial({ color: this.options.floorColor, roughness: 1 }));
      slab.position.set(center.x, -0.12, center.z);
      slab.userData = { floorId: floor.id, isFloor: true, semanticRole: 'floor-plate' as SemanticRenderRole };
      layers.floorPlate.add(slab);
    }
  }

  private createDocumentWalls(document: MapDocumentV2): void {
    for (const wall of document.walls) {
      if (wall.type === 'unit-boundary') continue;
      this.createPolylineWall(wall);
    }
  }

  private createPolylineWall(wall: MapWall): void {
    if (wall.points.length < 2) return;
    const layers = this.ensureLayerGroups(wall.floorId);
    const defaults = wallDefaultsForType(wall.type, this.theme);
    const height = wall.height > 0 ? wall.height : defaults.height;
    const thickness = wall.thickness > 0 ? wall.thickness : this.theme.unitWallThickness;
    const isRailing = wall.type === 'railing';
    const material = isRailing
      ? this.materials!.railing
      : wall.type === 'partition'
        ? this.materials!.partition
        : this.materials!.structural;
    const semanticRole: SemanticRenderRole = isRailing
      ? 'void-railing'
      : wall.type === 'partition'
        ? 'partition-wall'
        : 'structural-wall';
    const parent = isRailing
      ? layers.voidRailings
      : wall.type === 'partition'
        ? layers.partitionWalls
        : layers.structuralWalls;

    const parapetH = this.theme.railingParapetHeight;
    const handrailH = this.theme.railingHandrailHeight;
    const glassH = Math.max(0.08, height - parapetH - handrailH);

    for (let index = 0; index < wall.points.length - 1; index += 1) {
      const a = wall.points[index]!;
      const b = wall.points[index + 1]!;
      const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (length < 0.02) continue;
      const midX = (a[0] + b[0]) / 2;
      const midY = (a[1] + b[1]) / 2;
      const dx = b[0] - a[0];
      const dy = b[1] - a[1];
      const yaw = Math.atan2(dy, dx);
      const baseY = this.theme.unitFloorY + this.theme.unitFloorThickness;

      const addSeg = (
        meshHeight: number,
        meshThickness: number,
        yCenter: number,
        mat: MeshStandardMaterial
      ): void => {
        const mesh = new Mesh(new BoxGeometry(length, meshHeight, meshThickness), mat);
        mesh.position.set(midX, yCenter, -midY);
        mesh.rotation.y = yaw;
        mesh.userData = {
          floorId: wall.floorId,
          isStructuralWall: true,
          wallId: wall.id,
          semanticRole
        };
        mesh.castShadow = this.renderer.shadowMap.enabled;
        mesh.receiveShadow = true;
        this.structuralMeshes.push(mesh);
        parent.add(mesh);
      };

      if (isRailing) {
        // İnce segmentlerde köşe boşluğunu kapatmak için hafif overlap (miter yerine bevel/overlap)
        const overlap = thickness * 0.55;
        const segLen = length + overlap;
        const addRail = (
          meshHeight: number,
          meshThickness: number,
          yCenter: number,
          mat: MeshStandardMaterial
        ): void => {
          const mesh = new Mesh(new BoxGeometry(segLen, meshHeight, meshThickness), mat);
          mesh.position.set(midX, yCenter, -midY);
          mesh.rotation.y = yaw;
          mesh.userData = {
            floorId: wall.floorId,
            isStructuralWall: true,
            wallId: wall.id,
            semanticRole
          };
          mesh.castShadow = this.renderer.shadowMap.enabled;
          mesh.receiveShadow = true;
          this.structuralMeshes.push(mesh);
          parent.add(mesh);
        };
        addRail(parapetH, thickness * 1.15, baseY + parapetH / 2, material);
        addRail(glassH, Math.max(0.02, thickness * 0.45), baseY + parapetH + glassH / 2, this.materials!.railingGlass);
        addRail(handrailH, thickness * 1.05, baseY + parapetH + glassH + handrailH / 2, this.materials!.railingHandrail);
      } else {
        addSeg(height, thickness, baseY + height / 2, material);
      }
    }
  }

  private applyViewAppearance(): void {
    if (!this.materials) return;

    this.materials.wallSide.color.set(this.viewOptions.units.wallColor);
    this.materials.wallSide.opacity = this.viewOptions.units.wallOpacity;
    this.materials.wallSide.transparent = this.viewOptions.units.wallOpacity < 1;
    this.materials.floorPlate.color.set(this.viewOptions.floorPlate.color);
    this.materials.floorBorder.color.set(this.viewOptions.floorPlate.borderColor);
    this.materials.service.color.set(this.viewOptions.floorPlate.color);

    const wallDimsChanged =
      this.viewOptions.units.wallHeight !== this.lastAppliedWallHeight
      || this.viewOptions.units.wallThickness !== this.lastAppliedWallThickness;
    if (wallDimsChanged && this.options.renderStyle === 'architectural') {
      for (const visual of this.visuals.values()) this.rebuildSpaceWalls(visual);
      this.lastAppliedWallHeight = this.viewOptions.units.wallHeight;
      this.lastAppliedWallThickness = this.viewOptions.units.wallThickness;
    }

    this.applyViewVisibility();

    const shadowsEnabled = (this.viewOptions.shadows.enabled ?? this.options.enableShadows) && !this.isMobile;
    if (this.renderer.shadowMap) this.renderer.shadowMap.enabled = shadowsEnabled;
    if (this.sun) {
      this.sun.castShadow = shadowsEnabled;
      const mapSize = shadowMapSizeForQuality(this.viewOptions.shadows.quality);
      this.sun.shadow.mapSize.set(mapSize, mapSize);
    }

    this.updateMaterials();
    this.updateLabelLod(true);
  }

  private applyViewVisibility(): void {
    // Overview / overview animasyonu — legacy active-floor visibility EZMEZ
    if (this.floorDisplayMode === 'building-overview' || this.floorOverview.isPlaying) {
      return;
    }
    const borderVisible = this.viewOptions.floorPlate.borderVisible;
    const plateVisible = this.viewOptions.floorPlate.visible;
    const activeFloorId = this.state.floorId;

    for (const visual of this.visuals.values()) {
      const space = this.state.document?.spaces.find((s) => s.id === visual.group.userData.spaceId);
      const floorScene = space ? this.floorScenes.get(space.floorId) : undefined;
      const isGhostFloor = Boolean(floorScene?.root.userData.ghost);
      const floorRootVisible = Boolean(floorScene?.root.visible);
      const isActive = space?.floorId === activeFloorId;
      const floorInteractive = Boolean(
        floorRootVisible && floorScene?.root.userData.interactive !== false && isActive
      );
      const groupVisible = Boolean(floorRootVisible && visual.group.visible);
      const matches = space ? this.state.matchesFilter(space) : true;
      const selected = space ? this.state.selectedSpaceId === space.id : false;
      const routeTarget = this.activeRoute?.destination.spaceId === space?.id;
      // Ghost katlarda unit mesh’leri ghost materyal ile kalsın (boş çerçeve olmasın)
      const unitVisible = isGhostFloor
        ? groupVisible
        : groupVisible && floorInteractive && (matches || selected || routeTarget);
      visual.floor.visible = unitVisible && this.viewOptions.units.floorsVisible;
      for (const wall of visual.walls) wall.visible = unitVisible && this.viewOptions.units.wallsVisible;
      if (visual.roof && visual.roofMaterial) {
        this.applyRoofAppearance(visual, unitVisible && !isGhostFloor ? unitVisible : unitVisible && isGhostFloor);
      }
    }

    for (const [floorId, scene] of this.floorScenes) {
      const floorVisible = scene.root.visible;
      for (const child of scene.layers.floorPlate.children) {
        child.visible = floorVisible && plateVisible;
      }
      for (const child of scene.layers.floorPerimeter.children) {
        child.visible = floorVisible && borderVisible;
      }
      for (const child of scene.layers.structuralWalls.children) {
        child.visible = floorVisible;
      }
      for (const child of scene.layers.voidRailings.children) {
        child.visible = floorVisible;
      }
      for (const child of scene.layers.partitionWalls.children) {
        child.visible = floorVisible;
      }
      void floorId;
    }
    this.updateKioskVisibility();
    this.updateRoutingLayerVisibility();
  }

  private applyRoofAppearance(visual: SpaceVisual, unitVisible: boolean): void {
    if (!visual.roof || !visual.roofMaterial) return;
    const spaceId = visual.group.userData.spaceId as string;
    const space = this.state.document?.spaces.find((item) => item.id === spaceId);
    const floor = this.state.document?.floors.find((item) => item.id === space?.floorId);
    const mode = resolveSpaceRoofMode(space, floor, this.viewOptions.roofs.mode);
    const { opacity } = this.viewOptions.roofs;
    const selected = this.state.selectedSpaceId === spaceId;
    if (space) {
      visual.roofMaterial.color.set(this.resolveRoofDisplayColor(space, selected));
    }
    if (mode === 'hidden' || !unitVisible) {
      visual.roof.visible = false;
      return;
    }
    visual.roof.visible = true;
    if (mode === 'transparent') {
      visual.roofMaterial.opacity = opacity;
      visual.roofMaterial.transparent = true;
      visual.roofMaterial.depthWrite = false;
      visual.roof.renderOrder = 2;
      return;
    }
    visual.roofMaterial.opacity = 1;
    visual.roofMaterial.transparent = false;
    visual.roofMaterial.depthWrite = true;
    visual.roof.renderOrder = 0;
  }

  /**
   * Kat mimari varsayılanlarını geçici viewOptions’a uygular (label/shadow silinmez).
   * rebuild=true ise unit duvarları yenilenir.
   */
  private applyFloorArchitecturalToView(floorId: string | null, rebuild: boolean): void {
    if (!floorId || !this.state.document) return;
    const floor = this.state.document.floors.find((item) => item.id === floorId);
    const arch = floor?.architectural;
    if (!arch) {
      if (rebuild) this.rebuildAllUnitArchitecture();
      return;
    }
    this.viewOptions = mergeViewOptions(this.viewOptions, {
      floorPlate: {
        borderVisible: arch.borderVisible ?? this.viewOptions.floorPlate.borderVisible,
        borderHeight: arch.borderHeight ?? this.viewOptions.floorPlate.borderHeight,
        borderThickness: arch.borderThickness ?? this.viewOptions.floorPlate.borderThickness
      },
      roofs: arch.roofMode ? { mode: arch.roofMode } : undefined
    });
    if (rebuild) {
      this.rebuildAllUnitArchitecture();
      this.applyViewVisibility();
    }
  }

  private selectSpace(space: MapSpace, options: { focus?: 'none' | 'instant' | 'soft' } = {}): void {
    this.assertActive();
    if (this.selectedPoiId) {
      this.selectedPoiId = null;
      this.updatePoiLod(true);
    }
    if (this.state.floorId !== space.floorId) this.setFloor(space.floorId);
    this.state.selectedSpaceId = space.id;
    this.focusedSpaceId = space.id;
    this.updateMaterials();
    this.updateLabelLod(true);
    const focus = options.focus ?? 'none';
    if (focus === 'instant') this.focusSpaceInstant(space);
    else if (focus === 'soft') this.focusSpaceSoft(space);
    this.emit({ type: 'selection-changed', spaceId: space.id, storeId: space.externalStoreId ?? space.storeId ?? null });
  }

  private spaceFocusBounds(visual: SpaceVisual): Box3 {
    const bounds = new Box3();
    if (visual.floor.visible) bounds.expandByObject(visual.floor);
    for (const wall of visual.walls) {
      if (wall.visible) bounds.expandByObject(wall);
    }
    if (visual.roof?.visible) bounds.expandByObject(visual.roof);
    if (bounds.isEmpty()) bounds.setFromObject(visual.group);
    return bounds;
  }

  private focusSpaceInstant(space: MapSpace): void {
    const visual = this.visuals.get(space.id);
    if (!visual) return;
    const bounds = this.spaceFocusBounds(visual);
    const direction = this.options.renderStyle === 'architectural'
      ? new Vector3(...this.theme.cameraDirection)
      : new Vector3(0.7, 1, 1);
    this.frameBounds(bounds, direction, 1.75, true);
  }

  private focusSpaceSoft(space: MapSpace): void {
    const visual = this.visuals.get(space.id);
    if (!visual) return;
    const bounds = this.spaceFocusBounds(visual);
    const direction = this.options.renderStyle === 'architectural'
      ? new Vector3(...this.theme.cameraDirection)
      : this.cameraDirection.clone().normalize();
    // Mevcut bakış yönünü mümkün olduğunca koru
    const currentDir = new Vector3().subVectors(this.camera.position, this.controls.target);
    if (currentDir.lengthSq() > 1e-6) direction.copy(currentDir).normalize();

    const from = captureCameraPose(this.camera, this.controls.target);
    this.frameBounds(bounds, direction, this.interaction.spaceFocusZoom, true);
    const to = captureCameraPose(this.camera, this.controls.target);
    applyCameraPose(this.camera, this.controls.target, from);
    syncOrbitControlsPose(this.controls, this.camera, this.controls.target);
    this.beginPoseRestore(to, this.interaction.spaceFocusDurationMs);
  }

  private captureGestureCameraPose(): GestureCameraPose {
    const pose = captureCameraPose(this.camera, this.controls.target);
    return {
      azimuth: pose.azimuth ?? 0,
      elevation: pose.polar ?? 0,
      distance: pose.distance ?? 0,
      targetX: pose.target[0],
      targetY: pose.target[1],
      targetZ: pose.target[2]
    };
  }

  private bindSpaceLabelPointer(element: HTMLElement, spaceId: string): void {
    let labelGesture: PointerGestureState | null = null;
    element.addEventListener('pointerdown', (event) => {
      if (event.button !== 0 || this.destroyed) return;
      event.stopPropagation();
      labelGesture = createPointerGesture(
        event,
        { kind: 'space', id: spaceId },
        spaceId,
        this.captureGestureCameraPose(),
        this.interaction.clickMovementThresholdPx
      );
    });
    element.addEventListener('pointermove', (event) => {
      if (!labelGesture || labelGesture.pointerId !== event.pointerId) return;
      updatePointerGestureMove(labelGesture, event);
      markGestureCameraDragIfNeeded(labelGesture, this.captureGestureCameraPose());
    });
    element.addEventListener('pointerup', (event) => {
      if (!labelGesture || labelGesture.pointerId !== event.pointerId) return;
      const gesture = labelGesture;
      labelGesture = null;
      markGestureCameraDragIfNeeded(gesture, this.captureGestureCameraPose());
      if (
        !shouldActivateDomPointerGesture(gesture, event, {
          movementThresholdPx: this.interaction.clickMovementThresholdPx
        })
      ) {
        return;
      }
      const space = this.state.findBySpaceId(spaceId);
      if (!space) return;
      this.selectSpace(space, {
        focus: this.interaction.focusOnSpaceClick ? 'soft' : 'none'
      });
    });
    element.addEventListener('pointercancel', () => {
      labelGesture = null;
    });
  }

  private applyPoiSelection(poi: MapPoi, focus: boolean): void {
    if (this.state.selectedSpaceId) {
      this.state.selectedSpaceId = null;
      this.focusedSpaceId = null;
      this.updateMaterials();
      this.updateLabelLod(true);
      this.emit({ type: 'selection-changed', spaceId: null, storeId: null });
    }
    if (this.state.floorId !== poi.floorId) this.setFloor(poi.floorId);
    this.selectedPoiId = poi.id;
    this.updatePoiLod(true);
    if (focus) {
      const visual = this.poiVisuals.get(poi.id);
      if (visual) {
        const center = visual.object.position.clone();
        const bounds = new Box3().setFromCenterAndSize(center, new Vector3(4, 2, 4));
        const direction = this.options.renderStyle === 'architectural'
          ? new Vector3(...this.theme.cameraDirection)
          : new Vector3(0.7, 1, 1);
        this.frameBounds(bounds, direction, 1.6);
      }
    }
    this.emit({ type: 'poi-selected', poiId: poi.id, poiType: poi.type, floorId: poi.floorId });
  }

  private createPoiMarker(poi: MapPoi): void {
    const dom = createPoiMarkerDom(poi, this.iconRegistry, {
      onSelect: (poiId) => {
        if (this.destroyed) return;
        this.selectPoi(poiId);
      },
      isControlsDragging: () => this.controlsGestureActive
    });
    const object = new CSS2DObject(dom.root);
    const elevation = this.options.renderStyle === 'architectural'
      ? this.theme.labelBaseElevation + 0.15
      : 1.55;
    object.position.copy(mapPointToWorld(resolvePoiIconAnchor(this.state.document!, poi), elevation));
    object.visible = false;
    this.ensureLayerGroups(poi.floorId).pois.add(object);
    this.poiVisuals.set(poi.id, { poi, object, dom });
  }

  private refreshPoiIcons(): void {
    for (const visual of this.poiVisuals.values()) {
      refreshPoiMarkerIcon(visual.dom, visual.poi, this.iconRegistry);
    }
  }

  private updatePoiLod(force = false): void {
    if (
      this.labelsSuspended ||
      this.labelRevealPhase === 'awaiting-stable-frame' ||
      this.floorDisplayMode === 'building-overview' ||
      this.floorOverview.isPlaying
    ) {
      for (const visual of this.poiVisuals.values()) {
        visual.object.visible = false;
        visual.dom.caption.hidden = true;
      }
      return;
    }
    const now = performance.now();
    if (!force && now - this.poiUpdateAt < 80) return;
    this.poiUpdateAt = now;
    const document = this.state.document;
    if (!document) return;
    const poisOpts = this.viewOptions.pois;
    const distance = this.camera.position.distanceTo(this.controls.target);
    const candidates = [];
    const journeyConnectorId = this.selectedJourneyConnectorId;
    const showSelectedBandOnly =
      Boolean(journeyConnectorId) && this.resolveVerticalTransferOptions().showConnectorMarker;
    for (const visual of this.poiVisuals.values()) {
      const { poi } = visual;
      const onFloor = poi.floorId === this.state.floorId;
      const typeOk = poiTypeVisible(poi.type, {
        visible: poisOpts.visible,
        showConnectors: poisOpts.showConnectors,
        showFacilities: poisOpts.showFacilities,
        typeVisibility: poisOpts.typeVisibility
      });
      if (!onFloor || !typeOk) {
        visual.object.visible = false;
        visual.dom.root.classList.remove('is-selected');
        continue;
      }
      // Journey: bank-level genel pin ile selected band pin üst üste gelmesin
      if (
        showSelectedBandOnly &&
        poi.type === 'escalator' &&
        poi.connectorId &&
        poi.connectorId !== journeyConnectorId
      ) {
        const selectedPoi = this.resolvedPois.find((item) => item.connectorId === journeyConnectorId);
        if (selectedPoi?.spaceId && poi.spaceId === selectedPoi.spaceId) {
          visual.object.visible = false;
          visual.dom.caption.hidden = true;
          continue;
        }
      }
      const anchor = resolvePoiIconAnchor(document, poi);
      const journeySelected = journeyConnectorId != null && poi.connectorId === journeyConnectorId;
      candidates.push({
        id: poi.id,
        x: anchor[0],
        y: anchor[1],
        category: poiCategory(poi.type),
        selected: this.selectedPoiId === poi.id || journeySelected,
        bankId:
          poi.type === 'escalator' && poi.spaceId && !journeySelected
            ? `esc-bank:${poi.spaceId}`
            : undefined,
        preferSeparate: poi.type === 'escalator' || poi.type === 'stairs'
      });
    }
    const layout = layoutPoiMarkers(candidates, {
      labelMode: poisOpts.labelMode,
      clusterDistance: poisOpts.clusterDistance,
      cameraDistance: distance
    });
    const scale = Math.max(0.65, Math.min(poisOpts.iconScale, 1.6));
    for (const visual of this.poiVisuals.values()) {
      const result = layout.get(visual.poi.id);
      if (!result) continue;
      const journeySelected =
        journeyConnectorId != null && visual.poi.connectorId === journeyConnectorId;
      const selected = this.selectedPoiId === visual.poi.id || journeySelected;
      visual.object.position.copy(
        mapPointToWorld(
          resolvePoiIconAnchor(document, visual.poi),
          this.options.renderStyle === 'architectural'
            ? this.theme.labelBaseElevation + 0.15
            : 1.55
        )
      );
      visual.object.visible = result.iconVisible || selected;
      visual.dom.root.classList.toggle('is-selected', selected);
      visual.dom.root.style.setProperty('--poi-scale', String(selected ? scale * 1.12 : scale));
      visual.dom.caption.hidden = !(result.captionVisible || selected);
      if (result.clusterCount > 1 && result.isClusterRepresentative) {
        visual.dom.stack.hidden = false;
        visual.dom.stack.textContent = String(result.clusterCount);
      } else {
        visual.dom.stack.hidden = true;
        visual.dom.stack.textContent = '';
      }
    }
  }

  private updateVisibility(): void {
    const document = this.state.document;
    if (!document) return;
    for (const space of document.spaces) {
      const visual = this.visuals.get(space.id);
      // Kat kökü görünürlüğü stack/transition tarafından yönetilir
      if (visual) visual.group.visible = true;
    }
    if (this.floorDisplayMode === 'building-overview' || this.floorOverview.isPlaying) {
      this.applyResolvedOverviewStates();
      return;
    }
    if (!this.floorTransition.isPlaying) this.applyFloorStackVisibility();
    this.applyViewVisibility();
    this.updateMaterials();
    this.updateLabelLod(true);
    this.updatePoiLod(true);
    this.updateFacilityLod(true);
    this.updateKioskVisibility();
    this.updateRoutingLayerVisibility();
  }

  private updateMaterials(): void {
    const document = this.state.document;
    if (!document || !this.materials) return;
    for (const space of document.spaces) {
      const visual = this.visuals.get(space.id);
      if (!visual) continue;
      const selected = this.state.selectedSpaceId === space.id;
      const matches = this.state.matchesFilter(space);
      const displayColor = resolveUnitBaseColor(space, document.categories, {
        selected,
        selectedColor: this.options.selectedColor
      });
      visual.floorMaterial.color.set(displayColor);
      visual.floorMaterial.opacity = matches || selected ? 1 : 0.18;
      visual.floorMaterial.transparent = !matches && !selected;
      visual.floorMaterial.depthWrite = matches || selected;
      visual.floorMaterial.emissive.set(selected ? this.options.selectedColor : 0x000000);
      visual.floorMaterial.emissiveIntensity = selected ? 0.18 : 0;
      if (visual.roofMaterial) {
        visual.roofMaterial.color.set(this.resolveRoofDisplayColor(space, selected));
        const floor = document.floors.find((item) => item.id === space.floorId);
        const mode = resolveSpaceRoofMode(space, floor, this.viewOptions.roofs.mode);
        if (mode === 'transparent') {
          visual.roofMaterial.opacity = (matches || selected ? 1 : 0.18) * this.viewOptions.roofs.opacity;
          visual.roofMaterial.transparent = true;
        } else if (mode === 'solid') {
          visual.roofMaterial.opacity = matches || selected ? 1 : 0.18;
          visual.roofMaterial.transparent = !matches && !selected;
          visual.roofMaterial.depthWrite = matches || selected;
        }
        visual.roofMaterial.emissive.set(selected ? this.options.selectedColor : 0x000000);
        visual.roofMaterial.emissiveIntensity = selected ? 0.14 : 0;
      }
      const wallMaterials = selected
        ? [this.materials.wallSideSelected, this.materials.wallSideSelected, this.materials.wallTopSelected, this.materials.wallSideSelected, this.materials.wallSideSelected, this.materials.wallSideSelected]
        : [this.materials.wallSide, this.materials.wallSide, this.materials.wallTop, this.materials.wallSide, this.materials.wallSide, this.materials.wallSide];
      for (const wall of visual.walls) wall.material = wallMaterials;
      visual.label.element.classList.toggle('is-muted', !matches && !selected);
      visual.label.element.classList.toggle('is-selected', selected);
    }
  }

  private updateLabelLod(force = false): void {
    if (this.labelsSuspended) return;
    if (this.floorDisplayMode === 'building-overview' || this.floorOverview.isPlaying) return;
    if (this.labelRevealPhase === 'awaiting-stable-frame') return;
    if (this.labelRevealPhase === 'revealing' && this.labelRevealFrozenIds) {
      // Reveal sırasında set dondurulmuş — yeniden LOD yok
      for (const [id, visual] of this.visuals) {
        visual.label.visible = this.labelRevealFrozenIds.has(id);
      }
      return;
    }
    const now = performance.now();
    if (!force && now - this.labelUpdateAt < 80) return;
    this.labelUpdateAt = now;
    const document = this.state.document;
    if (!document) return;
    const distance = this.camera.position.distanceTo(this.controls.target);
    const { labels } = this.viewOptions;
    const candidates = [];
    for (const space of document.spaces) {
      if (space.floorId !== this.state.floorId) continue;
      if (isPoiSpaceType(space.type)) continue;
      const visual = this.visuals.get(space.id);
      if (!visual || !visual.group.visible) continue;
      this.projected.copy(visual.label.position).project(this.camera);
      const selected = this.state.selectedSpaceId === space.id;
      const focused = this.focusedSpaceId === space.id;
      const priority: LabelPriorityKind = selected ? 'selected' : focused ? 'focused' : visual.kind;
      candidates.push({
        id: space.id,
        x: this.projected.x,
        y: this.projected.y,
        ndcZ: this.projected.z,
        priority,
        area: visual.area,
        isPoi: false
      });
    }
    const visibleIds = declutterLabels(candidates, {
      mode: labels.mode,
      maxVisible: labels.maxVisible,
      minZoom: labels.minZoom,
      collisionDetection: labels.collisionDetection,
      showPois: labels.showPois,
      showUnits: labels.showUnits,
      cameraDistance: distance,
      farMinVisible: 5,
      farDistance: 55,
      capsuleWidth: 0.14,
      capsuleHeight: 0.07
    });
    for (const [id, visual] of this.visuals) {
      const space = document.spaces.find((item) => item.id === id);
      const onFloor = space?.floorId === this.state.floorId;
      if (space && isPoiSpaceType(space.type)) {
        visual.label.visible = false;
        continue;
      }
      visual.label.visible = Boolean(onFloor && visual.group.visible && visibleIds.has(id));
    }
  }

  private readonly onPointerDown = (event: PointerEvent): void => {
    if (event.button !== 0 || !this.state.document) return;
    this.activePointerCount += 1;
    if (this.activePointerCount > 1) {
      if (this.activePointerGesture) this.activePointerGesture.cancelled = true;
      this.activePointerGesture = null;
      return;
    }
    const downHit = this.hitTestAtClient(event.clientX, event.clientY);
    this.activePointerGesture = createPointerGesture(
      event,
      downHit,
      null,
      this.captureGestureCameraPose(),
      this.interaction.clickMovementThresholdPx
    );
    this.suppressNextClickSelection = false;
  };

  private readonly onPointerMove = (event: PointerEvent): void => {
    const gesture = this.activePointerGesture;
    if (gesture && gesture.pointerId === event.pointerId) {
      updatePointerGestureMove(gesture, event);
      markGestureCameraDragIfNeeded(gesture, this.captureGestureCameraPose());
      const threshold = gesture.movementThresholdPx ?? this.interaction.clickMovementThresholdPx;
      if (gesture.maxDistance > threshold) gesture.controlsMoved = true;
    }

    // Overview hover (mouse) — drag sırasında değil
    if (
      this.floorDisplayMode === 'building-overview' &&
      !this.floorOverview.isPlaying &&
      this.floorOverviewOptions.interactive &&
      !this.controlsGestureActive &&
      !(gesture?.controlsMoved)
    ) {
      const floorId = this.hitOverviewFloorId(event.clientX, event.clientY);
      const now = performance.now();
      if (floorId !== this.overviewHoverCandidate) {
        this.overviewHoverCandidate = floorId;
        this.overviewHoverCandidateSince = now;
      } else if (now - this.overviewHoverCandidateSince >= 40) {
        this.setOverviewHoveredFloor(floorId);
      }
    }
  };

  private readonly onPointerUp = (event: PointerEvent): void => {
    if (this.activePointerCount > 0) this.activePointerCount -= 1;
    const gesture = this.activePointerGesture;
    if (!gesture || gesture.pointerId !== event.pointerId) return;
    this.activePointerGesture = null;

    if (event.button !== 0 || !this.state.document) return;

    markGestureCameraDragIfNeeded(gesture, this.captureGestureCameraPose());
    const upHit = this.hitTestAtClient(event.clientX, event.clientY);
    const multiTouch = this.activePointerCount > 0;
    const activate = shouldActivatePointerGesture(gesture, event, upHit, {
      multiTouch,
      movementThresholdPx: this.interaction.clickMovementThresholdPx
    });
    if (!activate) {
      this.suppressNextClickSelection = true;
      return;
    }

    this.suppressNextClickSelection = true;
    if (
      this.floorDisplayMode === 'building-overview' &&
      !this.floorOverview.isPlaying &&
      this.floorOverviewOptions.interactive
    ) {
      const floorId = this.hitOverviewFloorId(event.clientX, event.clientY);
      if (floorId) {
        this.selectFloorFromOverview(floorId);
        return;
      }
    }
    if (upHit.kind === 'kiosk' && upHit.id) {
      this.selectKiosk(upHit.id);
      return;
    }
    if (upHit.kind === 'poi' && upHit.id) {
      this.selectPoi(upHit.id);
      return;
    }
    if (upHit.kind === 'space' && upHit.id) {
      const space = this.state.findBySpaceId(upHit.id);
      if (!space) return;
      if (isPoiSpaceType(space.type)) {
        const linked = this.resolvedPois.find((poi) => poi.spaceId === space.id);
        if (linked) {
          this.selectPoi(linked.id);
          return;
        }
      }
      this.selectSpace(space, {
        focus: this.interaction.focusOnSpaceClick ? 'soft' : 'none'
      });
    }
  };

  private readonly onPointerCancel = (event: PointerEvent): void => {
    if (this.activePointerCount > 0) this.activePointerCount -= 1;
    if (this.activePointerGesture?.pointerId === event.pointerId) {
      this.activePointerGesture.cancelled = true;
      this.activePointerGesture = null;
    }
    this.suppressNextClickSelection = true;
  };

  private readonly onCanvasClickCapture = (event: MouseEvent): void => {
    // Drag sonrası tarayıcı synthetic click’ini yut
    if (this.suppressNextClickSelection) {
      event.preventDefault();
      event.stopPropagation();
      this.suppressNextClickSelection = false;
    }
  };

  private readonly onWindowBlur = (): void => {
    if (this.activePointerGesture) this.activePointerGesture.cancelled = true;
    this.activePointerGesture = null;
    this.activePointerCount = 0;
    this.controlsGestureActive = false;
  };

  private hitTestAtClient(clientX: number, clientY: number): PointerHitTarget {
    if (this.raycastSuspended) return { kind: 'background', id: null };
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointer.set(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1
    );
    this.raycaster.setFromCamera(this.pointer, this.camera);
    this.raycaster.layers.set(0);
    const kioskHits = this.raycaster.intersectObjects(
      this.kioskMeshes.filter((mesh) => mesh.visible),
      false
    );
    const kioskId = kioskHits[0]?.object.userData.kioskId as string | undefined;
    if (kioskId) return { kind: 'kiosk', id: kioskId };

    const hit = this.raycaster.intersectObjects(
      this.selectableMeshes.filter((mesh) => mesh.visible && mesh.layers.test(this.raycaster.layers)),
      false
    )[0];
    const poiId = hit?.object.userData.poiId as string | undefined;
    if (poiId) return { kind: 'poi', id: poiId };
    const spaceId = hit?.object.userData.spaceId as string | undefined;
    if (spaceId) {
      const linked = this.resolvedPois.find((poi) => poi.spaceId === spaceId);
      if (linked) return { kind: 'poi', id: linked.id };
      return { kind: 'space', id: spaceId };
    }
    return { kind: 'background', id: null };
  }

  private readonly onControlsStart = (): void => {
    this.framedBounds = null;
    if (this.floorTransition.isPlaying && this.floorTransitionOptions.interruptible) {
      this.finishFloorTransitionInterrupt();
      this.invalidate('floor-transition');
    }
    if (this.cameraDriving && !this.floorTransition.isPlaying) return;
    this.controlsGestureActive = true;
    // OrbitControls start tek başına tıklamayı iptal etmez — yalnız gerçek hareket / kamera delta.
    if (this.routeCamera.isPlaying && this.viewOptions.route.camera.interruptible) {
      this.routeCamera.interrupt('user-input');
      this.routeCameraUserInterrupted = true;
      this.routeCamera.suspendOrientation();
      this.routeAnimator?.setRevealExternallyDriven(false);
      if (this.routeAnimator && !this.routeAnimator.isRevealComplete) {
        this.routeAnimator.setExternalRevealProgress(this.routeAnimator.getRevealProgress());
        this.routeAnimator.setRevealExternallyDriven(false);
        this.routeAnimator.play();
      }
    } else if (this.activeRoute) {
      this.routeCamera.suspendOrientation();
    }
    if (this.restoringPose) this.restoringPose = null;
    this.requestRender();
  };

  private readonly onControlsChange = (): void => {
    this.clampCameraAboveFloor();
    if (this.cameraDriving) {
      this.updateLabelLod(false);
      this.updatePoiLod(false);
      this.updateFacilityLod(false);
      this.requestRender();
      return;
    }
    if (this.activePointerGesture) {
      markGestureCameraDragIfNeeded(this.activePointerGesture, this.captureGestureCameraPose());
      if (this.activePointerGesture.controlsMoved) this.userMovedCamera = true;
    }
    if (this.controlsGestureActive && this.activePointerGesture?.controlsMoved) {
      this.userMovedCamera = true;
    }
    this.updateLabelLod(false);
    this.updatePoiLod(false);
    this.updateFacilityLod(false);
    this.requestRender();
  };

  /** Target ve kamera, aktif kat plakasının altına inmesin. */
  private clampCameraAboveFloor(): void {
    if ((this.viewOptions.verticalConnectors?.displayMode ?? 'cutaway') === 'full-stack') return;
    if (this.floorTransition.isPlaying) return;
    const elev = this.getFloorElevation(this.state.floorId);
    const floorMin = elev + this.theme.floorPlateY + 0.05;
    if (this.controls.target.y < floorMin) this.controls.target.y = floorMin;
    if (this.camera.position.y < floorMin + 0.35) this.camera.position.y = floorMin + 0.35;
  }

  private readonly onControlsEnd = (): void => {
    this.controlsGestureActive = false;
    // End tek başına iptal etmez; yalnız gerçek sürüklemede synthetic click bastır.
    if (this.activePointerGesture?.controlsMoved || (this.activePointerGesture?.maxDistance ?? 0) > this.interaction.clickMovementThresholdPx) {
      this.suppressNextClickSelection = true;
    }
  };

  private readonly onVisibilityChange = (): void => {
    this.pageVisible = typeof document === 'undefined' ? true : document.visibilityState !== 'hidden';
    if (this.pageVisible) {
      this.lastFrameTime = performance.now();
      this.requestRender();
    }
  };

  private readonly onReducedMotionChange = (): void => {
    this.prefersReducedMotion = this.reducedMotionQuery?.matches ?? false;
    this.routeAnimator?.setOptions(this.viewOptions.route.animation, this.prefersReducedMotion);
    this.routeCamera.setOptions(
      this.viewOptions.route.camera,
      this.prefersReducedMotion,
      this.viewOptions.route.animation.respectReducedMotion
    );
    this.requestRender();
  };

  private requestRender(): void {
    this.needsRender = true;
    this.ensureRenderLoop();
  }

  private ensureRenderLoop(): void {
    if (this.renderLoopActive || this.destroyed) return;
    this.renderLoopActive = true;
    this.lastFrameTime = performance.now();
    this.frameId = requestAnimationFrame(this.animate);
  }

  private animate = (): void => {
    if (this.destroyed) {
      this.renderLoopActive = false;
      return;
    }
    const now = performance.now();
    const dt = Math.min((now - this.lastFrameTime) / 1000, 0.05);
    this.lastFrameTime = now;
    this.journeyOrchestrator.beginFrame();

    const labelRevealBusy =
      this.labelRevealPhase === 'awaiting-stable-frame' || this.labelRevealPhase === 'revealing';
    // Stabil frame + reveal boyunca OrbitControls.update çalışmasın (damping drift / label jitter)
    const driving =
      this.cameraDriving ||
      this.routeCamera.isPlaying ||
      Boolean(this.restoringPose) ||
      this.floorTransition.isPlaying ||
      this.floorOverview.isPlaying ||
      this.controlsDampingSuspended ||
      labelRevealBusy ||
      this.journeyOrchestrator.preflightPhase === 'returning-to-origin' ||
      this.journeyOrchestrator.preflightPhase === 'stabilizing-origin';
    let controlsMoved = false;
    // Programatik kamera / final stabil frame’de OrbitControls.update atlanır
    if (!driving) {
      controlsMoved = Boolean(this.controls.update());
    } else if (
      this.controlsDampingSuspended &&
      !this.floorTransition.isPlaying &&
      !this.floorOverview.isPlaying &&
      !labelRevealBusy
    ) {
      // Damping askısı reveal bitene kadar sürer; idle’a dönünce bir kez temizlenir
      this.controlsDampingSuspended = false;
    }

    let animNeedsFrame = false;
    let animNeedsRender = false;

    // Journey preflight — walking/route camera’dan ÖNCE
    {
      const pre = this.journeyOrchestrator.tick(dt);
      animNeedsFrame = animNeedsFrame || pre.needsFrame;
      animNeedsRender = animNeedsRender || pre.needsRender;
    }

    const preflightBusy =
      this.journeyOrchestrator.preflightPhase === 'returning-to-origin' ||
      this.journeyOrchestrator.preflightPhase === 'stabilizing-origin' ||
      this.journeyOrchestrator.preflightPhase === 'cancelling-conflicts' ||
      this.journeyOrchestrator.preflightPhase === 'validating' ||
      this.journeyOrchestrator.preflightPhase === 'ready';

    if (this.floorTransition.isPlaying && this.pageVisible) {
      this.cameraDriving = true;
      const floorTick = this.floorTransition.tick(dt);
      this.applyFloorVisualStates(floorTick.floors);
      if (floorTick.cameraPosition && floorTick.cameraTarget) {
        if (this.journeyOrchestrator.claimCameraWrite('floor-transition')) {
          this.camera.position.set(...floorTick.cameraPosition);
          this.controls.target.set(...floorTick.cameraTarget);
          this.camera.up.set(0, 1, 0);
          this.camera.lookAt(this.controls.target);
          syncOrbitControlsPose(this.controls, this.camera, this.controls.target);
        }
      }
      if (floorTick.completed || floorTick.interrupted) {
        this.finalizeFloorTransition(this.state.floorId ?? '', floorTick.interrupted ? 'interrupt' : 'complete', {
          cameraPosition: floorTick.cameraPosition,
          cameraTarget: floorTick.cameraTarget
        });
        this.journeyOrchestrator.releaseCameraOwner('floor-transition');
      }
      animNeedsFrame = animNeedsFrame || floorTick.needsFrame;
      animNeedsRender = animNeedsRender || floorTick.needsRender;
    }

    if (this.floorOverview.isPlaying && this.pageVisible) {
      this.cameraDriving = true;
      const overviewTick = this.floorOverview.tick(dt);
      if (overviewTick.floors.length) this.applyOverviewPoses(overviewTick.floors);
      this.setOverviewBadgesVisible(overviewTick.showBadges);
      if (overviewTick.cameraPosition && overviewTick.cameraTarget) {
        if (this.journeyOrchestrator.claimCameraWrite('overview')) {
          this.camera.position.set(...overviewTick.cameraPosition);
          this.controls.target.set(...overviewTick.cameraTarget);
          this.camera.up.set(0, 1, 0);
          this.camera.lookAt(this.controls.target);
          syncOrbitControlsPose(this.controls, this.camera, this.controls.target);
        }
      }
      if (overviewTick.completed) {
        if (overviewTick.kind === 'enter') {
          this.finalizeFloorOverviewState({
            mode: 'building-overview',
            activeFloorId: this.state.floorId ?? '',
            reason: 'enter-complete',
            camera: overviewTick.cameraPosition && overviewTick.cameraTarget
              ? { position: overviewTick.cameraPosition, target: overviewTick.cameraTarget }
              : null,
            token: this.overviewGeneration
          });
        } else if (overviewTick.kind === 'exit') {
          const target = overviewTick.targetFloorId ?? this.state.floorId ?? '';
          this.finalizeFloorOverviewState({
            mode: 'single',
            activeFloorId: target,
            reason: 'exit-complete',
            camera: overviewTick.cameraPosition && overviewTick.cameraTarget
              ? { position: overviewTick.cameraPosition, target: overviewTick.cameraTarget }
              : null,
            token: this.overviewGeneration
          });
        }
      } else if (overviewTick.showBadges) {
        this.syncOverviewBadgeVisibilityToGeometry();
      }
      animNeedsFrame = animNeedsFrame || overviewTick.needsFrame;
      animNeedsRender = animNeedsRender || overviewTick.needsRender;
    }

    if (this.restoringPose && this.pageVisible) {
      this.cameraDriving = true;
      this.restoringPose.elapsed += dt * 1000;
      const t = Math.min(1, this.restoringPose.elapsed / this.restoringPose.duration);
      const eased = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
      const { from, to } = this.restoringPose;
      this.camera.position.set(
        from.position[0] + (to.position[0] - from.position[0]) * eased,
        from.position[1] + (to.position[1] - from.position[1]) * eased,
        from.position[2] + (to.position[2] - from.position[2]) * eased
      );
      this.controls.target.set(
        from.target[0] + (to.target[0] - from.target[0]) * eased,
        from.target[1] + (to.target[1] - from.target[1]) * eased,
        from.target[2] + (to.target[2] - from.target[2]) * eased
      );
      this.camera.up.set(0, 1, 0);
      this.camera.lookAt(this.controls.target);
      syncOrbitControlsPose(this.controls, this.camera, this.controls.target);
      this.cameraDriving = false;
      animNeedsFrame = t < 1;
      animNeedsRender = true;
      if (t >= 1) this.restoringPose = null;
    }

    if (this.routeCameraHandoffPending && this.pageVisible && !preflightBusy) {
      // Frame N+1: rendered pose snapshot → vertical owns; aynı frame route yazmadı
      this.completeRouteToVerticalHandoff('animate:handoff-pending');
    }

    if (this.routeCamera.isPlaying && this.pageVisible && !preflightBusy) {
      const canWrite = this.journeyOrchestrator.claimCameraWrite('route');
      if (canWrite) {
        this.cameraDriving = true;
        const camTick = this.routeCamera.tick(dt, this.camera, this.controls.target);
        syncOrbitControlsPose(this.controls, this.camera, this.controls.target);
        this.cameraDriving = false;
        animNeedsFrame = animNeedsFrame || camTick.needsFrame;
        animNeedsRender = animNeedsRender || camTick.needsRender;
        this.recordCameraHandoffSample({
          poseSource: 'route-camera.tick',
          easingProgress: camTick.routeProgress,
          requested: null
        });
        if (camTick.revealProgress !== null && this.routeAnimator) {
          this.routeAnimator.setExternalRevealProgress(camTick.revealProgress);
        }
        if (
          this.walkLegEndBehavior === 'handoff-required' &&
          camTick.phase === 'travel' &&
          camTick.routeProgress >= 0.72 &&
          !this.cameraHandoffRecording
        ) {
          this.beginCameraHandoffRecording(4500);
        }
        if (camTick.phase === 'travel' && this.routeAnimator && !this.routeAnimator.isPlaying) {
          this.routeAnimator.setRevealExternallyDriven(true);
          this.routeAnimator.play();
        }
        if (camTick.handoffRequired || camTick.phase === 'handoff-required') {
          // Frame N: son travel pose uygulandı — vertical aynı frame yazmasın
          this.routeCameraHandoffPending = true;
          this.journeyOrchestrator.releaseCameraOwner('route');
          this.routeAnimator?.setRevealExternallyDriven(false);
          if (this.routeAnimator && !this.routeAnimator.isRevealComplete) {
            this.routeAnimator.setExternalRevealProgress(1);
          }
          animNeedsFrame = true;
        } else if (camTick.phase === 'arrival' || camTick.phase === 'idle') {
          this.routeAnimator?.setRevealExternallyDriven(false);
          if (this.routeAnimator && !this.routeAnimator.isRevealComplete) {
            this.routeAnimator.setExternalRevealProgress(1);
          }
          if (camTick.phase === 'idle') {
            this.journeyOrchestrator.releaseCameraOwner('route');
          }
        }
      }
    }

    if (this.routeAnimator && this.pageVisible && !preflightBusy) {
      const tick = this.routeAnimator.tick(dt);
      animNeedsFrame = animNeedsFrame || tick.needsFrame;
      animNeedsRender = animNeedsRender || tick.needsRender;
      if (
        this.journeyPlayback.isActive &&
        this.journeyPlayback.currentPhase === 'walking' &&
        this.routeAnimator.isRevealComplete &&
        !this.journeyWalkNotified &&
        !this.routeCameraHandoffPending
      ) {
        // Handoff-required: notify yalnız completeRouteToVerticalHandoff ile
        if (!this.routeCamera.isPlaying && this.routeCamera.currentPhase !== 'handoff-required') {
          this.journeyWalkNotified = true;
          this.journeyPlayback.notifyWalkLegComplete();
        }
      }
    }

    if (
      this.journeyPlayback.isActive &&
      this.pageVisible &&
      !preflightBusy &&
      !this.routeCameraHandoffPending
    ) {
      const journeyTick = this.journeyPlayback.tick(dt);
      this.syncJourneyPlayback(journeyTick);
      animNeedsFrame = animNeedsFrame || journeyTick.needsFrame;
      animNeedsRender = animNeedsRender || journeyTick.needsRender;
    }

    const skipCss2d =
      (this.labelsSuspended &&
        this.floorDisplayMode !== 'building-overview' &&
        !this.floorOverview.isPlaying) ||
      this.floorTransition.isPlaying ||
      this.labelRevealPhase === 'awaiting-stable-frame';

    // Overview badge’leri için layer açık kalmalı
    if (
      (this.floorDisplayMode === 'building-overview' || this.floorOverview.isPlaying) &&
      this.labelRenderer.domElement.dataset.labelSuspended === '1'
    ) {
      this.applyLabelLayerSuspendedDom(false);
      this.labelRenderer.domElement.style.opacity = '1';
    }
    if (this.needsRender || controlsMoved || animNeedsRender || labelRevealBusy) {
      this.captureVisibleLineInventory(++this.renderedFrameId);
      this.renderer.render(this.scene, this.camera);
      // Transition / suspend: CSS2D projection yazılmaz
      if (!skipCss2d) {
        this.labelRenderer.render(this.scene, this.camera);
      }
      this.updateCompassNeedle();
      this.needsRender = false;
    }

    // Stabil frame sayacı: final WebGL render’dan SONRA
    if (this.tickLabelReveal(dt)) {
      animNeedsFrame = true;
      animNeedsRender = true;
    }

    // Reveal sırasında CSS2D her frame (opacity DOM’da; projection sabit set ile)
    if (this.labelRevealPhase === 'revealing' && !skipCss2d) {
      this.labelRenderer.render(this.scene, this.camera);
    }

    if (
      controlsMoved ||
      animNeedsFrame ||
      this.needsRender ||
      this.restoringPose ||
      this.floorTransition.isPlaying ||
      this.floorOverview.isPlaying ||
      labelRevealBusy ||
      this.labelRevealPhase === 'revealing'
    ) {
      this.frameId = requestAnimationFrame(this.animate);
    } else {
      this.renderLoopActive = false;
    }
  };

  private polygonCenter(space: MapSpace): readonly [number, number] {
    const total = space.polygon.reduce<[number, number]>(([x, y], point) => [x + point[0], y + point[1]], [0, 0]);
    return [total[0] / space.polygon.length, total[1] / space.polygon.length];
  }

  private resize(): void {
    const width = Math.max(this.container.clientWidth, 1);
    const height = Math.max(this.container.clientHeight, 1);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height, false);
    this.labelRenderer.setSize(width, height);
    this.routeCamera.updateViewport(width, height, this.viewOptions.route.camera.cameraPadding);
    if (this.routeCamera.isPlaying && !this.routeCameraUserInterrupted) {
      this.routeCamera.reframeIfGuiding(this.camera, this.controls.target);
    } else if (this.framedBounds && !this.routeCameraUserInterrupted && !this.userMovedCamera) {
      this.frameBounds(this.framedBounds, this.cameraDirection);
    }
    this.updateLabelLod(true);
    this.updatePoiLod(true);
    this.requestRender();
  }

  private frameBounds(bounds: Box3, direction: Vector3, padding = 1.15, useViewportPadding = false): void {
    this.framedBounds = bounds.clone();
    this.cameraDirection.copy(direction).normalize();
    const maxDistance = this.cameraFitOverrides.maxInitialDistance ?? 95;
    const center = fitPerspectiveCamera(
      this.camera,
      bounds,
      this.cameraDirection,
      useViewportPadding
        ? {
            padding,
            maxDistance,
            viewportPadding: this.routeCameraPadding,
            viewportWidth: this.container.clientWidth,
            viewportHeight: this.container.clientHeight
          }
        : { padding, maxDistance }
    );
    this.controls.target.copy(center);
    this.camera.lookAt(center);
    syncOrbitControlsPose(this.controls, this.camera, this.controls.target);
    this.updateLabelLod(true);
    this.updatePoiLod(true);
    this.requestRender();
  }

  private clearMapResources(): void {
    for (const visual of this.visuals.values()) {
      visual.floor.geometry.dispose();
      visual.floorMaterial.dispose();
      for (const wall of visual.walls) {
        wall.geometry.dispose();
        wall.removeFromParent();
      }
      if (visual.roof) {
        visual.roof.geometry.dispose();
        visual.roof.removeFromParent();
      }
      if (visual.roofMaterial) visual.roofMaterial.dispose();
      visual.label.element.remove();
      visual.label.removeFromParent();
      visual.group.removeFromParent();
    }
    for (const visual of this.poiVisuals.values()) {
      visual.dom.root.remove();
      visual.object.removeFromParent();
    }
    this.poiVisuals.clear();
    this.selectedPoiId = null;
    this.resolvedPois = [];
    this.resolvedConnectors = [];
    this.disposeRouteGroup();
    this.activeRoute = null;
    for (const visual of this.kioskVisuals.values()) {
      visual.label.element.remove();
      visual.label.removeFromParent();
      const materials = visual.group.userData.disposeMaterials as MeshStandardMaterial[] | undefined;
      visual.group.traverse((object) => {
        if (object instanceof Mesh) object.geometry.dispose();
      });
      materials?.forEach((material) => material.dispose());
      visual.group.removeFromParent();
    }
    this.kioskVisuals.clear();
    this.kioskMeshes.length = 0;
    this.activeKioskId = null;
    for (const mesh of this.structuralMeshes) {
      mesh.geometry.dispose();
      mesh.removeFromParent();
    }
    for (const border of this.floorBorderMeshes) {
      border.geometry.dispose();
      border.removeFromParent();
    }
    for (const scene of this.floorScenes.values()) {
      for (const group of Object.values(scene.layers)) {
        for (const child of [...group.children]) {
          child.traverse((obj: Object3D) => {
            if (obj instanceof Line) {
              obj.geometry.dispose();
              const mat = obj.material;
              if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
              else mat.dispose();
            } else if (obj instanceof Mesh) {
              obj.geometry.dispose();
              if (Array.isArray(obj.userData.disposeExtraMaterials)) {
                for (const material of obj.userData.disposeExtraMaterials as MeshStandardMaterial[]) material.dispose();
              }
              if (obj.userData.semanticRole === 'atrium-debug' && obj.material instanceof MeshBasicMaterial) {
                obj.material.dispose();
              }
            }
          });
          child.removeFromParent();
        }
      }
    }
    if (this.sharedLayers) {
      for (const group of Object.values(this.sharedLayers)) {
        for (const child of [...group.children]) {
          child.traverse((obj: Object3D) => {
            if (obj instanceof Line) {
              obj.geometry.dispose();
              const mat = obj.material;
              if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
              else mat.dispose();
            } else if (obj instanceof Mesh) {
              obj.geometry.dispose();
            }
          });
          child.removeFromParent();
        }
      }
    }
    if (this.layerGroups && this.floorScenes.size === 0) {
      for (const group of Object.values(this.layerGroups)) {
        for (const child of [...group.children]) {
          child.removeFromParent();
        }
        group.removeFromParent();
      }
      this.layerGroups = null;
    }
    this.disposeFloorScenes();
    for (const child of [...this.root.children]) {
      if ((child.userData.isFloor || child.userData.isStructuralWall) && child instanceof Mesh) {
        child.geometry.dispose();
        if (Array.isArray(child.userData.disposeExtraMaterials)) {
          for (const material of child.userData.disposeExtraMaterials as MeshStandardMaterial[]) material.dispose();
        }
        child.removeFromParent();
      }
    }
    if (this.materials) {
      const { categoryFloors, categoryRoofs, facility, ...shared } = this.materials;
      Object.values(shared).forEach((material) => material.dispose());
      for (const material of categoryFloors.values()) material.dispose();
      for (const material of categoryRoofs.values()) material.dispose();
      for (const material of facility.values()) material.dispose();
    }
    this.materials = null;
    this.visuals.clear();
    this.selectableMeshes.length = 0;
    this.structuralMeshes.length = 0;
    this.floorBorderMeshes.length = 0;
  }

  private emit(event: WayfinderEvent): void { this.listeners.forEach((listener) => listener(event)); }
  private assertActive(): void { if (this.destroyed) throw new Error('This WayfinderMap has been destroyed.'); }

  private createKiosks(mapDocument: MapDocumentV2): void {
    const kiosks = mapDocument.kiosks ?? [];
    const activeCandidates = kiosks.filter((kiosk) => kiosk.status !== 'inactive');
    if (!this.activeKioskId || !activeCandidates.some((kiosk) => kiosk.id === this.activeKioskId)) {
      this.activeKioskId = activeCandidates.length === 1 ? activeCandidates[0]!.id : activeCandidates[0]?.id ?? null;
    }
    if (this.activeKioskId) {
      const active = activeCandidates.find((k) => k.id === this.activeKioskId);
      if (active) {
        this.currentLocation = {
          floorId: active.floorId,
          point: [...active.position] as Point2D,
          source: 'kiosk'
        };
      }
    }
    for (const kiosk of kiosks) {
      const layers = this.ensureLayerGroups(kiosk.floorId);
      const group = createKioskMesh(kiosk, {
        accentColor: this.options.selectedColor,
        castShadow: this.renderer.shadowMap.enabled
      });
      group.traverse((object) => {
        if (object instanceof Mesh) this.kioskMeshes.push(object);
      });
      const labelEl = documentOwnerLabel();
      labelEl.textContent = 'Buradasınız';
      const label = new CSS2DObject(labelEl);
      label.position.set(0.55, 1.35, 0.35);
      const hit = globalThis.document.createElement('button');
      hit.type = 'button';
      hit.className = 'wayfinder-kiosk-hit';
      hit.setAttribute('aria-label', 'Başlangıç noktası, buradasınız');
      hit.dataset.kioskId = kiosk.id;
      let kioskGesture: PointerGestureState | null = null;
      hit.addEventListener('pointerdown', (event: PointerEvent) => {
        if (event.button !== 0) return;
        kioskGesture = createPointerGesture(event, { kind: 'kiosk', id: kiosk.id }, kiosk.id);
      });
      hit.addEventListener('pointermove', (event: PointerEvent) => {
        if (!kioskGesture || kioskGesture.pointerId !== event.pointerId) return;
        updatePointerGestureMove(kioskGesture, event);
        if (this.controlsGestureActive) kioskGesture.controlsMoved = true;
      });
      hit.addEventListener('pointerup', (event: PointerEvent) => {
        const g = kioskGesture;
        kioskGesture = null;
        if (!shouldActivateDomPointerGesture(g, event)) return;
        if (this.controlsGestureActive) return;
        event.preventDefault();
        event.stopPropagation();
        if (!this.destroyed) this.selectKiosk(kiosk.id);
      });
      hit.addEventListener('pointercancel', () => {
        if (kioskGesture) kioskGesture.cancelled = true;
        kioskGesture = null;
      });
      hit.addEventListener('click', (event: MouseEvent) => {
        event.preventDefault();
        event.stopPropagation();
      });
      hit.addEventListener('keydown', (event: KeyboardEvent) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          if (!this.destroyed) this.selectKiosk(kiosk.id);
        }
      });
      const hitObject = new CSS2DObject(hit);
      hitObject.position.set(0, 0.9, 0);
      group.add(label, hitObject);
      layers.kiosks.add(group);
      this.kioskVisuals.set(kiosk.id, { kiosk, group, label });
    }
    this.updateKioskVisibility();
  }

  private selectKiosk(kioskId: string): void {
    const visual = this.kioskVisuals.get(kioskId);
    if (!visual || visual.kiosk.status === 'inactive') return;
    if (this.state.selectedSpaceId) {
      this.state.selectedSpaceId = null;
      this.focusedSpaceId = null;
      this.updateMaterials();
      this.updateLabelLod(true);
      this.emit({ type: 'selection-changed', spaceId: null, storeId: null });
    }
    if (this.selectedPoiId) {
      this.selectedPoiId = null;
      this.updatePoiLod(true);
    }
    this.activeKioskId = kioskId;
    this.currentLocation = {
      floorId: visual.kiosk.floorId,
      point: [...visual.kiosk.position] as Point2D,
      source: 'kiosk'
    };
    this.updateKioskVisibility();
    this.emit({
      type: 'current-location-changed',
      floorId: visual.kiosk.floorId,
      point: [...visual.kiosk.position] as Point2D,
      source: 'kiosk',
      locationFloorId: visual.kiosk.floorId,
      activeFloorId: this.state.floorId
    });
    this.emit({ type: 'kiosk-selected', kioskId });
  }

  private updateKioskVisibility(): void {
    for (const visual of this.kioskVisuals.values()) {
      const onFloor = visual.kiosk.floorId === this.state.floorId && visual.kiosk.status !== 'inactive';
      visual.group.visible = onFloor;
      const isActive = visual.kiosk.id === this.activeKioskId;
      visual.label.visible = onFloor && isActive;
      visual.label.element.classList.toggle('is-active-kiosk', isActive);
    }
  }

  private rebuildRoutingDebug(document: MapDocumentV2): void {
    const layers = this.ensureLayerGroups();
    this.clearRoutingDebugObjects(layers.routingDebug);
    const showAny = this.routingDebugVisible || this.connectorPlacementDebugVisible;
    if (!showAny || !document.routingGraph) {
      layers.routingDebug.visible = false;
      return;
    }
    const disposeMaterials: Array<MeshStandardMaterial | MeshBasicMaterial | LineBasicMaterial> = [];
    if (this.routingDebugVisible) {
      const invalid = listInvalidEdgeIds(document, this.state.floorId ?? undefined);
      const portals =
        this.activeRoute?.destination.entrancePoint && this.activeRoute.destination.nodeId
          ? (() => {
              const node = document.routingGraph?.nodes.find(
                (item) => item.id === this.activeRoute?.destination.nodeId
              );
              const ep = this.activeRoute?.destination.entrancePoint;
              if (!node || !ep) return [];
              return [{ floorId: node.floorId, from: node.position, to: ep }];
            })()
          : [];
      const debug = buildRoutingDebugGroup(document.routingGraph.nodes, document.routingGraph.edges, {
        invalidEdgeIds: invalid,
        portals
      });
      for (const child of [...debug.children]) {
        layers.routingDebug.add(child);
        this.registerDebugObject('routing-graph', child);
      }
      const routed = debug.userData.disposeMaterials as MeshStandardMaterial[] | undefined;
      if (routed) disposeMaterials.push(...routed);
    }
    if (this.connectorPlacementDebugVisible) {
      this.appendConnectorPlacementDebug(document, layers.routingDebug, disposeMaterials);
    }
    layers.routingDebug.userData.disposeMaterials = disposeMaterials;
    this.updateRoutingLayerVisibility();
  }

  private clearRoutingDebugObjects(group = this.ensureLayerGroups().routingDebug): void {
    this.disposeDebugOwner('routing-graph');
    this.disposeDebugOwner('connector-placement');
    for (const child of [...group.children]) {
      if (child instanceof Mesh) child.geometry.dispose();
      if (child instanceof Line) child.geometry.dispose();
      child.removeFromParent();
    }
    const materials = group.userData.disposeMaterials as
      | Array<MeshStandardMaterial | MeshBasicMaterial | LineBasicMaterial>
      | undefined;
    materials?.forEach((material) => material.dispose());
    group.userData.disposeMaterials = undefined;
    group.visible = false;
  }

  private appendConnectorPlacementDebug(
    document: MapDocumentV2,
    group: Group,
    disposeMaterials: Array<MeshStandardMaterial | MeshBasicMaterial | LineBasicMaterial>
  ): void {
    const markers: Array<{ point: Point2D; color: number; kind: string; floorId: string }> = [];
    for (const connector of document.connectors ?? []) {
      if (connector.type !== 'escalator') continue;
      const band = resolveEscalatorBandByConnectorId(document, connector.id);
      if (!band) continue;
      const floorElevation = this.getFloorElevation(band.floorId);
      markers.push(
        { point: band.centerline[0], color: 0xff8800, kind: 'centerline-a', floorId: band.floorId },
        { point: band.centerline[1], color: 0xffaa44, kind: 'centerline-b', floorId: band.floorId },
        { point: band.lowerLandingCenter, color: 0x22aa66, kind: 'lower-landing', floorId: band.floorId },
        { point: band.upperLandingCenter, color: 0x44cc88, kind: 'upper-landing', floorId: band.floorId },
        { point: band.approachPoint, color: 0x3388ff, kind: 'approach', floorId: band.floorId },
        { point: band.boardingPoint, color: 0x2266ee, kind: 'boarding', floorId: band.floorId },
        { point: band.exitPoint, color: 0x9944ff, kind: 'exit', floorId: band.floorId },
        { point: band.iconAnchor, color: 0xe35a38, kind: 'icon', floorId: band.floorId }
      );
      const portalGeom = new BufferGeometry();
      const a = mapPointToWorld(band.approachPoint, floorElevation + 0.12);
      const b = mapPointToWorld(band.boardingPoint, floorElevation + 0.12);
      portalGeom.setAttribute(
        'position',
        new Float32BufferAttribute([a.x, a.y, a.z, b.x, b.y, b.z], 3)
      );
      const portalMat = new LineBasicMaterial({ color: 0x55ccff });
      disposeMaterials.push(portalMat);
      const portal = new Line(portalGeom, portalMat);
      portal.name = `connector-placement:${connector.id}:approach-boarding`;
      portal.userData = {
        floorId: band.floorId,
        connectorId: connector.id,
        semanticRole: 'connector-placement-debug',
        debugKind: 'route-portal',
        coordinateSpace: 'world-space'
      };
      portal.raycast = () => {};
      group.add(portal);
      this.registerDebugObject('connector-placement', portal);

      // Camera focus bounds (boarding focus): approach + lower landing
      const minX = Math.min(band.approachPoint[0], band.lowerLandingCenter[0], band.iconAnchor[0]) - 0.6;
      const maxX = Math.max(band.approachPoint[0], band.lowerLandingCenter[0], band.iconAnchor[0]) + 0.6;
      const minY = Math.min(band.approachPoint[1], band.lowerLandingCenter[1], band.iconAnchor[1]) - 0.6;
      const maxY = Math.max(band.approachPoint[1], band.lowerLandingCenter[1], band.iconAnchor[1]) + 0.6;
      const corners: Point2D[] = [
        [minX, minY],
        [maxX, minY],
        [maxX, maxY],
        [minX, maxY],
        [minX, minY]
      ];
      const boundsPos: number[] = [];
      for (const c of corners) {
        const w = mapPointToWorld(c, floorElevation + 0.08);
        boundsPos.push(w.x, w.y, w.z);
      }
      const boundsGeom = new BufferGeometry();
      boundsGeom.setAttribute('position', new Float32BufferAttribute(boundsPos, 3));
      const boundsMat = new LineBasicMaterial({ color: 0xffdd55 });
      disposeMaterials.push(boundsMat);
      const boundsLine = new Line(boundsGeom, boundsMat);
      boundsLine.name = `connector-placement:${connector.id}:camera-focus-bounds`;
      boundsLine.userData = {
        floorId: band.floorId,
        connectorId: connector.id,
        semanticRole: 'connector-placement-debug',
        debugKind: 'camera-focus-bounds',
        coordinateSpace: 'world-space'
      };
      boundsLine.raycast = () => {};
      group.add(boundsLine);
      this.registerDebugObject('connector-placement', boundsLine);
    }
    for (const marker of markers) {
      const mesh = new Mesh(
        new BoxGeometry(0.28, 0.28, 0.28),
        new MeshBasicMaterial({ color: marker.color })
      );
      mesh.position.copy(mapPointToWorld(marker.point, this.getFloorElevation(marker.floorId) + 0.2));
      mesh.userData.floorId = marker.floorId;
      mesh.userData.debugKind = marker.kind;
      disposeMaterials.push(mesh.material as MeshBasicMaterial);
      group.add(mesh);
      this.registerDebugObject('connector-placement', mesh);
    }
  }

  private updateRoutingLayerVisibility(): void {
    const layers = this.sharedLayers ?? this.layerGroups;
    if (!layers) return;
    const routingDebug = 'routingDebug' in layers ? layers.routingDebug : null;
    const atriumDebug = 'atriumDebug' in layers ? layers.atriumDebug : null;
    if (routingDebug) {
      routingDebug.visible = this.routingDebugVisible || this.connectorPlacementDebugVisible;
      for (const child of routingDebug.children) {
        child.visible =
          (this.routingDebugVisible || this.connectorPlacementDebugVisible) &&
          child.userData.floorId === this.state.floorId;
      }
    }
    if (this.routeGroup) {
      const onFloor = this.activeRoute?.result.points.some((point) => point.floorId === this.state.floorId) ?? false;
      this.routeGroup.visible = onFloor && !this.floorTransition.isPlaying;
      this.routeGroup.traverse((object) => {
        if (object.userData.floorId) object.visible = object.userData.floorId === this.state.floorId;
      });
    }
    if (atriumDebug) {
      atriumDebug.visible = this.atriumGeometryDebugVisible;
      for (const child of atriumDebug.children) {
        child.visible =
          this.atriumGeometryDebugVisible &&
          (child.userData.floorId == null || child.userData.floorId === this.state.floorId);
      }
    }
    this.syncRouteToActiveFloor();
  }

  private rebuildAtriumGeometryDebug(): void {
    const layers = this.ensureLayerGroups();
    this.disposeDebugOwner('atrium-geometry');
    for (const child of [...layers.atriumDebug.children]) {
      child.traverse((obj) => {
        if (obj instanceof Mesh || obj instanceof Line) {
          obj.geometry.dispose();
          const mat = obj.material;
          if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
          else mat.dispose();
        }
      });
      child.removeFromParent();
    }

    if (!this.atriumGeometryDebugVisible) {
      layers.atriumDebug.visible = false;
      return;
    }

    const y = this.theme.unitFloorY + this.theme.unitFloorThickness + 0.55;
    const specs =
      this.atriumDebugSource.length > 0
        ? this.atriumDebugSource
        : (this.state.document?.floorGeometries ?? []).flatMap((fg) =>
            fg.voids.map((v, index) => ({
              voidId: `void-${fg.floorId}-${index}`,
              floorId: fg.floorId,
              ring: v.outer,
              openings: undefined as BoundaryOpening[] | undefined
            }))
          );

    const openingColor = (role: BoundaryOpeningRole): number => {
      if (role === 'bridge') return 0xf97316;
      if (role === 'escalator') return 0xa855f7;
      return 0xef4444;
    };

    for (const spec of specs) {
      const built = buildVoidRailingWalls({
        voidId: spec.voidId,
        floorId: spec.floorId,
        ring: spec.ring,
        openings: spec.openings ?? []
      });
      const ring = built.normalizedRing;
      if (ring.length >= 2) {
        const positions: number[] = [];
        for (const p of ring) {
          positions.push(p[0], y, -p[1]);
        }
        positions.push(ring[0]![0], y, -ring[0]![1]);
        const geom = new BufferGeometry();
        geom.setAttribute('position', new Float32BufferAttribute(positions, 3));
        const line = new Line(geom, new LineBasicMaterial({ color: 0x2563eb, linewidth: 2 }));
        line.userData = {
          floorId: spec.floorId,
          voidId: spec.voidId,
          semanticRole: 'atrium-debug' as SemanticRenderRole,
          debugKind: 'void-boundary'
        };
        layers.atriumDebug.add(line);
        this.registerDebugObject('atrium-geometry', line);
      }

      for (const kept of built.keptSegments) {
        const geom = new BufferGeometry();
        geom.setAttribute(
          'position',
          new Float32BufferAttribute(
            [kept.start[0], y + 0.02, -kept.start[1], kept.end[0], y + 0.02, -kept.end[1]],
            3
          )
        );
        const line = new Line(geom, new LineBasicMaterial({ color: 0x22c55e }));
        line.userData = {
          floorId: spec.floorId,
          voidId: spec.voidId,
          semanticRole: 'atrium-debug' as SemanticRenderRole,
          debugKind: 'railing-kept'
        };
        layers.atriumDebug.add(line);
        this.registerDebugObject('atrium-geometry', line);
      }

      for (const removed of built.removedSpans) {
        const a = pointAtBoundaryDistance(built.segments, removed.fromDistance);
        const b = pointAtBoundaryDistance(built.segments, removed.toDistance);
        const geom = new BufferGeometry();
        geom.setAttribute(
          'position',
          new Float32BufferAttribute([a[0], y + 0.04, -a[1], b[0], y + 0.04, -b[1]], 3)
        );
        const line = new Line(
          geom,
          new LineBasicMaterial({ color: openingColor(removed.role) })
        );
        line.userData = {
          floorId: spec.floorId,
          voidId: spec.voidId,
          openingId: removed.openingId,
          semanticRole: 'atrium-debug' as SemanticRenderRole,
          debugKind: 'opening',
          role: removed.role
        };
        layers.atriumDebug.add(line);
        this.registerDebugObject('atrium-geometry', line);
      }

      // Backdrop debug — yarı şeffaf gri, void konturu
      if (ring.length >= 3) {
        const shape = new Shape();
        shape.moveTo(ring[0]![0], ring[0]![1]);
        for (let i = 1; i < ring.length; i += 1) shape.lineTo(ring[i]![0], ring[i]![1]);
        shape.closePath();
        const geom = new ExtrudeGeometry(shape, { depth: 0.02, bevelEnabled: false });
        geom.rotateX(-Math.PI / 2);
        const mesh = new Mesh(
          geom,
          new MeshBasicMaterial({ color: 0x9ca3af, transparent: true, opacity: 0.35, depthWrite: false })
        );
        const plateTop = this.theme.floorPlateY + this.theme.floorPlateThickness;
        mesh.position.y = plateTop - this.theme.voidBackdropDepth + 0.05;
        mesh.userData = {
          floorId: spec.floorId,
          voidId: spec.voidId,
          semanticRole: 'atrium-debug' as SemanticRenderRole,
          debugKind: 'void-backdrop'
        };
        mesh.raycast = () => {};
        layers.atriumDebug.add(mesh);
        this.registerDebugObject('atrium-geometry', mesh);
      }
    }

    layers.atriumDebug.visible = true;
    this.updateRoutingLayerVisibility();
  }

  private routeFromActiveKiosk(
    destination: {
      nodeId: string;
      label: string;
      spaceId?: string;
      storeId?: string;
      poiId?: string;
      entranceId?: string;
      entrancePoint?: import('./types').Point2D;
      floorId?: string;
      warnings: string[];
    },
    options: RouteOptions
  ): RouteResult {
    const document = this.state.document!;
    const kiosk = this.getActiveKiosk();
    if (!kiosk) {
      return this.failRoute('No active kiosk.', {
        type: destination.poiId ? 'poi' : destination.storeId ? 'store' : 'node',
        storeId: destination.storeId,
        poiId: destination.poiId,
        nodeId: destination.nodeId,
        label: destination.label
      });
    }
    const preference = this.resolveRoutePreference(options);
    const destFloor =
      destination.floorId ??
      document.routingGraph?.nodes.find((node) => node.id === destination.nodeId)?.floorId ??
      kiosk.floorId;
    const routePolicy = resolveVerticalRoutingPolicy(
      this.verticalRoutingPolicy,
      options.accessible && !options.verticalRouting?.mode
        ? { mode: 'accessible', requireAccessible: true }
        : undefined,
      options.verticalRouting
    );
    const planned = planRouteJourneyWithAlternatives({
      document,
      fromNodeId: kiosk.routeNodeId,
      toNodeId: destination.nodeId,
      preference,
      verticalRouting: routePolicy,
      verticalCosts: this.verticalRoutingCosts,
      tenantRules: this.tenantRoutingRules,
      start: {
        type: 'kiosk',
        kioskId: kiosk.id,
        nodeId: kiosk.routeNodeId,
        floorId: kiosk.floorId,
        label: kiosk.label
      },
      destination: destination.poiId
        ? {
            type: 'poi',
            poiId: destination.poiId,
            nodeId: destination.nodeId,
            floorId: destFloor,
            label: destination.label
          }
        : {
            type: 'store',
            storeId: destination.storeId ?? destination.label,
            nodeId: destination.nodeId,
            floorId: destFloor,
            spaceId: destination.spaceId,
            entranceId: destination.entranceId,
            entrancePoint: destination.entrancePoint,
            label: destination.label
          }
    });

    if (planned.status !== 'success') {
      const message =
        planned.reason === 'no-accessible-connector'
          ? 'Erişilebilir rota bulunamadı'
          : planned.reason === 'unreachable-floor'
            ? 'Hedef kata ulaşılamıyor'
            : 'Bu hedef için geçerli rota bulunamadı';
      this.emit({
        type: 'route-journey-failed',
        reason: planned.reason,
        message,
        destination: {
          type: destination.poiId ? 'poi' : 'store',
          storeId: destination.storeId,
          poiId: destination.poiId,
          nodeId: destination.nodeId,
          label: destination.label
        }
      });
      return this.failRoute(message, {
        type: destination.poiId ? 'poi' : 'store',
        storeId: destination.storeId,
        poiId: destination.poiId,
        nodeId: destination.nodeId,
        label: destination.label
      });
    }

    let journey = planned.journey;
    const preparedJourney = this.prepareJourneyWalkLegs(document, journey, destination.label);
    if (!preparedJourney) {
      return this.failRoute('Bu hedef için geçerli rota bulunamadı', {
        type: destination.poiId ? 'poi' : 'store',
        storeId: destination.storeId,
        poiId: destination.poiId,
        nodeId: destination.nodeId,
        label: destination.label
      });
    }
    journey = preparedJourney;
    if (destination.warnings.length) {
      journey = {
        ...journey,
        flattened: {
          ...journey.flattened,
          warnings: [...(journey.flattened.warnings ?? []), ...destination.warnings]
        }
      };
    }
    return this.commitJourney(journey, options);
  }

  private resolveRoutePreference(options: RouteOptions): RoutePreference {
    if (options.preference) return options.preference;
    if (options.accessible) return 'accessible';
    return 'fastest';
  }

  private prepareJourneyWalkLegs(
    document: MapDocumentV2,
    journey: RouteJourney,
    destinationLabel: string
  ): RouteJourney | null {
    const legs: RouteJourney['legs'] = [];
    const warnings: string[] = [...(journey.flattened.warnings ?? [])];
    const walkIndices = journey.legs
      .map((leg, index) => (leg.kind === 'walk' ? index : -1))
      .filter((index) => index >= 0);
    const lastWalkIndex = walkIndices[walkIndices.length - 1];

    for (let index = 0; index < journey.legs.length; index += 1) {
      const leg = journey.legs[index]!;
      if (leg.kind !== 'walk') {
        legs.push(leg);
        continue;
      }
      let points = leg.points;
      let distanceMeters = leg.distanceMeters;
      let portalToEntrance = leg.portalToEntrance;

      // Final walking leg: graph node → validated entrance portal (visual)
      if (
        index === lastWalkIndex &&
        journey.destination.type === 'store' &&
        journey.destination.entrancePoint &&
        journey.destination.nodeId === leg.toNodeId
      ) {
        const storeDestination = journey.destination;
        const entrancePoint = storeDestination.entrancePoint;
        const destNode = document.routingGraph?.nodes.find((node) => node.id === leg.toNodeId);
        const space = document.spaces.find((item) => item.id === storeDestination.spaceId);
        if (destNode && space && entrancePoint) {
          const context = buildWalkableContext(document, leg.floorId);
          const portal = validatePortalSegment(destNode, entrancePoint, space, context);
          if (portal.valid) {
            const last = points[points.length - 1];
            const same =
              last &&
              Math.hypot(last.position[0] - entrancePoint[0], last.position[1] - entrancePoint[1]) <
                1e-4;
            if (!same) {
              portalToEntrance = entrancePoint;
              const portalDist = Math.hypot(
                entrancePoint[0] - destNode.position[0],
                entrancePoint[1] - destNode.position[1]
              );
              points = [
                ...points,
                {
                  floorId: leg.floorId,
                  position: [entrancePoint[0], entrancePoint[1]] as [number, number]
                }
              ];
              distanceMeters += portalDist;
            }
          } else {
            warnings.push(`Portal omitted for ${space.id}: ${portal.reason ?? 'invalid'}`);
          }
        }
      }

      const prepared = this.finalizeRouteResult(
        document,
        {
          status: 'success',
          nodeIds: leg.nodeIds,
          points,
          distance: distanceMeters
        },
        destinationLabel
      );
      if (prepared.status !== 'success') {
        // Origin katı sıkı: sahte/duvardan geçen L0 rota reddedilir.
        if (leg.floorId === journey.start.floorId) return null;
        // Üst kat walkable sıkı doğrulama başarısız olsa bile plan node path’ini koru
        warnings.push(`Walk leg ${leg.id} kept without polyline soften (${prepared.reason ?? 'invalid'}).`);
        legs.push({ ...leg, points, distanceMeters, portalToEntrance });
        continue;
      }
      legs.push({
        ...leg,
        points: prepared.points,
        distanceMeters: prepared.distance,
        instructions: prepared.instructions ?? leg.instructions,
        portalToEntrance
      });
    }
    const walkLegs = legs.filter((leg): leg is FloorWalkingLeg => leg.kind === 'walk');
    if (!walkLegs.length && journey.legs.some((leg) => leg.kind === 'walk')) return null;
    const totalDistanceMeters = walkLegs.reduce((sum, leg) => sum + leg.distanceMeters, 0);
    const flatPoints = walkLegs.flatMap((leg) => leg.points);
    const nodeIds = walkLegs.flatMap((leg, walkIndex) =>
      walkIndex === 0 ? leg.nodeIds : leg.nodeIds.slice(1)
    );
    const nextJourney = { ...journey, legs };
    const instructions = buildJourneySemanticInstructions(nextJourney);
    return {
      ...nextJourney,
      totalDistanceMeters,
      flattened: {
        status: 'success',
        nodeIds,
        points: flatPoints,
        distance: totalDistanceMeters,
        instructions,
        warnings
      }
    };
  }

  private commitJourney(journey: RouteJourney, options: RouteOptions): RouteResult {
    const document = this.state.document!;
    const prepared = journey.flattened;
    if (prepared.status !== 'success') {
      return this.failRoute(prepared.reason ?? 'Bu hedef için geçerli rota bulunamadı', {
        type:
          journey.destination.type === 'poi'
            ? 'poi'
            : journey.destination.type === 'store'
              ? 'store'
              : 'node',
        storeId: journey.destination.type === 'store' ? journey.destination.storeId : undefined,
        poiId: journey.destination.type === 'poi' ? journey.destination.poiId : undefined,
        nodeId: journey.destination.nodeId,
        label: journey.destination.label
      });
    }

    const continuity = validateJourneyLegContinuity(journey, document);
    if (!continuity.valid) {
      this.emit({
        type: 'route-journey-failed',
        reason: 'invalid-leg-continuity',
        message: continuity.issues.map((item) => item.message).join('; '),
        destination: {
          type:
            journey.destination.type === 'poi'
              ? 'poi'
              : journey.destination.type === 'store'
                ? 'store'
                : 'node',
          storeId: journey.destination.type === 'store' ? journey.destination.storeId : undefined,
          poiId: journey.destination.type === 'poi' ? journey.destination.poiId : undefined,
          nodeId: journey.destination.nodeId,
          label: journey.destination.label
        }
      });
      return this.failRoute('Bu hedef için geçerli rota bulunamadı', {
        type:
          journey.destination.type === 'poi'
            ? 'poi'
            : journey.destination.type === 'store'
              ? 'store'
              : 'node',
        storeId: journey.destination.type === 'store' ? journey.destination.storeId : undefined,
        poiId: journey.destination.type === 'poi' ? journey.destination.poiId : undefined,
        nodeId: journey.destination.nodeId,
        label: journey.destination.label
      });
    }

    const origin: ActiveRouteSnapshot['origin'] =
      journey.start.type === 'kiosk'
        ? { type: 'kiosk', kioskId: journey.start.kioskId, nodeId: journey.start.nodeId }
        : { type: 'node', nodeId: journey.start.nodeId };

    const destination: ActiveRouteSnapshot['destination'] = {
      type:
        journey.destination.type === 'poi'
          ? 'poi'
          : journey.destination.type === 'store'
            ? 'store'
            : 'node',
      storeId: journey.destination.type === 'store' ? journey.destination.storeId : undefined,
      spaceId: journey.destination.type === 'store' ? journey.destination.spaceId : undefined,
      poiId: journey.destination.type === 'poi' ? journey.destination.poiId : undefined,
      nodeId: journey.destination.nodeId,
      label: journey.destination.label ?? journey.destination.nodeId,
      entranceId: journey.destination.type === 'store' ? journey.destination.entranceId : undefined,
      entrancePoint:
        journey.destination.type === 'store' ? journey.destination.entrancePoint : undefined,
      floorId: journey.destination.floorId
    };

    // Önceki playback generation’ını geçersiz kıl
    this.journeyPlayback.cancel();
    this.journeyOrchestrator.invalidateGeneration();
    this.journeyPhaseTimeline = [];
    this.activeJourneyTimelinePhase = null;

    this.activeJourney = journey;
    this.journeyPhaseKey = '';
    this.journeyWalkNotified = false;
    this.journeyPlayAfterReady = options.play !== false && this.journeyPlaybackOptions.autoPlay;
    this.journeyFocusAfterReady = options.focus !== false;

    const multi = journeyHasMultipleFloors(journey);
    const firstWalk = journey.legs.find((leg): leg is FloorWalkingLeg => leg.kind === 'walk');
    const snapshot: ActiveRouteSnapshot = {
      result:
        multi && firstWalk
          ? {
              status: 'success',
              nodeIds: firstWalk.nodeIds,
              points: firstWalk.points,
              distance: firstWalk.distanceMeters,
              instructions: firstWalk.instructions,
              warnings: prepared.warnings
            }
          : prepared,
      origin,
      destination
    };
    this.journeyPendingSnapshot = snapshot;
    this.activeRoute = snapshot;

    const planned = buildPlannedRouteJourney(journey, this.journeyOrchestrator.activeJourneyGeneration + 1);
    this.plannedJourney = planned;
    this.routeAlternatives = structuredClone(journey.verticalRouting?.alternatives ?? []);
    this.emit({
      type: 'route-alternatives-calculated',
      alternatives: structuredClone(this.routeAlternatives)
    });
    this.emit({
      type: 'route-journey-started',
      journey: structuredClone(journey),
      verticalRouting: journey.verticalRouting
        ? structuredClone(journey.verticalRouting)
        : undefined
    });

    // Preflight: origin floor hazır olmadan ribbon/kamera YOK
    const generation = this.journeyOrchestrator.startPreflight(planned, {
      prepareForJourneyPlayback: (gen) => this.prepareForJourneyPlayback(gen),
      requestOriginFloor: (floorId, gen, animate) => this.requestJourneyOriginFloor(floorId, gen, animate),
      isOriginFloorReady: (floorId) => this.isJourneyOriginFloorReady(floorId),
      beginPlayingLegs: (gen) => this.beginJourneyPlayingLegs(gen),
      onPreflightFailed: (gen, message) => {
        if (!this.journeyOrchestrator.isGenerationCurrent(gen)) return;
        this.emit({ type: 'route-journey-failed', reason: 'preflight-failed', message });
      },
      logTrace: (entry) => {
        this.journeyDebugTraces.push(entry);
        if (this.journeyDebugTraces.length > 80) this.journeyDebugTraces.shift();
      }
    });
    this.plannedJourney = buildPlannedRouteJourney(journey, generation);
    // Origin zaten hazırsa preflight’ı senkron boşalt (test + anında başlat)
    this.drainJourneyPreflightSync();
    this.requestRender();
    return prepared;
  }

  private drainJourneyPreflightSync(): void {
    for (let i = 0; i < 16; i += 1) {
      const phase = this.journeyOrchestrator.preflightPhase;
      if (
        phase === 'playing-leg' ||
        phase === 'failed' ||
        phase === 'idle' ||
        phase === 'completed'
      ) {
        break;
      }
      this.journeyOrchestrator.tick(0.05);
      // Origin animasyonlu dönüş gerekiyorsa (henüz hazır değil) RAF’a bırak
      if (
        (this.journeyOrchestrator.preflightPhase === 'returning-to-origin' ||
          this.journeyOrchestrator.preflightPhase === 'stabilizing-origin') &&
        this.plannedJourney &&
        !this.isJourneyOriginFloorReady(this.plannedJourney.origin.floorId)
      ) {
        break;
      }
    }
  }

  private prepareForJourneyPlayback(generation: number): void {
    if (!this.journeyOrchestrator.isGenerationCurrent(generation)) return;
    this.routeCamera.cancel('new-route');
    if (this.floorTransition.isPlaying) {
      this.finalizeFloorTransition(this.state.floorId ?? '', 'interrupt', { skipCamera: true });
    }
    if (this.floorOverview.isPlaying || this.floorDisplayMode === 'building-overview') {
      this.journeyInOverview = false;
      const origin = this.plannedJourney?.origin.floorId ?? this.state.floorId ?? '';
      this.exitAllFloors({ floorId: origin, animate: false });
    }
    this.journeyPlayback.cancel();
    this.disposeRouteGroup();
    this.clearVerticalTransferVisualization();
    this.routeCameraUserInterrupted = false;
    this.cameraDriving = false;
    this.restoringPose = null;
    this.controlsDampingSuspended = true;
    syncOrbitControlsPose(this.controls, this.camera, this.controls.target);
    this.journeyPhaseKey = '';
  }

  private requestJourneyOriginFloor(floorId: string, generation: number, animate: boolean): void {
    if (!this.journeyOrchestrator.isGenerationCurrent(generation)) return;
    this.journeyOrchestrator.setCameraOwner('floor-transition', generation);
    void animate;
    // Her zaman map floor’u zorla origin’e al — yalnız runtime bayrağı yetmez
    if (!this.isJourneyOriginFloorReady(floorId)) {
      this.setFloor(floorId, {
        animate: false,
        transition: 'instant',
        source: 'journey'
      });
    }
    this.journeyOrchestrator.updateVisibleFloor(floorId, generation);
    this.journeyOrchestrator.updatePhysicalFloor(floorId, generation);
  }

  private isJourneyOriginFloorReady(floorId: string): boolean {
    if (this.state.floorId !== floorId) return false;
    if (this.floorDisplayMode !== 'single') return false;
    if (this.floorTransition.isPlaying) return false;
    if (this.floorOverview.isPlaying) return false;
    if (this.isAllFloorsVisible()) return false;
    return true;
  }

  private beginJourneyPlayingLegs(generation: number): void {
    if (!this.journeyOrchestrator.isGenerationCurrent(generation)) return;
    if (!this.activeJourney || !this.journeyPendingSnapshot) return;
    this.journeyOrchestrator.markPlaying();
    this.journeyOrchestrator.updatePhysicalFloor(this.plannedJourney!.origin.floorId, generation);
    this.journeyOrchestrator.updateVisibleFloor(this.plannedJourney!.origin.floorId, generation);

    // Ribbon + kamera yalnız origin settle sonrası
    this.applyRoute(this.journeyPendingSnapshot, this.journeyFocusAfterReady, {
      skipDestinationFloor: true,
      allowCamera: this.journeyFocusAfterReady,
      emitStarted: false
    });
    this.emit({
      type: 'route-started',
      route: structuredClone(this.journeyPendingSnapshot.result),
      origin: structuredClone(this.journeyPendingSnapshot.origin),
      destination: structuredClone(this.journeyPendingSnapshot.destination)
    });

    if (this.journeyPlayAfterReady) {
      this.journeyPlayback.start(this.activeJourney, this.journeyPlaybackOptions);
      this.journeyPhaseKey = '';
      this.journeyWalkNotified = false;
    }
    this.requestRender();
  }

  /** Deterministik origin reset — Başlat / Tüm rotayı yeniden başlat. */
  restartJourneyFromOrigin(): void {
    this.assertActive();
    if (!this.activeJourney || !this.journeyPendingSnapshot) return;
    const journey = this.activeJourney;
    const options: RouteOptions = {
      play: true,
      focus: this.journeyFocusAfterReady,
      preference: journey.preference
    };
    this.commitJourney(journey, options);
  }

  getJourneyOrchestratorSnapshot(): JourneyOrchestratorSnapshot {
    this.assertActive();
    return this.journeyOrchestrator.getSnapshot(
      this.journeyPlayback.currentPhase,
      this.journeyPlayback.currentLegIndex,
      this.activeJourney
    );
  }

  /** Frame N+1: route→vertical atomik handoff. */
  private completeRouteToVerticalHandoff(caller: string): void {
    if (!this.routeCameraHandoffPending) return;
    this.lastHandoffCaller = caller;
    this.verticalTransferCameraSeed = captureCameraPose(this.camera, this.controls.target);
    syncOrbitControlsPose(this.controls, this.camera, this.controls.target);
    this.recordCameraHandoffSample({
      poseSource: caller,
      easingProgress: 1,
      requested: this.verticalTransferCameraSeed
    });
    this.routeCameraHandoffPending = false;
    this.routeCameraHandoffReady = true;
    this.journeyOrchestrator.releaseCameraOwner('route');
    if (
      this.journeyPlayback.isActive &&
      this.journeyPlayback.currentPhase === 'walking' &&
      !this.journeyWalkNotified
    ) {
      this.journeyWalkNotified = true;
      this.journeyPlayback.notifyWalkLegComplete();
    }
  }

  private beginCameraHandoffRecording(durationMs: number): void {
    this.cameraHandoffRecording = true;
    this.cameraHandoffRecordUntil = performance.now() + durationMs;
    this.cameraHandoffTimeline = [];
  }

  private recordCameraHandoffSample(input: {
    poseSource: string;
    easingProgress: number | null;
    requested: CameraPose | null;
  }): void {
    if (!this.cameraHandoffRecording) return;
    const now = performance.now();
    if (now > this.cameraHandoffRecordUntil) {
      this.cameraHandoffRecording = false;
      return;
    }
    const pose = captureCameraPose(this.camera, this.controls.target);
    const dx = pose.position[0] - pose.target[0];
    const dy = pose.position[1] - pose.target[1];
    const dz = pose.position[2] - pose.target[2];
    const distance = Math.hypot(dx, dy, dz);
    const entry: CameraHandoffTimelineEntry = {
      timestamp: now,
      journeyPhase: this.journeyPlayback.isActive ? this.journeyPlayback.currentPhase : null,
      routeCameraPhase: this.routeCamera.currentPhase,
      verticalTransferPhase: this.verticalTransferSample?.phase ?? null,
      cameraOwner: this.journeyOrchestrator.cameraOwnerName,
      cameraPosition: pose.position,
      controlsTarget: pose.target,
      azimuth: Math.atan2(dx, dz),
      polar: Math.acos(Math.min(1, Math.max(-1, dy / Math.max(distance, 1e-6)))),
      distance,
      requestedTargetPose: input.requested,
      poseSource: input.poseSource,
      easingProgress: input.easingProgress,
      cameraWriteCount: this.journeyOrchestrator.cameraWritesThisFrameCount,
      controlsDampingDelta: 0,
      activeRafReason: this.renderLoopActive ? 'raf' : 'idle'
    };
    this.cameraHandoffTimeline.push(entry);
    if (this.cameraHandoffTimeline.length > 240) this.cameraHandoffTimeline.shift();
  }

  getCameraHandoffTimeline(): CameraHandoffTimelineEntry[] {
    return [...this.cameraHandoffTimeline];
  }

  getJourneyDebugTraces(): Record<string, unknown>[] {
    return [...this.journeyDebugTraces];
  }

  getVerticalTransferSkipBoardingSettle(): boolean {
    return this.verticalTransferSkipBoardingSettle;
  }

  /** Test/debug: son handoff caller. */
  getLastCameraHandoffCaller(): string | null {
    return this.lastHandoffCaller;
  }

  isRouteCameraHandoffReady(): boolean {
    return this.routeCameraHandoffReady;
  }

  getJourneyPhaseTimeline(): JourneyPhaseTimelineEntry[] {
    this.assertActive();
    return structuredClone(this.journeyPhaseTimeline);
  }

  /** Read-only diagnostic inventory of every THREE.Line/LineSegments in the scene. */
  getSceneLineInventory(): SceneLineInventoryEntry[] {
    this.assertActive();
    return inventorySceneLines(this.scene);
  }

  /** Captures every currently rendered line/thin helper at the WebGL frame boundary. */
  captureVisibleLineInventory(frameId = this.renderedFrameId): VisibleLineCapture {
    this.assertActive();
    return this.visibleLineRecorder.capture(this.scene, {
      frameId,
      journeyGenerationId: this.activeJourney
        ? this.journeyOrchestrator.activeJourneyGeneration
        : null,
      journeyPhase: this.journeyPlayback.isActive ? this.journeyPlayback.currentPhase : null
    }, this.container);
  }

  getLastVisibleLineCapture(): VisibleLineCapture | null {
    this.assertActive();
    return this.visibleLineRecorder.getLastCapture();
  }

  getLineLifecycleTimeline(): LineLifecycleTimelineEntry[] {
    this.assertActive();
    return this.visibleLineRecorder.getTimeline();
  }

  registerDebugObject(owner: string, object: Object3D): void {
    this.assertActive();
    this.debugObjectRegistry.register(owner, object);
  }

  disposeDebugOwner(owner: string): void {
    this.debugObjectRegistry.disposeOwner(owner);
  }

  disposeAllDebugObjects(): void {
    this.debugObjectRegistry.disposeAll();
  }

  getDebugRegistrySnapshot(): DebugRegistrySnapshotEntry[] {
    return this.debugObjectRegistry.snapshot();
  }

  /** Journey vertical transfer debug — varsayılan UI kapalı; panel için snapshot. */
  getVerticalTransferDebugSnapshot(): Record<string, unknown> | null {
    this.assertActive();
    if (!this.verticalTransferBand && !this.verticalTransferSample) return null;
    const band = this.verticalTransferBand;
    const sample = this.verticalTransferSample;
    return {
      connectorId: band?.connectorId ?? this.selectedJourneyConnectorId,
      bandId: band?.bandId ?? null,
      direction: band?.direction ?? null,
      fromFloorId: band?.fromFloorId ?? null,
      toFloorId: band?.toFloorId ?? null,
      approach: band?.approachPoint ?? null,
      boarding: band?.boardingPoint ?? null,
      icon: band?.iconAnchor ?? null,
      exit: band?.exitPoint ?? null,
      cameraOwner: this.journeyOrchestrator.cameraOwnerName,
      phase: sample?.phase ?? null,
      progress: sample?.progress ?? null,
      context: sample?.context ?? null
    };
  }

  private finalizeVerticalTransferToFloor(input: {
    journeyId: string;
    generation: number;
    connectorId: string;
    fromFloorId: string;
    toFloorId: string;
  }): void {
    if (!this.journeyOrchestrator.isGenerationCurrent(input.generation)) return;
    if (!this.journeyOrchestrator.finalizeVerticalTransfer({
      generation: input.generation,
      toFloorId: input.toFloorId
    })) {
      return;
    }

    this.clearVerticalTransferVisualization();
    this.restoreJourneyFloorVisibility();
    if (this.journeyInOverview) {
      this.journeyInOverview = false;
      this.exitAllFloors({ floorId: input.toFloorId, animate: false });
    } else if (this.state.floorId !== input.toFloorId) {
      // Journey connector transfer: genel stack preset kullanma
      this.setFloor(input.toFloorId, { animate: false, source: 'journey', transition: 'instant' });
    }
    this.pendingFloorChangeSource = 'journey';
    this.verticalTransferCommittedFloor = input.toFloorId;
    this.journeyOrchestrator.setCameraOwner('vertical-transfer', input.generation);
    this.refreshPoiMarkerPositions();
    // Connector icons and CSS2D labels return only after two stable target-floor frames.
    this.labelsSuspended = true;
    this.applyLabelLayerSuspendedDom(true);
    this.labelRevealPhase = 'awaiting-stable-frame';
    this.labelRevealToken = this.floorTransitionGeneration;
    this.labelStableFramesLeft = 2;
    this.labelRevealElapsedMs = 0;
    this.labelRevealFrozenIds = null;
  }

  private routingGraphForNavigation(
    document: MapDocumentV2,
    preference: RoutePreference = 'fastest'
  ): RoutingGraph | null {
    if (!document.routingGraph) return null;
    const base = activeWalkableGraph(document);
    if (!base) return null;
    return buildMultiFloorRoutingGraph({ ...document, routingGraph: base }, preference);
  }

  private syncJourneyPlayback(tick: JourneyPlaybackTick): void {
    if (!this.activeJourney || tick.phase === 'idle') return;
    // Preflight bitmeden leg sync yok
    if (this.journeyOrchestrator.preflightPhase !== 'playing-leg' &&
        this.journeyOrchestrator.preflightPhase !== 'paused' &&
        this.journeyOrchestrator.preflightPhase !== 'interrupted') {
      return;
    }
    const generation = this.journeyOrchestrator.activeJourneyGeneration;
    const leg = this.activeJourney.legs[tick.legIndex];
    const planned = this.plannedJourney?.legs[tick.legIndex];
    this.recordJourneyPhase(tick, generation, leg);

    // Vertical transfer: her tick kamera/progress güncelle (faz anahtarına takılma)
    if (leg?.kind === 'vertical-transfer') {
      const key = `${tick.legIndex}:${tick.phase}`;
      this.journeyPhaseKey = key;
      this.driveVerticalTransferChoreography(leg, tick, generation);
      return;
    }
    this.hideVerticalTransferOverlay();

    const key = `${tick.legIndex}:${tick.phase}`;
    if (key === this.journeyPhaseKey) {
      return;
    }
    this.journeyPhaseKey = key;

    if (tick.phase === 'walking' && leg?.kind === 'walk') {
      const renderFloor = planned?.renderFloorId ?? leg.floorId;
      if (!this.isJourneyOriginFloorReady(renderFloor) && this.state.floorId !== renderFloor) {
        // Hedef kat henüz settle olmadıysa bekle — ribbon/kamera başlatma
        this.journeyPhaseKey = '';
        return;
      }
      if (this.journeyInOverview) {
        this.journeyInOverview = false;
        this.exitAllFloors({ floorId: renderFloor, animate: true });
        this.journeyPhaseKey = '';
        return;
      }
      if (this.state.floorId !== renderFloor) {
        this.setFloor(renderFloor, { animate: true, source: 'journey' });
        this.journeyPhaseKey = '';
        return;
      }
      if (this.floorTransition.isPlaying) {
        this.journeyPhaseKey = '';
        return;
      }
      this.clearVerticalTransferVisualization();
      this.restoreJourneyFloorVisibility();
      this.verticalTransferSample = null;
      this.verticalTransferBand = null;
      this.verticalTransferCommittedFloor = null;
      this.verticalTransferCameraSeed = null;
      this.selectedJourneyConnectorId = null;
      this.journeyOrchestrator.updatePhysicalFloor(renderFloor, generation);
      this.journeyOrchestrator.updateVisibleFloor(renderFloor, generation);
      this.journeyWalkNotified = false;
      this.applyWalkLegRoute(leg);
      return;
    }

    if (tick.phase === 'destination-arrival' && leg?.kind === 'arrival') {
      this.verticalTransferSample = null;
      this.verticalTransferBand = null;
      this.selectedJourneyConnectorId = null;
      this.journeyOrchestrator.releaseCameraOwner('vertical-transfer', generation);
      if (this.state.floorId !== leg.floorId) {
        this.setFloor(leg.floorId, { animate: true, source: 'journey' });
      }
      this.journeyOrchestrator.updatePhysicalFloor(leg.floorId, generation);
      this.journeyOrchestrator.updateVisibleFloor(leg.floorId, generation);
      this.highlightRouteDestination();
    }
  }

  private recordJourneyPhase(
    tick: JourneyPlaybackTick,
    generation: number,
    leg: RouteJourney['legs'][number] | undefined
  ): void {
    const journey = this.activeJourney;
    if (!journey || !this.journeyOrchestrator.isGenerationCurrent(generation)) return;
    const now = performance.now();
    const active = this.activeJourneyTimelinePhase;
    if (
      active &&
      active.generation === generation &&
      active.legIndex === tick.legIndex &&
      active.phase === tick.phase
    ) {
      return;
    }
    if (active && active.endedAt === null) {
      active.endedAt = now;
      active.durationMs = Math.max(0, now - active.startedAt);
      this.journeyDebugTraces.push({
        event: 'journey-phase-ended',
        generation: active.generation,
        legIndex: active.legIndex,
        phase: active.phase,
        timestamp: now,
        durationMs: active.durationMs
      });
    }
    const duplicate = this.journeyPhaseTimeline.some(
      (entry) =>
        entry.generation === generation &&
        entry.legIndex === tick.legIndex &&
        entry.phase === tick.phase
    );
    if (duplicate) {
      this.activeJourneyTimelinePhase = null;
      return;
    }
    const entry: JourneyPhaseTimelineEntry = {
      generation,
      journeyId: journey.id,
      legIndex: tick.legIndex,
      phase: tick.phase,
      startedAt: now,
      endedAt: null,
      durationMs: null,
      cameraOwner: this.journeyOrchestrator.cameraOwnerName,
      floorId:
        leg?.kind === 'walk' || leg?.kind === 'arrival'
          ? leg.floorId
          : leg?.kind === 'vertical-transfer'
            ? tick.displayFloorId ?? tick.transfer?.currentFloorId ?? leg.fromFloorId
            : null
    };
    this.journeyPhaseTimeline.push(entry);
    this.activeJourneyTimelinePhase = entry;
    this.journeyDebugTraces.push({
      event: 'journey-phase-started',
      generation,
      legIndex: tick.legIndex,
      phase: tick.phase,
      timestamp: now,
      cameraOwner: entry.cameraOwner,
      floorId: entry.floorId
    });
    if (this.journeyDebugTraces.length > 160) this.journeyDebugTraces.shift();
  }

  private resolveVerticalTransferOptions(): VerticalTransferAnimationOptions {
    return applyVerticalTransferReducedMotion(
      normalizeVerticalTransferAnimation(
        this.journeyPlaybackOptions.verticalTransfer,
        DEFAULT_VERTICAL_TRANSFER_ANIMATION
      ),
      this.prefersReducedMotion
    );
  }

  private driveVerticalTransferChoreography(
    leg: VerticalTransferLeg,
    tick: JourneyPlaybackTick,
    generation: number
  ): void {
    const document = this.state.document;
    if (!document) return;

    if (tick.phase === 'connector-arrival' || tick.phase === 'transfer-intro') {
      if (!this.verticalTransferCameraSeed) {
        this.verticalTransferCameraSeed = captureCameraPose(this.camera, this.controls.target);
        this.lastHandoffCaller = 'vertical-transfer.seed';
      }
      // Route cancel: handoff sonrası idle/handoff-required — arrival başlatılmaz
      if (this.routeCamera.currentPhase !== 'idle' && this.routeCamera.currentPhase !== 'handoff-required') {
        this.routeCamera.cancel('floor-change');
      }
      this.journeyOrchestrator.releaseCameraOwner('route', generation);
      this.journeyOrchestrator.setCameraOwner('vertical-transfer', generation);
      this.selectedJourneyConnectorId = leg.connectorId;
      if (leg.connectorType === 'escalator') {
        this.verticalTransferBand = resolveEscalatorBandByConnectorId(document, leg.connectorId);
      }
      if (!this.verticalTransferSkipBoardingChecked) {
        this.verticalTransferSkipBoardingChecked = true;
        if (leg.connectorType === 'escalator' && this.verticalTransferBand) {
          const fromFloor = document.floors.find((item) => item.id === leg.fromFloorId);
          const fromElevation = resolveFloorElevation(fromFloor, { floors: document.floors });
          const boardingPose = computeEscalatorBoardingFocusPose(
            this.verticalTransferBand,
            fromElevation,
            this.verticalTransferCameraSeed
          );
          this.verticalTransferSkipBoardingSettle = shouldSkipBoardingSettle(
            this.verticalTransferCameraSeed,
            boardingPose,
            this.getActiveFloorUnitsPerMeter() ?? 1
          );
        } else {
          // Elevator: handoff seed’ten door-focus’a ölç — yakınsa settle atla
          const placement = resolveConnectorPlacement(document, leg.connectorId);
          const fromFloor = document.floors.find((item) => item.id === leg.fromFloorId);
          const fromElevation = resolveFloorElevation(fromFloor, { floors: document.floors });
          const landing = placement?.approachPoint ?? placement?.modelAnchor ?? [0, 0];
          const landWorld = mapPointToWorld(landing, fromElevation + 0.25);
          const look = new Vector3(Math.sin(0.7) * Math.cos(0.4) * 10, Math.sin(0.4) * 10, Math.cos(0.7) * Math.cos(0.4) * 10);
          const doorPose = {
            position: [landWorld.x + look.x, landWorld.y + look.y, landWorld.z + look.z] as [
              number,
              number,
              number
            ],
            target: [landWorld.x, landWorld.y, landWorld.z] as [number, number, number]
          };
          this.verticalTransferSkipBoardingSettle = shouldSkipBoardingSettle(
            this.verticalTransferCameraSeed,
            doorPose,
            this.getActiveFloorUnitsPerMeter() ?? 1
          );
        }
      }
      // Kaynak katta kal — genel setFloor/stack animasyonu yok
      if (this.state.floorId !== leg.fromFloorId && !this.floorTransition.isPlaying) {
        this.setFloor(leg.fromFloorId, { animate: false, source: 'journey', transition: 'instant' });
      }
      this.disposeRouteGroup();
    }

    if (
      tick.phase === 'vertical-travel' ||
      tick.phase === 'intermediate-floor' ||
      tick.phase === 'transfer-arrival' ||
      tick.phase === 'next-floor-ready' ||
      tick.phase === 'connector-arrival' ||
      tick.phase === 'transfer-intro'
    ) {
      // Escalator: building overview / showAllFloors KULLANMA
      if (this.journeyInOverview && leg.connectorType === 'escalator') {
        this.journeyInOverview = false;
        this.exitAllFloors({ floorId: leg.fromFloorId, animate: false });
      }

      const options = this.resolveVerticalTransferOptions();
      const seed =
        this.verticalTransferCameraSeed ?? captureCameraPose(this.camera, this.controls.target);
      const fromFloor = document.floors.find((item) => item.id === leg.fromFloorId);
      const toFloor = document.floors.find((item) => item.id === leg.toFloorId);
      const fromElevation = resolveFloorElevation(fromFloor, { floors: document.floors });
      const toElevation = resolveFloorElevation(toFloor, { floors: document.floors });

      let sample: VerticalTransferSample;
      if (leg.connectorType === 'escalator') {
        const band =
          this.verticalTransferBand ??
          resolveEscalatorBandByConnectorId(document, leg.connectorId);
        if (!band) return;
        this.verticalTransferBand = band;
        sample = sampleEscalatorTransfer({
          playbackPhase: tick.phase,
          phaseProgress: tick.phaseProgress,
          band: {
            ...band,
            fromFloorId: leg.fromFloorId,
            toFloorId: leg.toFloorId
          },
          fromElevation,
          toElevation,
          connectorType: leg.connectorType,
          options,
          cameraSeed: seed,
          skipBoardingSettle: this.verticalTransferSkipBoardingSettle
        });
        // Direction is already conveyed by the connector icon and semantic cue.
        // Do not draw a cross-floor trajectory: band.centerline is floor-local plan data.
      } else {
        const placement = resolveConnectorPlacement(document, leg.connectorId);
        sample = sampleElevatorTransfer({
          playbackPhase: tick.phase,
          phaseProgress: tick.phaseProgress,
          connectorId: leg.connectorId,
          fromFloorId: leg.fromFloorId,
          toFloorId: leg.toFloorId,
          fromElevation,
          toElevation,
          landingPoint: placement?.approachPoint ?? placement?.modelAnchor ?? [0, 0],
          passedFloorId: tick.transfer?.passedFloorId,
          connectorType: leg.connectorType,
          options,
          cameraSeed: seed,
          skipBoardingSettle: this.verticalTransferSkipBoardingSettle
        });
        // Elevator direction remains semantic/UI-only. A world-space shaft Line caused
        // a thin red ray from the marker to off-screen floors during the transfer.
      }

      this.verticalTransferSample = sample;
      this.updateVerticalTransferOverlay(leg, tick);
      this.applyJourneyTransferFloorVisibility(
        leg.fromFloorId,
        leg.toFloorId,
        sample.fromFloorOpacity,
        sample.toFloorOpacity
      );

      const holdSeedPose =
        this.verticalTransferSkipBoardingSettle &&
        (sample.phase === 'approach-settle' ||
          sample.phase === 'boarding-focus' ||
          sample.phase === 'elevator-arrival' ||
          sample.phase === 'door-shaft-focus');

      if (!holdSeedPose && this.journeyOrchestrator.claimCameraWrite('vertical-transfer', generation)) {
        this.camera.position.copy(sample.cameraPosition);
        this.controls.target.copy(sample.cameraTarget);
        this.camera.up.set(0, 1, 0);
        this.camera.lookAt(this.controls.target);
        syncOrbitControlsPose(this.controls, this.camera, this.controls.target);
        this.cameraDriving = true;
        this.recordCameraHandoffSample({
          poseSource: `vertical-transfer.${sample.phase}`,
          easingProgress: sample.progress,
          requested: {
            position: [sample.cameraPosition.x, sample.cameraPosition.y, sample.cameraPosition.z],
            target: [sample.cameraTarget.x, sample.cameraTarget.y, sample.cameraTarget.z]
          }
        });
      } else if (holdSeedPose) {
        this.recordCameraHandoffSample({
          poseSource: `vertical-transfer.${sample.phase}:hold-seed`,
          easingProgress: sample.progress,
          requested: this.verticalTransferCameraSeed
        });
      }

      this.emitVerticalTransferSemantics(leg, sample, tick);

      if (
        sample.commitTargetFloor &&
        this.verticalTransferCommittedFloor !== leg.toFloorId &&
        (tick.phase === 'transfer-arrival' || tick.phase === 'next-floor-ready')
      ) {
        this.finalizeVerticalTransferToFloor({
          journeyId: this.activeJourney!.id,
          generation,
          connectorId: leg.connectorId,
          fromFloorId: leg.fromFloorId,
          toFloorId: leg.toFloorId
        });
      }

      if (sample.nextLegReady && tick.phase === 'next-floor-ready') {
        this.emit({
          type: 'connector-exit-ready',
          journeyId: this.activeJourney!.id,
          connectorId: leg.connectorId,
          bandId: this.verticalTransferBand?.bandId,
          floorId: leg.toFloorId
        });
        this.journeyOrchestrator.releaseCameraOwner('vertical-transfer', generation);
        this.verticalTransferCameraSeed = null;
        this.restoreJourneyFloorVisibility();
      }
    }
  }

  private emitVerticalTransferSemantics(
    leg: VerticalTransferLeg,
    sample: VerticalTransferSample,
    tick: JourneyPlaybackTick
  ): void {
    if (!this.activeJourney || !sample.cue) return;
    const cue = sample.cue;
    const key = `${tick.phase}:${cue.kind}:${Math.floor(cue.progress * 5)}`;
    if (key === this.verticalTransferCueKey) return;
    this.verticalTransferCueKey = key;
    const targetFloor = this.state.document?.floors.find((item) => item.id === cue.targetFloorId);
    if (cue.kind === 'direction' && tick.phase === 'transfer-intro') {
      this.emit({
        type: 'vertical-transfer-direction-cue',
        journeyId: this.activeJourney.id,
        connectorId: leg.connectorId,
        bandId: cue.bandId,
        connectorType: cue.connectorType,
        direction: cue.direction,
        fromFloorId: cue.fromFloorId,
        toFloorId: cue.toFloorId,
        targetFloorLabel: targetFloor?.label,
        progress: cue.progress
      });
    }
    if (cue.kind === 'direction' && tick.phase === 'connector-arrival') {
      this.emit({
        type: 'connector-approach-started',
        journeyId: this.activeJourney.id,
        connectorId: leg.connectorId,
        bandId: cue.bandId,
        connectorType: cue.connectorType,
        direction: cue.direction,
        fromFloorId: cue.fromFloorId,
        toFloorId: cue.toFloorId
      });
    }
    if (sample.phase === 'boarding-focus') {
      this.emit({
        type: 'connector-boarding-ready',
        journeyId: this.activeJourney.id,
        connectorId: leg.connectorId,
        bandId: this.verticalTransferBand?.bandId,
        connectorType: leg.connectorType,
        direction: leg.direction,
        fromFloorId: leg.fromFloorId,
        toFloorId: leg.toFloorId
      });
    }
    if (tick.phase === 'vertical-travel') {
      this.emit({
        type: 'vertical-transfer-progress',
        journeyId: this.activeJourney.id,
        connectorId: leg.connectorId,
        bandId: cue.bandId,
        connectorType: cue.connectorType,
        direction: cue.direction,
        fromFloorId: cue.fromFloorId,
        toFloorId: cue.toFloorId,
        progress: tick.phaseProgress
      });
    }
  }

  private applyJourneyTransferFloorVisibility(
    fromFloorId: string,
    toFloorId: string,
    fromOpacity: number,
    toOpacity: number
  ): void {
    for (const [floorId, scene] of this.floorScenes) {
      if (floorId === fromFloorId) {
        scene.root.visible = fromOpacity > 0.02;
        scene.root.traverse((obj) => {
          const mesh = obj as Mesh;
          if (mesh.material && 'opacity' in (mesh.material as object)) {
            const mat = mesh.material as { opacity: number; transparent: boolean };
            mat.transparent = true;
            mat.opacity = Math.max(0.05, fromOpacity);
          }
        });
      } else if (floorId === toFloorId) {
        scene.root.visible = toOpacity > 0.02;
        scene.root.traverse((obj) => {
          const mesh = obj as Mesh;
          if (mesh.material && 'opacity' in (mesh.material as object)) {
            const mat = mesh.material as { opacity: number; transparent: boolean };
            mat.transparent = true;
            mat.opacity = Math.max(0.05, toOpacity);
          }
        });
      } else {
        scene.root.visible = false;
      }
    }
  }

  private restoreJourneyFloorVisibility(): void {
    for (const scene of this.floorScenes.values()) {
      scene.root.traverse((obj) => {
        const mesh = obj as Mesh;
        if (mesh.material && 'opacity' in (mesh.material as object)) {
          const mat = mesh.material as { opacity: number; transparent: boolean };
          mat.opacity = 1;
          mat.transparent = false;
        }
      });
    }
    this.applyFloorStackVisibility();
  }

  private refreshPoiMarkerPositions(): void {
    const document = this.state.document;
    if (!document) return;
    for (const visual of this.poiVisuals.values()) {
      const elevation =
        this.options.renderStyle === 'architectural'
          ? this.theme.labelBaseElevation + 0.15
          : 1.55;
      visual.object.position.copy(
        mapPointToWorld(resolvePoiIconAnchor(document, visual.poi), elevation)
      );
    }
  }

  private applyWalkLegRoute(leg: FloorWalkingLeg): void {
    if (!this.activeRoute) return;
    if (this.floorTransition.isPlaying || this.floorDisplayMode !== 'single') return;
    const document = this.state.document;
    let points = [...leg.points];
    let nodeIds = [...leg.nodeIds];
    let endBehavior: RouteCameraEndBehavior = 'arrival-focus';
    // Sonraki vertical leg: ribbon approach → boarding ile bitsin; kamera handoff-required
    if (document && this.activeJourney) {
      const legIndex = this.activeJourney.legs.indexOf(leg);
      const next = legIndex >= 0 ? this.activeJourney.legs[legIndex + 1] : undefined;
      if (next?.kind === 'vertical-transfer') {
        endBehavior = 'handoff-required';
        if (next.connectorType === 'escalator') {
          const band = resolveEscalatorBandByConnectorId(document, next.connectorId);
          if (band) {
            const last = points[points.length - 1];
            const boarding = {
              floorId: leg.floorId,
              position: [...band.boardingPoint] as Point2D
            };
            if (
              !last ||
              Math.hypot(last.position[0] - boarding.position[0], last.position[1] - boarding.position[1]) >
                0.05
            ) {
              if (
                Math.hypot(
                  (last?.position[0] ?? 0) - band.approachPoint[0],
                  (last?.position[1] ?? 0) - band.approachPoint[1]
                ) > 0.08
              ) {
                points.push({ floorId: leg.floorId, position: [...band.approachPoint] as Point2D });
              }
              points.push(boarding);
              nodeIds = [...nodeIds, next.fromNodeId];
            }
          }
        }
      }
    }
    this.walkLegEndBehavior = endBehavior;
    this.routeCameraHandoffPending = false;
    this.routeCameraHandoffReady = false;
    this.verticalTransferSkipBoardingChecked = false;
    this.verticalTransferSkipBoardingSettle = false;
    const snapshot: ActiveRouteSnapshot = {
      ...this.activeRoute,
      result: {
        status: 'success',
        nodeIds,
        points,
        distance: leg.distanceMeters,
        instructions: leg.instructions,
        warnings: this.activeRoute.result.warnings
      }
    };
    this.applyRoute(snapshot, true, {
      skipDestinationFloor: true,
      allowCamera: true,
      endBehavior
    });
  }

  private clearVerticalTransferVisualization(): void {
    this.hideVerticalTransferOverlay();
    if (!this.verticalTransferGroup) return;
    this.verticalTransferGroup.traverse((object) => {
      if (object instanceof Line) {
        object.geometry.dispose();
        (object.material as LineBasicMaterial).dispose();
      }
    });
    this.verticalTransferGroup.removeFromParent();
    this.verticalTransferGroup = null;
  }

  private createVerticalTransferOverlay(): void {
    const overlay = globalThis.document.createElement('div');
    overlay.className = 'wayfinder-transfer-overlay';
    overlay.hidden = true;
    overlay.setAttribute('role', 'status');
    overlay.setAttribute('aria-live', 'polite');
    overlay.innerHTML = `
      <div class="wayfinder-transfer-overlay__heading">
        <span class="wayfinder-transfer-overlay__icon" aria-hidden="true">↟</span>
        <span data-transfer-kind></span>
      </div>
      <div class="wayfinder-transfer-overlay__journey" aria-hidden="true">
        <span class="wayfinder-transfer-overlay__floor" data-transfer-current></span>
        <span class="wayfinder-transfer-overlay__shaft">
          <span class="wayfinder-transfer-overlay__arrow" data-transfer-arrow>↑</span>
        </span>
        <span class="wayfinder-transfer-overlay__floor wayfinder-transfer-overlay__floor--target" data-transfer-target></span>
      </div>
      <p class="wayfinder-transfer-overlay__caption" data-transfer-caption></p>
    `;
    this.verticalTransferOverlay = overlay;
    this.verticalTransferArrow = overlay.querySelector('[data-transfer-arrow]');
    this.verticalTransferCurrentFloor = overlay.querySelector('[data-transfer-current]');
    this.verticalTransferTargetFloor = overlay.querySelector('[data-transfer-target]');
    this.verticalTransferCaption = overlay.querySelector('[data-transfer-caption]');
    this.container.append(overlay);
  }

  private updateVerticalTransferOverlay(leg: VerticalTransferLeg, tick: JourneyPlaybackTick): void {
    const overlay = this.verticalTransferOverlay;
    if (!overlay) return;
    if (
      tick.phase !== 'transfer-intro' &&
      tick.phase !== 'vertical-travel' &&
      tick.phase !== 'intermediate-floor' &&
      tick.phase !== 'transfer-arrival' &&
      tick.phase !== 'next-floor-ready'
    ) {
      this.hideVerticalTransferOverlay();
      return;
    }

    const document = this.state.document;
    const floorLabel = (floorId: string): string =>
      document?.floors.find((floor) => floor.id === floorId)?.label ?? floorId;
    const currentFloorId = tick.transfer?.currentFloorId ??
      (tick.phase === 'transfer-arrival' || tick.phase === 'next-floor-ready'
        ? leg.toFloorId
        : leg.fromFloorId);
    const directionLabel = leg.direction === 'up' ? 'Yukarı çıkılıyor' : 'Aşağı iniliyor';
    const connectorLabel = leg.connectorType === 'escalator'
      ? 'Yürüyen merdiven'
      : leg.connectorType === 'stairs'
        ? 'Merdiven'
        : 'Asansör';

    overlay.hidden = false;
    overlay.dataset.direction = leg.direction;
    overlay.dataset.phase = tick.phase;
    overlay.querySelector<HTMLElement>('[data-transfer-kind]')!.textContent = connectorLabel;
    if (this.verticalTransferArrow) {
      this.verticalTransferArrow.textContent = leg.direction === 'up' ? '↑' : '↓';
    }
    if (this.verticalTransferCurrentFloor) {
      this.verticalTransferCurrentFloor.textContent = floorLabel(currentFloorId);
    }
    if (this.verticalTransferTargetFloor) {
      this.verticalTransferTargetFloor.textContent = floorLabel(leg.toFloorId);
    }
    if (this.verticalTransferCaption) {
      this.verticalTransferCaption.textContent = `${directionLabel} · ${floorLabel(leg.toFloorId)}`;
    }
  }

  private hideVerticalTransferOverlay(): void {
    if (this.verticalTransferOverlay) this.verticalTransferOverlay.hidden = true;
  }

  private finalizeRouteResult(document: MapDocumentV2, result: RouteResult, destinationLabel: string): RouteResult {
    const floors = [...new Set(result.points.map((point) => point.floorId))];
    const navigableByFloor = new Map(
      floors.map((floorId) => [floorId, buildNavigableFloorGeometry(document, floorId)] as const)
    );
    const allowSpaceIds = [
      ...new Set(
        (result.nodeIds ?? [])
          .map((id) => document.routingGraph?.nodes.find((node) => node.id === id)?.spaceId)
          .filter(Boolean) as string[]
      )
    ];

    for (let i = 0; i < result.points.length - 1; i += 1) {
      const a = result.points[i]!;
      const b = result.points[i + 1]!;
      if (a.floorId !== b.floorId) continue;
      const navigable = navigableByFloor.get(a.floorId);
      if (!navigable) continue;
      const allow = [
        document.routingGraph?.nodes.find((node) => node.id === result.nodeIds[i])?.spaceId,
        document.routingGraph?.nodes.find((node) => node.id === result.nodeIds[i + 1])?.spaceId,
        ...allowSpaceIds
      ].filter(Boolean) as string[];
      const check = validateNavigableSegment(a.position, b.position, navigable, {
        allowEntranceSpaceIds: allow,
        sourceStage: 'graph'
      });
      if (!check.valid) {
        return {
          status: 'invalid',
          nodeIds: [],
          points: [],
          distance: 0,
          reason: 'Bu hedef için geçerli rota bulunamadı'
        };
      }
    }

    const protectedIndexes = new Set<number>();
    for (let i = 0; i < result.nodeIds.length; i += 1) {
      const node = document.routingGraph?.nodes.find((item) => item.id === result.nodeIds[i]);
      if (!node) continue;
      if (node.kind === 'entrance' || node.kind === 'connector' || node.kind === 'kiosk') {
        protectedIndexes.add(i);
      }
    }

    const prepared = prepareRoutePolylineDetailed(result.points, {
      navigableByFloor,
      allowEntranceSpaceIds: allowSpaceIds,
      protectedIndexes,
      smoothCornerRadius: 0.4
    });
    if (prepared.stage === 'failed') {
      return {
        status: 'invalid',
        nodeIds: [],
        points: [],
        distance: 0,
        reason: 'Bu hedef için geçerli rota bulunamadı'
      };
    }
    const points = prepared.points;
    const instructions = buildRouteInstructions(
      { points, nodeIds: result.nodeIds, distance: result.distance },
      { destinationLabel }
    );
    return { ...result, points, instructions };
  }

  private applyRoute(
    snapshot: ActiveRouteSnapshot,
    focus: boolean,
    options: {
      skipDestinationFloor?: boolean;
      allowCamera?: boolean;
      emitStarted?: boolean;
      endBehavior?: RouteCameraEndBehavior;
    } = {}
  ): void {
    const hadRoute = Boolean(this.activeRoute);
    if (hadRoute) {
      this.routeCamera.cancel('new-route');
    }
    this.disposeRouteGroup();
    this.activeRoute = snapshot;
    this.routeCameraUserInterrupted = false;
    this.restoringPose = null;
    this.walkLegEndBehavior = options.endBehavior ?? 'arrival-focus';
    this.routeCamera.setEndBehavior(this.walkLegEndBehavior);
    // İlk rota oturumunda kullanıcı kamerasını sakla; yeni rota ara pozisyonu ezmesin
    if (!this.routeSessionPose) {
      this.routeSessionPose = captureCameraPose(this.camera, this.controls.target);
    }

    const layers = this.ensureLayerGroups();
    const elevation = this.options.renderStyle === 'architectural' ? 0.1 : 0.15;
    const appearance = this.viewOptions.route;
    const cameraOpts = appearance.camera;
    const effectiveCamera = applyCameraReducedMotionGuard(
      cameraOpts,
      appearance.animation.respectReducedMotion && this.prefersReducedMotion
    );
    const allowCamera = options.allowCamera !== false && focus;
    const driveCamera =
      allowCamera &&
      effectiveCamera.enabled &&
      effectiveCamera.mode !== 'none' &&
      !this.floorTransition.isPlaying &&
      this.floorDisplayMode === 'single';

    // start-to-end / follow: intro sırasında reveal 0 kalsın
    const deferReveal =
      driveCamera && (effectiveCamera.mode === 'start-to-end' || effectiveCamera.mode === 'follow');

    this.routeAnimator = new RouteAnimator(
      appearance,
      this.prefersReducedMotion,
      {
        onStarted: (payload) => this.emit({ type: 'route-animation-started', ...payload }),
        onPaused: () => this.emit({ type: 'route-animation-paused' }),
        onCompleted: (payload) => this.emit({ type: 'route-animation-completed', ...payload })
      },
      elevation
    );

    // Travel süresiyle reveal senkronu
    if (deferReveal && appearance.animation.reveal === 'draw') {
      const travelMs = computeTravelDurationMs(
        effectiveCamera,
        snapshot.result.distance,
        this.getActiveFloorUnitsPerMeter()
      );
      this.routeAnimator.setOptions(
        {
          ...this.viewOptions.route.animation,
          revealDurationMs: travelMs,
          autoplay: false
        },
        this.prefersReducedMotion
      );
    }

    this.routeAnimator.bindRoute(snapshot.result.points, {
      autoplay: !deferReveal && appearance.animation.autoplay,
      destinationMeta: {
        spaceId: snapshot.destination.spaceId,
        entranceId: snapshot.destination.entranceId,
        floorId: snapshot.destination.floorId
      }
    });
    if (deferReveal) {
      this.routeAnimator.setRevealExternallyDriven(true);
      this.routeAnimator.setExternalRevealProgress(0);
    }

    this.routeGroup = this.routeAnimator.group;
    if (this.routeGroup) layers.routes.add(this.routeGroup);

    // Journey playback: hedef kata atlama YASAK — origin/leg floor orchestrator yönetir
    if (!options.skipDestinationFloor && snapshot.destination.spaceId) {
      const space = this.state.document?.spaces.find((item) => item.id === snapshot.destination.spaceId);
      if (space && this.state.floorId !== space.floorId) this.setFloor(space.floorId, { source: 'api' });
    }

    this.updateMaterials();
    this.applyViewVisibility();
    this.updateRoutingLayerVisibility();
    if (options.emitStarted !== false) {
      this.emit({
        type: 'route-started',
        route: structuredClone(snapshot.result),
        origin: structuredClone(snapshot.origin),
        destination: structuredClone(snapshot.destination)
      });
    }

    if (driveCamera) {
      const generation = this.journeyOrchestrator.activeJourneyGeneration;
      if (generation > 0) {
        this.journeyOrchestrator.setCameraOwner('route', generation);
      }
      this.startRouteCameraForActiveRoute(false);
    }
    this.updateCompassVisibility();
    this.requestRender();
  }

  private startRouteCameraForActiveRoute(replay: boolean): void {
    if (!this.activeRoute) return;
    this.ensureRouteCameraBound();
    if (replay) {
      this.routeAnimator?.restart();
      const cameraOpts = this.viewOptions.route.camera;
      const defer =
        cameraOpts.enabled &&
        (cameraOpts.mode === 'start-to-end' || cameraOpts.mode === 'follow') &&
        !(this.prefersReducedMotion && this.viewOptions.route.animation.respectReducedMotion);
      if (defer) {
        this.routeAnimator?.pause();
        this.routeAnimator?.setRevealExternallyDriven(true);
        this.routeAnimator?.setExternalRevealProgress(0);
      }
    }
    this.routeCamera.setEvents({
      onStarted: (payload) => this.emit({ type: 'route-camera-started', mode: payload.mode }),
      onArrived: (payload) => {
        this.emit({
          type: 'route-camera-arrived',
          destination: {
            ...payload.destination,
            storeId: this.activeRoute?.destination.storeId
          }
        });
        // Vertical handoff walk’larında destination highlight / arrival-focus yok
        if (this.walkLegEndBehavior === 'handoff-required') return;
        this.highlightRouteDestination();
        if (this.journeyPlayback.isActive && this.journeyPlayback.currentPhase === 'walking' && !this.journeyWalkNotified) {
          this.journeyWalkNotified = true;
          this.journeyPlayback.notifyWalkLegComplete();
        }
      },
      onHandoffRequired: () => {
        this.lastHandoffCaller = 'route-camera.onHandoffRequired';
        this.beginCameraHandoffRecording(2500);
        this.recordCameraHandoffSample({
          poseSource: 'route-camera.onHandoffRequired',
          easingProgress: 1,
          requested: null
        });
        // notifyWalkLegComplete Frame N+1 completeRouteToVerticalHandoff’ta
        this.routeCameraHandoffPending = true;
        this.journeyOrchestrator.releaseCameraOwner('route');
      },
      onInterrupted: (payload) => {
        this.routeCameraUserInterrupted = payload.reason === 'user-input' || payload.reason === 'floor-change';
        this.routeCameraHandoffPending = false;
        this.emit({ type: 'route-camera-interrupted', reason: payload.reason });
        if (payload.reason === 'user-input' && this.journeyPlayback.isActive) {
          this.journeyPlayback.interrupt();
          this.journeyOrchestrator.markPaused(this.journeyOrchestrator.activeJourneyGeneration);
          this.journeyOrchestrator.setCameraOwner('user');
        }
      }
    });
    const started = this.routeCamera.play(this.camera, this.controls.target);
    if (started) {
      this.framedBounds = null;
      // Damping artığını temizle; kamera pose’unu anlık değiştirme
      syncOrbitControlsPose(this.controls, this.camera, this.controls.target);
    } else if (this.viewOptions.route.camera.enabled && this.viewOptions.route.camera.mode !== 'none') {
      // play başarısız ama kamera isteniyorsa yumuşak overview (none modunda asla)
      this.focusRouteOverviewLegacy();
    }
    this.requestRender();
  }

  private ensureRouteCameraBound(): void {
    if (!this.activeRoute) return;
    const elevation = this.options.renderStyle === 'architectural' ? 0.1 : 0.15;
    const direction =
      this.options.renderStyle === 'architectural'
        ? new Vector3(...this.theme.cameraDirection)
        : new Vector3(0.7, 1, 1);
    const routeBounds = this.buildRouteBounds(this.activeRoute);
    const destBounds = this.buildDestinationBounds(this.activeRoute);
    this.routeCamera.bind({
      points: this.activeRoute.result.points,
      elevation,
      destination: {
        label: this.activeRoute.destination.label,
        nodeId: this.activeRoute.destination.nodeId,
        spaceId: this.activeRoute.destination.spaceId,
        poiId: this.activeRoute.destination.poiId,
        bounds: destBounds
      },
      options: this.viewOptions.route.camera,
      respectReducedMotion: this.viewOptions.route.animation.respectReducedMotion,
      prefersReducedMotion: this.prefersReducedMotion,
      routeBounds,
      cameraDirection: direction,
      viewportWidth: this.container.clientWidth,
      viewportHeight: this.container.clientHeight,
      routeDistancePlanUnits: this.activeRoute.result.distance,
      unitsPerMeter: this.getActiveFloorUnitsPerMeter(),
      endBehavior: this.walkLegEndBehavior
    });
  }

  private getActiveFloorUnitsPerMeter(): number | undefined {
    const floorId = this.state.floorId;
    const floor = this.state.document?.floors.find((item) => item.id === floorId);
    return floor?.unitsPerMeter;
  }

  /** Aktif rota varken hız/yakınlık değişimi — geometry yeniden üretilmez. */
  private applyLiveCameraOptions(): void {
    this.routeCamera.setOptions(
      this.viewOptions.route.camera,
      this.prefersReducedMotion,
      this.viewOptions.route.animation.respectReducedMotion
    );
    if (!this.activeRoute) return;
    const travelMs = this.routeCamera.getResolvedTravelDurationMs();
    // Reveal süresini kamera travel ile senkron tut (yeniden başlatmadan)
    if (
      this.routeAnimator &&
      this.viewOptions.route.animation.reveal === 'draw' &&
      this.routeCamera.isPlaying
    ) {
      this.routeAnimator.setOptions(
        {
          ...this.viewOptions.route.animation,
          revealDurationMs: travelMs
        },
        this.prefersReducedMotion
      );
      this.routeAnimator.setRevealExternallyDriven(true);
    }
  }

  private buildRouteBounds(snapshot: ActiveRouteSnapshot): Box3 {
    const bounds = new Box3();
    for (const point of snapshot.result.points) {
      bounds.expandByPoint(mapPointToWorld(point.position, 0.2));
    }
    const kiosk = this.getActiveKiosk();
    if (kiosk) bounds.expandByPoint(mapPointToWorld(kiosk.position, 1.2));
    const document = this.state.document;
    const destNode = document?.routingGraph?.nodes.find((node) => node.id === snapshot.destination.nodeId);
    if (destNode) bounds.expandByPoint(mapPointToWorld(destNode.position, 0.6));
    if (!bounds.isEmpty()) {
      const size = bounds.getSize(new Vector3());
      bounds.expandByVector(new Vector3(Math.max(2.5, size.x * 0.18), 1.2, Math.max(2.5, size.z * 0.18)));
    }
    return bounds;
  }

  private buildDestinationBounds(snapshot: ActiveRouteSnapshot): Box3 {
    const bounds = new Box3();
    const document = this.state.document;
    const destNode = document?.routingGraph?.nodes.find((node) => node.id === snapshot.destination.nodeId);
    if (destNode) {
      bounds.expandByPoint(mapPointToWorld(destNode.position, 0.15));
      bounds.expandByPoint(mapPointToWorld(destNode.position, 1.1));
    }
    if (snapshot.destination.entrancePoint) {
      bounds.expandByPoint(mapPointToWorld(snapshot.destination.entrancePoint, 0.15));
      bounds.expandByPoint(mapPointToWorld(snapshot.destination.entrancePoint, 1.0));
    }
    if (snapshot.destination.spaceId) {
      const visual = this.visuals.get(snapshot.destination.spaceId);
      if (visual) bounds.expandByObject(visual.group);
      else {
        const space = document?.spaces.find((item) => item.id === snapshot.destination.spaceId);
        if (space) {
          for (const point of space.polygon) bounds.expandByPoint(mapPointToWorld(point, 0.2));
          for (const point of space.polygon) bounds.expandByPoint(mapPointToWorld(point, 1.0));
        }
      }
    }
    if (snapshot.destination.poiId) {
      const poiVisual = this.poiVisuals.get(snapshot.destination.poiId);
      if (poiVisual) {
        bounds.expandByPoint(poiVisual.object.position.clone());
        const pad = new Vector3(1.4, 0.6, 1.4);
        bounds.expandByVector(pad);
      }
    }
    const last = snapshot.result.points[snapshot.result.points.length - 1];
    if (last) bounds.expandByPoint(mapPointToWorld(last.position, 0.3));
    // Final route segment (son birkaç nokta)
    const pts = snapshot.result.points;
    if (pts.length >= 2) {
      const a = pts[pts.length - 2]!;
      const b = pts[pts.length - 1]!;
      bounds.expandByPoint(mapPointToWorld(a.position, 0.2));
      bounds.expandByPoint(mapPointToWorld(b.position, 0.2));
    }
    if (bounds.isEmpty() && destNode) {
      const p = mapPointToWorld(destNode.position, 0.5);
      bounds.setFromCenterAndSize(p, new Vector3(4, 2, 4));
    }
    return bounds;
  }

  private focusRouteOverviewLegacy(): void {
    if (!this.activeRoute) return;
    const bounds = this.buildRouteBounds(this.activeRoute);
    if (bounds.isEmpty()) return;
    const direction =
      this.options.renderStyle === 'architectural'
        ? new Vector3(...this.theme.cameraDirection)
        : new Vector3(0.7, 1, 1);
    this.frameBounds(bounds, direction, this.viewOptions.route.camera.routePadding);
  }

  private highlightRouteDestination(): void {
    if (!this.activeRoute?.destination.spaceId) return;
    const space = this.state.document?.spaces.find((item) => item.id === this.activeRoute?.destination.spaceId);
    if (!space) return;
    this.focusedSpaceId = space.id;
    this.state.selectedSpaceId = space.id;
    this.updateMaterials();
    this.updateLabelLod(true);
  }

  private beginPoseRestore(pose: CameraPose, durationMs?: number): void {
    this.restoringPose = {
      from: captureCameraPose(this.camera, this.controls.target),
      to: pose,
      elapsed: 0,
      duration: this.prefersReducedMotion ? 1 : (durationMs ?? 650)
    };
    this.framedBounds = null;
    this.requestRender();
  }

  private createCompassControl(): void {
    if (typeof document === 'undefined') return;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'wayfinder-compass';
    btn.setAttribute('aria-label', 'Haritayı kuzeye döndür');
    btn.hidden = true;
    const needle = document.createElement('span');
    needle.className = 'wayfinder-compass__needle';
    needle.setAttribute('aria-hidden', 'true');
    needle.textContent = 'N';
    btn.append(needle);
    btn.addEventListener('click', () => {
      if (this.destroyed) return;
      this.setRouteOrientation('north-up');
      this.suspendRouteOrientation();
      if (this.activeRoute) this.focusRouteOverview();
    });
    this.container.append(btn);
    this.compassEl = btn;
    this.compassNeedle = needle;
  }

  private updateCompassVisibility(): void {
    if (!this.compassEl) return;
    const show =
      Boolean(this.activeRoute) &&
      this.viewOptions.route.camera.enabled &&
      this.viewOptions.route.camera.mode !== 'none';
    this.compassEl.hidden = !show;
  }

  private updateCompassNeedle(): void {
    if (!this.compassNeedle || !this.compassEl || this.compassEl.hidden) return;
    const deg = this.routeCamera.getCompassRotationDegrees(this.camera, this.controls.target);
    this.compassNeedle.style.transform = `rotate(${deg}deg)`;
  }

  private failRoute(
    reason: string,
    destination: ActiveRouteSnapshot['destination'] | { type: 'store' | 'poi' | 'node'; storeId?: string; poiId?: string; nodeId?: string; label?: string }
  ): RouteResult {
    if (this.activeRoute || this.activeJourney || this.routeGroup) this.clearRoute();
    this.routeAlternatives = [];
    this.emit({ type: 'route-failed', reason, destination });
    return { status: 'invalid', nodeIds: [], points: [], distance: 0, reason };
  }

  private disposeRouteGroup(): void {
    this.cameraDriving = false;
    this.routeAnimator?.setRevealExternallyDriven(false);
    if (this.routeAnimator) {
      this.routeAnimator.dispose();
      this.routeAnimator = null;
    } else if (this.routeGroup) {
      const dispose = this.routeGroup.userData.dispose as (() => void) | undefined;
      if (dispose) dispose();
      else {
        this.routeGroup.traverse((object) => {
          if (object instanceof Mesh) {
            object.geometry.dispose();
            if (Array.isArray(object.material)) object.material.forEach((m) => m.dispose());
            else (object.material as MeshStandardMaterial).dispose();
          }
        });
      }
      this.routeGroup.removeFromParent();
    }
    this.routeGroup = null;
    this.layerGroups?.routes.clear();
  }
}

function documentOwnerLabel(): HTMLDivElement {
  const element = document.createElement('div');
  element.className = 'wayfinder-kiosk-label';
  return element;
}

/**
 * Programatik kamera pose sonrası OrbitControls spherical state’ini senkronla.
 * Damping artığını public API ile temizler (private alanlara erişmez).
 * Kullanıcı `start` eventi üretmez.
 */
function syncOrbitControlsPose(
  controls: OrbitControls,
  camera: PerspectiveCamera,
  target: Vector3
): void {
  const posX = camera.position.x;
  const posY = camera.position.y;
  const posZ = camera.position.z;
  const tx = target.x;
  const ty = target.y;
  const tz = target.z;
  const damping = controls.enableDamping;
  controls.enableDamping = false;
  controls.update();
  camera.position.set(posX, posY, posZ);
  target.set(tx, ty, tz);
  controls.target.copy(target);
  camera.up.set(0, 1, 0);
  camera.lookAt(target);
  controls.update();
  controls.enableDamping = damping;
}
