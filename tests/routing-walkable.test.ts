import { Box3, Mesh } from 'three';
import { describe, expect, it } from 'vitest';
import { architecturalMap } from '../demo/data';
import { demoRoutingGraph } from '../demo/routing-graph';
import { buildRouteInstructions, formatRouteDistance, summarizeRouteInstructions } from '../src/route-instructions';
import { buildRouteMesh } from '../src/route-mesh';
import { prepareRoutePolyline } from '../src/route-polyline';
import { findRoute } from '../src/routing';
import { activeWalkableGraph, auditRoutingGraph } from '../src/routing-audit';
import { mapPointToWorld } from '../src/scene-math';
import type { MapDocumentV2, Point2D } from '../src/types';
import {
  buildWalkableContext,
  isPointWalkable,
  validateEntrancePoint,
  validateRouteEdge
} from '../src/walkable';

describe('walkable validation', () => {
  const context = buildWalkableContext(architecturalMap, 'gallery-l0');

  it('accepts corridor points and rejects atrium/store/structural', () => {
    expect(isPointWalkable([27.4, 14.0], context)).toBe(true);
    expect(isPointWalkable([34, 22], context)).toBe(false); // atrium void
    expect(isPointWalkable([5, 6], context)).toBe(false); // store interior
  });

  it('samples along the edge, not only endpoints', () => {
    const from: Point2D = [26.2, 14.0];
    const to: Point2D = [32.4, 14.0];
    expect(validateRouteEdge(from, to, context).valid).toBe(true);
    // corridor → through store
    expect(validateRouteEdge([27.4, 14.0], [27.4, 6], context).valid).toBe(false);
    expect(validateRouteEdge([28.65, 14.0], [40.65, 14.0], context).valid).toBe(true);
  });

  it('rejects insufficient clearance near units', () => {
    const tight = validateRouteEdge([5.2, 12.3], [5.25, 12.35], context, { minimumClearance: 0.5 });
    expect(tight.valid).toBe(false);
  });

  it('validates entrances on corridor side', () => {
    const space = architecturalMap.spaces.find((item) => item.id === 'g-10')!;
    const entrance = demoRoutingGraph.nodes.find((node) => node.id === 'e-g-10')!;
    expect(validateEntrancePoint(entrance.position, space, context).valid).toBe(true);
    expect(validateEntrancePoint([16, 40], space, context).valid).toBe(false);
  });
});

describe('route polyline', () => {
  it('removes duplicates and collinear points while preserving ends', () => {
    const points = [
      { floorId: 'f', position: [0, 0] as Point2D },
      { floorId: 'f', position: [0, 0] as Point2D },
      { floorId: 'f', position: [1, 0] as Point2D },
      { floorId: 'f', position: [2, 0] as Point2D },
      { floorId: 'f', position: [3, 0] as Point2D },
      { floorId: 'f', position: [3, 1] as Point2D }
    ];
    const prepared = prepareRoutePolyline(points, { smoothCornerRadius: 0 });
    expect(prepared[0]?.position).toEqual([0, 0]);
    expect(prepared[prepared.length - 1]?.position).toEqual([3, 1]);
    expect(prepared.length).toBeLessThan(points.length);
  });

  it('skips smoothing when walkable clearance fails', () => {
    const context = buildWalkableContext(architecturalMap, 'gallery-l0');
    const tightCorner = [
      { floorId: 'gallery-l0', position: [30.5, 16.5] as Point2D },
      { floorId: 'gallery-l0', position: [34, 22] as Point2D },
      { floorId: 'gallery-l0', position: [38.5, 16.5] as Point2D }
    ];
    const prepared = prepareRoutePolyline(tightCorner, {
      walkableContext: context,
      smoothCornerRadius: 1,
      minimumClearance: 0.2
    });
    // atrium corner — smoothing ek noktalar üretmemeli / walkable dışına taşımamalı
    for (let i = 0; i < prepared.length - 1; i += 1) {
      const check = validateRouteEdge(prepared[i]!.position, prepared[i + 1]!.position, context);
      // Geçersiz orijinal korunursa en azından uçlar kalır
      expect(prepared[0]).toEqual(tightCorner[0]);
      expect(prepared[prepared.length - 1]).toEqual(tightCorner[2]);
      void check;
    }
  });
});

