import { Box3, MathUtils, Spherical, Vector3 } from 'three';
import type { CameraPose } from './route-animation-options';
import {
  applyFloorTransitionEasing,
  type FloorTransitionEasing
} from './floor-transition-options';
import type { FloorOverviewOptions } from './floor-overview-options';
import { footprintToBox3, type FloorFootprintBoundsInput } from './floor-transition-camera';
import { overviewOpacityForRole, resolveOverviewFloorRole } from './floor-location';

export type FloorOverviewEnterPhase =
  | 'labels-hide'
  | 'pull-back'
  | 'reveal-neighbours'
  | 'stack-settle'
  | 'floor-badges'
  | 'idle';

export type FloorOverviewExitPhase =
  | 'focus'
  | 'isolate'
  | 'travel'
  | 'unfold'
  | 'labels'
  | 'idle';

export type FloorOverviewAnimKind = 'enter' | 'exit' | 'none';

export interface OverviewFloorPose {
  floorId: string;
  worldY: number;
  opacity: number;
  scale: number;
  offsetX: number;
  offsetZ: number;
  ghost: boolean;
  interactive: boolean;
  showOverlay: boolean;
  visible: boolean;
}

export interface OverviewTickResult {
  needsFrame: boolean;
  needsRender: boolean;
  kind: FloorOverviewAnimKind;
  phase: FloorOverviewEnterPhase | FloorOverviewExitPhase;
  progress: number;
  floors: OverviewFloorPose[];
  cameraPosition: [number, number, number] | null;
  cameraTarget: [number, number, number] | null;
  showBadges: boolean;
  completed: boolean;
  targetFloorId: string | null;
}

interface OverviewAnimInput {
  kind: 'enter' | 'exit';
  fromFloorId: string;
  toFloorId: string | null;
  orderedAsc: readonly string[];
  baseElevations: ReadonlyMap<string, number>;
  overviewYs: ReadonlyMap<string, number>;
  options: FloorOverviewOptions;
  cameraFrom: CameraPose;
  cameraTo: CameraPose;
  hoverFloorId: string | null;
  reducedMotion: boolean;
  durationMs: number;
  easing: FloorTransitionEasing;
}

const ENTER_WEIGHTS = {
  'labels-hide': 0.06,
  'pull-back': 0.22,
  'reveal-neighbours': 0.28,
  'stack-settle': 0.28,
  'floor-badges': 0.16
} as const;

const EXIT_WEIGHTS = {
  focus: 0.12,
  isolate: 0.22,
  travel: 0.36,
  unfold: 0.2,
  labels: 0.1
} as const;

/**
 * Elevation sırası korunarak minimum separation ile overview Y’leri üretir.
 * orderedAsc: bodrum → üst.
 */
export function computeOverviewFloorYs(
  orderedAsc: readonly string[],
  elevations: ReadonlyMap<string, number>,
  options: Pick<FloorOverviewOptions, 'separationMeters' | 'verticalExaggeration'>,
  unitsPerMeter: number
): Map<string, number> {
  const minSep = Math.max(0.5, options.separationMeters * Math.max(0.01, unitsPerMeter));
  const ys = new Map<string, number>();
  let prevY: number | null = null;
  for (const id of orderedAsc) {
    let y = (elevations.get(id) ?? 0) * options.verticalExaggeration;
    if (prevY !== null && y - prevY < minSep) {
      y = prevY + minSep;
    }
    ys.set(id, y);
    prevY = y;
  }
  return ys;
}

/** Overview stack bounds — tüm kat footprint + overview Y. */
export function computeBuildingOverviewBounds(
  footprints: ReadonlyMap<string, FloorFootprintBoundsInput>,
  overviewYs: ReadonlyMap<string, number>
): Box3 {
  const bounds = new Box3();
  let empty = true;
  for (const [floorId, fp] of footprints) {
    const y = overviewYs.get(floorId) ?? 0;
    const box = footprintToBox3(fp, y);
    if (empty) {
      bounds.copy(box);
      empty = false;
    } else {
      bounds.union(box);
    }
  }
  if (empty) {
    bounds.setFromCenterAndSize(new Vector3(0, 0, 0), new Vector3(10, 10, 10));
  }
  return bounds;
}

