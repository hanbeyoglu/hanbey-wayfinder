import type { Point2D } from '../types';

export interface PlanSize { width: number; height: number }
export interface ScreenRect { left: number; top: number; width: number; height: number }

export function naturalSizeToPlanSize(width: number, height: number, extent = 100): PlanSize {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) throw new Error('Background dimensions must be positive.');
  const scale = extent / Math.max(width, height);
  return { width: width * scale, height: height * scale };
}

export function screenPointToPlan(clientX: number, clientY: number, rect: ScreenRect, plan: PlanSize): Point2D {
  if (rect.width <= 0 || rect.height <= 0) throw new Error('Editor surface must have a positive size.');
  return [
    ((clientX - rect.left) / rect.width) * plan.width,
    ((clientY - rect.top) / rect.height) * plan.height
  ];
}

export function planPointToScreen(point: Point2D, rect: ScreenRect, plan: PlanSize): Point2D {
  return [
    rect.left + (point[0] / plan.width) * rect.width,
    rect.top + (point[1] / plan.height) * rect.height
  ];
}
