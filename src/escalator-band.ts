import type { MapConnector, MapPoi } from './poi-types';
import type { MapDocumentV2, MapSpace, Point2D, SpaceEntrance } from './types';
import {
  resolveEscalatorBankGeometry,
  type EscalatorBankGeometry
} from './vertical-connector-geometry';

export type ResolvedEscalatorBand = {
  bandId: string;
  connectorId: string;
  direction: 'up' | 'down';
  fromFloorId: string;
  toFloorId: string;
  floorId: string;

  lowerLandingCenter: Point2D;
  upperLandingCenter: Point2D;
  lowerApproachPoint: Point2D;
  upperExitPoint: Point2D;

  boardingPoint: Point2D;
  exitPoint: Point2D;
  iconAnchor: Point2D;
  approachPoint: Point2D;
  approachRouteNodeId: string;

  centerline: [Point2D, Point2D];
  width: number;
  heading: number;
  modelAnchor: Point2D;
  warnings: string[];
};

const DEFAULT_ICON_CORRIDOR_OFFSET = 0.4;
const MAX_ICON_BOARDING_DIST = 0.8;

function spaceRing(space: MapSpace): readonly Point2D[] {
  return space.geometry?.outer ?? space.polygon;
}

function nodeById(document: MapDocumentV2, id: string | undefined) {
  if (!id) return undefined;
  return document.routingGraph?.nodes.find((node) => node.id === id);
}

function nearestRouteNodeId(
  document: MapDocumentV2,
  floorId: string,
  point: Point2D,
  kinds: readonly string[] = ['path', 'junction', 'entrance', 'connector']
): string | undefined {
  const nodes = document.routingGraph?.nodes.filter(
    (node) => node.floorId === floorId && kinds.includes(node.kind)
  );
  if (!nodes?.length) return undefined;
  let best = nodes[0]!;
  let bestD = Number.POSITIVE_INFINITY;
  for (const node of nodes) {
    const d = Math.hypot(node.position[0] - point[0], node.position[1] - point[1]);
    if (d < bestD) {
      best = node;
      bestD = d;
    }
  }
  return best.id;
}

function normalize2(dx: number, dy: number): Point2D {
  const len = Math.hypot(dx, dy) || 1;
  return [dx / len, dy / len];
}

/** Map planında yön boyunca offset (birim = plan birimi). */
export function moveAlongDirection(point: Point2D, direction: Point2D, distance: number): Point2D {
  return [point[0] + direction[0] * distance, point[1] + direction[1] * distance];
}

function lerpPoint(a: Point2D, b: Point2D, t: number): Point2D {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
}

function dist2(a: Point2D, b: Point2D): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1]);
}

/**
 * Seçili UP/DOWN band için resolved placement.
 * Approach route node ile hizalı boarding/icon — bank ortasına düşmez.
 */
