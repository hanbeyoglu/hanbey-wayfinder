import type { RouteJourney, RouteJourneyPlaybackPhase } from './route-journey-types';
import {
  createJourneyRuntimeState,
  type JourneyRuntimeState,
  type PlannedRouteJourney
} from './route-journey-plan';

export type CameraOwner =
  | 'user'
  | 'journey'
  | 'floor-transition'
  | 'vertical-transfer'
  | 'route'
  | 'focus'
  | 'overview'
  | null;

export type JourneyPreflightPhase =
  | 'idle'
  | 'validating'
  | 'cancelling-conflicts'
  | 'returning-to-origin'
  | 'stabilizing-origin'
  | 'ready'
  | 'playing-leg'
  | 'paused'
  | 'interrupted'
  | 'failed'
  | 'completed';

export type JourneyOrchestratorSnapshot = {
  journeyId: string | null;
  generation: number;
  preflightPhase: JourneyPreflightPhase;
  playbackPhase: RouteJourneyPlaybackPhase | 'preflight';
  cameraOwner: CameraOwner;
  runtime: JourneyRuntimeState | null;
  currentLegIndex: number;
  currentLegKind: string | null;
  currentLegFloorId: string | null;
  destinationFloorId: string | null;
};

export type JourneyOrchestratorHost = {
  prepareForJourneyPlayback: (generation: number) => void;
  requestOriginFloor: (floorId: string, generation: number, animate: boolean) => void;
  isOriginFloorReady: (floorId: string) => boolean;
  beginPlayingLegs: (generation: number) => void;
  onPreflightFailed: (generation: number, message: string) => void;
  logTrace?: (entry: Record<string, unknown>) => void;
};

/**
 * Journey başlangıç preflight — walking/route camera yalnız ready sonrası.
 * Blocking sleep yok; RAF tick ile ilerler.
 */
export class RouteJourneyOrchestrator {
  private generation = 0;
  private activeGeneration = 0;
  private planned: PlannedRouteJourney | null = null;
  private runtime: JourneyRuntimeState | null = null;
  private preflight: JourneyPreflightPhase = 'idle';
  private cameraOwner: CameraOwner = null;
  private host: JourneyOrchestratorHost | null = null;
  private stabilizeElapsedMs = 0;
  private cameraWritesThisFrame = 0;
  private readonly warnOnMultiCameraWrite: boolean;
  private originRequestSent = false;

  constructor(options: { warnOnMultiCameraWrite?: boolean } = {}) {
    this.warnOnMultiCameraWrite = options.warnOnMultiCameraWrite !== false;
  }

  setHost(host: JourneyOrchestratorHost): void {
    this.host = host;
  }

  get activeJourneyGeneration(): number {
    return this.activeGeneration;
  }

  get preflightPhase(): JourneyPreflightPhase {
    return this.preflight;
  }

  get plannedJourney(): PlannedRouteJourney | null {
    return this.planned;
  }

  get runtimeState(): JourneyRuntimeState | null {
    return this.runtime ? { ...this.runtime } : null;
  }

  get cameraOwnerName(): CameraOwner {
    return this.cameraOwner;
  }

  isGenerationCurrent(generation: number): boolean {
    return generation === this.activeGeneration && this.activeGeneration > 0;
  }

  get cameraWritesThisFrameCount(): number {
    return this.cameraWritesThisFrame;
  }

  beginFrame(): void {
    this.cameraWritesThisFrame = 0;
  }

  /**
   * Kameraya yazmadan önce ownership kontrolü.
   * @returns false ise yazma yapılmamalı
   */
  claimCameraWrite(owner: CameraOwner, generation?: number): boolean {
    if (generation !== undefined && !this.isGenerationCurrent(generation)) return false;
    if (this.cameraOwner && this.cameraOwner !== owner && this.cameraOwner !== 'user') {
      if (this.warnOnMultiCameraWrite && typeof console !== 'undefined') {
        console.warn(
          `[journey] camera ownership conflict: active=${this.cameraOwner} attempted=${owner}`
        );
      }
      return false;
    }
    if (this.cameraWritesThisFrame >= 1 && this.cameraOwner !== owner) {
      if (this.warnOnMultiCameraWrite && typeof console !== 'undefined') {
        console.warn(`[journey] second camera write in frame rejected (owner=${owner})`);
      }
      return false;
    }
    this.cameraOwner = owner;
    this.cameraWritesThisFrame += 1;
    return true;
  }

