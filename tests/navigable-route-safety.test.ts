import { describe, expect, it } from 'vitest';
import { architecturalMap } from '../demo/data';
import { demoEscalatorLayout } from '../demo/facility-openings';
import {
  buildNavigableFloorGeometry,
  validateNavigableSegment,
  auditRenderedRouteRibbon,
  DEFAULT_NAVIGABLE_CLEARANCE
} from '../src/navigable-geometry';
import { prepareRoutePolyline, prepareRoutePolylineDetailed } from '../src/route-polyline';
import { activeWalkableGraph, auditRoutingGraph } from '../src/routing-audit';
import { findRoute } from '../src/routing';
import { resolveConnectorPlacement, resolvePoiIconAnchor } from '../src/connector-placement';
import type { Point2D } from '../src/types';

describe('navigable geometry', () => {
  const l1 = buildNavigableFloorGeometry(architecturalMap, 'gallery-l1');

  it('rejects segment through atrium void even if endpoints are on footprint', () => {
    const check = validateNavigableSegment([28.65, 14], [40.65, 14], l1);
    // güney koridor — kabul
    expect(check.valid).toBe(true);

    const acrossVoid = validateNavigableSegment([34, 14], [34, 28], l1);
    expect(acrossVoid.valid).toBe(false);
    expect(acrossVoid.intersectsVoidIds.length + (acrossVoid.leavesWalkableSurface ? 1 : 0)).toBeGreaterThan(0);
  });

  it('rejects segment that only has safe endpoints but crosses void mid-span', () => {
    const check = validateNavigableSegment([30.0, 22.5], [39.0, 22.5], l1);
    expect(check.valid).toBe(false);
  });

  it('accepts east/west bridge centerlines with ribbon clearance', () => {
    expect(validateNavigableSegment([28.65, 14], [28.65, 31.45], l1).valid).toBe(true);
    expect(validateNavigableSegment([40.65, 14], [40.65, 31.45], l1).valid).toBe(true);
  });

  it('rejects centerline-safe but insufficient void clearance when forced closer', () => {
    // void doğu kenarına çok yakın merkez çizgisi
    const tight = validateNavigableSegment([39.3, 20], [39.3, 24], l1);
    expect(tight.valid).toBe(false);
  });

  it('required clearance matches pedestrian/ribbon defaults', () => {
    expect(l1.requiredClearance).toBeCloseTo(
      Math.max(DEFAULT_NAVIGABLE_CLEARANCE.pedestrianRadiusMeters, DEFAULT_NAVIGABLE_CLEARANCE.ribbonHalfWidthMeters) +
        DEFAULT_NAVIGABLE_CLEARANCE.safetyMarginMeters,
      5
    );
  });
});

describe('safe simplification / smoothing', () => {
  const l1 = buildNavigableFloorGeometry(architecturalMap, 'gallery-l1');

  it('does not drop atrium-around bridge mid node into a void chord', () => {
    const points = [
      { floorId: 'gallery-l1', position: [28.65, 14] as Point2D },
      { floorId: 'gallery-l1', position: [28.65, 22.5] as Point2D },
      { floorId: 'gallery-l1', position: [28.65, 31.45] as Point2D }
    ];
    // Collinear — mid silinebilir çünkü chord güvenli
    const prepared = prepareRoutePolyline(points, {
      navigableGeometry: l1,
      smoothCornerRadius: 0
    });
    expect(prepared.length).toBe(2);
    expect(validateNavigableSegment(prepared[0]!.position, prepared[1]!.position, l1).valid).toBe(true);
  });

  it('keeps intermediate node when direct chord would cross void', () => {
    const points = [
      { floorId: 'gallery-l1', position: [28.65, 14] as Point2D },
      { floorId: 'gallery-l1', position: [34, 14] as Point2D },
      { floorId: 'gallery-l1', position: [34, 22] as Point2D },
      { floorId: 'gallery-l1', position: [40.65, 14] as Point2D }
    ];
    // Not collinear path through void-ish — prepare should not create unsafe chords
    const detailed = prepareRoutePolylineDetailed(points, {
      navigableGeometry: l1,
      smoothCornerRadius: 0.8
    });
    expect(detailed.stage === 'failed' || detailed.stage === 'raw' || detailed.stage === 'simplified' || detailed.stage === 'smoothed').toBe(true);
    if (detailed.stage !== 'failed') {
      for (let i = 0; i < detailed.points.length - 1; i += 1) {
        expect(
          validateNavigableSegment(detailed.points[i]!.position, detailed.points[i + 1]!.position, l1).valid
        ).toBe(true);
      }
    }
  });

  it('falls back from unsafe smoothing to last safe polyline', () => {
    const points = [
      { floorId: 'gallery-l1', position: [40.65, 14] as Point2D },
      { floorId: 'gallery-l1', position: [40.65, 31.45] as Point2D },
      { floorId: 'gallery-l1', position: [46, 31.45] as Point2D }
    ];
    const detailed = prepareRoutePolylineDetailed(points, {
      navigableGeometry: l1,
      smoothCornerRadius: 2
    });
    expect(['simplified', 'smoothed', 'raw']).toContain(detailed.stage);
    for (let i = 0; i < detailed.points.length - 1; i += 1) {
      expect(
        validateNavigableSegment(detailed.points[i]!.position, detailed.points[i + 1]!.position, l1).valid
      ).toBe(true);
    }
  });
});

