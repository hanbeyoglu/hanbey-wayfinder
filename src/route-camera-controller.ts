import { Box3, MathUtils, PerspectiveCamera, Sphere, Spherical, Vector3 } from 'three';
import {
  buildRouteArcLengthPath,
  sampleAtDistance,
  sampleAtProgress,
  type RouteArcLengthPath
} from './route-arc-length';
import {
  applyCameraEasing,
  applyCameraReducedMotionGuard,
  computeTravelDurationMs,
  ROUTE_CAMERA_SAFETY,
  type CameraPadding,
  type CameraPose,
  type RouteCameraAnimationOptions,
  type RouteCameraInterruptReason,
  type RouteCameraMode
} from './route-camera-options';
import {
  cameraLookAzimuth,
  compassRotationDegrees,
  computeRouteHeading,
  effectiveLookAhead,
  headingToCameraDirection,
  normalizeAngle,
  shortestAngleDelta,
  smoothHeading
} from './route-heading';
import type { RoutePoint } from './routing-types';

export type RouteCameraPhase =
  | 'idle'
  | 'intro'
  | 'travel'
  | 'arrival'
  | 'handoff-required'
  | 'interrupted';
export type { RouteCameraInterruptReason };

export interface RouteCameraWindow {
  fromDistance: number;
  toDistance: number;
  bounds: Box3;
}

export interface RouteCameraTickResult {
  needsFrame: boolean;
  needsRender: boolean;
  /** Reveal senkronu: travel sırasında kamera progress ile aynı veya çok az ileride. */
  revealProgress: number | null;
  phase: RouteCameraPhase;
  /** Arc-length normalize progress (0–1). */
  routeProgress: number;
  /** Travel bitti; arrival-focus yok — vertical transfer handoff bekleniyor. */
  handoffRequired?: boolean;
}

export interface RouteCameraEvents {
  onStarted?: (payload: { mode: RouteCameraMode }) => void;
  onArrived?: (payload: { destination: { label: string; nodeId: string; spaceId?: string; poiId?: string } }) => void;
  /** Sonraki leg vertical transfer — arrival-focus oynatılmadı. */
  onHandoffRequired?: (payload: {
    destination: { label: string; nodeId: string; spaceId?: string; poiId?: string };
  }) => void;
  onInterrupted?: (payload: { reason: RouteCameraInterruptReason }) => void;
}

export interface RouteCameraDestinationFocus {
  label: string;
  nodeId: string;
  spaceId?: string;
  poiId?: string;
  bounds: Box3;
}

export interface RouteCameraBindOptions {
  points: readonly RoutePoint[];
  elevation?: number;
  destination: RouteCameraDestinationFocus;
  options: RouteCameraAnimationOptions;
  respectReducedMotion: boolean;
  prefersReducedMotion: boolean;
  routeBounds: Box3;
  cameraDirection: Vector3;
  viewportWidth: number;
  viewportHeight: number;
  /** Plan birimi mesafe (route.result.distance). */
  routeDistancePlanUnits?: number;
  unitsPerMeter?: number;
  /** Walk→vertical: arrival-focus atlanır. */
  endBehavior?: import('./route-camera-handoff').RouteCameraEndBehavior;
}

const REVEAL_LEAD = 0.03;

const TMP_POS = new Vector3();
const TMP_TAN = new Vector3();
const TMP_UP = new Vector3(0, 1, 0);
const TMP_RIGHT = new Vector3();
const TMP_CAM_UP = new Vector3();
const TMP_CENTER = new Vector3();
const TMP_SPHERE = new Sphere();
const TMP_SIZE = new Vector3();
const TMP_DIR = new Vector3();
const TMP_EXPAND = new Vector3();
const TMP_ARRIVAL_BOUNDS = new Box3();
const TMP_SAMPLE = new Vector3();
const TMP_SAMPLE_TAN = new Vector3();

/**
 * Rota polyline + arc-length üzerinden kamera pose üretir.
 * Ayrı RAF yok — WayfinderMap.animate içinde tick edilir.
 */
export class RouteCameraController {
  private path: RouteArcLengthPath | null = null;
  private options: RouteCameraAnimationOptions | null = null;
  private phase: RouteCameraPhase = 'idle';
  private playing = false;
  private phaseElapsed = 0;
  /** Travel fazında lineer zaman progress (easing öncesi). */
  private rawTravelProgress = 0;
  private routeProgress = 0;
  private resolvedTravelDurationMs = 3500;
  private routeDistancePlanUnits = 0;
  private unitsPerMeter: number | undefined;
  private startedEmitted = false;
  private arrivedEmitted = false;
  private handoffEmitted = false;
  private endBehavior: import('./route-camera-handoff').RouteCameraEndBehavior = 'arrival-focus';
  private destination: RouteCameraDestinationFocus | null = null;
  private routeBounds = new Box3();
  private cameraDirection = new Vector3(0.7, 1, 1);
  private viewportWidth = 1;
  private viewportHeight = 1;
  private events: RouteCameraEvents = {};
  private readonly lastWindow: RouteCameraWindow = {
    fromDistance: 0,
    toDistance: 0,
    bounds: new Box3()
  };

  private readonly smoothPos = new Vector3();
  private readonly smoothTarget = new Vector3();
  private readonly desiredPos = new Vector3();
  private readonly desiredTarget = new Vector3();
  private readonly introFromPos = new Vector3();
  private readonly introFromTarget = new Vector3();
  private readonly introToPos = new Vector3();
  private readonly introToTarget = new Vector3();
  private readonly introFromSpherical = new Spherical();
  private readonly introToSpherical = new Spherical();
  private introFromZoom = 1;
  private introToZoom = 1;
  private introDurationResolvedMs = 850;
  private readonly arrivalFromPos = new Vector3();
  private readonly arrivalFromTarget = new Vector3();
  private readonly arrivalToPos = new Vector3();
  private readonly arrivalToTarget = new Vector3();
  private hasSmooth = false;
  private readonly introOffset = new Vector3();
  /** Heading-up yumuşatılmış azimut (radyan). */
  private smoothedHeading = 0;
  private headingInitialized = false;
  /** Kullanıcı müdahalesi veya suspend — otomatik dönüş kapalı. */
  private orientationActive = true;
  /** Overview orientation için sabit çapraz yön. */
  private readonly overviewFixedDir = new Vector3(0.7, 1, 1);
  private readonly activeCameraDir = new Vector3(0.7, 1, 1);

