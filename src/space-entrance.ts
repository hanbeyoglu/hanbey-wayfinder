import { distancePointToRing, pointInPolygonWithHoles } from './polygon-math';
import type { RouteNode, RoutingGraph } from './routing-types';
import type {
  MapDocumentV2,
  MapSpace,
  Point2D,
  SpaceEntrance,
  SpaceEntranceOperationalState,
  SpaceEntranceRole
} from './types';
import {
  buildWalkableContext,
  validateEntrancePoint,
  validateRouteEdge,
  type WalkableContext
} from './walkable';

const BOUNDARY_TOLERANCE = 0.8;
const PORTAL_MAX_LENGTH = 2.5;

export type SpaceEntranceIssueCode =
  | 'missing-entrance'
  | 'missing-route-node'
  | 'floor-mismatch'
  | 'entrance-far-from-boundary'
  | 'route-node-not-walkable'
  | 'blocked-portal'
  | 'duplicate-entrance-id'
  | 'duplicate-route-node-id'
  | 'route-node-mapped-to-multiple-stores'
  | 'unreachable-entrance'
  | 'entrance-pointing-to-connector-landing'
  | 'closed-entrance'
  | 'invalid-entrance-point';

export type SpaceEntranceIssue = {
  code: SpaceEntranceIssueCode;
  spaceId: string;
  floorId: string;
  entranceId?: string;
  routeNodeId?: string;
  message: string;
};

export type SpaceEntranceAudit = {
  valid: boolean;
  issues: SpaceEntranceIssue[];
  byFloor: Record<
    string,
    {
      retailSpaces: number;
      withValidMainEntrance: number;
      issues: SpaceEntranceIssue[];
    }
  >;
};

const RETAIL_TYPES = new Set([
  'retail',
  'restaurant',
  'cafe',
  'supermarket',
  'banking'
]);

export function isVisitorRetailSpace(space: MapSpace): boolean {
  return RETAIL_TYPES.has(space.type ?? '');
}

export function normalizeSpaceEntrance(
  raw: SpaceEntrance,
  index: number,
  space: MapSpace,
  graph: RoutingGraph | undefined
): SpaceEntrance {
  const id = raw.id?.trim() || `${space.id}-e-${index + 1}`;
  const role: SpaceEntranceRole = raw.role ?? (index === 0 ? 'main' : 'secondary');
  const operationalState: SpaceEntranceOperationalState = raw.operationalState ?? 'open';
  let routeNodeId = raw.routeNodeId;
  if (!routeNodeId && graph) {
    const linked = graph.nodes.find(
      (node) =>
        node.kind === 'entrance' &&
        node.spaceId === space.id &&
        node.floorId === space.floorId
    );
    if (linked) routeNodeId = linked.id;
  }
  return {
    id,
    point: [raw.point[0], raw.point[1]] as Point2D,
    routeNodeId,
    role,
    accessible: raw.accessible ?? role === 'accessible',
    operationalState
  };
}

/** Legacy point-only entrances → tam SpaceEntrance; graph’tan routeNodeId bağlar. */
export function normalizeDocumentSpaceEntrances(document: MapDocumentV2): MapDocumentV2 {
  const graph = document.routingGraph;
  return {
    ...document,
    spaces: document.spaces.map((space) => {
      if (!space.entrances?.length) return space;
      return {
        ...space,
        entrances: space.entrances.map((entrance, index) =>
          normalizeSpaceEntrance(entrance, index, space, graph)
        )
      };
    })
  };
}

export function spaceEntrancesOf(space: MapSpace): readonly SpaceEntrance[] {
  return space.entrances ?? [];
}

export function selectCandidateEntrances(
  space: MapSpace,
  options: { accessible?: boolean } = {}
): SpaceEntrance[] {
  const open = spaceEntrancesOf(space).filter(
    (entrance) => (entrance.operationalState ?? 'open') !== 'closed'
  );
  if (options.accessible) {
    const accessible = open.filter((entrance) => entrance.accessible || entrance.role === 'accessible');
    if (accessible.length) return accessible;
  }
  const main = open.filter((entrance) => (entrance.role ?? 'main') === 'main');
  if (main.length) return main;
  return open;
}

