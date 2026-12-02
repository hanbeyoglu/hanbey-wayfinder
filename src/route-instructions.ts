import {
  nodeDistance,
  type RouteInstruction,
  type RouteNode,
  type RoutePoint,
  type RouteResult
} from './routing-types';

export type { RouteInstruction, RouteInstructionType } from './routing-types';

export interface BuildRouteInstructionsOptions {
  turnThresholdDeg?: number;
  continueMerge?: boolean;
  destinationLabel?: string;
}

function turnDegrees(a: RoutePoint, b: RoutePoint, c: RoutePoint): number {
  const abx = b.position[0] - a.position[0];
  const aby = b.position[1] - a.position[1];
  const bcx = c.position[0] - b.position[0];
  const bcy = c.position[1] - b.position[1];
  const abLen = Math.hypot(abx, aby) || 1;
  const bcLen = Math.hypot(bcx, bcy) || 1;
  const cross = (abx / abLen) * (bcy / bcLen) - (aby / abLen) * (bcx / bcLen);
  const dot = (abx / abLen) * (bcx / bcLen) + (aby / abLen) * (bcy / bcLen);
  return (Math.atan2(cross, dot) * 180) / Math.PI;
}

export function buildRouteInstructions(
  result: Pick<RouteResult, 'points' | 'nodeIds' | 'distance'>,
  options: BuildRouteInstructionsOptions = {}
): RouteInstruction[] {
  const threshold = options.turnThresholdDeg ?? 28;
  const points = result.points;
  const nodeIds = result.nodeIds;
  if (!points.length) return [];

  const instructions: RouteInstruction[] = [{ type: 'start', atNodeId: nodeIds[0], distance: 0 }];
  if (points.length === 1) {
    instructions.push({ type: 'arrive', atNodeId: nodeIds[0], distance: 0, label: options.destinationLabel });
    return instructions;
  }

  let segmentDistance = 0;
  for (let i = 1; i < points.length; i += 1) {
    const prev = points[i - 1]!;
    const curr = points[i]!;
    segmentDistance += nodeDistance(prev.position, curr.position);
    if (i === points.length - 1) break;
    const next = points[i + 1]!;
    if (prev.floorId !== curr.floorId || curr.floorId !== next.floorId) {
      instructions.push({ type: 'continue', distance: segmentDistance, atNodeId: nodeIds[i] });
      segmentDistance = 0;
      continue;
    }
    const degrees = turnDegrees(prev, curr, next);
    if (Math.abs(degrees) < threshold) continue;
    instructions.push({
      type: degrees > 0 ? 'turn-left' : 'turn-right',
      distance: segmentDistance,
      atNodeId: nodeIds[i]
    });
    segmentDistance = 0;
  }

  if (segmentDistance > 0.05 || instructions.length === 1) {
    instructions.push({ type: 'continue', distance: segmentDistance || result.distance });
  }

  if (options.continueMerge !== false) {
    const merged: RouteInstruction[] = [];
    for (const step of instructions) {
      const last = merged[merged.length - 1];
      if (last?.type === 'continue' && step.type === 'continue') {
        last.distance = (last.distance ?? 0) + (step.distance ?? 0);
        continue;
      }
      merged.push({ ...step });
    }
    instructions.length = 0;
    instructions.push(...merged);
  }

  instructions.push({
    type: 'arrive',
    distance: 0,
    atNodeId: nodeIds[nodeIds.length - 1],
    label: options.destinationLabel
  });
  return instructions;
}

export function formatRouteDistance(distance: number, unitsPerMeter?: number): string {
  if (unitsPerMeter && unitsPerMeter > 0) {
    const meters = distance / unitsPerMeter;
    return `${Math.round(meters)} m`;
  }
  return `yaklaşık mesafe · ${Math.round(distance)}`;
}

export function summarizeRouteInstructions(instructions: readonly RouteInstruction[]): string[] {
  const lines: string[] = [];
  for (const step of instructions) {
    if (step.type === 'start') continue;
    if (step.type === 'continue') lines.push('Koridorda ilerleyin');
    else if (step.type === 'turn-left') lines.push('Sola dönün');
    else if (step.type === 'turn-right') lines.push('Sağa dönün');
    else if (step.type === 'connector-approach') lines.push('Bağlantıya ilerleyin');
    else if (step.type === 'go-up') lines.push('Yukarı çıkın');
    else if (step.type === 'go-down') lines.push('Aşağı inin');
    else if (step.type === 'pass-floor') lines.push('Kat geçiliyor');
    else if (step.type === 'exit-connector') lines.push('Bağlantıdan çıkın');
    else if (step.type === 'arrive') {
      lines.push(step.label ? `${step.label} girişine ulaştınız` : 'Hedefe ulaştınız');
    }
  }
  return lines;
}

export function nodeLookup(nodes: readonly RouteNode[]): Map<string, RouteNode> {
  return new Map(nodes.map((node) => [node.id, node]));
}