  setCameraOwner(owner: CameraOwner, generation?: number): void {
    if (generation !== undefined && !this.isGenerationCurrent(generation)) return;
    this.cameraOwner = owner;
  }

  releaseCameraOwner(owner: CameraOwner, generation?: number): void {
    if (generation !== undefined && !this.isGenerationCurrent(generation)) return;
    if (this.cameraOwner === owner) this.cameraOwner = null;
  }

  invalidateGeneration(): number {
    this.activeGeneration = 0;
    this.preflight = 'idle';
    this.planned = null;
    this.runtime = null;
    this.cameraOwner = null;
    this.originRequestSent = false;
    this.stabilizeElapsedMs = 0;
    return this.generation;
  }

  /**
   * Yeni playback — generation üret, preflight başlat.
   */
  startPreflight(planned: PlannedRouteJourney, host: JourneyOrchestratorHost): number {
    this.host = host;
    this.generation += 1;
    this.activeGeneration = this.generation;
    this.planned = planned;
    this.runtime = createJourneyRuntimeState(planned.origin.floorId, planned.destination.floorId);
    this.preflight = 'validating';
    this.cameraOwner = null;
    this.originRequestSent = false;
    this.stabilizeElapsedMs = 0;
    this.trace('start-preflight');
    return this.activeGeneration;
  }

  tick(dtSeconds: number): { needsFrame: boolean; needsRender: boolean } {
    if (!this.planned || !this.host || this.activeGeneration === 0) {
      return { needsFrame: false, needsRender: false };
    }
    const generation = this.activeGeneration;
    const dt = Math.min(dtSeconds, 0.1) * 1000;

    switch (this.preflight) {
      case 'validating': {
        this.preflight = 'cancelling-conflicts';
        this.trace('validating→cancelling');
        return { needsFrame: true, needsRender: true };
      }
      case 'cancelling-conflicts': {
        this.host.prepareForJourneyPlayback(generation);
        if (!this.isGenerationCurrent(generation)) return { needsFrame: false, needsRender: false };
        this.preflight = 'returning-to-origin';
        this.originRequestSent = false;
        this.trace('cancelling→returning');
        return this.advanceReturningToOrigin(generation);
      }
      case 'returning-to-origin':
        return this.advanceReturningToOrigin(generation);
      case 'stabilizing-origin': {
        const origin = this.planned.origin.floorId;
        this.stabilizeElapsedMs += dt;
        if (this.host.isOriginFloorReady(origin) && this.stabilizeElapsedMs >= 50) {
          this.runtime!.visibleFloorId = origin;
          this.runtime!.currentPhysicalFloorId = origin;
          this.preflight = 'ready';
          this.releaseCameraOwner('floor-transition', generation);
          this.trace('stabilizing→ready');
        }
        return { needsFrame: true, needsRender: true };
      }
      case 'ready': {
        this.preflight = 'playing-leg';
        this.host.beginPlayingLegs(generation);
        this.trace('ready→playing');
        return { needsFrame: true, needsRender: true };
      }
      case 'playing-leg':
      case 'paused':
      case 'interrupted':
        return { needsFrame: false, needsRender: false };
      default:
        return { needsFrame: false, needsRender: false };
    }
  }

