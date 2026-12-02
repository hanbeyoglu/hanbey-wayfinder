import { describe, expect, it } from 'vitest';
import { architecturalMap } from '../demo/data';
import { demoRoutingGraph } from '../demo/routing-graph';
import { EditorState } from '../src/editor/editor-state';
import {
  resolvePoiDestination,
  resolveSpaceRouteDestination,
  resolveStoreDestination
} from '../src/route-destination';
import { auditSpaceEntrances } from '../src/space-entrance';
import { validateMapDocument } from '../src/validation';
import { buildVerticalRouteEdges, planRouteJourney } from '../src/vertical-routing';
import { buildPlannedRouteJourney, validateJourneyLegContinuity } from '../src/route-journey-plan';
import { findRoute, validateRoutingGraphShape } from '../src/routing';
import { activeWalkableGraph } from '../src/routing-audit';
import { normalizeMapDocument } from '../src/map-document';
import type { MapDocumentV2 } from '../src/types';

const RETAIL = new Set(['retail', 'restaurant', 'cafe', 'supermarket', 'banking']);

describe('resolveSpaceRouteDestination', () => {
  it('selects explicit main entrance for Nexus', () => {
    const result = resolveSpaceRouteDestination(architecturalMap, 'store-nexus');
    expect(result.status).toBe('success');
    if (result.status !== 'success') return;
    expect(result.destination.spaceId).toBe('u-11');
    expect(result.destination.floorId).toBe('gallery-l1');
    expect(result.destination.entranceId).toBe('u-11-e');
    expect(result.destination.routeNodeId).toBe('e-u-11');
    expect(result.destination.entrancePoint[0]).toBeCloseTo(46.0, 1);
    expect(result.destination.entrancePoint[1]).toBeCloseTo(32.9, 1);
    expect(result.destination.resolution).toMatch(/explicit|legacy/);
  });

  it('prefers accessible entrance when requested', () => {
    const doc: MapDocumentV2 = {
      ...architecturalMap,
      spaces: architecturalMap.spaces.map((space) =>
        space.id === 'u-11'
          ? {
              ...space,
              entrances: [
                {
                  id: 'u-11-e',
                  point: [46.0, 32.9],
                  routeNodeId: 'e-u-11',
                  role: 'main'
                },
                {
                  id: 'u-11-acc',
                  point: [46.0, 32.9],
                  routeNodeId: 'e-u-11',
                  role: 'accessible',
                  accessible: true
                }
              ]
            }
          : space
      )
    };
    const result = resolveSpaceRouteDestination(doc, 'u-11', { accessible: true });
    expect(result.status).toBe('success');
    if (result.status !== 'success') return;
    expect(result.destination.entranceId).toBe('u-11-acc');
    expect(result.destination.resolution).toBe('explicit-accessible');
  });

  it('rejects closed entrance and fails if only closed remains', () => {
    const doc: MapDocumentV2 = {
      ...architecturalMap,
      spaces: architecturalMap.spaces.map((space) =>
        space.id === 'u-11'
          ? {
              ...space,
              entrances: [
                {
                  id: 'u-11-e',
                  point: [46.0, 32.9],
                  routeNodeId: 'e-u-11',
                  role: 'main',
                  operationalState: 'closed'
                }
              ]
            }
          : space
      )
    };
    const result = resolveSpaceRouteDestination(doc, 'u-11');
    expect(result.status).toBe('failed');
    if (result.status !== 'failed') return;
    expect(result.reason).toBe('destination-entrance-missing');
  });

  it('rejects another floor node for destination', () => {
    const doc: MapDocumentV2 = {
      ...architecturalMap,
      spaces: architecturalMap.spaces.map((space) =>
        space.id === 'u-11'
          ? {
              ...space,
              entrances: [
                {
                  id: 'u-11-e',
                  point: [46.0, 32.9],
                  routeNodeId: 'e-v-01',
                  role: 'main'
                }
              ]
            }
          : space
      )
    };
    const result = resolveSpaceRouteDestination(doc, 'u-11');
    expect(result.status).toBe('failed');
    if (result.status !== 'failed') return;
    expect(result.reason).toBe('destination-entrance-invalid');
  });

  it('does not fall back to connector landing or centroid nearest', () => {
    const doc: MapDocumentV2 = {
      ...architecturalMap,
      routingGraph: {
        nodes: architecturalMap.routingGraph!.nodes.filter(
          (node) => !(node.kind === 'entrance' && node.spaceId === 'u-11')
        ),
        edges: architecturalMap.routingGraph!.edges
      },
      spaces: architecturalMap.spaces.map((space) =>
        space.id === 'u-11'
          ? {
              ...space,
              entrances: [{ id: 'u-11-e', point: [46.0, 32.9], role: 'main' }]
            }
          : space
      )
    };
    expect(resolveSpaceRouteDestination(doc, 'store-nexus').status).toBe('failed');
    expect(resolveStoreDestination(doc, 'store-nexus')).toBeNull();
  });

  it('fails openly when entrance is missing', () => {
    const doc: MapDocumentV2 = {
      ...architecturalMap,
      spaces: architecturalMap.spaces.map((space) =>
        space.id === 'u-11' ? { ...space, entrances: undefined } : space
      )
    };
    const result = resolveSpaceRouteDestination(doc, 'store-nexus');
    expect(result.status).toBe('failed');
    if (result.status !== 'failed') return;
    expect(result.reason).toBe('destination-entrance-missing');
  });

  it('reports duplicate node id validation error via graph shape', () => {
    const graph = architecturalMap.routingGraph!;
    const dup = {
      ...graph,
      nodes: [...graph.nodes, { ...graph.nodes[0]!, id: graph.nodes[0]!.id }]
    };
    expect(validateRoutingGraphShape(dup).some((msg) => msg.includes('Duplicate'))).toBe(true);
  });
});