export function fitCameraToBuildingOverview(options: {
  bounds: Box3;
  cameraFov: number;
  aspect: number;
  azimuth: number;
  polar: number;
  fillRatio?: number;
  maxDistance?: number;
  minDistance?: number;
  viewportPadding?: { top: number; right: number; bottom: number; left: number };
  viewportWidth?: number;
  viewportHeight?: number;
}): CameraPose {
  const fill = Math.max(0.55, Math.min(0.82, options.fillRatio ?? 0.72));
  const padding = 1 / fill;
  const center = options.bounds.getCenter(new Vector3());
  const size = options.bounds.getSize(new Vector3());
  const radius = Math.max(size.length() * 0.5, 6);

  let aspect = options.aspect;
  if (options.viewportPadding && options.viewportWidth && options.viewportHeight) {
    const w = Math.max(options.viewportWidth, 1);
    const h = Math.max(options.viewportHeight, 1);
    const availW = Math.max(w - options.viewportPadding.left - options.viewportPadding.right, w * 0.35);
    const availH = Math.max(h - options.viewportPadding.top - options.viewportPadding.bottom, h * 0.35);
    aspect = availW / availH;
  }

  const verticalFov = MathUtils.degToRad(options.cameraFov);
  const horizontalFov = 2 * Math.atan(Math.tan(verticalFov / 2) * aspect);
  const limitingFov = Math.min(verticalFov, horizontalFov);
  let distance = Math.max(options.minDistance ?? 8, (radius * padding) / Math.sin(limitingFov / 2));
  if (options.maxDistance !== undefined) {
    distance = Math.min(distance, Math.max(options.minDistance ?? 8, options.maxDistance));
  }

  const polar = MathUtils.clamp(options.polar, 0.35, 1.35);
  const spherical = new Spherical(distance, polar, options.azimuth);
  const offset = new Vector3().setFromSpherical(spherical);
  const position = center.clone().add(offset);

  return {
    position: [position.x, position.y, position.z],
    target: [center.x, center.y, center.z]
  };
}

export function buildIdleOverviewPoses(input: {
  orderedAsc: readonly string[];
  overviewYs: ReadonlyMap<string, number>;
  options: FloorOverviewOptions;
  hoveredFloorId: string | null;
  focusedFloorId: string | null;
  /** Yeni highlight state — varsa focusedFloorId yerine kullanılır. */
  highlight?: import('./floor-location').FloorOverviewHighlightState;
  hoverOffsetDir: { x: number; z: number };
  unitsPerMeter: number;
}): OverviewFloorPose[] {
  const { options, hoveredFloorId } = input;
  const highlight = input.highlight ?? {
    locationFloorId: input.focusedFloorId,
    activeFloorId: null,
    hoveredFloorId,
    selectedFloorId: null,
    destinationFloorId: null
  };
  const offsetM = options.hoveredFloorOffset * input.unitsPerMeter;
  return input.orderedAsc.map((floorId) => {
    const role = resolveOverviewFloorRole(floorId, highlight);
    const hovered = hoveredFloorId === floorId;
    const emphasized = role === 'location' || role === 'destination' || role === 'selected';
    return {
      floorId,
      worldY: input.overviewYs.get(floorId) ?? 0,
      opacity: overviewOpacityForRole(role, options),
      scale: hovered || emphasized ? options.hoveredFloorScale : options.floorScale,
      offsetX: hovered ? input.hoverOffsetDir.x * offsetM : 0,
      offsetZ: hovered ? input.hoverOffsetDir.z * offsetM : 0,
      ghost: role !== 'location',
      interactive: true,
      showOverlay: false,
      visible: true
    };
  });
}

/** Badge ekran tarafı — kamera azimutuna göre footprint sol kenarı. */
export function overviewBadgeLocalOffset(
  footprint: FloorFootprintBoundsInput,
  azimuth: number
): [number, number, number] {
  const ring = footprint.footprint.outer;
  const minX = Math.min(...ring.map((p) => p[0]));
  const maxX = Math.max(...ring.map((p) => p[0]));
  const minZ = Math.min(...ring.map((p) => p[1]));
  const maxZ = Math.max(...ring.map((p) => p[1]));
  const cx = (minX + maxX) * 0.5;
  const cz = (minZ + maxZ) * 0.5;
  const halfW = (maxX - minX) * 0.5;
  const halfD = (maxZ - minZ) * 0.5;
  // Kameranın sağına doğru (azimut + 90°)
  const sideAz = azimuth + Math.PI * 0.5;
  const sx = Math.sin(sideAz);
  const sz = Math.cos(sideAz);
  const edge = Math.max(halfW, halfD) + 1.8;
  return [cx + sx * edge, 0.35, cz + sz * edge];
}