  setEvents(events: RouteCameraEvents): void {
    this.events = events;
  }

  get isPlaying(): boolean {
    return this.playing && (this.phase === 'intro' || this.phase === 'travel' || this.phase === 'arrival');
  }

  get isActive(): boolean {
    return this.phase !== 'idle' && this.phase !== 'interrupted' && this.phase !== 'handoff-required';
  }

  get currentPhase(): RouteCameraPhase {
    return this.phase;
  }

  get wasInterrupted(): boolean {
    return this.phase === 'interrupted';
  }

  get endBehaviorMode(): import('./route-camera-handoff').RouteCameraEndBehavior {
    return this.endBehavior;
  }

  setEndBehavior(behavior: import('./route-camera-handoff').RouteCameraEndBehavior): void {
    this.endBehavior = behavior;
  }

  getCurrentRouteProgress(): number {
    return this.routeProgress;
  }

  getResolvedTravelDurationMs(): number {
    return this.resolvedTravelDurationMs;
  }

  getPath(): RouteArcLengthPath | null {
    return this.path;
  }

  getLastWindow(): RouteCameraWindow {
    return {
      fromDistance: this.lastWindow.fromDistance,
      toDistance: this.lastWindow.toDistance,
      bounds: this.lastWindow.bounds.clone()
    };
  }

  getSmoothedHeading(): number {
    return this.smoothedHeading;
  }

  /** Pusula iğnesi CSS rotate (derece). */
  getCompassRotationDegrees(camera: PerspectiveCamera, target: Vector3): number {
    const az = cameraLookAzimuth(camera.position.x, camera.position.z, target.x, target.z);
    return compassRotationDegrees(az);
  }

  isOrientationActive(): boolean {
    return this.orientationActive;
  }

  suspendOrientation(): void {
    this.orientationActive = false;
  }

  resumeOrientation(): void {
    this.orientationActive = true;
  }

  bind(options: RouteCameraBindOptions): void {
    this.cancelInternal(false);
    this.path = buildRouteArcLengthPath(options.points, options.elevation ?? 0.1);
    this.options = applyCameraReducedMotionGuard(
      options.options,
      options.respectReducedMotion && options.prefersReducedMotion
    );
    this.destination = options.destination;
    this.routeBounds.copy(options.routeBounds);
    this.cameraDirection.copy(options.cameraDirection).normalize();
    this.viewportWidth = Math.max(options.viewportWidth, 1);
    this.viewportHeight = Math.max(options.viewportHeight, 1);
    this.routeDistancePlanUnits =
      options.routeDistancePlanUnits ?? this.path.totalLength;
    this.unitsPerMeter = options.unitsPerMeter;
    this.endBehavior = options.endBehavior ?? 'arrival-focus';
    this.resolvedTravelDurationMs = computeTravelDurationMs(
      this.options,
      this.routeDistancePlanUnits,
      this.unitsPerMeter
    );
    this.phase = 'idle';
    this.playing = false;
    this.phaseElapsed = 0;
    this.rawTravelProgress = 0;
    this.routeProgress = 0;
    this.startedEmitted = false;
    this.arrivedEmitted = false;
    this.handoffEmitted = false;
    this.hasSmooth = false;
    this.headingInitialized = false;
    this.smoothedHeading = 0;
    this.orientationActive = true;
    this.overviewFixedDir.copy(this.cameraDirection).normalize();
    this.activeCameraDir.copy(this.cameraDirection).normalize();
    this.initHeadingState();
  }

  updateViewport(width: number, height: number, padding?: Partial<CameraPadding>): void {
    this.viewportWidth = Math.max(width, 1);
    this.viewportHeight = Math.max(height, 1);
    if (padding && this.options) {
      this.options = {
        ...this.options,
        cameraPadding: {
          top: padding.top ?? this.options.cameraPadding.top,
          right: padding.right ?? this.options.cameraPadding.right,
          bottom: padding.bottom ?? this.options.cameraPadding.bottom,
          left: padding.left ?? this.options.cameraPadding.left
        }
      };
    }
  }

  /**
   * Canlı ayar güncellemesi — progress geriye sıçramaz; kalan süre yeniden hesaplanır.
   */
  setOptions(
    options: RouteCameraAnimationOptions,
    prefersReducedMotion: boolean,
    respectReducedMotion: boolean
  ): void {
    const next = applyCameraReducedMotionGuard(options, respectReducedMotion && prefersReducedMotion);
    this.options = next;
    const newDuration = computeTravelDurationMs(next, this.routeDistancePlanUnits, this.unitsPerMeter);
    if (this.phase === 'travel') {
      // raw progress korunur; elapsed yeni süreye göre yeniden hizalanır
      this.resolvedTravelDurationMs = newDuration;
      this.phaseElapsed = this.rawTravelProgress * Math.max(newDuration, 1);
    } else {
      this.resolvedTravelDurationMs = newDuration;
    }
  }