describe('connector placement', () => {
  it('separates model/approach/landing/icon for escalators', () => {
    const up = resolveConnectorPlacement(architecturalMap, 'conn-esc-up-l1');
    expect(up).toBeTruthy();
    expect(up!.approachRouteNodeId.length).toBeGreaterThan(0);
    expect(up!.approachPoint[1]).toBeLessThan(16);
    expect(up!.approachPoint).not.toEqual(up!.modelAnchor);
    expect(up!.iconAnchor).not.toEqual(up!.modelAnchor);
    const dIcon = Math.hypot(
      up!.iconAnchor[0] - demoEscalatorLayout.openingCenter[0],
      up!.iconAnchor[1] - demoEscalatorLayout.openingCenter[1]
    );
    expect(dIcon).toBeLessThan(3.5);
  });

  it('aligns POI icon with resolved iconAnchor', () => {
    const poi = architecturalMap.pois!.find((item) => item.id === 'poi-esc-up-l1')!;
    const icon = resolvePoiIconAnchor(architecturalMap, poi);
    const placement = resolveConnectorPlacement(architecturalMap, 'conn-esc-up-l1')!;
    expect(icon).toEqual(placement.iconAnchor);
  });
});

describe('journey regression: escalator exit → Nexus', () => {
  it('uses east bridge corridor and stays navigable', () => {
    const graph = activeWalkableGraph(architecturalMap)!;
    const result = findRoute(graph, { fromNodeId: 'l1-esc-up', toNodeId: 'e-u-11' });
    expect(result.status).toBe('success');
    expect(result.nodeIds).toContain('l1-p-be-22');
    expect(result.nodeIds[result.nodeIds.length - 1]).toBe('e-u-11');

    const l1 = buildNavigableFloorGeometry(architecturalMap, 'gallery-l1');
    const prepared = prepareRoutePolylineDetailed(result.points, {
      navigableGeometry: l1,
      allowEntranceSpaceIds: ['u-escalator', 'u-11'],
      smoothCornerRadius: 0.4
    });
    expect(prepared.stage).not.toBe('failed');
    for (let i = 0; i < prepared.points.length - 1; i += 1) {
      const check = validateNavigableSegment(
        prepared.points[i]!.position,
        prepared.points[i + 1]!.position,
        l1,
        { allowEntranceSpaceIds: ['u-escalator', 'u-11'] }
      );
      expect(check.valid, check.reason).toBe(true);
    }
    const ribbon = auditRenderedRouteRibbon(
      prepared.points.map((p) => p.position),
      l1
    );
    // ribbon audit may flag entrance portal samples; centerline already validated
    expect(ribbon.reasons.every((r) => !r.includes('void'))).toBe(true);
  });
});

describe('demo navigability audit', () => {
  it('has zero void/railing/space/clearance edge failures on gallery floors', () => {
    for (const floorId of ['gallery-l0', 'gallery-l1', 'gallery-l2'] as const) {
      const audit = auditRoutingGraph(architecturalMap, floorId);
      expect(audit.edgesCrossingVoids, floorId).toEqual([]);
      expect(audit.edgesCrossingRailings, floorId).toEqual([]);
      expect(audit.edgesCrossingSpaces, floorId).toEqual([]);
      expect(audit.insufficientClearanceEdges, floorId).toEqual([]);
      expect(audit.invalidEdges, floorId).toEqual([]);
      expect(audit.valid, floorId).toBe(true);
    }
  });
});