  private advanceReturningToOrigin(generation: number): { needsFrame: boolean; needsRender: boolean } {
    if (!this.planned || !this.host) return { needsFrame: false, needsRender: false };
    const origin = this.planned.origin.floorId;
    this.setCameraOwner('floor-transition', generation);
    if (!this.originRequestSent) {
      const alreadyReady = this.host.isOriginFloorReady(origin);
      this.host.requestOriginFloor(origin, generation, !alreadyReady);
      this.originRequestSent = true;
      this.trace('request-origin', { alreadyReady });
    }
    if (this.host.isOriginFloorReady(origin)) {
      this.runtime!.visibleFloorId = origin;
      this.runtime!.currentPhysicalFloorId = origin;
      this.preflight = 'stabilizing-origin';
      this.stabilizeElapsedMs = 0;
      this.trace('returning→stabilizing');
    }
    return { needsFrame: true, needsRender: true };
  }

  markPlaying(): void {
    if (this.preflight === 'ready' || this.preflight === 'playing-leg') {
      this.preflight = 'playing-leg';
    }
  }

  markCompleted(generation: number): void {
    if (!this.isGenerationCurrent(generation)) return;
    this.preflight = 'completed';
    this.cameraOwner = null;
  }

  markFailed(generation: number, message: string): void {
    if (!this.isGenerationCurrent(generation)) return;
    this.preflight = 'failed';
    this.host?.onPreflightFailed(generation, message);
    this.cameraOwner = null;
  }

  markPaused(generation: number): void {
    if (!this.isGenerationCurrent(generation)) return;
    this.preflight = 'paused';
    this.setCameraOwner('user', generation);
  }

  markResumed(generation: number): void {
    if (!this.isGenerationCurrent(generation)) return;
    this.preflight = 'playing-leg';
    this.releaseCameraOwner('user', generation);
  }

  updatePhysicalFloor(floorId: string, generation: number): void {
    if (!this.isGenerationCurrent(generation) || !this.runtime) return;
    this.runtime.currentPhysicalFloorId = floorId;
  }

  updateVisibleFloor(floorId: string, generation: number): void {
    if (!this.isGenerationCurrent(generation) || !this.runtime) return;
    this.runtime.visibleFloorId = floorId;
  }

  /**
   * Vertical transfer sonrası tek authoritative floor güncellemesi.
   */
  finalizeVerticalTransfer(input: {
    generation: number;
    toFloorId: string;
  }): boolean {
    if (!this.isGenerationCurrent(input.generation) || !this.runtime) return false;
    this.runtime.currentPhysicalFloorId = input.toFloorId;
    this.runtime.visibleFloorId = input.toFloorId;
    this.trace('finalize-vertical', { toFloorId: input.toFloorId });
    return true;
  }

  getSnapshot(playbackPhase: RouteJourneyPlaybackPhase | 'preflight', legIndex: number, journey: RouteJourney | null): JourneyOrchestratorSnapshot {
    const leg = journey?.legs[legIndex] ?? null;
    let currentLegFloorId: string | null = null;
    let currentLegKind: string | null = null;
    if (leg) {
      currentLegKind = leg.kind;
      currentLegFloorId =
        leg.kind === 'walk' || leg.kind === 'arrival'
          ? leg.floorId
          : this.runtime?.currentPhysicalFloorId ?? leg.fromFloorId;
    }
    return {
      journeyId: this.planned?.id ?? null,
      generation: this.activeGeneration,
      preflightPhase: this.preflight,
      playbackPhase: this.preflight === 'playing-leg' || this.preflight === 'paused' || this.preflight === 'interrupted'
        ? playbackPhase
        : 'preflight',
      cameraOwner: this.cameraOwner,
      runtime: this.runtimeState,
      currentLegIndex: legIndex,
      currentLegKind,
      currentLegFloorId,
      destinationFloorId: this.planned?.destination.floorId ?? null
    };
  }

  private trace(event: string, extra: Record<string, unknown> = {}): void {
    this.host?.logTrace?.({
      event,
      timestamp: typeof performance !== 'undefined' ? performance.now() : Date.now(),
      journeyId: this.planned?.id ?? null,
      generation: this.activeGeneration,
      preflightPhase: this.preflight,
      cameraOwner: this.cameraOwner,
      runtime: this.runtimeState,
      ...extra
    });
  }
}
