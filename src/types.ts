import type { ArchitecturalTheme } from './architectural-theme';
import type { PartialArchitecturalViewOptions } from './architectural-view-options';
import type { FloorArchitecturalDefaults, SpaceArchitecturalOverrides } from './architectural-overrides';
import type {
  FloorStackMode,
  FloorTransitionDirection,
  FloorTransitionMode,
  PartialFloorTransitionOptions
} from './floor-transition-options';
import type { FloorTransitionPhase } from './floor-transition';
import type { MapConnector, MapPoi } from './poi-types';
import type { ActiveRouteSnapshot, MapKiosk, RoutingGraph } from './routing-types';
import type { RouteFlowAnimation, RouteRevealAnimation } from './route-animation-options';
import type { RouteCameraInterruptReason, RouteCameraMode } from './route-camera-options';

export type { MapConnector, MapPoi, PoiType, ConnectorKind, PoiCategory } from './poi-types';
export type { FloorArchitecturalDefaults, SpaceArchitecturalOverrides } from './architectural-overrides';
export type {
  ActiveRouteSnapshot,
  FindRouteOptions,
  MapKiosk,
  RouteEdge,
  RouteNode,
  RouteNodeKind,
  RoutePoint,
  RouteResult,
  RoutingGraph
} from './routing-types';
export type Point2D = readonly [x: number, y: number];
export interface PolygonGeometry { outer: readonly Point2D[]; holes: readonly (readonly Point2D[])[] }
export interface MapCategory { id: string; label: string; color: string }
export interface MapBuilding { id: string; venueId: string; label: string }
export interface MapFloor {
  id: string;
  buildingId: string;
  label: string;
  level: number;
  /** World Y elevation (plan birimi). Varsa level×floorHeight yerine kullanılır. */
  elevation?: number;
  /** Kat arası yükseklik (metre); unitsPerMeter ile plan birimine çevrilir. */
  floorHeight?: number;
  unitsPerMeter?: number;
  /** Kalıcı kat mimari varsayılanları (önizleme label/shadow değil). */
  architectural?: FloorArchitecturalDefaults;
}
export interface FloorGeometry { floorId: string; footprint: PolygonGeometry; voids: readonly PolygonGeometry[]; generatedFallback?: boolean }
export type FloorSurfaceType = 'walkable'|'common-area'|'restricted'|'outdoor'|'service';
export interface FloorSurface { id:string; floorId:string; type:FloorSurfaceType; geometry:PolygonGeometry; materialKey?:string }
export type MapWallType='unit-boundary'|'structural'|'railing'|'partition';
export interface MapWall { id:string; floorId:string; points:readonly Point2D[]; height:number; thickness:number; type:MapWallType }
export type SpaceEntranceRole = 'main' | 'secondary' | 'accessible' | 'service';
export type SpaceEntranceOperationalState = 'open' | 'closed';
/**
 * Mağaza/space routing hedefi. Centroid değil; koridor tarafındaki giriş.
 * `routeNodeId` aynı kattaki corridor entrance node’una işaret eder.
 */
export interface SpaceEntrance {
  id: string;
  point: Point2D;
  /** Aynı kattaki routing graph entrance/path node. */
  routeNodeId?: string;
  role?: SpaceEntranceRole;
  accessible?: boolean;
  operationalState?: SpaceEntranceOperationalState;
}
/** @deprecated SpaceEntrance tercih edin — geriye uyum alias. */
export type MapSpaceEntrance = SpaceEntrance;
export interface MapSpace {
  id:string;
  floorId:string;
  type?:string;
  storeId?:string;
  externalStoreId?:string;
  label:string;
  categoryId:string;
  polygon:readonly Point2D[];
  geometry?:PolygonGeometry;
  /**
   * Legacy kütle/extrude yüksekliği (V1 / legacy-blocks).
   * Architectural unit duvar yüksekliği için `architectural.wallHeight` kullanın.
   */
  height:number;
  labelPoint?:Point2D;
  entrances?:readonly SpaceEntrance[];
  architectural?: SpaceArchitecturalOverrides;
}
interface MapDocumentBase { mapId:string; venueId:string; buildings:readonly MapBuilding[]; floors:readonly MapFloor[]; spaces:readonly MapSpace[]; categories:readonly MapCategory[] }
export interface MapDocumentV1 extends MapDocumentBase { schemaVersion:'1.0' }
export interface MapDocumentV2 extends MapDocumentBase {
  schemaVersion:'2.0';
  floorGeometries:readonly FloorGeometry[];
  surfaces:readonly FloorSurface[];
  walls:readonly MapWall[];
  /** Görsel POI işaretleri; yoksa space.type’dan türetilir. */
  pois?: readonly MapPoi[];
  /** Katlar arası routing bağlantıları; yoksa elevator/stairs POI’lerinden türetilir. */
  connectors?: readonly MapConnector[];
  /** Yürünebilir koridor graph’ı; UI state yazılmaz. */
  routingGraph?: RoutingGraph;
  /** Fiziksel kiosk başlangıç noktaları. */
  kiosks?: readonly MapKiosk[];
}
export type MapDocument=MapDocumentV1|MapDocumentV2;
export interface MapMigrationWarning { code:'generated-fallback-footprint'; floorId:string; message:string }
export interface NormalizedMapDocument { document:MapDocumentV2; warnings:readonly MapMigrationWarning[] }
export interface MapFilter { categoryIds?:readonly string[] }
export interface FloorTransitionEventPayload {
  fromFloorId: string;
  toFloorId: string;
  direction: FloorTransitionDirection;
  progress: number;
  phase?: FloorTransitionPhase;
  mode?: FloorTransitionMode;
}