export function resolveEscalatorBand(
  document: MapDocumentV2,
  connector: MapConnector,
  options: {
    space?: MapSpace;
    entrances?: readonly SpaceEntrance[];
    pairedConnector?: MapConnector | null;
    approachRouteNodeId?: string;
    iconCorridorOffset?: number;
    linkedFromFloorId?: string;
    linkedToFloorId?: string;
  } = {}
): ResolvedEscalatorBand {
  const warnings: string[] = [];
  const space =
    options.space ??
    document.spaces.find((item) => item.floorId === connector.floorId && item.type === 'escalator');

  const ring = space
    ? spaceRing(space)
    : ([
        [connector.point[0] - 2, connector.point[1] - 0.5],
        [connector.point[0] + 2, connector.point[1] - 0.5],
        [connector.point[0] + 2, connector.point[1] + 1],
        [connector.point[0] - 2, connector.point[1] + 1]
      ] as Point2D[]);

  const floor = document.floors.find((item) => item.id === connector.floorId);
  const bank: EscalatorBankGeometry = resolveEscalatorBankGeometry({
    connector,
    ring,
    entrances: options.entrances ?? space?.entrances,
    unitsPerMeter: floor?.unitsPerMeter ?? 1,
    upConnectorId: connector.direction === 'down' ? options.pairedConnector?.id : connector.id,
    downConnectorId: connector.direction === 'down' ? connector.id : options.pairedConnector?.id,
    displayMode: 'cutaway'
  });

  const direction: 'up' | 'down' = connector.direction === 'down' ? 'down' : 'up';
  const geometricBoarding = direction === 'up' ? bank.upApproach : bank.downApproach;
  const otherBoarding = direction === 'up' ? bank.downApproach : bank.upApproach;

  const approachRouteNodeId =
    options.approachRouteNodeId ??
    connector.routeNodeId ??
    nearestRouteNodeId(document, connector.floorId, geometricBoarding, [
      'entrance',
      'path',
      'junction'
    ]) ??
    '';
  const approachNode = nodeById(document, approachRouteNodeId);
  const approachPoint: Point2D = approachNode
    ? ([...approachNode.position] as Point2D)
    : ([geometricBoarding[0], Math.min(geometricBoarding[1], 14)] as Point2D);

  if (!approachRouteNodeId) warnings.push('No approach route node found.');

  // Koridor yaklaşımına daha yakın band landing’i seç (demo lane/route hizasını düzeltir)
  const preferNearApproach =
    dist2(approachPoint, geometricBoarding) <= dist2(approachPoint, otherBoarding) + 0.35
      ? geometricBoarding
      : otherBoarding;

  // Boarding: approach → opening arasında, model önünde
  const boardingPoint = lerpPoint(approachPoint, preferNearApproach, 0.72);
  const lowerLandingCenter = preferNearApproach;
  const upperLandingCenter = lerpPoint(preferNearApproach, bank.openingCenter, 0.85);
  const modelAnchor: Point2D = [bank.openingCenter[0], bank.openingCenter[1]];

  const towardCorridor = normalize2(
    approachPoint[0] - boardingPoint[0],
    approachPoint[1] - boardingPoint[1]
  );
  const iconOffset = options.iconCorridorOffset ?? DEFAULT_ICON_CORRIDOR_OFFSET;
  let iconAnchor = moveAlongDirection(boardingPoint, towardCorridor, iconOffset);
  if (dist2(iconAnchor, boardingPoint) > MAX_ICON_BOARDING_DIST) {
    iconAnchor = moveAlongDirection(boardingPoint, towardCorridor, MAX_ICON_BOARDING_DIST);
  }

  const linked = connector.linkedFloorIds ?? [];
  const fromFloorId =
    options.linkedFromFloorId ??
    (direction === 'up' ? connector.floorId : linked[0] ?? connector.floorId);
  const toFloorId =
    options.linkedToFloorId ??
    (direction === 'up' ? linked[0] ?? connector.floorId : connector.floorId);

  const exitPoint = direction === 'up' ? upperLandingCenter : lowerLandingCenter;

  return {
    bandId: `${connector.id}:${direction}`,
    connectorId: connector.id,
    direction,
    fromFloorId,
    toFloorId,
    floorId: connector.floorId,
    lowerLandingCenter,
    upperLandingCenter,
    lowerApproachPoint: approachPoint,
    upperExitPoint: exitPoint,
    boardingPoint,
    exitPoint,
    iconAnchor,
    approachPoint,
    approachRouteNodeId,
    centerline: [lowerLandingCenter, upperLandingCenter],
    width: bank.bandWidth,
    heading: bank.heading,
    modelAnchor,
    warnings: [...warnings, ...bank.warnings]
  };
}

export function resolveEscalatorBandByConnectorId(
  document: MapDocumentV2,
  connectorId: string
): ResolvedEscalatorBand | null {
  const connector = document.connectors?.find((item) => item.id === connectorId);
  if (!connector || connector.type !== 'escalator') return null;
  const paired =
    document.connectors?.find(
      (item) =>
        item.type === 'escalator' &&
        item.floorId === connector.floorId &&
        item.id !== connector.id
    ) ?? null;
  return resolveEscalatorBand(document, connector, { pairedConnector: paired });
}

/** Journey selected band icon — bank ortası değil. */
export function resolveEscalatorPoiIconAnchor(document: MapDocumentV2, poi: MapPoi): Point2D | null {
  if (!poi.connectorId) return null;
  const band = resolveEscalatorBandByConnectorId(document, poi.connectorId);
  return band ? band.iconAnchor : null;
}

export { MAX_ICON_BOARDING_DIST, DEFAULT_ICON_CORRIDOR_OFFSET };