  play(camera: PerspectiveCamera, controlsTarget: Vector3): boolean {
    if (!this.path || !this.options || !this.destination) return false;
    const opts = this.options;
    if (!opts.enabled || opts.mode === 'none') {
      this.phase = 'idle';
      this.playing = false;
      return false;
    }

    this.resolvedTravelDurationMs = computeTravelDurationMs(
      opts,
      this.routeDistancePlanUnits,
      this.unitsPerMeter
    );
    // Mevcut kullanıcı pose’u — play sırasında kamera anlık değiştirilmez
    this.introFromPos.copy(camera.position);
    this.introFromTarget.copy(controlsTarget);
    this.introFromZoom = camera.zoom;
    this.introToZoom = camera.zoom;
    sphericalFromPose(this.introFromPos, this.introFromTarget, this.introFromSpherical);

    this.playing = true;
    this.phaseElapsed = 0;
    this.rawTravelProgress = 0;
    this.routeProgress = 0;
    this.arrivedEmitted = false;
    this.hasSmooth = false;
    this.orientationActive = true;
    this.initHeadingState();
    // Hedef intro pose bir kez hesaplanır; heading snap yalnız hedef içindir
    this.resolveCameraDirection(0, 0, true);

    if (opts.mode === 'overview') {
      computeOverviewPose(
        this.routeBounds,
        this.activeCameraDir,
        camera,
        this.viewportWidth,
        this.viewportHeight,
        opts,
        this.introToPos,
        this.introToTarget
      );
    } else {
      computeWindowPose(
        this.path,
        0,
        this.activeCameraDir,
        camera,
        this.viewportWidth,
        this.viewportHeight,
        opts,
        this.destination.bounds,
        this.routeBounds,
        this.lastWindow,
        this.introToPos,
        this.introToTarget,
        opts.mode === 'follow'
      );
    }
    sphericalFromPose(this.introToPos, this.introToTarget, this.introToSpherical);
    this.introDurationResolvedMs = resolveAdaptiveIntroDurationMs(
      opts.introDurationMs,
      this.introFromPos,
      this.introFromTarget,
      this.introToPos,
      this.introToTarget,
      this.introFromSpherical,
      this.introToSpherical
    );

    if (opts.mode === 'overview') {
      const completeOverview = (): void => {
        this.applyPose(camera, controlsTarget, this.introToPos, this.introToTarget, 1);
        this.smoothPos.copy(this.introToPos);
        this.smoothTarget.copy(this.introToTarget);
        this.hasSmooth = true;
        this.emitStarted(opts.mode);
        if (this.endBehavior === 'handoff-required') this.finishHandoff();
        else this.finishArrival();
      };
      if (this.introDurationResolvedMs <= 0 && opts.arrivalDurationMs <= 0) {
        completeOverview();
        return true;
      }
      this.phase = this.introDurationResolvedMs > 0 ? 'intro' : 'travel';
      if (this.phase !== 'intro') {
        completeOverview();
        return true;
      }
      this.emitStarted(opts.mode);
      return true;
    }

    this.phase = this.introDurationResolvedMs > 0 ? 'intro' : 'travel';
    if (this.phase === 'travel') {
      this.smoothPos.copy(this.introToPos);
      this.smoothTarget.copy(this.introToTarget);
      this.hasSmooth = true;
      this.applyPose(camera, controlsTarget, this.introToPos, this.introToTarget, 1);
    }
    this.emitStarted(opts.mode);
    return true;
  }

  /** Intro süresi (adaptif resolve sonrası). */
  getResolvedIntroDurationMs(): number {
    return this.introDurationResolvedMs;
  }

  pause(): void {
    if (!this.isPlaying) return;
    this.playing = false;
  }

  resume(): void {
    if (this.phase === 'idle' || this.phase === 'interrupted') return;
    if (this.phase === 'intro' || this.phase === 'travel' || this.phase === 'arrival') {
      this.playing = true;
    }
  }

  interrupt(reason: RouteCameraInterruptReason): void {
    if (this.phase === 'idle' || this.phase === 'interrupted') return;
    if (!this.options?.interruptible && reason === 'user-input') return;
    this.playing = false;
    this.phase = 'interrupted';
    this.orientationActive = false;
    this.events.onInterrupted?.({ reason });
  }

  cancel(reason: RouteCameraInterruptReason): void {
    if (this.phase === 'idle') return;
    const wasActive = this.phase !== 'interrupted';
    this.cancelInternal(false);
    if (wasActive) this.events.onInterrupted?.({ reason });
  }

  focusStart(camera: PerspectiveCamera, controlsTarget: Vector3): boolean {
    if (!this.path || !this.options || !this.destination) return false;
    this.resolveCameraDirection(0, 0, true);
    computeWindowPose(
      this.path,
      0,
      this.activeCameraDir,
      camera,
      this.viewportWidth,
      this.viewportHeight,
      this.options,
      this.destination.bounds,
      this.routeBounds,
      this.lastWindow,
      this.desiredPos,
      this.desiredTarget,
      false
    );
    camera.position.copy(this.desiredPos);
    controlsTarget.copy(this.desiredTarget);
    this.smoothPos.copy(this.desiredPos);
    this.smoothTarget.copy(this.desiredTarget);
    this.hasSmooth = true;
    camera.up.set(0, 1, 0);
    camera.lookAt(controlsTarget);
    camera.updateMatrixWorld();
    this.phase = 'idle';
    this.playing = false;
    this.routeProgress = 0;
    return true;
  }

  focusDestination(camera: PerspectiveCamera, controlsTarget: Vector3): boolean {
    if (!this.options || !this.destination || !this.path) return false;
    this.resolveCameraDirection(1, 0, true);
    computeArrivalPose(
      this.destination.bounds,
      this.path,
      this.activeCameraDir,
      camera,
      this.viewportWidth,
      this.viewportHeight,
      this.options,
      this.desiredPos,
      this.desiredTarget
    );
    camera.position.copy(this.desiredPos);
    controlsTarget.copy(this.desiredTarget);
    this.smoothPos.copy(this.desiredPos);
    this.smoothTarget.copy(this.desiredTarget);
    this.hasSmooth = true;
    camera.up.set(0, 1, 0);
    camera.lookAt(controlsTarget);
    camera.updateMatrixWorld();
    this.phase = 'idle';
    this.playing = false;
    this.routeProgress = 1;
    return true;
  }

  focusOverview(camera: PerspectiveCamera, controlsTarget: Vector3): boolean {
    if (!this.options) return false;
    this.activeCameraDir.copy(this.overviewFixedDir);
    computeOverviewPose(
      this.routeBounds,
      this.activeCameraDir,
      camera,
      this.viewportWidth,
      this.viewportHeight,
      this.options,
      this.desiredPos,
      this.desiredTarget
    );
    camera.position.copy(this.desiredPos);
    controlsTarget.copy(this.desiredTarget);
    this.smoothPos.copy(this.desiredPos);
    this.smoothTarget.copy(this.desiredTarget);
    this.hasSmooth = true;
    camera.up.set(0, 1, 0);
    camera.lookAt(controlsTarget);
    camera.updateMatrixWorld();
    this.phase = 'idle';
    this.playing = false;
    return true;
  }

  reframeIfGuiding(camera: PerspectiveCamera, controlsTarget: Vector3): void {
    if (!this.isPlaying || !this.options || !this.path || !this.destination) return;
    if (this.phase === 'arrival') {
      this.prepareArrivalTargets(camera);
    } else if (this.phase === 'intro' && this.options.mode === 'overview') {
      computeOverviewPose(
        this.routeBounds,
        this.activeCameraDir,
        camera,
        this.viewportWidth,
        this.viewportHeight,
        this.options,
        this.introToPos,
        this.introToTarget
      );
    }
    void controlsTarget;
  }

