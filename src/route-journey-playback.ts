import type { RouteJourney, RouteJourneyPlaybackOptions, RouteJourneyPlaybackPhase, VerticalTransferLeg } from './route-journey-types';
import { DEFAULT_ROUTE_JOURNEY_PLAYBACK } from './route-journey-types';

export type JourneyPlaybackEvents = {
  onLegStarted?: (payload: { journeyId: string; legIndex: number; kind: string }) => void;
  onLegCompleted?: (payload: { journeyId: string; legIndex: number; kind: string }) => void;
  onVerticalStarted?: (payload: {
    journeyId: string;
    connectorId: string;
    fromFloorId: string;
    toFloorId: string;
    connectorType?: string;
    direction?: 'up' | 'down';
    bandId?: string;
  }) => void;
  onFloorPassed?: (payload: {
    journeyId: string;
    connectorId: string;
    floorId: string;
    direction: 'up' | 'down';
    isStop: boolean;
    progress: number;
  }) => void;
  onVerticalArrived?: (payload: { journeyId: string; floorId: string; connectorId: string }) => void;
  onPaused?: (payload: { journeyId: string; phase: RouteJourneyPlaybackPhase }) => void;
  onResumed?: (payload: { journeyId: string; phase: RouteJourneyPlaybackPhase }) => void;
  onCompleted?: (payload: { journeyId: string }) => void;
};

export type JourneyPlaybackTick = {
  needsFrame: boolean;
  needsRender: boolean;
  phase: RouteJourneyPlaybackPhase;
  legIndex: number;
  /** 0–1 within current phase */
  phaseProgress: number;
  /** Vertical transfer visualization */
  transfer?: {
    connectorId: string;
    fromFloorId: string;
    toFloorId: string;
    currentFloorId: string;
    progress: number;
    passedFloorId: string | null;
  };
  /** Walk leg that should be playing / visible */
  activeWalkLegIndex: number | null;
  /** Floor that should be active for single-floor view */
  displayFloorId: string | null;
  openFullFloor: boolean;
  completed: boolean;
};

/**
 * RAF-driven journey playback — blocking sleep yok.
 */
export class RouteJourneyPlaybackController {
  private journey: RouteJourney | null = null;
  private options: RouteJourneyPlaybackOptions = { ...DEFAULT_ROUTE_JOURNEY_PLAYBACK };
  private phase: RouteJourneyPlaybackPhase = 'idle';
  private legIndex = 0;
  private elapsedMs = 0;
  private phaseDurationMs = 1;
  private playing = false;
  private paused = false;
  private events: JourneyPlaybackEvents = {};
  private lastPassedFloor: string | null = null;
  private resumePhase: RouteJourneyPlaybackPhase = 'idle';

  setEvents(events: JourneyPlaybackEvents): void {
    this.events = events;
  }

  setOptions(partial: Partial<RouteJourneyPlaybackOptions>): void {
    this.options = { ...this.options, ...partial };
  }

  getOptions(): RouteJourneyPlaybackOptions {
    return { ...this.options };
  }

  get isPlaying(): boolean {
    return this.playing && !this.paused;
  }

  get isActive(): boolean {
    return this.playing || this.paused;
  }

  get currentPhase(): RouteJourneyPlaybackPhase {
    return this.paused ? 'paused' : this.phase;
  }

  get currentLegIndex(): number {
    return this.legIndex;
  }

  getJourney(): RouteJourney | null {
    return this.journey;
  }

  start(journey: RouteJourney, options?: Partial<RouteJourneyPlaybackOptions>): void {
    this.journey = journey;
    if (options) this.setOptions(options);
    this.legIndex = 0;
    this.elapsedMs = 0;
    this.playing = true;
    this.paused = false;
    this.lastPassedFloor = null;
    this.enterLeg(0);
  }

  pause(): void {
    if (!this.playing || this.paused) return;
    this.resumePhase = this.phase;
    this.paused = true;
    this.phase = 'paused';
    this.events.onPaused?.({ journeyId: this.journey!.id, phase: this.resumePhase });
  }

