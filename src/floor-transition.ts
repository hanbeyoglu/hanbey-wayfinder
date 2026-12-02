import type { CameraPose } from './route-animation-options';
import { floorDirection } from './floor-elevation';
import {
  applyFloorTransitionEasing,
  applyFloorTransitionReducedMotion,
  type FloorTransitionDirection,
  type FloorTransitionMode,
  type FloorTransitionOptions
} from './floor-transition-options';

export type FloorTransitionPhase =
  | 'idle'
  | 'prepare'
  | 'separate'
  | 'travel'
  | 'settle'
  | 'interrupted';

export interface FloorVisualState {
  floorId: string;
  /** Base elevation + transient separation offset. */
  worldY: number;
  opacity: number;
  visible: boolean;
  /** Raycast / labels / POI etkileşimi. */
  interactive: boolean;
  ghost: boolean;
  /** CSS2D label/POI/kiosk göster. */
  showOverlay: boolean;
}

export interface FloorTransitionTickResult {
  needsFrame: boolean;
  needsRender: boolean;
  phase: FloorTransitionPhase;
  progress: number;
  floors: readonly FloorVisualState[];
  cameraPosition: CameraPose['position'] | null;
  cameraTarget: CameraPose['target'] | null;
  completed: boolean;
  interrupted: boolean;
  /** Geçici separation (plan birimi) — bounds hesabı için. */
  separationOffset: number;
}

export interface FloorTransitionStartInput {
  fromFloorId: string;
  toFloorId: string;
  fromElevation: number;
  toElevation: number;
  orderedFloorIds: readonly string[];
  elevations: ReadonlyMap<string, number>;
  cameraFrom: CameraPose;
  /** Lift ortası kadraj (iki kat). */
  cameraLift: CameraPose;
  /** Settle hedef kadraj. */
  cameraTo: CameraPose;
  /** Plan biriminde ek separation. */
  separationUnits: number;
  options: FloorTransitionOptions;
  prefersReducedMotion: boolean;
}

export interface FloorTransitionEvents {
  onStarted?: (payload: FloorTransitionEventPayload) => void;
  onProgress?: (payload: FloorTransitionEventPayload) => void;
  onCompleted?: (payload: FloorTransitionEventPayload) => void;
  onInterrupted?: (payload: FloorTransitionEventPayload) => void;
}

export interface FloorTransitionEventPayload {
  fromFloorId: string;
  toFloorId: string;
  direction: FloorTransitionDirection;
  progress: number;
  phase: FloorTransitionPhase;
  mode: FloorTransitionMode;
}

/**
 * Architectural stack: Lift → Traverse → Settle.
 * Ayrı RAF yok — WayfinderMap.animate içinde tick edilir.
 */
export class FloorTransitionController {
  private phase: FloorTransitionPhase = 'idle';
  private elapsedMs = 0;
  private progress = 0;
  private input: FloorTransitionStartInput | null = null;
  private effective: FloorTransitionOptions | null = null;
  private direction: FloorTransitionDirection = 'same';
  private lastPublicProgress = -1;
  private events: FloorTransitionEvents = {};

  setEvents(events: FloorTransitionEvents): void {
    this.events = events;
  }

  get isPlaying(): boolean {
    return this.phase !== 'idle' && this.phase !== 'interrupted';
  }

  get currentPhase(): FloorTransitionPhase {
    return this.phase;
  }

  get currentProgress(): number {
    return this.progress;
  }

  get activeInput(): FloorTransitionStartInput | null {
    return this.input;
  }

  start(input: FloorTransitionStartInput): FloorTransitionTickResult {
    this.input = input;
    this.effective = applyFloorTransitionReducedMotion(input.options, input.prefersReducedMotion);
    this.direction = floorDirection(input.fromElevation, input.toElevation);
    this.elapsedMs = 0;
    this.progress = 0;
    this.lastPublicProgress = -1;

    if (
      !this.effective.enabled ||
      this.effective.mode === 'instant' ||
      input.fromFloorId === input.toFloorId ||
      this.effective.durationMs <= 0
    ) {
      this.phase = 'idle';
      this.progress = 1;
      const settled = this.buildSettledStates();
      const payload = this.payload();
      this.events.onStarted?.(payload);
      this.events.onCompleted?.({ ...payload, progress: 1, phase: 'settle' });
      const cameraTo = input.cameraTo;
      this.input = null;
      this.effective = null;
      return {
        needsFrame: false,
        needsRender: true,
        phase: 'idle',
        progress: 1,
        floors: settled,
        cameraPosition: cameraTo.position,
        cameraTarget: cameraTo.target,
        completed: true,
        interrupted: false,
        separationOffset: 0
      };
    }

    this.phase = 'prepare';
    const payload = this.payload();
    this.events.onStarted?.(payload);
    const floors = this.sampleFloors(0);
    return {
      needsFrame: true,
      needsRender: true,
      phase: this.phase,
      progress: 0,
      floors,
      cameraPosition: input.cameraFrom.position,
      cameraTarget: input.cameraFrom.target,
      completed: false,
      interrupted: false,
      separationOffset: 0
    };
  }