export type WayfinderEvent=
  | { type:'loaded'; mapId:string }
  | { type:'floor-changed'; floorId:string; source?: 'user' | 'journey' | 'api' | 'overview' }
  | { type:'filter-changed'; filter:MapFilter|null }
  | { type:'selection-changed'; spaceId:string|null; storeId:string|null }
  | { type:'poi-selected'; poiId:string; poiType:string; floorId:string }
  | { type:'kiosk-selected'; kioskId:string }
  | { type: 'floor-transition-started'; fromFloorId: string; toFloorId: string; direction: FloorTransitionDirection; progress: number; phase?: FloorTransitionPhase; mode?: FloorTransitionMode }
  | { type: 'floor-transition-progress'; fromFloorId: string; toFloorId: string; direction: FloorTransitionDirection; progress: number; phase?: FloorTransitionPhase; mode?: FloorTransitionMode }
  | { type: 'floor-transition-completed'; fromFloorId: string; toFloorId: string; direction: FloorTransitionDirection; progress: number; phase?: FloorTransitionPhase; mode?: FloorTransitionMode }
  | { type: 'floor-transition-interrupted'; fromFloorId: string; toFloorId: string; direction: FloorTransitionDirection; progress: number; phase?: FloorTransitionPhase; mode?: FloorTransitionMode }
  | { type: 'floor-overview-opened'; floorIds: string[]; locationFloorId?: string | null; activeFloorId?: string | null }
  | { type: 'floor-overview-closed'; floorId: string }
  | { type: 'floor-overview-hover-changed'; floorId: string | null }
  | {
      type: 'floor-overview-floor-selected';
      floorId: string;
      locationFloorId?: string | null;
      activeFloorId?: string | null;
    }
  | {
      type: 'floor-overview-location-highlighted';
      locationFloorId: string;
      activeFloorId: string | null;
    }
  | {
      type: 'current-location-changed';
      floorId: string | null;
      point: Point2D | null;
      source: 'kiosk' | 'device' | 'manual' | null;
      locationFloorId: string | null;
      activeFloorId: string | null;
    }
  | {
      type: 'route-started';
      route: ActiveRouteSnapshot['result'];
      origin: ActiveRouteSnapshot['origin'];
      destination: ActiveRouteSnapshot['destination'];
    }
  | {
      type: 'route-failed';
      reason: string;
      destination: ActiveRouteSnapshot['destination'] | { type: 'store' | 'poi' | 'node'; storeId?: string; poiId?: string; nodeId?: string; label?: string };
    }
  | { type: 'route-cleared' }
  | {
      type: 'route-journey-started';
      journey: import('./route-journey-types').RouteJourney;
      verticalRouting?: import('./vertical-routing-policy').VerticalConnectorSelection;
    }
  | {
      type: 'vertical-route-policy-changed';
      policy: import('./vertical-routing-policy').VerticalRoutingPolicy;
    }
  | {
      type: 'route-alternatives-calculated';
      alternatives: import('./vertical-routing-policy').RouteAlternativeSummary[];
    }
  | {
      type: 'route-leg-started';
      journeyId: string;
      legIndex: number;
      kind: string;
    }
  | {
      type: 'route-leg-completed';
      journeyId: string;
      legIndex: number;
      kind: string;
    }
  | {
      type: 'vertical-transfer-started';
      journeyId: string;
      connectorId: string;
      fromFloorId: string;
      toFloorId: string;
      bandId?: string;
      connectorType?: string;
      direction?: 'up' | 'down';
    }
  | {
      type: 'connector-approach-started';
      journeyId: string;
      connectorId: string;
      bandId?: string;
      connectorType: string;
      direction: 'up' | 'down';
      fromFloorId: string;
      toFloorId: string;
    }
  | {
      type: 'connector-boarding-ready';
      journeyId: string;
      connectorId: string;
      bandId?: string;
      connectorType: string;
      direction: 'up' | 'down';
      fromFloorId: string;
      toFloorId: string;
    }
  | {
      type: 'vertical-transfer-direction-cue';
      journeyId: string;
      connectorId: string;
      bandId?: string;
      connectorType: string;
      direction: 'up' | 'down';
      fromFloorId: string;
      toFloorId: string;
      targetFloorLabel?: string;
      progress: number;
    }
  | {
      type: 'vertical-transfer-progress';
      journeyId: string;
      connectorId: string;
      bandId?: string;
      connectorType: string;
      direction: 'up' | 'down';
      fromFloorId: string;
      toFloorId: string;
      progress: number;
    }
  | {
      type: 'vertical-transfer-floor-passed';
      journeyId: string;
      connectorId: string;
      floorId: string;
      floorLabel?: string;
      direction: 'up' | 'down';
      isStop: boolean;
      progress: number;
    }
  | {
      type: 'vertical-transfer-arrived';
      journeyId: string;
      floorId: string;
      connectorId: string;
      bandId?: string;
      targetFloorLabel?: string;
    }
  | {
      type: 'connector-exit-ready';
      journeyId: string;
      connectorId: string;
      bandId?: string;
      floorId: string;
    }
  | { type: 'route-journey-paused'; journeyId: string; phase: string }
  | { type: 'route-journey-resumed'; journeyId: string; phase: string }
  /**
   * Journey tamamlandı.
   * Yayın zamanı: final leg tamamlandı + final ribbon entrance’a ulaştı +
   * destination space selection uygulandı + arrival camera başladı/tamamlandı.
   * payload.journeyId ile aktif journey eşleşir; destination spaceId selection-changed
   * ile ayrıca gelir.
   */
  | { type: 'route-journey-completed'; journeyId: string }
  | {
      type: 'route-journey-failed';
      reason: import('./route-journey-types').RouteJourneyFailureReason;
      message: string;
      destination?: ActiveRouteSnapshot['destination'] | { type: 'store' | 'poi' | 'node'; storeId?: string; poiId?: string; nodeId?: string; label?: string };
    }
  | { type: 'route-animation-started'; reveal: RouteRevealAnimation; flow: RouteFlowAnimation }
  | { type: 'route-animation-paused' }
  | { type: 'route-animation-completed'; phase: 'reveal' }
  | { type: 'route-camera-started'; mode: RouteCameraMode }
  | {
      type: 'route-camera-arrived';
      destination: {
        label: string;
        nodeId: string;
        spaceId?: string;
        poiId?: string;
        storeId?: string;
      };
    }
  | { type: 'route-camera-interrupted'; reason: RouteCameraInterruptReason };