  resume(): void {
    if (!this.paused || !this.journey) return;
    this.paused = false;
    this.phase = this.resumePhase === 'paused' ? 'walking' : this.resumePhase;
    this.events.onResumed?.({ journeyId: this.journey.id, phase: this.phase });
  }

  interrupt(): void {
    if (!this.playing && !this.paused) return;
    this.paused = true;
    this.resumePhase = this.phase === 'paused' ? this.resumePhase : this.phase;
    this.phase = 'interrupted';
    this.events.onPaused?.({ journeyId: this.journey!.id, phase: 'interrupted' });
  }

  cancel(): void {
    this.journey = null;
    this.playing = false;
    this.paused = false;
    this.phase = 'idle';
    this.legIndex = 0;
    this.elapsedMs = 0;
  }

  restartCurrentLeg(): void {
    if (!this.journey) return;
    this.paused = false;
    this.playing = true;
    this.enterLeg(this.legIndex);
  }

  /** Walk ribbon / kamera bittiğinde çağrılır. */
  notifyWalkLegComplete(): void {
    if (!this.journey || this.paused) return;
    const leg = this.journey.legs[this.legIndex];
    if (leg?.kind !== 'walk' || this.phase !== 'walking') return;
    this.completeCurrentLeg();
  }

  nextLeg(): void {
    if (!this.journey) return;
    this.completeCurrentLeg();
  }

  previousLeg(): void {
    if (!this.journey || this.legIndex <= 0) return;
    this.legIndex -= 1;
    this.enterLeg(this.legIndex);
  }

  tick(dtSeconds: number): JourneyPlaybackTick {
    if (!this.journey || !this.playing) {
      return idleTick();
    }
    if (this.paused) {
      return {
        needsFrame: false,
        needsRender: false,
        phase: this.phase,
        legIndex: this.legIndex,
        phaseProgress: this.elapsedMs / this.phaseDurationMs,
        activeWalkLegIndex: this.walkLegIndex(),
        displayFloorId: this.displayFloor(),
        openFullFloor: this.shouldOpenFullFloor(),
        completed: false
      };
    }

    // Sekme gizlenmesi: büyük dt’yi kırp
    const dt = Math.min(dtSeconds, 0.1) * 1000;
    this.elapsedMs += dt;
    const progress = Math.min(1, this.elapsedMs / Math.max(1, this.phaseDurationMs));

    const leg = this.journey.legs[this.legIndex];
    let transfer: JourneyPlaybackTick['transfer'];
    let passedFloorId: string | null = null;

    if (leg?.kind === 'vertical-transfer' && (this.phase === 'vertical-travel' || this.phase === 'intermediate-floor')) {
      const floors = this.verticalFloorSequence(leg);
      const idx = Math.min(floors.length - 1, Math.floor(progress * Math.max(1, floors.length - 1)));
      const currentFloorId = floors[idx] ?? leg.toFloorId;
      if (
        this.options.showTraversedFloors &&
        currentFloorId !== leg.fromFloorId &&
        currentFloorId !== leg.toFloorId &&
        currentFloorId !== this.lastPassedFloor
      ) {
        this.lastPassedFloor = currentFloorId;
        passedFloorId = currentFloorId;
        const isStop = leg.stopFloorIds.includes(currentFloorId);
        this.events.onFloorPassed?.({
          journeyId: this.journey.id,
          connectorId: leg.connectorId,
          floorId: currentFloorId,
          direction: leg.direction,
          isStop,
          progress
        });
        // Non-stop elevator floors are semantic cues only. They must not interrupt travel.
        if (isStop && this.phase === 'vertical-travel') {
          this.phase = 'intermediate-floor';
          this.elapsedMs = 0;
          this.phaseDurationMs = Math.max(120, this.options.intermediateFloorPauseMs);
        }
      }
      transfer = {
        connectorId: leg.connectorId,
        fromFloorId: leg.fromFloorId,
        toFloorId: leg.toFloorId,
        currentFloorId,
        progress,
        passedFloorId
      };
    }

    // Yürüme fazı: ribbon/kamera tamamlanınca notifyWalkLegComplete ile ilerler
    if (leg?.kind !== 'walk' && progress >= 1) {
      this.advancePhase();
    }

    return {
      needsFrame: true,
      needsRender: true,
      phase: this.phase,
      legIndex: this.legIndex,
      phaseProgress: Math.min(1, this.elapsedMs / Math.max(1, this.phaseDurationMs)),
      transfer,
      activeWalkLegIndex: this.walkLegIndex(),
      displayFloorId: this.displayFloor(),
      openFullFloor: this.shouldOpenFullFloor(),
      completed: this.phase === 'idle' && !this.playing
    };
  }