describe('destination resolution compatibility', () => {
  it('resolves externalStoreId and prefers explicit entrance nodes', () => {
    const dest = resolveStoreDestination(architecturalMap, 'store-botanica');
    expect(dest?.nodeId).toBe('e-g-09');
    expect(dest?.warnings).toEqual([]);
  });

  it('resolves POI route nodes and refuses centroid wall fallback', () => {
    expect(resolvePoiDestination(architecturalMap, 'poi-space-g-info')?.nodeId).toBeTruthy();
    const doc: MapDocumentV2 = {
      ...architecturalMap,
      routingGraph: {
        nodes: demoRoutingGraph.nodes.filter((node) => !(node.kind === 'entrance' && node.spaceId === 'g-01')),
        edges: demoRoutingGraph.edges
      },
      spaces: architecturalMap.spaces.map((space) =>
        space.id === 'g-01' ? { ...space, entrances: undefined } : space
      )
    };
    expect(resolveStoreDestination(doc, 'store-atelier')).toBeNull();
    expect(resolveStoreDestination(architecturalMap, 'missing-store')).toBeNull();
  });
});

describe('Nexus multifloor journey destination', () => {
  it('plans final walk to Nexus entrance node, not elevator landing', () => {
    const resolved = resolveSpaceRouteDestination(architecturalMap, 'store-nexus');
    expect(resolved.status).toBe('success');
    if (resolved.status !== 'success') return;

    const planned = planRouteJourney({
      document: architecturalMap,
      fromNodeId: 'n-kiosk',
      toNodeId: resolved.destination.routeNodeId,
      preference: 'fastest',
      start: {
        type: 'kiosk',
        kioskId: 'kiosk-main',
        nodeId: 'n-kiosk',
        floorId: 'gallery-l0'
      },
      destination: {
        type: 'store',
        storeId: 'store-nexus',
        nodeId: resolved.destination.routeNodeId,
        floorId: resolved.destination.floorId,
        spaceId: resolved.destination.spaceId,
        entranceId: resolved.destination.entranceId,
        entrancePoint: resolved.destination.entrancePoint,
        label: 'Nexus'
      }
    });
    expect(planned.status).toBe('success');
    if (planned.status !== 'success') return;

    const walkLegs = planned.journey.legs.filter((leg) => leg.kind === 'walk');
    const finalWalk = walkLegs[walkLegs.length - 1];
    expect(finalWalk?.kind).toBe('walk');
    if (finalWalk?.kind !== 'walk') return;
    expect(finalWalk.toNodeId).toBe('e-u-11');
    expect(finalWalk.nodeIds.at(-1)).toBe('e-u-11');
    expect(finalWalk.nodeIds).toContain('l1-p-n-46');
    expect(finalWalk.toNodeId).not.toBe('l1-p-e-14');
    expect(finalWalk.toNodeId).not.toBe('l1-p-lift');
    // Vertical transfer sonrası final walk corridor → entrance (elevator veya escalator landing)
    expect(finalWalk.fromNodeId === 'l1-p-lift' || finalWalk.fromNodeId.startsWith('l1-esc')).toBe(true);
    const frozen = buildPlannedRouteJourney(planned.journey, 1);
    expect(frozen.destination.routeNodeId).toBe('e-u-11');
    expect(frozen.destination.entranceId).toBe('u-11-e');
    expect(frozen.destination.floorId).toBe('gallery-l1');

    const continuity = validateJourneyLegContinuity(planned.journey, architecturalMap);
    expect(continuity.valid).toBe(true);

    const lastGraphPoint = finalWalk.points[finalWalk.points.length - 1]!;
    expect(lastGraphPoint.position[0]).toBeCloseTo(46.0, 1);
    expect(lastGraphPoint.position[1]).toBeCloseTo(32.9, 1);
  });

  it('keeps destination immutable across floors for L1 and L2 stores', () => {
    const samples = [
      { storeId: 'store-arcade', nodeId: 'e-u-06', floorId: 'gallery-l1' },
      { storeId: 'store-nexus', nodeId: 'e-u-11', floorId: 'gallery-l1' },
      { storeId: 'store-gallery', nodeId: 'e-v-07', floorId: 'gallery-l2' },
      { storeId: 'store-pilot', nodeId: 'e-v-02', floorId: 'gallery-l2' }
    ];
    for (const sample of samples) {
      const resolved = resolveSpaceRouteDestination(architecturalMap, sample.storeId);
      expect(resolved.status, sample.storeId).toBe('success');
      if (resolved.status !== 'success') continue;
      expect(resolved.destination.routeNodeId).toBe(sample.nodeId);
      expect(resolved.destination.floorId).toBe(sample.floorId);

      const planned = planRouteJourney({
        document: architecturalMap,
        fromNodeId: 'n-kiosk',
        toNodeId: resolved.destination.routeNodeId,
        preference: 'fastest',
        start: {
          type: 'kiosk',
          kioskId: 'kiosk-main',
          nodeId: 'n-kiosk',
          floorId: 'gallery-l0'
        },
        destination: {
          type: 'store',
          storeId: sample.storeId,
          nodeId: resolved.destination.routeNodeId,
          floorId: resolved.destination.floorId,
          spaceId: resolved.destination.spaceId,
          entranceId: resolved.destination.entranceId,
          entrancePoint: resolved.destination.entrancePoint,
          label: sample.storeId
        }
      });
      expect(planned.status, sample.storeId).toBe('success');
      if (planned.status !== 'success') continue;
      const finalWalk = [...planned.journey.legs].reverse().find((leg) => leg.kind === 'walk');
      expect(finalWalk && finalWalk.kind === 'walk' && finalWalk.toNodeId).toBe(sample.nodeId);
      expect(planned.journey.destination.nodeId).toBe(sample.nodeId);
    }
  });
});