export type WayfinderEventListener=(event:WayfinderEvent)=>void;
export interface WayfinderCameraFitOptions {
  /**
   * İlk yükleme / resetCamera bounding-sphere padding çarpanı.
   * Daha düşük = harita viewport’ta daha büyük (ör. 0.92 ≈ %75–85 doluluk).
   */
  initialFitPadding?: number;
  /** Fit sonrası kamera mesafesi üst sınırı (plan birimi). */
  maxInitialDistance?: number;
}

export interface WayfinderInteractionOptions {
  /** Kullanıcı mağaza tıklamasında yumuşak kamera odağı. Varsayılan true. */
  focusOnSpaceClick?: boolean;
  /** Odak animasyonu süresi (ms). */
  spaceFocusDurationMs?: number;
  /** Odak zoom padding çarpanı — daha düşük = daha yakın. */
  spaceFocusZoom?: number;
  /** Mouse tıklama hareket eşiği (px). */
  clickMovementThresholdPx?: number;
}

export interface WayfinderOptions {
  backgroundColor?: string | number;
  selectedColor?: string | number;
  floorColor?: string | number;
  wallColor?: string | number;
  walkableColor?: string | number;
  renderStyle?: 'architectural' | 'legacy-blocks';
  architectural?: Partial<ArchitecturalTheme>;
  /** SDK defaults → tenantTheme → viewOptions → runtime setViewOptions / setRouteAnimation */
  tenantTheme?: PartialArchitecturalViewOptions;
  viewOptions?: PartialArchitecturalViewOptions;
  /** Kat geçiş / stack görünümü — tenantTheme ile birleştirilebilir. */
  floorTransition?: PartialFloorTransitionOptions;
  /** Tüm Katlar / bina overview — MapDocument’e yazılmaz. */
  floorOverview?: import('./floor-overview-options').PartialFloorOverviewOptions;
  enableShadows?: boolean;
  camera?: WayfinderCameraFitOptions;
  interaction?: WayfinderInteractionOptions;
  /** CMS/tenant defaults; overridden by routingOptions and each route request. */
  tenantRoutingOptions?: import('./vertical-routing-policy').VerticalRoutingOptions;
  /** Instance-level route configuration; never written into MapDocument. */
  routingOptions?: import('./vertical-routing-policy').VerticalRoutingOptions;
  tenantRoutingRules?: import('./vertical-routing-policy').TenantVerticalRoutingRules;
}

export type { FloorStackMode, FloorTransitionDirection, FloorTransitionMode, PartialFloorTransitionOptions };
