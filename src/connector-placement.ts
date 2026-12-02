import type { MapConnector, MapPoi } from './poi-types';
import type { MapDocumentV2, Point2D } from './types';
import {
  resolveEscalatorBand,
  resolveEscalatorBandByConnectorId,
  type ResolvedEscalatorBand
} from './escalator-band';

export type ResolvedConnectorPlacement = {
  connectorId: string;
  floorId: string;
  modelAnchor: Point2D;
  approachPoint: Point2D;
  landingPoint: Point2D;
  boardingPoint?: Point2D;
  exitPoint?: Point2D;
  iconAnchor: Point2D;
  labelAnchor?: Point2D;
  approachRouteNodeId: string;
  landingRouteNodeId?: string;
  bandId?: string;
  warnings: string[];
};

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

function nodeById(document: MapDocumentV2, id: string | undefined) {
  if (!id) return undefined;
  return document.routingGraph?.nodes.find((node) => node.id === id);
}

export function resolveEscalatorConnectorPlacement(
  document: MapDocumentV2,
  connector: MapConnector,
  options: {
    pairedConnector?: MapConnector | null;
    approachRouteNodeId?: string;
  } = {}
): ResolvedConnectorPlacement {
  const band = resolveEscalatorBand(document, connector, {
    pairedConnector: options.pairedConnector,
    approachRouteNodeId: options.approachRouteNodeId
  });
  return placementFromBand(band);
}

function placementFromBand(band: ResolvedEscalatorBand): ResolvedConnectorPlacement {
  return {
    connectorId: band.connectorId,
    floorId: band.floorId,
    modelAnchor: band.modelAnchor,
    approachPoint: band.approachPoint,
    landingPoint: band.lowerLandingCenter,
    boardingPoint: band.boardingPoint,
    exitPoint: band.exitPoint,
    iconAnchor: band.iconAnchor,
    labelAnchor: band.iconAnchor,
    approachRouteNodeId: band.approachRouteNodeId,
    landingRouteNodeId: band.approachRouteNodeId,
    bandId: band.bandId,
    warnings: band.warnings
  };
}

export function resolveConnectorPlacement(
  document: MapDocumentV2,
  connectorId: string
): ResolvedConnectorPlacement | null {
  const connector = document.connectors?.find((item) => item.id === connectorId);
  if (!connector) return null;
  if (connector.type === 'escalator') {
    const band = resolveEscalatorBandByConnectorId(document, connectorId);
    return band ? placementFromBand(band) : null;
  }

  const approachRouteNodeId =
    connector.routeNodeId ??
    nearestRouteNodeId(document, connector.floorId, connector.point) ??
    '';
  const node = nodeById(document, approachRouteNodeId);
  const approachPoint = node ? ([...node.position] as Point2D) : connector.point;
  return {
    connectorId: connector.id,
    floorId: connector.floorId,
    modelAnchor: connector.point,
    approachPoint,
    landingPoint: approachPoint,
    boardingPoint: approachPoint,
    iconAnchor: connector.point,
    labelAnchor: connector.point,
    approachRouteNodeId,
    landingRouteNodeId: approachRouteNodeId,
    warnings: []
  };
}

/** POI icon — escalator band iconAnchor; bank ortası kullanılmaz. */
export function resolvePoiIconAnchor(document: MapDocumentV2, poi: MapPoi): Point2D {
  if (poi.connectorId) {
    const placement = resolveConnectorPlacement(document, poi.connectorId);
    if (placement) return placement.iconAnchor;
  }
  return poi.point;
}

export type { ResolvedEscalatorBand };