  tick(deltaSeconds: number, camera: PerspectiveCamera, controlsTarget: Vector3): RouteCameraTickResult {
    const idle: RouteCameraTickResult = {
      needsFrame: false,
      needsRender: false,
      revealProgress: null,
      phase: this.phase,
      routeProgress: this.routeProgress
    };
    if (!this.playing || !this.path || !this.options || !this.destination) return idle;

    const dt = Math.min(Math.max(deltaSeconds, 0), 0.05);
    const opts = this.options;
    let needsRender = false;
    let revealProgress: number | null = null;

    if (this.phase === 'intro') {
      const duration = Math.max(this.introDurationResolvedMs, 1);
      // İlk frame: progress=0, mevcut pose; süre sonra artar
      const t = applyCameraEasing(Math.min(1, this.phaseElapsed / duration), opts.easing);
      if (t <= 1e-8) {
        // İlk frame: kullanıcı pose’unu koru (safety clamp sıçraması yok)
        this.smoothPos.copy(this.introFromPos);
        this.smoothTarget.copy(this.introFromTarget);
        this.hasSmooth = true;
      } else {
        this.interpolateIntroPose(t);
        this.applyPose(camera, controlsTarget, this.desiredPos, this.desiredTarget, 1, false);
        if (Number.isFinite(this.introFromZoom) && Number.isFinite(this.introToZoom)) {
          camera.zoom = this.introFromZoom + (this.introToZoom - this.introFromZoom) * t;
          camera.updateProjectionMatrix();
        }
      }
      needsRender = true;
      revealProgress = 0;
      this.routeProgress = 0;
      this.phaseElapsed += dt * 1000;
      if (this.phaseElapsed >= duration) {
        this.applyPose(camera, controlsTarget, this.introToPos, this.introToTarget, 1);
        if (opts.mode === 'overview') {
          this.finishArrival();
        } else {
          this.phase = 'travel';
          this.phaseElapsed = 0;
          this.rawTravelProgress = 0;
        }
      }
    } else if (this.phase === 'travel') {
      this.phaseElapsed += dt * 1000;
      const duration = Math.max(this.resolvedTravelDurationMs, 1);
      this.rawTravelProgress = Math.min(1, this.phaseElapsed / duration);
      const eased = applyCameraEasing(this.rawTravelProgress, opts.easing);
      this.routeProgress = eased;

      this.resolveCameraDirection(eased, dt, false);
      computeWindowPose(
        this.path,
        eased,
        this.activeCameraDir,
        camera,
        this.viewportWidth,
        this.viewportHeight,
        opts,
        this.destination.bounds,
        this.routeBounds,
        this.lastWindow,
        this.desiredPos,
        this.desiredTarget,
        opts.mode === 'follow'
      );
      const smooth = opts.mode === 'follow' ? 0.12 : 0.16;
      this.applyPose(camera, controlsTarget, this.desiredPos, this.desiredTarget, smooth);
      needsRender = true;
      revealProgress = Math.min(1, eased + REVEAL_LEAD);

      if (this.rawTravelProgress >= 1) {
        // Arrival yalnız reveal tamamlandıktan sonra
        revealProgress = 1;
        this.routeProgress = 1;
        if (this.endBehavior === 'handoff-required') {
          this.finishHandoff();
        } else {
          this.prepareArrivalTargets(camera);
          this.arrivalFromPos.copy(this.smoothPos);
          this.arrivalFromTarget.copy(this.smoothTarget);
          this.phase = 'arrival';
          this.phaseElapsed = 0;
        }
      }
    } else if (this.phase === 'arrival') {
      this.phaseElapsed += dt * 1000;
      const duration = Math.max(opts.arrivalDurationMs, 1);
      const t = applyCameraEasing(this.phaseElapsed / duration, opts.easing);
      this.desiredPos.lerpVectors(this.arrivalFromPos, this.arrivalToPos, t);
      this.desiredTarget.lerpVectors(this.arrivalFromTarget, this.arrivalToTarget, t);
      this.applyPose(camera, controlsTarget, this.desiredPos, this.desiredTarget, 1);
      needsRender = true;
      revealProgress = 1;
      this.routeProgress = 1;
      if (this.phaseElapsed >= duration) {
        this.finishArrival();
      }
    }

    return {
      needsFrame: this.isPlaying,
      needsRender,
      revealProgress,
      phase: this.phase,
      routeProgress: this.routeProgress,
      handoffRequired: this.phase === 'handoff-required'
    };
  }

  dispose(): void {
    this.cancelInternal(false);
    this.path = null;
    this.options = null;
    this.destination = null;
    this.events = {};
  }

  private prepareArrivalTargets(camera: PerspectiveCamera): void {
    if (!this.options || !this.destination || !this.path) return;
    // Arrival: son heading’i koru — ekstra 180° yok
    this.resolveCameraDirection(1, 0, false);
    computeArrivalPose(
      this.destination.bounds,
      this.path,
      this.activeCameraDir,
      camera,
      this.viewportWidth,
      this.viewportHeight,
      this.options,
      this.arrivalToPos,
      this.arrivalToTarget
    );
  }

  private finishHandoff(): void {
    this.playing = false;
    this.phase = 'handoff-required';
    this.routeProgress = 1;
    if (!this.handoffEmitted && this.destination) {
      this.handoffEmitted = true;
      this.events.onHandoffRequired?.({
        destination: {
          label: this.destination.label,
          nodeId: this.destination.nodeId,
          spaceId: this.destination.spaceId,
          poiId: this.destination.poiId
        }
      });
    }
  }

  private finishArrival(): void {
    this.playing = false;
    this.phase = 'idle';
    this.routeProgress = 1;
    if (!this.arrivedEmitted && this.destination) {
      this.arrivedEmitted = true;
      this.events.onArrived?.({
        destination: {
          label: this.destination.label,
          nodeId: this.destination.nodeId,
          spaceId: this.destination.spaceId,
          poiId: this.destination.poiId
        }
      });
    }
  }