describe('space entrance audit', () => {
  it('requires valid main entrances for all visitor retail stores', () => {
    const normalized = normalizeMapDocument(architecturalMap).document;
    const audit = auditSpaceEntrances(normalized);
    const retail = normalized.spaces.filter((space) => RETAIL.has(space.type ?? ''));
    expect(retail.length).toBeGreaterThanOrEqual(24);

    for (const floorId of ['gallery-l0', 'gallery-l1', 'gallery-l2']) {
      const bucket = audit.byFloor[floorId];
      expect(bucket, floorId).toBeTruthy();
      expect(bucket!.withValidMainEntrance).toBe(bucket!.retailSpaces);
    }

    const blocking = audit.issues.filter(
      (issue) =>
        issue.code === 'missing-entrance' ||
        issue.code === 'missing-route-node' ||
        issue.code === 'floor-mismatch' ||
        issue.code === 'entrance-pointing-to-connector-landing' ||
        issue.code === 'route-node-mapped-to-multiple-stores'
    );
    expect(blocking).toEqual([]);
  });

  it('reaches all retail entrance nodes from kiosk', () => {
    const graph = activeWalkableGraph(architecturalMap)!;
    const vertical = buildVerticalRouteEdges(architecturalMap).map(({ vertical: _v, ...rest }) => rest);
    const multi = {
      ...graph,
      edges: [...graph.edges, ...vertical]
    };
    const retail = architecturalMap.spaces.filter((space) => RETAIL.has(space.type ?? ''));
    for (const space of retail) {
      const entrance = space.entrances?.[0];
      const nodeId =
        entrance?.routeNodeId ??
        architecturalMap.routingGraph!.nodes.find(
          (node) => node.kind === 'entrance' && node.spaceId === space.id
        )?.id;
      expect(nodeId, space.id).toBeTruthy();
      const route = findRoute(multi, { fromNodeId: 'n-kiosk', toNodeId: nodeId! });
      expect(route.status, `${space.id} → ${nodeId}`).toBe('success');
    }
  });
});

describe('validation + editor preservation', () => {
  it('validates and preserves routing fields and entrances', () => {
    expect(() => validateMapDocument(architecturalMap)).not.toThrow();
    const editor = new EditorState();
    editor.load(architecturalMap);
    const before = editor.exportDocument();
    const nexusBefore = before.spaces.find((space) => space.id === 'u-11');
    expect(nexusBefore?.entrances?.[0]?.routeNodeId).toBe('e-u-11');

    editor.updateSpace('u-11', { label: 'Nexus Updated' });
    const afterUpdate = editor.exportDocument();
    expect(afterUpdate.spaces.find((space) => space.id === 'u-11')?.entrances).toEqual(
      nexusBefore?.entrances
    );

    editor.startPolygon();
    editor.addPoint([1, 1]);
    editor.addPoint([2, 1]);
    editor.addPoint([2, 2]);
    editor.finishPolygon();
    const after = editor.exportDocument();
    expect(after.routingGraph?.nodes.length).toBe(before.routingGraph?.nodes.length);
    expect(after.kiosks).toEqual(before.kiosks);
    expect(after.spaces.find((space) => space.id === 'u-11')?.entrances?.[0]?.routeNodeId).toBe(
      'e-u-11'
    );
  });
});