function phaseFromProgress(
  progress: number,
  weights: Record<string, number>
): { phase: string; local: number } {
  let acc = 0;
  const entries = Object.entries(weights);
  for (let i = 0; i < entries.length; i += 1) {
    const [name, w] = entries[i]!;
    const next = acc + w;
    if (progress <= next || i === entries.length - 1) {
      const local = w <= 0 ? 1 : MathUtils.clamp((progress - acc) / w, 0, 1);
      return { phase: name, local };
    }
    acc = next;
  }
  const last = entries[entries.length - 1]!;
  return { phase: last[0], local: 1 };
}

export class FloorOverviewController {
  private input: OverviewAnimInput | null = null;
  private elapsed = 0;
  private playing = false;
  private progress = 0;

  get isPlaying(): boolean {
    return this.playing;
  }

  get kind(): FloorOverviewAnimKind {
    return this.input?.kind ?? 'none';
  }

  start(input: OverviewAnimInput): void {
    this.input = input;
    this.elapsed = 0;
    this.progress = 0;
    this.playing = true;
  }

  cancel(): void {
    this.playing = false;
    this.input = null;
    this.elapsed = 0;
    this.progress = 0;
  }

  tick(dt: number): OverviewTickResult {
    if (!this.playing || !this.input) {
      return idleTick();
    }
    const duration = Math.max(1, this.input.durationMs);
    this.elapsed += dt * 1000;
    this.progress = Math.min(1, this.elapsed / duration);
    const eased = applyFloorTransitionEasing(this.progress, this.input.easing);
    const sample = this.input.kind === 'enter' ? this.sampleEnter(eased) : this.sampleExit(eased);
    if (this.progress >= 1) {
      this.playing = false;
      return { ...sample, completed: true, needsFrame: false };
    }
    return { ...sample, completed: false, needsFrame: true, needsRender: true };
  }

  private sampleEnter(progress: number): OverviewTickResult {
    const input = this.input!;
    const { phase, local } = phaseFromProgress(progress, ENTER_WEIGHTS);
    const singleY = input.baseElevations.get(input.fromFloorId) ?? 0;
    const floors = input.orderedAsc.map((floorId) => {
      const overviewY = input.overviewYs.get(floorId) ?? 0;
      const baseY = input.baseElevations.get(floorId) ?? 0;
      let worldY = singleY;
      let opacity = floorId === input.fromFloorId ? 1 : 0;
      let visible = floorId === input.fromFloorId;

      if (phase === 'labels-hide') {
        worldY = baseY;
        opacity = floorId === input.fromFloorId ? 1 : 0.08;
        visible = true; // plate’ler kaybolmasın — çok düşük opacity
      } else if (phase === 'pull-back') {
        worldY = baseY;
        opacity = floorId === input.fromFloorId ? 1 : MathUtils.lerp(0.08, 0.22, local);
        visible = true;
      } else if (phase === 'reveal-neighbours') {
        const t = local;
        worldY = baseY + (overviewY - baseY) * t;
        opacity =
          floorId === input.fromFloorId
            ? 1
            : MathUtils.lerp(0.22, input.options.nonHoveredOpacity, t);
        visible = true;
      } else {
        const t = phase === 'stack-settle' ? local : 1;
        worldY = MathUtils.lerp(
          baseY + (overviewY - baseY) * 0.85,
          overviewY,
          phase === 'stack-settle' ? t : 1
        );
        opacity =
          floorId === input.fromFloorId
            ? 1
            : MathUtils.lerp(input.options.nonHoveredOpacity * 0.7, input.options.nonHoveredOpacity, t);
        visible = true;
      }

      return {
        floorId,
        worldY,
        opacity,
        scale: input.options.floorScale,
        offsetX: 0,
        offsetZ: 0,
        ghost: floorId !== input.fromFloorId || phase !== 'labels-hide',
        interactive: false,
        showOverlay: false,
        visible
      } satisfies OverviewFloorPose;
    });

    const camT =
      phase === 'labels-hide'
        ? 0
        : phase === 'pull-back'
          ? local * 0.45
          : phase === 'reveal-neighbours'
            ? 0.45 + local * 0.35
            : phase === 'stack-settle'
              ? 0.8 + local * 0.2
              : 1;
    const camera = lerpPose(input.cameraFrom, input.cameraTo, camT);

    return {
      needsFrame: true,
      needsRender: true,
      kind: 'enter',
      phase: phase as FloorOverviewEnterPhase,
      progress,
      floors,
      cameraPosition: camera.position,
      cameraTarget: camera.target,
      showBadges: phase === 'floor-badges' || (phase === 'stack-settle' && local > 0.7),
      completed: false,
      targetFloorId: null
    };
  }