  private emitStarted(mode: RouteCameraMode): void {
    if (this.startedEmitted) return;
    this.startedEmitted = true;
    this.events.onStarted?.({ mode });
  }

  /**
   * Intro: target + spherical (azimuth shortest path, polar, distance) + zoom.
   * Büyük azimut farkında zoom’u fazlandır — ilk yarıda mesafeyi yumuşak tut.
   */
  private interpolateIntroPose(t: number): void {
    const eased = Math.min(1, Math.max(0, t));
    this.desiredTarget.lerpVectors(this.introFromTarget, this.introToTarget, eased);

    const theta =
      this.introFromSpherical.theta +
      shortestAngleDelta(this.introFromSpherical.theta, this.introToSpherical.theta) * eased;
    const phi =
      this.introFromSpherical.phi +
      (this.introToSpherical.phi - this.introFromSpherical.phi) * eased;

    const azDelta = Math.abs(
      shortestAngleDelta(this.introFromSpherical.theta, this.introToSpherical.theta)
    );
    let radiusT = eased;
    if (azDelta > Math.PI * 0.55) {
      // Büyük dönüş: önce hafif uzaklaş, ortada dön, sonda yakınlaş
      const fromR = this.introFromSpherical.radius;
      const toR = this.introToSpherical.radius;
      const midR = Math.max(fromR, toR) * 1.08;
      if (eased < 0.35) {
        radiusT = eased / 0.35;
        this.introOffset.setFromSphericalCoords(
          fromR + (midR - fromR) * radiusT,
          phi,
          theta
        );
      } else if (eased < 0.7) {
        this.introOffset.setFromSphericalCoords(midR, phi, theta);
      } else {
        radiusT = (eased - 0.7) / 0.3;
        this.introOffset.setFromSphericalCoords(midR + (toR - midR) * radiusT, phi, theta);
      }
      this.desiredPos.copy(this.desiredTarget).add(this.introOffset);
      return;
    }

    const radius =
      this.introFromSpherical.radius +
      (this.introToSpherical.radius - this.introFromSpherical.radius) * eased;
    this.introOffset.setFromSphericalCoords(radius, phi, theta);
    this.desiredPos.copy(this.desiredTarget).add(this.introOffset);
  }

  private applyPose(
    camera: PerspectiveCamera,
    controlsTarget: Vector3,
    pos: Vector3,
    target: Vector3,
    alpha: number,
    applySafety = true
  ): void {
    if (applySafety) enforceSafety(pos, target);
    if (!this.hasSmooth) {
      this.smoothPos.copy(pos);
      this.smoothTarget.copy(target);
      this.hasSmooth = true;
    } else if (alpha >= 1) {
      this.smoothPos.copy(pos);
      this.smoothTarget.copy(target);
    } else {
      this.smoothPos.lerp(pos, alpha);
      this.smoothTarget.lerp(target, alpha);
    }
    if (applySafety) enforceSafety(this.smoothPos, this.smoothTarget);
    camera.position.copy(this.smoothPos);
    controlsTarget.copy(this.smoothTarget);
    // Ufuk eğilmesin — roll yok; lookAt ile OrbitControls target senkron
    camera.up.set(0, 1, 0);
    camera.lookAt(this.smoothTarget);
    camera.updateMatrixWorld();
  }

  private cancelInternal(_emit: boolean): void {
    this.playing = false;
    this.phase = 'idle';
    this.phaseElapsed = 0;
    this.rawTravelProgress = 0;
    this.startedEmitted = false;
    this.arrivedEmitted = false;
    this.handoffEmitted = false;
    this.headingInitialized = false;
    this.smoothedHeading = 0;
    this.orientationActive = true;
  }

  private initHeadingState(): void {
    if (!this.path || !this.options) return;
    const look = effectiveLookAhead(
      this.options.lookAheadDistance,
      this.options.turnAnticipation,
      this.options.proximity === 'wide' ? 0.85 : this.options.proximity === 'close' ? 1.05 : 1
    );
    this.smoothedHeading = computeRouteHeading(this.path, 0, look, 0);
    this.headingInitialized = true;
    // Overview orientation: rota baş→son çaprazı veya theme yönü
    if (this.path.totalLength > 1e-3) {
      const endH = computeRouteHeading(this.path, this.path.totalLength * 0.5, look, this.smoothedHeading);
      headingToCameraDirection(endH, 42, this.overviewFixedDir);
    } else {
      this.overviewFixedDir.copy(this.cameraDirection).normalize();
    }
    this.resolveCameraDirection(0, 0, true);
  }

  /** Progress’teki heading’i yumuşatıp activeCameraDir günceller. */
  private resolveCameraDirection(progress: number, deltaSeconds: number, snap: boolean): void {
    if (!this.path || !this.options) {
      this.activeCameraDir.copy(this.cameraDirection);
      return;
    }
    const opts = this.options;
    const orientation = opts.orientation;

    if (orientation === 'north-up' || !this.orientationActive) {
      this.activeCameraDir.copy(this.cameraDirection).normalize();
      return;
    }
    if (orientation === 'overview' || opts.mode === 'overview') {
      this.activeCameraDir.copy(this.overviewFixedDir).normalize();
      return;
    }
    // heading-up — çok kısa rotada overview’a düş
    if (this.path.totalLength < 1.2) {
      this.activeCameraDir.copy(this.overviewFixedDir).normalize();
      return;
    }

    const distance = progress * this.path.totalLength;
    const proxScale = opts.proximity === 'wide' ? 0.85 : opts.proximity === 'close' ? 1.05 : 1;
    const look = effectiveLookAhead(opts.lookAheadDistance, opts.turnAnticipation, proxScale);
    const targetHeading = computeRouteHeading(this.path, distance, look, this.smoothedHeading);

    if (snap || !this.headingInitialized) {
      this.smoothedHeading = targetHeading;
      this.headingInitialized = true;
    } else {
      this.smoothedHeading = smoothHeading(this.smoothedHeading, targetHeading, deltaSeconds, {
        maxRotationSpeed: opts.maxRotationSpeed,
        smoothing: opts.orientationSmoothing,
        deadZoneDegrees: opts.deadZoneDegrees
      });
    }
    headingToCameraDirection(this.smoothedHeading, 42, this.activeCameraDir);
  }
}