export function validatePortalSegment(
  routeNode: RouteNode,
  entrancePoint: Point2D,
  space: MapSpace,
  context: WalkableContext
): { valid: boolean; reason?: string } {
  const length = Math.hypot(
    entrancePoint[0] - routeNode.position[0],
    entrancePoint[1] - routeNode.position[1]
  );
  if (length > PORTAL_MAX_LENGTH) {
    return { valid: false, reason: `Portal too long (${length.toFixed(2)}m).` };
  }
  if (length < 1e-4) return { valid: true };

  const geometry = space.geometry ?? { outer: space.polygon, holes: [] };
  const boundaryDist = distancePointToRing(entrancePoint, geometry.outer);
  if (boundaryDist > BOUNDARY_TOLERANCE) {
    return { valid: false, reason: 'Entrance point far from space boundary.' };
  }
  if (pointInPolygonWithHoles(entrancePoint, geometry) && boundaryDist > 0.25) {
    return { valid: false, reason: 'Portal would enter deep into store.' };
  }

  const edge = validateRouteEdge(routeNode.position, entrancePoint, context, {
    allowEntranceSpaceIds: [space.id],
    entranceTolerance: 0.35,
    minimumClearance: 0.02
  });
  if (!edge.valid) {
    return { valid: false, reason: edge.reason ?? 'Blocked portal.' };
  }
  return { valid: true };
}