  interrupt(): FloorTransitionTickResult {
    if (!this.input || !this.isPlaying) {
      return this.idleResult();
    }
    this.phase = 'interrupted';
    this.progress = 1;
    const settled = this.buildSettledStates();
    const cameraTo = this.input.cameraTo;
    const payload = this.payload();
    this.events.onInterrupted?.(payload);
    this.phase = 'idle';
    this.input = null;
    this.effective = null;
    return {
      needsFrame: false,
      needsRender: true,
      phase: 'interrupted',
      progress: 1,
      floors: settled,
      cameraPosition: cameraTo.position,
      cameraTarget: cameraTo.target,
      completed: false,
      interrupted: true,
      separationOffset: 0
    };
  }

  cancel(): void {
    this.phase = 'idle';
    this.progress = 0;
    this.elapsedMs = 0;
    this.input = null;
    this.effective = null;
    this.lastPublicProgress = -1;
  }

  tick(dtSeconds: number): FloorTransitionTickResult {
    if (!this.input || !this.effective || !this.isPlaying) {
      return this.idleResult();
    }

    const duration = Math.max(1, this.effective.durationMs);
    this.elapsedMs += dtSeconds * 1000;
    const raw = Math.min(1, this.elapsedMs / duration);
    this.progress = applyFloorTransitionEasing(raw, this.effective.easing);
    this.phase = phaseForProgress(this.progress, this.effective);

    const floors = this.sampleFloors(this.progress);
    const cam = this.sampleCamera(this.progress);
    const separationOffset = this.sampleSeparation(this.progress);

    if (this.progress - this.lastPublicProgress >= 0.08 || this.progress >= 1) {
      this.lastPublicProgress = this.progress;
      this.events.onProgress?.(this.payload());
    }

    if (raw >= 1) {
      this.phase = 'settle';
      const settled = this.buildSettledStates();
      const payload = this.payload();
      this.events.onCompleted?.({ ...payload, progress: 1, phase: 'settle' });
      const cameraTo = this.input.cameraTo;
      this.phase = 'idle';
      this.input = null;
      this.effective = null;
      return {
        needsFrame: false,
        needsRender: true,
        phase: 'settle',
        progress: 1,
        floors: settled,
        cameraPosition: cameraTo.position,
        cameraTarget: cameraTo.target,
        completed: true,
        interrupted: false,
        separationOffset: 0
      };
    }

    return {
      needsFrame: true,
      needsRender: true,
      phase: this.phase,
      progress: this.progress,
      floors,
      cameraPosition: cam.position,
      cameraTarget: cam.target,
      completed: false,
      interrupted: false,
      separationOffset
    };
  }

  static buildStackStates(input: {
    activeFloorId: string;
    orderedFloorIds: readonly string[];
    elevations: ReadonlyMap<string, number>;
    options: FloorTransitionOptions;
    restingSeparationUnits?: number;
  }): FloorVisualState[] {
    const { activeFloorId, orderedFloorIds, elevations, options } = input;
    const activeIndex = orderedFloorIds.indexOf(activeFloorId);
    const restSep = input.restingSeparationUnits ?? 0;
    return orderedFloorIds.map((floorId, index) => {
      const elevation = elevations.get(floorId) ?? 0;
      const distance = activeIndex < 0 ? Math.abs(index) : Math.abs(index - activeIndex);
      const sepOffset =
        restSep > 0 && distance > 0
          ? Math.sign(index - activeIndex) * restSep * distance
          : 0;

      if (options.stackMode === 'all') {
        const opacity =
          distance === 0 ? 1 : Math.max(0.05, 1 - distance * options.distantOpacityFalloff);
        return {
          floorId,
          worldY: elevation + sepOffset,
          opacity,
          visible: true,
          interactive: floorId === activeFloorId,
          ghost: floorId !== activeFloorId,
          showOverlay: floorId === activeFloorId
        };
      }
      if (options.stackMode === 'adjacent') {
        const show = distance <= Math.max(0, options.adjacentFloorCount);
        return {
          floorId,
          worldY: elevation + sepOffset,
          opacity: distance === 0 ? 1 : options.adjacentOpacity,
          visible: show,
          interactive: floorId === activeFloorId,
          ghost: floorId !== activeFloorId,
          showOverlay: floorId === activeFloorId
        };
      }
      return {
        floorId,
        worldY: elevation,
        opacity: 1,
        visible: floorId === activeFloorId,
        interactive: floorId === activeFloorId,
        ghost: false,
        showOverlay: floorId === activeFloorId
      };
    });
  }