export function captureCameraPose(camera: PerspectiveCamera, target: Vector3): CameraPose {
  const offset = TMP_DIR.copy(camera.position).sub(target);
  const spherical = new Spherical().setFromVector3(offset);
  return {
    position: [camera.position.x, camera.position.y, camera.position.z],
    target: [target.x, target.y, target.z],
    zoom: camera.zoom,
    azimuth: normalizeAngle(spherical.theta),
    polar: spherical.phi,
    distance: spherical.radius
  };
}

export function applyCameraPose(camera: PerspectiveCamera, target: Vector3, pose: CameraPose): void {
  camera.position.set(pose.position[0], pose.position[1], pose.position[2]);
  target.set(pose.target[0], pose.target[1], pose.target[2]);
  if (pose.zoom !== undefined && Number.isFinite(pose.zoom)) camera.zoom = pose.zoom;
  camera.up.set(0, 1, 0);
  camera.lookAt(target);
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld();
}

function sphericalFromPose(position: Vector3, target: Vector3, out: Spherical): Spherical {
  return out.setFromVector3(TMP_DIR.copy(position).sub(target));
}

/**
 * Pose farkına göre intro süresi.
 * Kullanıcı fixed introDurationMs=0 isterse 0 kalır; aksi halde adaptif clamp.
 */
export function resolveAdaptiveIntroDurationMs(
  configuredMs: number,
  fromPos: Vector3,
  fromTarget: Vector3,
  toPos: Vector3,
  toTarget: Vector3,
  fromSpherical: Spherical,
  toSpherical: Spherical
): number {
  if (configuredMs <= 0) return 0;
  // Test / özel kısa intro’lar — adaptif tabanı zorlama
  if (configuredMs < 450) return configuredMs;
  const posDelta = fromPos.distanceTo(toPos);
  const targetDelta = fromTarget.distanceTo(toTarget);
  const azDelta = Math.abs(shortestAngleDelta(fromSpherical.theta, toSpherical.theta));
  const polarDelta = Math.abs(toSpherical.phi - fromSpherical.phi);
  const radiusDelta = Math.abs(toSpherical.radius - fromSpherical.radius);

  const score = posDelta * 0.45 + targetDelta * 0.25 + azDelta * 8 + polarDelta * 6 + radiusDelta * 0.35;
  let duration: number;
  if (score < 4) duration = 520;
  else if (score < 10) duration = 780;
  else if (score < 18) duration = 1000;
  else duration = 1250;

  // Yapılandırılmış süre merkez; adaptif ±%35
  const blended = configuredMs * 0.55 + duration * 0.45;
  return Math.min(1400, Math.max(450, blended));
}

export function activeInstructionIndex(
  instructions: readonly { type: string; distance?: number }[],
  routeProgress: number,
  totalDistance: number
): number {
  if (!instructions.length) return 0;
  if (totalDistance <= 1e-6) return instructions.length - 1;
  const distance = Math.min(1, Math.max(0, routeProgress)) * totalDistance;
  const startIdx = instructions.findIndex((item) => item.type === 'start');
  const arriveIdx = instructions.findIndex((item) => item.type === 'arrive');
  if (routeProgress >= 0.98 && arriveIdx >= 0) return arriveIdx;
  if (distance <= 1e-4 && startIdx >= 0) return startIdx;

  let covered = 0;
  let active = startIdx >= 0 ? startIdx : 0;
  for (let i = 0; i < instructions.length; i += 1) {
    const step = instructions[i]!;
    if (step.type === 'start' || step.type === 'arrive') continue;
    const len = Math.max(0, step.distance ?? 0);
    if (distance <= covered + len + 1e-4) return i;
    covered += len;
    active = i;
  }
  if (arriveIdx >= 0 && distance >= totalDistance * 0.96) return arriveIdx;
  return active;
}

/** Hareketli rota penceresi — gerideki bölüm + güncel nokta + sonraki dönüş. */
export function computeRouteCameraWindow(
  path: RouteArcLengthPath,
  progress: number,
  opts: RouteCameraAnimationOptions,
  out: RouteCameraWindow
): void {
  const total = path.totalLength;
  const current = Math.min(1, Math.max(0, progress)) * total;
  const behind = opts.lookBehindDistance;
  let ahead = opts.lookAheadDistance;

  // Sonraki anlamlı dönüşe kadar genişlet
  const turnAhead = findNextTurnDistance(path, current);
  if (turnAhead !== null) {
    ahead = Math.max(ahead, turnAhead - current + opts.corridorPadding * 0.5);
  }
  // Sık dönüşlü bölgelerde pencereyi geniş tut
  const turnDensity = countTurnsInRange(path, current - behind, current + ahead);
  if (turnDensity >= 2) {
    ahead *= 1.35;
  }

  const fromDistance = Math.max(0, current - behind);
  const toDistance = Math.min(total, Math.max(current + 0.5, current + ahead));

  out.fromDistance = fromDistance;
  out.toDistance = toDistance;
  out.bounds.makeEmpty();

  const span = toDistance - fromDistance;
  const steps = Math.max(4, Math.min(24, Math.ceil(span / 0.75) + 1));
  for (let i = 0; i <= steps; i += 1) {
    const d = fromDistance + (span * i) / steps;
    sampleAtDistance(path, d, TMP_SAMPLE, TMP_SAMPLE_TAN);
    out.bounds.expandByPoint(TMP_SAMPLE);
  }
  // Koridor genişliği
  out.bounds.expandByVector(
    TMP_EXPAND.set(opts.corridorPadding, 0.4, opts.corridorPadding)
  );
}

function findNextTurnDistance(path: RouteArcLengthPath, fromDistance: number): number | null {
  const samples = path.samples;
  if (samples.length < 3) return null;
  for (let i = 1; i < samples.length - 1; i += 1) {
    const s = samples[i]!;
    if (s.distanceFromStart <= fromDistance + 0.15) continue;
    const prev = samples[i - 1]!;
    const next = samples[i + 1]!;
    const abx = s.position.x - prev.position.x;
    const abz = s.position.z - prev.position.z;
    const bcx = next.position.x - s.position.x;
    const bcz = next.position.z - s.position.z;
    const abLen = Math.hypot(abx, abz) || 1;
    const bcLen = Math.hypot(bcx, bcz) || 1;
    const cross = (abx / abLen) * (bcz / bcLen) - (abz / abLen) * (bcx / bcLen);
    const dot = (abx / abLen) * (bcx / bcLen) + (abz / abLen) * (bcz / bcLen);
    const deg = Math.abs((Math.atan2(cross, dot) * 180) / Math.PI);
    if (deg >= 28) return s.distanceFromStart;
  }
  return null;
}