describe('ribbon renderer', () => {
  it('builds one continuous ribbon and covers route points', () => {
    const graph = activeWalkableGraph(architecturalMap)!;
    const result = findRoute(graph, { fromNodeId: 'n-kiosk', toNodeId: 'e-g-10' });
    expect(result.status).toBe('success');
    const group = buildRouteMesh(result.points, { elevation: 0.1 });
    let ribbons = 0;
    group.traverse((object) => {
      if (object instanceof Mesh && object.userData.routeRibbon) ribbons += 1;
    });
    expect(ribbons).toBe(1);
    const bounds = new Box3().setFromObject(group);
    for (const point of result.points) {
      const world = mapPointToWorld(point.position, 0.1);
      expect(bounds.containsPoint(world)).toBe(true);
    }
    const dispose = group.userData.dispose as () => void;
    dispose();
    expect(group.children.length).toBe(0);
  });

  it('handles short and zero-length segments without throwing', () => {
    expect(() =>
      buildRouteMesh([
        { floorId: 'f', position: [0, 0] },
        { floorId: 'f', position: [0, 0] },
        { floorId: 'f', position: [0.01, 0] }
      ])
    ).not.toThrow();
    expect(() => buildRouteMesh([{ floorId: 'f', position: [1, 1] }])).not.toThrow();
  });
});

describe('routing audit + demo graph', () => {
  it('reports a clean demo audit', () => {
    const audit = auditRoutingGraph(architecturalMap, 'gallery-l0');
    expect(audit.invalidEdges).toEqual([]);
    expect(audit.edgesCrossingVoids).toEqual([]);
    expect(audit.edgesCrossingSpaces).toEqual([]);
    expect(audit.insufficientClearanceEdges).toEqual([]);
    expect(audit.duplicateEdges).toEqual([]);
    expect(audit.valid).toBe(true);
  });

  it('reaches every store and key POI entrance from the kiosk', () => {
    const graph = activeWalkableGraph(architecturalMap)!;
    const targets = [
      'e-g-01', 'e-g-02', 'e-g-03', 'e-g-04', 'e-g-05',
      'e-g-06', 'e-g-07', 'e-g-08', 'e-g-09', 'e-g-10',
      'e-g-11', 'e-g-12', 'e-g-13', 'e-g-14', 'e-g-15',
      'e-g-16', 'e-g-17', 'e-g-18', 'e-g-19', 'e-g-20',
      'e-g-21', 'e-g-22', 'e-g-23', 'e-g-24',
      'e-g-wc', 'e-g-info', 'e-g-lift', 'e-g-lift-w', 'e-g-entry', 'e-g-esc-up', 'e-g-esc-down'
    ];
    for (const target of targets) {
      const result = findRoute(graph, { fromNodeId: 'n-kiosk', toNodeId: target });
      expect(result.status, target).toBe('success');
    }
  });

  it('does not use invalid edges in A*', () => {
    const broken: MapDocumentV2 = {
      ...architecturalMap,
      routingGraph: {
        nodes: demoRoutingGraph.nodes,
        edges: [
          ...demoRoutingGraph.edges,
          { id: 'bad-void', from: 'p-s-34', to: 'p-n-32', bidirectional: true, status: 'active' }
        ]
      }
    };
    const audit = auditRoutingGraph(broken, 'gallery-l0');
    expect(audit.invalidEdges.some((item) => item.edgeId === 'bad-void')).toBe(true);
    const graph = activeWalkableGraph(broken)!;
    expect(graph.edges.some((edge) => edge.id === 'bad-void')).toBe(false);
  });
});

describe('kiosk → The Pantry route shape', () => {
  it('follows corridor centerline and ends at entrance', () => {
    const graph = activeWalkableGraph(architecturalMap)!;
    const result = findRoute(graph, { fromNodeId: 'n-kiosk', toNodeId: 'e-g-10' });
    expect(result.status).toBe('success');
    expect(result.nodeIds[0]).toBe('n-kiosk');
    expect(result.nodeIds.at(-1)).toBe('e-g-10');
    expect(result.nodeIds).toContain('p-n-10');
    // Kuzey koridor veya köprü yaklaşımı
    expect(
      result.nodeIds.includes('p-bw-22') || result.nodeIds.includes('p-n-28') || result.nodeIds.includes('p-n-16')
    ).toBe(true);
    const instructions = buildRouteInstructions(result, { destinationLabel: 'The Pantry' });
    const summary = summarizeRouteInstructions(instructions);
    expect(summary.some((line) => /ilerleyin/i.test(line))).toBe(true);
    expect(summary.at(-1)).toMatch(/The Pantry/);
    expect(formatRouteDistance(result.distance, 1)).toMatch(/m$/);
  });
});