  private sampleSeparation(progress: number): number {
    const sep = this.input?.separationUnits ?? 0;
    const lift = liftEnvelope(progress);
    const settle = settleEnvelope(progress);
    return sep * lift * (1 - settle * 0.85);
  }

  private sampleFloors(progress: number): FloorVisualState[] {
    const input = this.input!;
    const options = this.effective!;
    const mode = options.mode;
    const sep = this.sampleSeparation(progress);
    const ordered = input.orderedFloorIds;
    const fromIndex = ordered.indexOf(input.fromFloorId);
    const toIndex = ordered.indexOf(input.toFloorId);
    const activeSpan = new Set<string>([input.fromFloorId, input.toFloorId]);
    if (options.showAdjacentFloors) {
      for (const index of [fromIndex, toIndex]) {
        if (index < 0) continue;
        for (let d = 1; d <= options.adjacentFloorCount; d += 1) {
          if (ordered[index - d]) activeSpan.add(ordered[index - d]!);
          if (ordered[index + d]) activeSpan.add(ordered[index + d]!);
        }
      }
    }

    const travelT = travelEnvelope(progress);
    const settleT = settleEnvelope(progress);
    const liftT = liftEnvelope(progress);
    const up = this.direction === 'down' ? -1 : 1;

    return ordered.map((floorId) => {
      const baseY = input.elevations.get(floorId) ?? 0;
      const isSource = floorId === input.fromFloorId;
      const isTarget = floorId === input.toFloorId;
      const visible = activeSpan.has(floorId);
      let opacity = 0;
      let offset = 0;

      if (mode === 'fade') {
        if (isSource) opacity = lerp(1, options.sourceOpacity * (1 - settleT), travelT);
        else if (isTarget) opacity = lerp(0.35, options.targetOpacity, Math.max(liftT, travelT));
        else if (visible) opacity = options.adjacentOpacity * (1 - settleT);
      } else if (mode === 'slide') {
        if (isSource) {
          opacity = lerp(1, options.sourceOpacity * 0.5, travelT) * (1 - settleT * 0.9);
          offset = -up * sep * 0.35;
        } else if (isTarget) {
          opacity = lerp(0.45, options.targetOpacity, Math.max(liftT, travelT));
          offset = up * sep * (1 - travelT) * 0.5;
        } else if (visible) {
          opacity = options.adjacentOpacity * (1 - settleT);
        }
      } else {
        // architectural stack
        if (isSource) {
          offset = -up * sep * 0.5;
          opacity = lerp(1, options.sourceOpacity, travelT) * (1 - settleT * 0.92);
        } else if (isTarget) {
          // Hedef gerçek yönünden gelsin: lift’te ayrışmış, traverse’de yaklaşır
          offset = up * sep * 0.5 * (1 - travelT * 0.85);
          opacity = lerp(0.75, options.targetOpacity, Math.max(liftT * 0.5, travelT));
        } else if (visible) {
          const idx = ordered.indexOf(floorId);
          const mid = (fromIndex + toIndex) / 2;
          offset = Math.sign(idx - mid) * sep * 0.25 * liftT * (1 - settleT);
          opacity = options.adjacentOpacity * (0.7 + 0.3 * liftT) * (1 - settleT);
        }
      }

      // Floor plate hiçbir frame’de kaybolmasın: min opacity
      if ((isSource || isTarget) && visible) {
        opacity = Math.max(opacity, isTarget ? 0.55 : 0.28);
      }

      const showOverlay = false; // Transition boyunca label/POI metin kapalı — reveal finalize sonrası
      const interactive = isTarget && progress > 0.9;
      // Hedef kat normal materyalle kalır (floor plate kaybolmasın); kaynak/komşu ghost
      const ghost = !isTarget;

      return {
        floorId,
        worldY: baseY + offset,
        opacity: clamp01(opacity),
        visible: visible && opacity > 0.02,
        interactive,
        ghost,
        showOverlay
      };
    });
  }