function countTurnsInRange(path: RouteArcLengthPath, from: number, to: number): number {
  const samples = path.samples;
  let count = 0;
  for (let i = 1; i < samples.length - 1; i += 1) {
    const s = samples[i]!;
    if (s.distanceFromStart < from || s.distanceFromStart > to) continue;
    const prev = samples[i - 1]!;
    const next = samples[i + 1]!;
    const abx = s.position.x - prev.position.x;
    const abz = s.position.z - prev.position.z;
    const bcx = next.position.x - s.position.x;
    const bcz = next.position.z - s.position.z;
    const abLen = Math.hypot(abx, abz) || 1;
    const bcLen = Math.hypot(bcx, bcz) || 1;
    const cross = (abx / abLen) * (bcz / bcLen) - (abz / abLen) * (bcx / bcLen);
    const dot = (abx / abLen) * (bcx / bcLen) + (abz / abLen) * (bcz / bcLen);
    const deg = Math.abs((Math.atan2(cross, dot) * 180) / Math.PI);
    if (deg >= 28) count += 1;
  }
  return count;
}

function computeWindowPose(
  path: RouteArcLengthPath,
  progress: number,
  direction: Vector3,
  camera: PerspectiveCamera,
  viewportWidth: number,
  viewportHeight: number,
  opts: RouteCameraAnimationOptions,
  destinationBounds: Box3,
  fullRouteBounds: Box3,
  windowOut: RouteCameraWindow,
  outPos: Vector3,
  outTarget: Vector3,
  follow: boolean
): void {
  computeRouteCameraWindow(path, progress, opts, windowOut);

  // Başlangıçta kiosk bağlamı; sonda hedef bounds
  if (progress < 0.12) {
    sampleAtProgress(path, 0, TMP_POS, TMP_TAN);
    windowOut.bounds.expandByPoint(TMP_POS);
    windowOut.bounds.expandByVector(TMP_EXPAND.set(2.2, 0.6, 2.2));
  }
  if (progress > 0.82) {
    windowOut.bounds.union(destinationBounds);
  }

  // Follow biraz daha yakın; yine window bounds kullan
  const paddingScale = (follow ? opts.routePadding * 0.92 : opts.routePadding) / Math.max(opts.zoom, 0.75);
  fitBoundsWithPadding(
    camera,
    windowOut.bounds,
    direction,
    paddingScale,
    opts.cameraPadding,
    viewportWidth,
    viewportHeight,
    outPos,
    outTarget
  );

  // Bağlam tamamen kaybolmasın — aşırı yakınlığı full route’a göre sınırla
  const minDistFromFull = estimateFitDistance(camera, fullRouteBounds, viewportWidth, viewportHeight, 1.05);
  const currentDist = outPos.distanceTo(outTarget);
  if (currentDist < minDistFromFull * 0.42) {
    TMP_DIR.copy(outPos).sub(outTarget);
    if (TMP_DIR.lengthSq() < 1e-8) TMP_DIR.copy(direction);
    TMP_DIR.normalize();
    outPos.copy(outTarget).addScaledVector(TMP_DIR, minDistFromFull * 0.45);
  }

  // Pitch güvenli aralık
  enforcePitch(outPos, outTarget, direction);
  enforceSafety(outPos, outTarget);
}

function computeOverviewPose(
  bounds: Box3,
  direction: Vector3,
  camera: PerspectiveCamera,
  viewportWidth: number,
  viewportHeight: number,
  opts: RouteCameraAnimationOptions,
  outPos: Vector3,
  outTarget: Vector3
): void {
  fitBoundsWithPadding(
    camera,
    bounds,
    direction,
    opts.routePadding / Math.max(opts.zoom, 0.75),
    opts.cameraPadding,
    viewportWidth,
    viewportHeight,
    outPos,
    outTarget
  );
  enforcePitch(outPos, outTarget, direction);
  enforceSafety(outPos, outTarget);
}

function computeArrivalPose(
  bounds: Box3,
  path: RouteArcLengthPath,
  direction: Vector3,
  camera: PerspectiveCamera,
  viewportWidth: number,
  viewportHeight: number,
  opts: RouteCameraAnimationOptions,
  outPos: Vector3,
  outTarget: Vector3
): void {
  const padded = TMP_ARRIVAL_BOUNDS.copy(bounds);
  // Son rota segmentini de kadraja al
  const total = path.totalLength;
  const from = Math.max(0, total * 0.72);
  const steps = 8;
  for (let i = 0; i <= steps; i += 1) {
    sampleAtDistance(path, from + ((total - from) * i) / steps, TMP_SAMPLE, TMP_SAMPLE_TAN);
    padded.expandByPoint(TMP_SAMPLE);
  }
  padded.getSize(TMP_SIZE);
  padded.expandByVector(
    TMP_EXPAND.set(Math.max(2.2, TMP_SIZE.x * 0.4), 1.0, Math.max(2.2, TMP_SIZE.z * 0.4))
  );

  // Arrival: balanced ~%5–10 yaklaşım; wide yaklaşmaz; close bile kenar taşmaz
  let arrivalPad = opts.routePadding;
  if (opts.proximity === 'wide') arrivalPad = opts.routePadding * 1.02;
  else if (opts.proximity === 'balanced') arrivalPad = opts.routePadding * 0.96;
  else arrivalPad = opts.routePadding * 0.9;

  fitBoundsWithPadding(
    camera,
    padded,
    direction,
    arrivalPad / Math.min(Math.max(opts.zoom, 0.85), 1.12),
    opts.cameraPadding,
    viewportWidth,
    viewportHeight,
    outPos,
    outTarget
  );
  const dist = outPos.distanceTo(outTarget);
  if (dist < ROUTE_CAMERA_SAFETY.minDistance + 1.5) {
    TMP_DIR.copy(outPos).sub(outTarget);
    if (TMP_DIR.lengthSq() < 1e-8) TMP_DIR.copy(direction);
    TMP_DIR.normalize();
    outPos.copy(outTarget).addScaledVector(TMP_DIR, ROUTE_CAMERA_SAFETY.minDistance + 1.8);
  }
  enforcePitch(outPos, outTarget, direction);
  enforceSafety(outPos, outTarget);
}

