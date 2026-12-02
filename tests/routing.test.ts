import { describe, expect, it } from 'vitest';
import { findRoute, validateRoutingGraphShape } from '../src/routing';
import type { RoutingGraph } from '../src/routing-types';

const graph: RoutingGraph = {
  nodes: [
    { id: 'a', floorId: 'f', position: [0, 0], kind: 'path' },
    { id: 'b', floorId: 'f', position: [2, 0], kind: 'path' },
    { id: 'c', floorId: 'f', position: [2, 2], kind: 'path' },
    { id: 'd', floorId: 'f', position: [0, 2], kind: 'path' },
    { id: 'e', floorId: 'f', position: [4, 0], kind: 'path', accessible: false }
  ],
  edges: [
    { id: 'ab', from: 'a', to: 'b', bidirectional: true },
    { id: 'bc', from: 'b', to: 'c', bidirectional: true },
    { id: 'ad', from: 'a', to: 'd', bidirectional: true },
    { id: 'dc', from: 'd', to: 'c', distance: 10, bidirectional: true },
    { id: 'be', from: 'b', to: 'e', accessible: false, bidirectional: true },
    { id: 'one-way', from: 'c', to: 'e', bidirectional: false },
    { id: 'inactive', from: 'a', to: 'c', status: 'inactive', distance: 0.1, bidirectional: true }
  ]
};

describe('findRoute', () => {
  it('selects the shortest route', () => {
    const result = findRoute(graph, { fromNodeId: 'a', toNodeId: 'c' });
    expect(result.status).toBe('success');
    expect(result.nodeIds).toEqual(['a', 'b', 'c']);
    expect(result.distance).toBeCloseTo(4);
  });

  it('honors unidirectional edges', () => {
    const forward = findRoute(graph, { fromNodeId: 'c', toNodeId: 'e' });
    expect(forward.status).toBe('success');
    const reverse = findRoute(
      { ...graph, edges: graph.edges.filter((edge) => edge.id === 'one-way' || edge.id === 'be') },
      { fromNodeId: 'e', toNodeId: 'c' }
    );
    expect(reverse.status).toBe('unreachable');
  });

  it('uses bidirectional edges both ways', () => {
    expect(findRoute(graph, { fromNodeId: 'b', toNodeId: 'a' }).status).toBe('success');
  });

  it('ignores inactive edges', () => {
    const result = findRoute(graph, { fromNodeId: 'a', toNodeId: 'c' });
    expect(result.nodeIds).not.toEqual(['a', 'c']);
  });

  it('respects accessible mode', () => {
    const open = findRoute(graph, { fromNodeId: 'a', toNodeId: 'e' });
    expect(open.status).toBe('success');
    const accessible = findRoute(graph, { fromNodeId: 'a', toNodeId: 'e', accessible: true });
    expect(accessible.status).toBe('unreachable');
  });

  it('reports unreachable destinations', () => {
    const isolated: RoutingGraph = {
      nodes: [
        { id: 'x', floorId: 'f', position: [0, 0], kind: 'path' },
        { id: 'y', floorId: 'f', position: [1, 0], kind: 'path' }
      ],
      edges: []
    };
    const result = findRoute(isolated, { fromNodeId: 'x', toNodeId: 'y' });
    expect(result.status).toBe('unreachable');
    expect(result.reason).toMatch(/No path/);
  });

  it('returns zero-length route for same start/end', () => {
    const result = findRoute(graph, { fromNodeId: 'a', toNodeId: 'a' });
    expect(result).toMatchObject({ status: 'success', nodeIds: ['a'], distance: 0 });
  });

  it('is deterministic on equal-cost ties', () => {
    const tied: RoutingGraph = {
      nodes: [
        { id: 's', floorId: 'f', position: [0, 0], kind: 'path' },
        { id: 'm1', floorId: 'f', position: [1, 1], kind: 'path' },
        { id: 'm2', floorId: 'f', position: [1, -1], kind: 'path' },
        { id: 't', floorId: 'f', position: [2, 0], kind: 'path' }
      ],
      edges: [
        { id: 's-m1', from: 's', to: 'm1', distance: 1 },
        { id: 's-m2', from: 's', to: 'm2', distance: 1 },
        { id: 'm1-t', from: 'm1', to: 't', distance: 1 },
        { id: 'm2-t', from: 'm2', to: 't', distance: 1 }
      ]
    };
    const a = findRoute(tied, { fromNodeId: 's', toNodeId: 't' });
    const b = findRoute(tied, { fromNodeId: 's', toNodeId: 't' });
    expect(a.nodeIds).toEqual(b.nodeIds);
  });

  it('validates broken node references', () => {
    const errors = validateRoutingGraphShape({
      nodes: [{ id: 'a', floorId: 'f', position: [0, 0], kind: 'path' }],
      edges: [{ id: 'bad', from: 'a', to: 'missing' }, { id: 'self', from: 'a', to: 'a' }]
    });
    expect(errors.some((item) => item.includes('unknown nodes'))).toBe(true);
    expect(errors.some((item) => item.includes('Self-edge'))).toBe(true);
  });

  it('handles zero-length edges without hanging', () => {
    const zero: RoutingGraph = {
      nodes: [
        { id: 'a', floorId: 'f', position: [0, 0], kind: 'path' },
        { id: 'b', floorId: 'f', position: [0, 0], kind: 'path' },
        { id: 'c', floorId: 'f', position: [1, 0], kind: 'path' }
      ],
      edges: [
        { id: 'ab', from: 'a', to: 'b', distance: 0, bidirectional: true },
        { id: 'bc', from: 'b', to: 'c', distance: 1, bidirectional: true }
      ]
    };
    const result = findRoute(zero, { fromNodeId: 'a', toNodeId: 'c' });
    expect(result.status).toBe('success');
    expect(result.nodeIds.at(-1)).toBe('c');
  });
});