export function auditSpaceEntrances(document: MapDocumentV2): SpaceEntranceAudit {
  const issues: SpaceEntranceIssue[] = [];
  const graph = document.routingGraph;
  const entranceIds = new Map<string, string>();
  const routeNodeOwners = new Map<string, string>();
  const byFloor: SpaceEntranceAudit['byFloor'] = {};

  for (const floor of document.floors) {
    byFloor[floor.id] = { retailSpaces: 0, withValidMainEntrance: 0, issues: [] };
  }

  if (graph) {
    const seenNodeIds = new Set<string>();
    for (const node of graph.nodes) {
      if (seenNodeIds.has(node.id)) {
        issues.push({
          code: 'duplicate-route-node-id',
          spaceId: node.spaceId ?? '',
          floorId: node.floorId,
          routeNodeId: node.id,
          message: `Duplicate route node id "${node.id}".`
        });
      }
      seenNodeIds.add(node.id);
    }
  }

  for (const space of document.spaces) {
    if (!isVisitorRetailSpace(space)) continue;
    const floorBucket = byFloor[space.floorId] ?? {
      retailSpaces: 0,
      withValidMainEntrance: 0,
      issues: []
    };
    byFloor[space.floorId] = floorBucket;
    floorBucket.retailSpaces += 1;

    const context = buildWalkableContext(document, space.floorId);
    const entrances = (space.entrances ?? []).map((entrance, index) =>
      normalizeSpaceEntrance(entrance, index, space, graph)
    );
    if (!entrances.length) {
      const issue: SpaceEntranceIssue = {
        code: 'missing-entrance',
        spaceId: space.id,
        floorId: space.floorId,
        message: `Retail space "${space.id}" has no entrances.`
      };
      issues.push(issue);
      floorBucket.issues.push(issue);
      continue;
    }

    let hasValidMain = false;
    for (const entrance of entrances) {
      const existing = entranceIds.get(entrance.id);
      if (existing && existing !== space.id) {
        const issue: SpaceEntranceIssue = {
          code: 'duplicate-entrance-id',
          spaceId: space.id,
          floorId: space.floorId,
          entranceId: entrance.id,
          message: `Duplicate entrance id "${entrance.id}" (also on "${existing}").`
        };
        issues.push(issue);
        floorBucket.issues.push(issue);
      }
      entranceIds.set(entrance.id, space.id);

      if ((entrance.operationalState ?? 'open') === 'closed') {
        const issue: SpaceEntranceIssue = {
          code: 'closed-entrance',
          spaceId: space.id,
          floorId: space.floorId,
          entranceId: entrance.id,
          message: `Entrance "${entrance.id}" is closed.`
        };
        // closed is not a failure for coverage if another main exists
        floorBucket.issues.push(issue);
        continue;
      }

      if (!entrance.routeNodeId) {
        const issue: SpaceEntranceIssue = {
          code: 'missing-route-node',
          spaceId: space.id,
          floorId: space.floorId,
          entranceId: entrance.id,
          message: `Entrance "${entrance.id}" has no routeNodeId.`
        };
        issues.push(issue);
        floorBucket.issues.push(issue);
        continue;
      }

      const owner = routeNodeOwners.get(entrance.routeNodeId);
      if (owner && owner !== space.id) {
        const issue: SpaceEntranceIssue = {
          code: 'route-node-mapped-to-multiple-stores',
          spaceId: space.id,
          floorId: space.floorId,
          entranceId: entrance.id,
          routeNodeId: entrance.routeNodeId,
          message: `Route node "${entrance.routeNodeId}" mapped to both "${owner}" and "${space.id}".`
        };
        issues.push(issue);
        floorBucket.issues.push(issue);
      }
      routeNodeOwners.set(entrance.routeNodeId, space.id);

      const node = graph?.nodes.find((item) => item.id === entrance.routeNodeId);
      if (!node) {
        const issue: SpaceEntranceIssue = {
          code: 'missing-route-node',
          spaceId: space.id,
          floorId: space.floorId,
          entranceId: entrance.id,
          routeNodeId: entrance.routeNodeId,
          message: `Route node "${entrance.routeNodeId}" not in graph.`
        };
        issues.push(issue);
        floorBucket.issues.push(issue);
        continue;
      }

      if (node.floorId !== space.floorId) {
        const issue: SpaceEntranceIssue = {
          code: 'floor-mismatch',
          spaceId: space.id,
          floorId: space.floorId,
          entranceId: entrance.id,
          routeNodeId: node.id,
          message: `Entrance node floor "${node.floorId}" !== space floor "${space.floorId}".`
        };
        issues.push(issue);
        floorBucket.issues.push(issue);
        continue;
      }

      if (node.kind === 'connector') {
        const issue: SpaceEntranceIssue = {
          code: 'entrance-pointing-to-connector-landing',
          spaceId: space.id,
          floorId: space.floorId,
          entranceId: entrance.id,
          routeNodeId: node.id,
          message: `Entrance "${entrance.id}" points to connector landing "${node.id}".`
        };
        issues.push(issue);
        floorBucket.issues.push(issue);
        continue;
      }

      const pointCheck = validateEntrancePoint(entrance.point, space, context);
      if (!pointCheck.valid) {
        const issue: SpaceEntranceIssue = {
          code:
            pointCheck.reason?.includes('boundary')
              ? 'entrance-far-from-boundary'
              : 'invalid-entrance-point',
          spaceId: space.id,
          floorId: space.floorId,
          entranceId: entrance.id,
          message: pointCheck.reason ?? 'Invalid entrance point.'
        };
        issues.push(issue);
        floorBucket.issues.push(issue);
        continue;
      }

      const nodeWalkable = validateEntrancePoint(node.position, space, context);
      if (!nodeWalkable.valid && node.kind !== 'entrance') {
        const issue: SpaceEntranceIssue = {
          code: 'route-node-not-walkable',
          spaceId: space.id,
          floorId: space.floorId,
          entranceId: entrance.id,
          routeNodeId: node.id,
          message: nodeWalkable.reason ?? 'Route node not walkable.'
        };
        issues.push(issue);
        floorBucket.issues.push(issue);
        continue;
      }

      const portal = validatePortalSegment(node, entrance.point, space, context);
      if (!portal.valid) {
        const issue: SpaceEntranceIssue = {
          code: 'blocked-portal',
          spaceId: space.id,
          floorId: space.floorId,
          entranceId: entrance.id,
          routeNodeId: node.id,
          message: portal.reason ?? 'Blocked portal.'
        };
        issues.push(issue);
        floorBucket.issues.push(issue);
        continue;
      }

      if ((entrance.role ?? 'main') === 'main') hasValidMain = true;
    }

    if (hasValidMain) floorBucket.withValidMainEntrance += 1;
    else if (entrances.length) {
      const issue: SpaceEntranceIssue = {
        code: 'missing-entrance',
        spaceId: space.id,
        floorId: space.floorId,
        message: `Retail space "${space.id}" has no valid main entrance.`
      };
      issues.push(issue);
      floorBucket.issues.push(issue);
    }
  }

  return {
    valid: issues.length === 0,
    issues,
    byFloor
  };
}