  private sampleExit(progress: number): OverviewTickResult {
    const input = this.input!;
    const targetId = input.toFloorId ?? input.fromFloorId;
    const { phase, local } = phaseFromProgress(progress, EXIT_WEIGHTS);
    const targetOverviewY = input.overviewYs.get(targetId) ?? 0;
    const targetBaseY = input.baseElevations.get(targetId) ?? 0;

    const floors = input.orderedAsc.map((floorId) => {
      const overviewY = input.overviewYs.get(floorId) ?? 0;
      const isTarget = floorId === targetId;
      const above = overviewY > targetOverviewY;
      let worldY = overviewY;
      let opacity = isTarget ? input.options.selectedOpacity : input.options.nonHoveredOpacity;
      let visible = true;

      if (phase === 'focus') {
        opacity = isTarget
          ? MathUtils.lerp(input.options.hoveredOpacity, input.options.selectedOpacity, local)
          : MathUtils.lerp(input.options.nonHoveredOpacity, input.options.nonHoveredOpacity * 0.35, local);
      } else if (phase === 'isolate') {
        const push = (above ? 1 : -1) * local * Math.max(4, Math.abs(overviewY - targetOverviewY) * 0.35 + 3);
        worldY = overviewY + (isTarget ? 0 : push);
        opacity = isTarget
          ? input.options.selectedOpacity
          : MathUtils.lerp(input.options.nonHoveredOpacity * 0.35, 0.12, local);
      } else if (phase === 'travel') {
        worldY = isTarget
          ? MathUtils.lerp(targetOverviewY, targetBaseY, local)
          : overviewY + (above ? 1 : -1) * (8 + local * 12);
        opacity = isTarget ? 1 : MathUtils.lerp(0.12, 0, local);
        visible = isTarget || opacity > 0.02;
      } else {
        // unfold / labels
        worldY = isTarget ? targetBaseY : overviewY;
        opacity = isTarget ? 1 : 0;
        visible = isTarget;
      }

      return {
        floorId,
        worldY,
        opacity,
        scale: isTarget && (phase === 'focus' || phase === 'isolate')
          ? input.options.hoveredFloorScale
          : input.options.floorScale,
        offsetX: 0,
        offsetZ: 0,
        ghost: !isTarget || phase === 'focus' || phase === 'isolate',
        interactive: false,
        showOverlay: false,
        visible
      } satisfies OverviewFloorPose;
    });

    const camT =
      phase === 'focus'
        ? local * 0.15
        : phase === 'isolate'
          ? 0.15 + local * 0.25
          : phase === 'travel'
            ? 0.4 + local * 0.45
            : phase === 'unfold'
              ? 0.85 + local * 0.15
              : 1;
    const camera = lerpPose(input.cameraFrom, input.cameraTo, camT);

    return {
      needsFrame: true,
      needsRender: true,
      kind: 'exit',
      phase: phase as FloorOverviewExitPhase,
      progress,
      floors,
      cameraPosition: camera.position,
      cameraTarget: camera.target,
      showBadges: phase === 'focus' || phase === 'isolate',
      completed: false,
      targetFloorId: targetId
    };
  }
}

function lerpPose(from: CameraPose, to: CameraPose, t: number): CameraPose {
  const u = MathUtils.clamp(t, 0, 1);
  return {
    position: [
      from.position[0] + (to.position[0] - from.position[0]) * u,
      from.position[1] + (to.position[1] - from.position[1]) * u,
      from.position[2] + (to.position[2] - from.position[2]) * u
    ],
    target: [
      from.target[0] + (to.target[0] - from.target[0]) * u,
      from.target[1] + (to.target[1] - from.target[1]) * u,
      from.target[2] + (to.target[2] - from.target[2]) * u
    ]
  };
}

function idleTick(): OverviewTickResult {
  return {
    needsFrame: false,
    needsRender: false,
    kind: 'none',
    phase: 'idle',
    progress: 1,
    floors: [],
    cameraPosition: null,
    cameraTarget: null,
    showBadges: false,
    completed: false,
    targetFloorId: null
  };
}

/** Reduced motion süreleri. */
export function overviewEnterDurationMs(reduced: boolean): number {
  return reduced ? 280 : 1100;
}

export function overviewExitDurationMs(reduced: boolean): number {
  return reduced ? 320 : 1400;
}

export function shortestAngleDelta(from: number, to: number): number {
  let d = to - from;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}
