import { Vector3 } from 'three';
import { mapPointToWorld } from './scene-math';
import type { RoutePoint } from './routing-types';

export interface RouteSample {
  position: Vector3;
  /** World-space tangent, normalized (XZ). */
  tangent: Vector3;
  distanceFromStart: number;
  normalizedProgress: number;
}

export interface RouteArcLengthPath {
  samples: RouteSample[];
  totalLength: number;
  /** Dense polyline for continuous sampling (reused vectors). */
  points: Vector3[];
  distances: number[];
}

const TMP = new Vector3();
const TMP_TAN = new Vector3();

export function buildRouteArcLengthPath(
  points: readonly RoutePoint[],
  elevation = 0.1
): RouteArcLengthPath {
  const world: Vector3[] = [];
  for (const point of points) {
    const w = mapPointToWorld(point.position, elevation);
    const prev = world[world.length - 1];
    if (prev && prev.distanceToSquared(w) < 1e-8) continue;
    world.push(w);
  }
  if (world.length === 0 && points[0]) {
    world.push(mapPointToWorld(points[0].position, elevation));
  }

  const distances: number[] = [0];
  let total = 0;
  for (let i = 1; i < world.length; i += 1) {
    total += world[i]!.distanceTo(world[i - 1]!);
    distances.push(total);
  }
  if (total <= 1e-8) total = 0;

  const samples: RouteSample[] = world.map((position, index) => {
    const distanceFromStart = distances[index] ?? 0;
    let tangent: Vector3;
    if (world.length < 2) tangent = new Vector3(1, 0, 0);
    else if (index === 0) {
      tangent = new Vector3().subVectors(world[1]!, world[0]!).normalize();
    } else if (index === world.length - 1) {
      tangent = new Vector3().subVectors(world[index]!, world[index - 1]!).normalize();
    } else {
      tangent = new Vector3()
        .subVectors(world[index]!, world[index - 1]!)
        .add(new Vector3().subVectors(world[index + 1]!, world[index]!))
        .normalize();
    }
    if (tangent.lengthSq() < 1e-10) tangent.set(1, 0, 0);
    return {
      position: position.clone(),
      tangent,
      distanceFromStart,
      normalizedProgress: total > 0 ? distanceFromStart / total : 0
    };
  });

  return { samples, totalLength: total, points: world, distances };
}

/** Arc-length mesafesinde konum + teğet (hedef vektörlere yazar; allocation yok). */
export function sampleAtDistance(
  path: RouteArcLengthPath,
  distance: number,
  outPosition: Vector3,
  outTangent: Vector3
): void {
  const { points, distances, totalLength } = path;
  if (points.length === 0) {
    outPosition.set(0, 0, 0);
    outTangent.set(1, 0, 0);
    return;
  }
  if (points.length === 1 || totalLength <= 1e-8) {
    outPosition.copy(points[0]!);
    outTangent.copy(path.samples[0]?.tangent ?? TMP_TAN.set(1, 0, 0));
    return;
  }
  const d = Math.min(Math.max(distance, 0), totalLength);
  let i = 1;
  while (i < distances.length && (distances[i] ?? 0) < d) i += 1;
  const i1 = Math.min(i, points.length - 1);
  const i0 = Math.max(0, i1 - 1);
  const d0 = distances[i0]!;
  const d1 = distances[i1]!;
  const span = Math.max(d1 - d0, 1e-8);
  const t = (d - d0) / span;
  outPosition.copy(points[i0]!).lerp(points[i1]!, t);
  outTangent.subVectors(points[i1]!, points[i0]!);
  if (outTangent.lengthSq() < 1e-10) {
    outTangent.copy(path.samples[i0]?.tangent ?? TMP.set(1, 0, 0));
  } else {
    outTangent.normalize();
  }
}

export function sampleAtProgress(
  path: RouteArcLengthPath,
  progress: number,
  outPosition: Vector3,
  outTangent: Vector3
): void {
  sampleAtDistance(path, progress * path.totalLength, outPosition, outTangent);
}

export function arrowSlots(
  path: RouteArcLengthPath,
  spacing: number,
  options: { maxArrows?: number; minArrows?: number } = {}
): number[] {
  const maxArrows = options.maxArrows ?? 24;
  const minArrows = options.minArrows ?? 1;
  if (path.totalLength <= 1e-6) return [];
  const step = Math.max(spacing, path.totalLength / maxArrows);
  const count = Math.max(minArrows, Math.min(maxArrows, Math.floor(path.totalLength / step)));
  const slots: number[] = [];
  if (count === 1) {
    slots.push(path.totalLength * 0.5);
    return slots;
  }
  const usable = path.totalLength * 0.88;
  const start = path.totalLength * 0.08;
  const gap = usable / (count - 1);
  for (let i = 0; i < count; i += 1) slots.push(start + gap * i);
  return slots;
}