export function fitBoundsWithPadding(
  camera: PerspectiveCamera,
  bounds: Box3,
  direction: Vector3,
  padding: number,
  cameraPadding: CameraPadding,
  viewportWidth: number,
  viewportHeight: number,
  outPos: Vector3,
  outTarget: Vector3
): void {
  const width = Math.max(viewportWidth, 1);
  const height = Math.max(viewportHeight, 1);
  const padL = Math.min(cameraPadding.left, width * 0.45);
  const padR = Math.min(cameraPadding.right, width * 0.45);
  const padT = Math.min(cameraPadding.top, height * 0.4);
  const padB = Math.min(cameraPadding.bottom, height * 0.45);
  const availW = Math.max(width - padL - padR, width * 0.35);
  const availH = Math.max(height - padT - padB, height * 0.35);
  const aspect = availW / availH;

  bounds.getCenter(TMP_CENTER);
  bounds.getBoundingSphere(TMP_SPHERE);
  const verticalFov = MathUtils.degToRad(camera.fov);
  const horizontalFov = 2 * Math.atan(Math.tan(verticalFov / 2) * aspect);
  const limitingFov = Math.min(verticalFov, horizontalFov);
  let distance = Math.max(
    ROUTE_CAMERA_SAFETY.minDistance,
    (TMP_SPHERE.radius * padding) / Math.sin(limitingFov / 2)
  );
  distance = clampDistance(distance);

  TMP_DIR.copy(direction).normalize();
  outPos.copy(TMP_CENTER).addScaledVector(TMP_DIR, distance);
  outTarget.copy(TMP_CENTER);

  const ndcShiftX = (padL - padR) / width;
  const ndcShiftY = (padB - padT) / height;
  TMP_RIGHT.crossVectors(TMP_DIR, TMP_UP.set(0, 1, 0));
  if (TMP_RIGHT.lengthSq() < 1e-8) TMP_RIGHT.set(1, 0, 0);
  else TMP_RIGHT.normalize();
  TMP_CAM_UP.crossVectors(TMP_RIGHT, TMP_DIR).normalize();
  const shiftScale = distance * Math.tan(limitingFov / 2) * 2;
  outTarget.addScaledVector(TMP_RIGHT, ndcShiftX * shiftScale * 0.55);
  outTarget.addScaledVector(TMP_CAM_UP, ndcShiftY * shiftScale * 0.55);
  outPos.copy(outTarget).addScaledVector(TMP_DIR, distance);
  enforceSafety(outPos, outTarget);
}

function estimateFitDistance(
  camera: PerspectiveCamera,
  bounds: Box3,
  viewportWidth: number,
  viewportHeight: number,
  padding: number
): number {
  const aspect = Math.max(viewportWidth, 1) / Math.max(viewportHeight, 1);
  bounds.getBoundingSphere(TMP_SPHERE);
  const verticalFov = MathUtils.degToRad(camera.fov);
  const horizontalFov = 2 * Math.atan(Math.tan(verticalFov / 2) * aspect);
  const limitingFov = Math.min(verticalFov, horizontalFov);
  return Math.max(
    ROUTE_CAMERA_SAFETY.minDistance,
    (TMP_SPHERE.radius * padding) / Math.sin(limitingFov / 2)
  );
}

function enforcePitch(pos: Vector3, target: Vector3, fallbackDir: Vector3): void {
  TMP_DIR.copy(pos).sub(target);
  const horiz = Math.hypot(TMP_DIR.x, TMP_DIR.z);
  if (horiz < 1e-6) {
    TMP_DIR.copy(fallbackDir).normalize();
    pos.copy(target).addScaledVector(TMP_DIR, ROUTE_CAMERA_SAFETY.minDistance);
    return;
  }
  const pitchDeg = (Math.atan2(TMP_DIR.y, horiz) * 180) / Math.PI;
  const minP = ROUTE_CAMERA_SAFETY.minPitchDeg;
  const maxP = ROUTE_CAMERA_SAFETY.maxPitchDeg;
  if (pitchDeg < minP || pitchDeg > maxP) {
    const clamped = Math.min(maxP, Math.max(minP, pitchDeg));
    const rad = (clamped * Math.PI) / 180;
    const dist = Math.hypot(TMP_DIR.x, TMP_DIR.y, TMP_DIR.z);
    const hy = Math.cos(rad) * dist;
    const y = Math.sin(rad) * dist;
    const scale = hy / horiz;
    pos.set(target.x + TMP_DIR.x * scale, target.y + y, target.z + TMP_DIR.z * scale);
  }
}

function enforceSafety(pos: Vector3, target: Vector3): void {
  if (pos.y < ROUTE_CAMERA_SAFETY.minElevation) pos.y = ROUTE_CAMERA_SAFETY.minElevation;
  if (pos.y > ROUTE_CAMERA_SAFETY.maxElevation) pos.y = ROUTE_CAMERA_SAFETY.maxElevation;
  if (target.y < 0.05) target.y = 0.05;
  const dist = pos.distanceTo(target);
  if (dist < ROUTE_CAMERA_SAFETY.minDistance) {
    TMP_DIR.copy(pos).sub(target);
    if (TMP_DIR.lengthSq() < 1e-8) TMP_DIR.set(0.5, 1, 0.5);
    TMP_DIR.normalize();
    pos.copy(target).addScaledVector(TMP_DIR, ROUTE_CAMERA_SAFETY.minDistance);
    pos.y = Math.max(pos.y, ROUTE_CAMERA_SAFETY.minElevation);
  }
  if (dist > ROUTE_CAMERA_SAFETY.maxDistance) {
    TMP_DIR.copy(pos).sub(target).normalize();
    pos.copy(target).addScaledVector(TMP_DIR, ROUTE_CAMERA_SAFETY.maxDistance);
  }
}

function clampDistance(distance: number): number {
  if (!Number.isFinite(distance)) return ROUTE_CAMERA_SAFETY.minDistance;
  return Math.min(ROUTE_CAMERA_SAFETY.maxDistance, Math.max(ROUTE_CAMERA_SAFETY.minDistance, distance));
}