  private sampleCamera(progress: number): { position: CameraPose['position']; target: CameraPose['target'] } {
    const input = this.input!;
    const options = this.effective!;
    const from = input.cameraFrom;
    const lift = input.cameraLift;
    const to = input.cameraTo;
    if (!options.cameraTravel || options.mode === 'fade') {
      // Fade: settle’a yumuşak target Y kayması yok — sabit
      if (options.fitTargetOnArrival && progress > 0.7) {
        const t = (progress - 0.7) / 0.3;
        return {
          position: lerpPose(from.position, to.position, t),
          target: lerpPose(from.target, to.target, t)
        };
      }
      return { position: from.position, target: from.target };
    }

    // 0–liftEnd → from→lift; liftEnd–settleStart → lift→approach; settle → approach→to
    const liftEnd = phaseBoundary(options, 'lift');
    const travelEnd = phaseBoundary(options, 'travel');

    if (progress <= liftEnd) {
      const t = liftEnd <= 0 ? 1 : progress / liftEnd;
      const e = applyFloorTransitionEasing(t, 'ease-out');
      return {
        position: lerpPose(from.position, lift.position, e),
        target: lerpPose(from.target, lift.target, e)
      };
    }
    if (progress <= travelEnd) {
      const t = (progress - liftEnd) / Math.max(1e-6, travelEnd - liftEnd);
      const e = applyFloorTransitionEasing(t, options.easing);
      // Traverse: lift’ten settle’a doğru
      return {
        position: lerpPose(lift.position, to.position, e * 0.85),
        target: lerpPose(lift.target, to.target, e * 0.85)
      };
    }
    const t = (progress - travelEnd) / Math.max(1e-6, 1 - travelEnd);
    const e = applyFloorTransitionEasing(t, 'ease-out');
    const approachPos = lerpPose(lift.position, to.position, 0.85);
    const approachTgt = lerpPose(lift.target, to.target, 0.85);
    return {
      position: lerpPose(approachPos, to.position, e),
      target: lerpPose(approachTgt, to.target, e)
    };
  }

  private buildSettledStates(): FloorVisualState[] {
    const input = this.input!;
    const options = this.effective ?? input.options;
    return FloorTransitionController.buildStackStates({
      activeFloorId: input.toFloorId,
      orderedFloorIds: input.orderedFloorIds,
      elevations: input.elevations,
      options
    });
  }

  private payload(): FloorTransitionEventPayload {
    return {
      fromFloorId: this.input?.fromFloorId ?? '',
      toFloorId: this.input?.toFloorId ?? '',
      direction: this.direction,
      progress: this.progress,
      phase: this.phase,
      mode: this.effective?.mode ?? this.input?.options.mode ?? 'stack'
    };
  }

  private idleResult(): FloorTransitionTickResult {
    return {
      needsFrame: false,
      needsRender: false,
      phase: this.phase,
      progress: this.progress,
      floors: [],
      cameraPosition: null,
      cameraTarget: null,
      completed: false,
      interrupted: false,
      separationOffset: 0
    };
  }
}

function phaseBoundary(options: FloorTransitionOptions, phase: 'lift' | 'travel'): number {
  const total = Math.max(
    1,
    options.liftDurationMs + options.travelDurationMs + options.settleDurationMs
  );
  const lift = options.liftDurationMs / total;
  if (phase === 'lift') return lift;
  return (options.liftDurationMs + options.travelDurationMs) / total;
}

function phaseForProgress(progress: number, options: FloorTransitionOptions): FloorTransitionPhase {
  if (options.mode === 'fade') {
    if (progress < 0.1) return 'prepare';
    if (progress < 0.75) return 'travel';
    return 'settle';
  }
  const liftEnd = phaseBoundary(options, 'lift');
  const travelEnd = phaseBoundary(options, 'travel');
  if (progress < 0.04) return 'prepare';
  if (progress < liftEnd) return 'separate';
  if (progress < travelEnd) return 'travel';
  return 'settle';
}

/** Lift zarfı: erken yükselir, settle’da iner. */
function liftEnvelope(progress: number): number {
  if (progress < 0.08) return progress / 0.08;
  if (progress < 0.72) return 1;
  return Math.max(0, 1 - (progress - 0.72) / 0.28);
}

function travelEnvelope(progress: number): number {
  if (progress < 0.22) return 0;
  if (progress > 0.78) return 1;
  return (progress - 0.22) / 0.56;
}

function settleEnvelope(progress: number): number {
  if (progress < 0.72) return 0;
  return (progress - 0.72) / 0.28;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function lerpPose(
  a: CameraPose['position'] | CameraPose['target'],
  b: CameraPose['position'] | CameraPose['target'],
  t: number
): [number, number, number] {
  return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
}

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value));
}
