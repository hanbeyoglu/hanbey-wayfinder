import {
  edgeLength,
  nodeDistance,
  type FindRouteOptions,
  type RouteEdge,
  type RouteNode,
  type RouteResult,
  type RoutingGraph
} from './routing-types';

interface Neighbor {
  nodeId: string;
  edgeId: string;
  cost: number;
}

function buildAdjacency(
  graph: RoutingGraph,
  accessibleOnly: boolean
): { nodes: Map<string, RouteNode>; adjacency: Map<string, Neighbor[]> } {
  const nodes = new Map(graph.nodes.map((node) => [node.id, node]));
  const adjacency = new Map<string, Neighbor[]>();
  for (const node of graph.nodes) adjacency.set(node.id, []);

  for (const edge of graph.edges) {
    if (edge.status === 'inactive') continue;
    if (accessibleOnly && edge.accessible === false) continue;
    const from = nodes.get(edge.from);
    const to = nodes.get(edge.to);
    if (!from || !to) continue;
    if (accessibleOnly && (from.accessible === false || to.accessible === false)) continue;
    const cost = edgeLength(edge, nodes);
    if (!Number.isFinite(cost)) continue;
    adjacency.get(edge.from)!.push({ nodeId: edge.to, edgeId: edge.id, cost });
    if (edge.bidirectional !== false) {
      adjacency.get(edge.to)!.push({ nodeId: edge.from, edgeId: edge.id, cost });
    }
  }
  return { nodes, adjacency };
}

/** Deterministik A*: eşit maliyette daha küçük nodeId tercih edilir. */
export function findRoute(graph: RoutingGraph, options: FindRouteOptions): RouteResult {
  const { fromNodeId, toNodeId, accessible = false } = options;
  if (!fromNodeId || !toNodeId) {
    return { status: 'invalid', nodeIds: [], points: [], distance: 0, reason: 'fromNodeId and toNodeId are required.' };
  }
  const nodeIds = new Set(graph.nodes.map((node) => node.id));
  if (!nodeIds.has(fromNodeId) || !nodeIds.has(toNodeId)) {
    return { status: 'invalid', nodeIds: [], points: [], distance: 0, reason: 'Unknown route node.' };
  }
  if (fromNodeId === toNodeId) {
    const node = graph.nodes.find((item) => item.id === fromNodeId)!;
    return {
      status: 'success',
      nodeIds: [fromNodeId],
      points: [{ floorId: node.floorId, position: [...node.position] as [number, number] }],
      distance: 0
    };
  }

  const { nodes, adjacency } = buildAdjacency(graph, accessible);
  const goal = nodes.get(toNodeId)!;
  const open = new Set<string>([fromNodeId]);
  const cameFrom = new Map<string, string>();
  const gScore = new Map<string, number>([[fromNodeId, 0]]);
  const fScore = new Map<string, number>([[fromNodeId, nodeDistance(nodes.get(fromNodeId)!.position, goal.position)]]);
  const closed = new Set<string>();
  const maxIterations = Math.max(64, nodes.size * nodes.size + 16);
  let iterations = 0;

  while (open.size) {
    iterations += 1;
    if (iterations > maxIterations) {
      return {
        status: 'unreachable',
        nodeIds: [],
        points: [],
        distance: 0,
        reason: `Routing aborted after ${maxIterations} iterations (possible graph cycle).`
      };
    }
    let current: string | null = null;
    let bestF = Number.POSITIVE_INFINITY;
    for (const id of open) {
      const score = fScore.get(id) ?? Number.POSITIVE_INFINITY;
      if (score < bestF || (score === bestF && (current === null || id < current))) {
        bestF = score;
        current = id;
      }
    }
    if (!current) break;
    if (current === toNodeId) {
      const path: string[] = [current];
      while (cameFrom.has(path[0]!)) path.unshift(cameFrom.get(path[0]!)!);
      const points = path.map((id) => {
        const node = nodes.get(id)!;
        return { floorId: node.floorId, position: [...node.position] as [number, number] };
      });
      return {
        status: 'success',
        nodeIds: path,
        points,
        distance: gScore.get(toNodeId) ?? 0
      };
    }
    open.delete(current);
    closed.add(current);
    const currentG = gScore.get(current) ?? Number.POSITIVE_INFINITY;
    for (const neighbor of adjacency.get(current) ?? []) {
      if (closed.has(neighbor.nodeId)) continue;
      const tentative = currentG + neighbor.cost;
      const known = gScore.get(neighbor.nodeId);
      if (known !== undefined && tentative > known) continue;
      if (known !== undefined && tentative === known) {
        const previous = cameFrom.get(neighbor.nodeId);
        if (previous === undefined || current < previous) cameFrom.set(neighbor.nodeId, current);
        continue;
      }
      cameFrom.set(neighbor.nodeId, current);
      gScore.set(neighbor.nodeId, tentative);
      const heuristic = nodeDistance(nodes.get(neighbor.nodeId)!.position, goal.position);
      fScore.set(neighbor.nodeId, tentative + heuristic);
      open.add(neighbor.nodeId);
    }
  }

  return {
    status: 'unreachable',
    nodeIds: [],
    points: [],
    distance: 0,
    reason: `No path from "${fromNodeId}" to "${toNodeId}".`
  };
}

export function validateRoutingGraphShape(graph: RoutingGraph): string[] {
  const errors: string[] = [];
  const nodeIds = new Set<string>();
  for (const node of graph.nodes) {
    if (nodeIds.has(node.id)) errors.push(`Duplicate route node id "${node.id}".`);
    nodeIds.add(node.id);
    if (!Number.isFinite(node.position[0]) || !Number.isFinite(node.position[1])) {
      errors.push(`Route node "${node.id}" has non-finite coordinates.`);
    }
  }
  const edgeIds = new Set<string>();
  for (const edge of graph.edges) {
    if (edgeIds.has(edge.id)) errors.push(`Duplicate route edge id "${edge.id}".`);
    edgeIds.add(edge.id);
    if (edge.from === edge.to) errors.push(`Self-edge "${edge.id}" is invalid.`);
    if (!nodeIds.has(edge.from) || !nodeIds.has(edge.to)) {
      errors.push(`Route edge "${edge.id}" references unknown nodes.`);
    }
  }
  return errors;
}

export function listActiveEdges(graph: RoutingGraph): RouteEdge[] {
  return graph.edges.filter((edge) => edge.status !== 'inactive');
}