  private enterLeg(index: number): void {
    const journey = this.journey!;
    if (index >= journey.legs.length) {
      this.playing = false;
      this.phase = 'idle';
      this.events.onCompleted?.({ journeyId: journey.id });
      return;
    }
    this.legIndex = index;
    this.elapsedMs = 0;
    this.lastPassedFloor = null;
    const leg = journey.legs[index]!;
    this.events.onLegStarted?.({ journeyId: journey.id, legIndex: index, kind: leg.kind });

    if (leg.kind === 'walk') {
      this.phase = 'walking';
      this.phaseDurationMs = Math.max(800, leg.distanceMeters * 180) + this.options.walkingPauseMs;
    } else if (leg.kind === 'vertical-transfer') {
      this.phase = 'connector-arrival';
      const approachMs =
        typeof this.options.verticalTransfer?.approachDurationMs === 'number'
          ? this.options.verticalTransfer.approachDurationMs
          : this.options.connectorArrivalPauseMs;
      this.phaseDurationMs = Math.max(120, approachMs);
      this.events.onVerticalStarted?.({
        journeyId: journey.id,
        connectorId: leg.connectorId,
        fromFloorId: leg.fromFloorId,
        toFloorId: leg.toFloorId,
        connectorType: leg.connectorType,
        direction: leg.direction
      });
    } else {
      this.phase = 'destination-arrival';
      this.phaseDurationMs = this.options.destinationFloorPauseMs;
    }
  }

  private advancePhase(): void {
    const journey = this.journey!;
    const leg = journey.legs[this.legIndex];
    if (!leg) {
      this.completeCurrentLeg();
      return;
    }

    if (leg.kind === 'walk') {
      this.completeCurrentLeg();
      return;
    }

    if (leg.kind === 'arrival') {
      this.completeCurrentLeg();
      return;
    }

    // vertical-transfer phase machine
    if (this.phase === 'connector-arrival') {
      const elevatorLike =
        leg.connectorType === 'elevator' || leg.connectorType === 'accessible-elevator';
      this.phase = elevatorLike ? 'vertical-travel' : 'transfer-intro';
      this.elapsedMs = 0;
      if (elevatorLike) {
        const floors = Math.max(1, Math.abs(this.floorSpan(leg)));
        const perFloor = this.verticalTravelDurationMs(leg);
        this.phaseDurationMs = Math.max(120, floors * perFloor);
        return;
      }
      const vt = this.options.verticalTransfer;
      const cueMs =
        typeof vt?.directionCueDurationMs === 'number' ? vt.directionCueDurationMs : 1100;
      const boardMs = Math.max(450, cueMs * 0.45);
      this.phaseDurationMs = Math.max(120, boardMs + cueMs * 0.55);
      return;
    }
    if (this.phase === 'transfer-intro') {
      this.phase = 'vertical-travel';
      this.elapsedMs = 0;
      const floors = Math.max(1, Math.abs(this.floorSpan(leg)));
      const perFloor = this.verticalTravelDurationMs(leg);
      this.phaseDurationMs = Math.max(120, floors * perFloor);
      return;
    }
    if (this.phase === 'intermediate-floor') {
      this.phase = 'vertical-travel';
      this.elapsedMs = 0;
      // kalan yol
      this.phaseDurationMs = Math.max(
        this.verticalTravelDurationMs(leg),
        this.verticalTravelDurationMs(leg) * 0.8
      );
      return;
    }
    if (this.phase === 'vertical-travel') {
      this.phase = 'transfer-arrival';
      this.elapsedMs = 0;
      this.phaseDurationMs = Math.max(
        120,
        this.options.verticalTransfer?.arrivalDurationMs ?? this.options.destinationFloorPauseMs
      );
      this.events.onVerticalArrived?.({
        journeyId: journey.id,
        floorId: leg.toFloorId,
        connectorId: leg.connectorId
      });
      return;
    }
    if (this.phase === 'transfer-arrival') {
      const elevatorLike =
        leg.connectorType === 'elevator' || leg.connectorType === 'accessible-elevator';
      if (elevatorLike) {
        this.completeCurrentLeg();
        return;
      }
      this.phase = 'next-floor-ready';
      this.elapsedMs = 0;
      this.phaseDurationMs = 400;
      return;
    }
    this.completeCurrentLeg();
  }

