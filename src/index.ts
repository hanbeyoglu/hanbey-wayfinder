export { WayfinderMap } from './wayfinder-map';
export type { JourneyPhaseTimelineEntry, RouteOptions } from './wayfinder-map';
export { DebugObjectRegistry, VisibleLineCaptureRecorder, inventorySceneLines } from './scene-line-inventory';
export type {
  DebugRegistrySnapshotEntry,
  LineLifecycleTimelineEntry,
  SceneLineCoordinateSpace,
  SceneLineInventoryEntry,
  SceneLineObjectType,
  SuspiciousLineReason,
  VisibleLineCapture
} from './scene-line-inventory';
export { normalizeMapDocument, migrateMapDocumentV1ToV2 } from './map-document';
export { MapState } from './map-state';
export { MapValidationError, validateMapDocument, validatePolygon } from './validation';
export { DEFAULT_ARCHITECTURAL_THEME, DEFAULT_FACILITY_THEME, resolveArchitecturalTheme } from './architectural-theme';
export {
  resolveArchitecturalObjectKind,
  usesFacilityModel,
  usesRetailUnitRender,
  usesServiceRoomRender
} from './architectural-object-kind';
export type { ArchitecturalObjectKind } from './architectural-object-kind';
export { buildStorefrontWallSegments, entranceFacesOutward } from './storefront-walls';
export type { WallSegment, StorefrontOpeningResult } from './storefront-walls';
export {
  resolveStairGeometry,
  resolveEscalatorBankGeometry,
  resolveConnectorHeading,
  resolveUShapedStairLayout,
  resolveStairGuardVisibility,
  resolveStairRailingSegments,
  resolveEscalatorBankLayout,
  stairStepCount,
  CUTAWAY_LIMITS
} from './vertical-connector-geometry';
export type {
  StairLayout,
  VerticalConnectorGeometry,
  EscalatorBankGeometry,
  VerticalConnectorDisplayMode,
  ResolvedRailingSegment,
  Point3
} from './vertical-connector-geometry';
export { buildFacilityModel, facilityMarkerElevation } from './facility-geometry';
export type { FacilityThemeColors, FacilityBuildOptions, StairGuardStyle } from './facility-geometry';
export {
  DEFAULT_ARCHITECTURAL_VIEW_OPTIONS,
  mergeViewOptions,
  VIEW_PRESETS,
  viewOptionsForWallMode,
  resolveWallMode,
  shadowMapSizeForQuality
} from './architectural-view-options';
export { declutterLabels, isValidSpacePolygon, classifyLabelKind } from './architectural-geometry';
export { BUILTIN_ICONS, IconRegistry, createIconSvgElement } from './icons';
export { layoutPoiMarkers } from './poi-layout';
export { resolveDocumentPois, resolveDocumentConnectors, poiTypeVisible } from './poi-resolve';
export {
  defaultIconNameForPoi,
  defaultPoiCaption,
  defaultPoiColor,
  isPoiSpaceType,
  normalizePoiType,
  poiCategory
} from './poi-types';
export type { ArchitecturalTheme } from './architectural-theme';
export type {
  ArchitecturalViewOptions,
  PartialArchitecturalViewOptions,
  RoofMode,
  LabelMode,
  PoiLabelMode,
  WallMode,
  ShadowQuality,
  ViewPresetId
} from './architectural-view-options';
export type { WayfinderIconDefinition, WayfinderIconName } from './icons';
export type { MapConnector, MapPoi, PoiType, ConnectorKind, PoiCategory } from './poi-types';
export {
  sanitizeFloorArchitectural,
  sanitizeSpaceArchitectural,
  resolveUnitWallHeight,
  resolveUnitWallThickness,
  resolveSpaceRoofMode,
  ARCH_WALL_HEIGHT_MIN,
  ARCH_WALL_HEIGHT_MAX,
  ARCH_WALL_THICKNESS_MIN,
  ARCH_WALL_THICKNESS_MAX
} from './architectural-overrides';
export { resolveUnitBaseColor, softenUnitRoofColor } from './unit-color';
export type { SemanticRenderRole } from './unit-color';
export type { FloorArchitecturalDefaults, SpaceArchitecturalOverrides } from './architectural-overrides';
export { findRoute, validateRoutingGraphShape } from './routing';
export { resolveStoreDestination, resolvePoiDestination, resolveSpaceRouteDestination } from './route-destination';
export type {
  DestinationResolution,
  ResolvedRouteDestination,
  ResolveSpaceRouteDestinationOptions,
  ResolveSpaceRouteDestinationResult
} from './route-destination';
export {
  auditSpaceEntrances,
  normalizeDocumentSpaceEntrances,
  normalizeSpaceEntrance,
  validatePortalSegment,
  isVisitorRetailSpace
} from './space-entrance';
export type { SpaceEntranceAudit, SpaceEntranceIssue, SpaceEntranceIssueCode } from './space-entrance';
export { prepareRoutePolyline, prepareRoutePolylineDetailed } from './route-polyline';
export { buildRouteInstructions, formatRouteDistance, summarizeRouteInstructions } from './route-instructions';
export { auditRoutingGraph, activeWalkableGraph } from './routing-audit';
export {
  buildNavigableFloorGeometry,
  validateNavigableSegment,
  auditRenderedRouteRibbon,
  resolveRequiredClearance,
  DEFAULT_NAVIGABLE_CLEARANCE
} from './navigable-geometry';
export type {
  NavigableFloorGeometry,
  NavigableBlockedPolygon,
  SegmentValidationResult,
  NavigableClearanceOptions
} from './navigable-geometry';
export {
  resolveConnectorPlacement,
  resolveEscalatorConnectorPlacement,
  resolvePoiIconAnchor
} from './connector-placement';
export type { ResolvedConnectorPlacement } from './connector-placement';
export {
  resolveEscalatorBand,
  resolveEscalatorBandByConnectorId,
  resolveEscalatorPoiIconAnchor,
  moveAlongDirection,
  MAX_ICON_BOARDING_DIST,
  DEFAULT_ICON_CORRIDOR_OFFSET
} from './escalator-band';
export type { ResolvedEscalatorBand } from './escalator-band';
export {
  DEFAULT_VERTICAL_TRANSFER_ANIMATION,
  normalizeVerticalTransferAnimation,
  applyVerticalTransferReducedMotion
} from './vertical-transfer-options';
export type {
  FloorTransitionContext,
  VerticalTransferAnimationOptions,
  PartialVerticalTransferAnimationOptions,
  EscalatorTransferPhase,
  ElevatorTransferPhase,
  VerticalTransferSemanticCue
} from './vertical-transfer-options';
export {
  sampleEscalatorTransfer,
  sampleElevatorTransfer,
  mapPlaybackPhaseToEscalatorPhase,
  assertMonotonicElevation,
  computeEscalatorBoardingFocusPose
} from './vertical-transfer-controller';
export type { VerticalTransferSample } from './vertical-transfer-controller';
export {
  shouldSkipBoardingSettle,
  measureCameraPoseDelta,
  hasDuplicateDecelerationPeaks,
  cameraSpeedFromTimeline,
  DEFAULT_BOARDING_SETTLE_SKIP_THRESHOLDS
} from './route-camera-handoff';
export type {
  RouteCameraEndBehavior,
  CameraPoseDelta,
  CameraHandoffTimelineEntry,
  CameraPoseNearThresholds
} from './route-camera-handoff';
export { auditMultiFloorRouting, auditVerticalRoutingPolicies } from './routing-multifloor-audit';
export type { VerticalPolicyReachability } from './routing-multifloor-audit';
export {
  planRouteJourney,
  planRouteJourneyWithAlternatives,
  buildMultiFloorRoutingGraph,
  buildVerticalRouteEdges,
  journeyFlattenedPoints,
  shaftIdForConnector,
  servedFloorsForConnector
} from './vertical-routing';
export {
  DEFAULT_VERTICAL_ROUTING_POLICY,
  DEFAULT_VERTICAL_COSTS,
  allowedTypesForMode,
  resolveVerticalRoutingPolicy,
  resolveVerticalRoutingCosts,
  resolveEligibleVerticalConnectors,
  verticalTransferSeconds
} from './vertical-routing-policy';
export type {
  VerticalConnectorType,
  VerticalRoutingMode,
  VerticalSelectionStrategy,
  VerticalRoutingPolicy,
  VerticalRoutingCosts,
  VerticalRoutingOptions,
  TenantVerticalRoutingRules,
  ConnectorEligibilityReason,
  ConnectorEligibilityDecision,
  EligibleConnectorResult,
  JourneyCostBreakdown,
  RouteAlternativeSummary,
  VerticalConnectorSelection
} from './vertical-routing-policy';
export { RouteJourneyPlaybackController } from './route-journey-playback';
export { buildJourneySemanticInstructions, journeyHasMultipleFloors } from './route-journey-instructions';
export {
  buildPlannedRouteJourney,
  validateJourneyLegContinuity,
  createJourneyRuntimeState,
  deepFreezeJourney
} from './route-journey-plan';
export type {
  PlannedRouteJourney,
  PlannedJourneyLeg,
  JourneyRuntimeState,
  JourneyContinuityResult,
  JourneyContinuityIssue
} from './route-journey-plan';
export { RouteJourneyOrchestrator } from './route-journey-orchestrator';
export type {
  CameraOwner,
  JourneyPreflightPhase,
  JourneyOrchestratorSnapshot,
  JourneyOrchestratorHost
} from './route-journey-orchestrator';
export {
  DEFAULT_ROUTE_JOURNEY_PLAYBACK
} from './route-journey-types';
export type {
  RouteJourney,
  RouteJourneyLeg,
  FloorWalkingLeg,
  VerticalTransferLeg,
  ArrivalLeg,
  RouteEndpoint,
  RoutePreference,
  RouteAccessibilityMode,
  RouteJourneyPlaybackOptions,
  RouteJourneyPlaybackPhase,
  RouteJourneyFailureReason,
  RouteJourneyPlanResult,
  VerticalTransferVisualization,
  VerticalRouteEdgeMeta,
  ExtendedRouteInstructionType
} from './route-journey-types';
export { buildWalkableContext, isPointWalkable, validateRouteEdge, validateEntrancePoint } from './walkable';
export { buildRouteMesh, createRouteVisual } from './route-mesh';
export { RouteAnimator } from './route-animator';
export {
  DEFAULT_ROUTE_APPEARANCE,
  DEFAULT_ROUTE_ANIMATION,
  DEFAULT_ROUTE_CAMERA,
  ROUTE_ANIMATION_PRESETS,
  ROUTE_CAMERA_SAFETY,
  GUIDANCE_SPEED_PRESETS,
  PROXIMITY_ZOOM,
  FALLBACK_UNITS_PER_METER,
  normalizeRouteAnimation,
  normalizeRouteAppearance,
  normalizeRouteCamera,
  mergeRouteAppearance,
  mergeRouteCamera,
  applyReducedMotionGuard,
  applyCameraReducedMotionGuard,
  resolveRouteAnimationPreset,
  resolveRouteAppearancePreset,
  cameraOptionsForAnimationPreset,
  computeTravelDurationMs,
  planUnitsToMeters,
  proximityToZoom,
  zoomToProximity
} from './route-animation-options';
export { buildRouteArcLengthPath, sampleAtDistance, sampleAtProgress, arrowSlots } from './route-arc-length';
export {
  computeRouteHeading,
  shortestAngleDelta,
  smoothHeading,
  normalizeAngle,
  headingToCameraDirection,
  compassRotationDegrees,
  cameraLookAzimuth,
  northHeading,
  effectiveLookAhead
} from './route-heading';
export {
  RouteCameraController,
  activeInstructionIndex,
  captureCameraPose,
  applyCameraPose,
  fitBoundsWithPadding,
  computeRouteCameraWindow,
  resolveAdaptiveIntroDurationMs
} from './route-camera-controller';
export type {
  ActiveRouteSnapshot,
  FindRouteOptions,
  MapKiosk,
  RouteEdge,
  RouteInstruction,
  RouteInstructionType,
  RouteNode,
  RouteNodeKind,
  RoutePoint,
  RouteResult,
  RoutingGraph
} from './routing-types';
export type { RoutingAudit, RoutingAuditInvalidEdge } from './routing-audit';
export type { WalkableContext, RouteEdgeValidation } from './walkable';
export type {
  RouteAppearanceOptions,
  RouteAnimationOptions,
  RouteAnimationPresetId,
  RouteFlowAnimation,
  RouteRevealAnimation,
  PartialRouteAnimationOptions,
  PartialRouteAppearanceOptions,
  RouteCameraMode,
  RouteCameraEasing,
  RouteCameraProximity,
  RouteGuidanceSpeed,
  RouteOrientationMode,
  CameraPadding,
  CameraPose,
  RouteCameraAnimationOptions,
  PartialRouteCameraAnimationOptions,
  RouteCameraTimingOptions,
  RouteCameraSafetyLimits,
  RouteOrientationOptions
} from './route-animation-options';
export type { RouteSample, RouteArcLengthPath } from './route-arc-length';
export type {
  RouteCameraPhase,
  RouteCameraTickResult,
  RouteCameraDestinationFocus,
  RouteCameraWindow
} from './route-camera-controller';
export type { RouteCameraInterruptReason } from './route-camera-options';
export {
  DEFAULT_FLOOR_HEIGHT_M,
  resolveFloorElevation,
  sortFloorsByElevation,
  floorElevationMap,
  floorDirection,
  findGroundFloorIndex
} from './floor-elevation';
export {
  resolveFloorRenderState,
  resolveAllFloorRenderStates
} from './floor-render-state';
export type {
  FloorRenderContext,
  FloorVisualMode,
  ResolvedFloorRenderState
} from './floor-render-state';
export {
  DEFAULT_FLOOR_OVERVIEW,
  FLOOR_OVERVIEW_PRESETS,
  normalizeFloorOverviewOptions,
  mergeFloorOverviewOptions,
  applyFloorOverviewPreset
} from './floor-overview-options';
export type {
  FloorDisplayMode,
  FloorOverviewPresetId,
  FloorOverviewOptions,
  PartialFloorOverviewOptions,
  FloorOverviewState,
  OverviewHitTarget
} from './floor-overview-options';
export {
  computeOverviewFloorYs,
  computeBuildingOverviewBounds,
  fitCameraToBuildingOverview,
  buildIdleOverviewPoses,
  FloorOverviewController,
  overviewBadgeLocalOffset
} from './floor-overview';
export type {
  OverviewFloorPose,
  FloorOverviewEnterPhase,
  FloorOverviewExitPhase
} from './floor-overview';
export {
  resolveLocationFloorId,
  resolveOverviewFloorRole,
  collectOverviewFloorRoles,
  formatOverviewBadgeContent,
  overviewOpacityForRole
} from './floor-location';
export type {
  CurrentLocation,
  CurrentLocationSource,
  OverviewFloorRole,
  FloorOverviewHighlightState
} from './floor-location';
export {
  DEFAULT_FLOOR_TRANSITION,
  FLOOR_TRANSITION_PRESETS,
  normalizeFloorTransitionOptions,
  mergeFloorTransitionOptions,
  applyFloorTransitionReducedMotion,
  applyFloorTransitionEasing,
  applyFloorTransitionPreset
} from './floor-transition-options';
export type {
  FloorTransitionMode,
  FloorStackMode,
  FloorTransitionEasing,
  FloorTransitionDirection,
  FloorTransitionOptions,
  PartialFloorTransitionOptions,
  FloorTransitionPresetId,
  FloorTransitionLabelBehavior,
  SetFloorOptions
} from './floor-transition-options';
export { FloorTransitionController } from './floor-transition';
export type {
  FloorTransitionPhase,
  FloorVisualState,
  FloorTransitionTickResult,
  FloorTransitionEventPayload
} from './floor-transition';
export {
  computeFloorTransitionBounds,
  footprintToBox3,
  fitCameraToFloorBounds,
  cameraAzimuthFromPose,
  estimateViewportFillRatio
} from './floor-transition-camera';
export {
  GhostMaterialCache,
  FloorGhostAppearance,
  DEFAULT_GHOST_APPEARANCE,
  GHOST_SHOW_ROLES,
  GHOST_HIDE_ROLES,
  shouldShowInGhost,
  ghostOpacityForRole
} from './floor-ghost';
export type { FloorGeometry, FloorSurface, MapBuilding, MapCategory, MapDocument, MapDocumentV1, MapDocumentV2, MapFilter, MapFloor, MapMigrationWarning, MapSpace, MapSpaceEntrance, MapWall, NormalizedMapDocument, Point2D, PolygonGeometry, SpaceEntrance, SpaceEntranceOperationalState, SpaceEntranceRole, WayfinderCameraFitOptions, WayfinderEvent, WayfinderEventListener, WayfinderInteractionOptions, WayfinderOptions } from './types';
export {
  createPointerGesture,
  shouldActivatePointerGesture,
  shouldActivateDomPointerGesture,
  updatePointerGestureMove,
  dragThresholdForPointerType,
  samePointerHit,
  cameraPoseDeltaExceedsDrag,
  markGestureCameraDragIfNeeded,
  defaultMaxDurationForPointerType
} from './pointer-gesture';
export type { PointerGestureState, PointerHitTarget, PointerHitKind, SemanticHitTarget, GestureCameraPose } from './pointer-gesture';
export {
  normalizeClosedPolygon,
  getPolygonWinding,
  ensurePolygonWinding,
  buildClosedBoundarySegments,
  validateBoundaryContinuity,
  polygonHasSelfIntersection,
  perimeterLength
} from './polygon-normalize';
export type { PolygonWinding, BoundarySegment, BoundaryContinuityIssue } from './polygon-normalize';
export {
  buildVoidRailingWalls,
  openingAlongRing,
  localizedOpeningOnEdge,
  subtractBoundaryIntervals,
  mergeBoundaryIntervals,
  splitBoundaryInterval,
  projectPointOntoBoundary,
  pointAtBoundaryDistance,
  reprojectOpeningOnNormalizedRing,
  diagnoseVoidRailing
} from './void-railing';
export type {
  BoundaryOpening,
  BoundaryOpeningRole,
  BoundaryInterval,
  ResolvedBoundarySegment,
  VoidRailingOptions,
  VoidRailingBuildResult,
  VoidRailingDiagnosis,
  RemovedOpeningSpan
} from './void-railing';
export { DEFAULT_ARCHITECTURAL_FIT_PADDING, DEFAULT_LEGACY_FIT_PADDING } from './scene-math';
import './style.css';