  private completeCurrentLeg(): void {
    const journey = this.journey!;
    const leg = journey.legs[this.legIndex];
    if (leg) {
      this.events.onLegCompleted?.({ journeyId: journey.id, legIndex: this.legIndex, kind: leg.kind });
    }
    this.enterLeg(this.legIndex + 1);
  }

  private floorSpan(leg: VerticalTransferLeg): number {
    return 1 + leg.traversedFloorIds.length;
  }

  private verticalTravelDurationMs(leg: VerticalTransferLeg): number {
    const configured = this.options.verticalTransfer?.travelDurationMsPerFloor;
    if (typeof configured === 'number') return Math.max(120, configured);
    const elevatorLike = leg.connectorType === 'elevator' || leg.connectorType === 'accessible-elevator';
    return elevatorLike ? this.options.verticalTravelMsPerFloor : 1100;
  }

  private verticalFloorSequence(leg: VerticalTransferLeg): string[] {
    return [leg.fromFloorId, ...leg.traversedFloorIds, leg.toFloorId];
  }

  private walkLegIndex(): number | null {
    if (!this.journey) return null;
    const leg = this.journey.legs[this.legIndex];
    if (leg?.kind === 'walk' && this.phase === 'walking') return this.legIndex;
    return null;
  }

  private displayFloor(): string | null {
    if (!this.journey) return null;
    const leg = this.journey.legs[this.legIndex];
    if (!leg) return null;
    if (leg.kind === 'walk') return leg.floorId;
    if (leg.kind === 'arrival') return leg.floorId;
    if (leg.kind === 'vertical-transfer') {
      if (this.phase === 'transfer-arrival' || this.phase === 'next-floor-ready') return leg.toFloorId;
      if (this.phase === 'connector-arrival' || this.phase === 'transfer-intro') return leg.fromFloorId;
      return null; // stack mode during travel
    }
    return null;
  }

  private shouldOpenFullFloor(): boolean {
    if (!this.journey) return false;
    const leg = this.journey.legs[this.legIndex];
    if (!leg || leg.kind !== 'vertical-transfer') {
      return this.phase === 'walking' || this.phase === 'destination-arrival' || this.phase === 'next-floor-ready';
    }
    // Direct elevator: intermediate floors not opened as full floor
    if (leg.stopFloorIds.length === 0 && !this.options.openIntermediateFloorsForDirectElevator) {
      return this.phase === 'next-floor-ready' || this.phase === 'transfer-arrival';
    }
    // Escalator stops: open intermediate as full floor during intermediate-floor if isStop
    return (
      this.phase === 'intermediate-floor' ||
      this.phase === 'next-floor-ready' ||
      this.phase === 'transfer-arrival'
    );
  }
}

function idleTick(): JourneyPlaybackTick {
  return {
    needsFrame: false,
    needsRender: false,
    phase: 'idle',
    legIndex: 0,
    phaseProgress: 0,
    activeWalkLegIndex: null,
    displayFloorId: null,
    openFullFloor: false,
    completed: false
  };
}
