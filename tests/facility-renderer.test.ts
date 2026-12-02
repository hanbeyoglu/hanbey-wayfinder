import { describe, expect, it } from 'vitest';
import {
  resolveArchitecturalObjectKind,
  usesFacilityModel,
  usesRetailUnitRender,
  usesServiceRoomRender
} from '../src/architectural-object-kind';
import {
  buildStorefrontWallSegments,
  entranceFacesOutward
} from '../src/storefront-walls';
import { buildFacilityModel } from '../src/facility-geometry';
import {
  resolveEscalatorBankGeometry,
  resolveStairGeometry,
  resolveStairGuardVisibility,
  resolveStairRailingSegments,
  resolveUShapedStairLayout,
  stairStepCount,
  pointInOpening
} from '../src/vertical-connector-geometry';
import { DEFAULT_FACILITY_THEME } from '../src/architectural-theme';
import { MeshStandardMaterial } from 'three';

describe('architectural object kind resolver', () => {
  it('maps retail types to retail-unit', () => {
    expect(resolveArchitecturalObjectKind({ type: 'retail', id: 'a' })).toBe('retail-unit');
    expect(resolveArchitecturalObjectKind({ type: 'cafe', id: 'a' })).toBe('retail-unit');
    expect(resolveArchitecturalObjectKind({ type: 'supermarket', id: 'a' })).toBe('retail-unit');
    expect(usesRetailUnitRender('retail-unit')).toBe(true);
  });

  it('maps facilities and connectors without treating them as retail', () => {
    expect(resolveArchitecturalObjectKind({ type: 'elevator', id: 'a' })).toBe('elevator');
    expect(resolveArchitecturalObjectKind({ type: 'stairs', id: 'a' })).toBe('stairs');
    expect(resolveArchitecturalObjectKind({ type: 'escalator', id: 'a' })).toBe('escalator');
    expect(resolveArchitecturalObjectKind({ type: 'restroom', id: 'a' })).toBe('restroom');
    expect(resolveArchitecturalObjectKind({ type: 'information', id: 'a' })).toBe('information');
    expect(resolveArchitecturalObjectKind({ type: 'technical', id: 'a' })).toBe('service-room');
    expect(usesFacilityModel('elevator')).toBe(true);
    expect(usesServiceRoomRender('restroom')).toBe(true);
    expect(usesRetailUnitRender('elevator')).toBe(false);
  });

  it('prefers explicit poi/connector over space type', () => {
    expect(
      resolveArchitecturalObjectKind({ type: 'retail', id: 'a' }, { type: 'elevator' })
    ).toBe('elevator');
  });
});

describe('storefront wall openings', () => {
  const ring: [number, number][] = [
    [0, 0],
    [6, 0],
    [6, 8],
    [0, 8]
  ];

  it('splits the nearest edge into wall remnants + opening', () => {
    const result = buildStorefrontWallSegments(ring, [
      { id: 'e1', point: [3, 8.1] }
    ]);
    expect(result.openings.length).toBe(1);
    expect(result.segments.some((s) => s.isOpening)).toBe(true);
    const solid = result.segments.filter((s) => !s.isOpening);
    expect(solid.length).toBeGreaterThanOrEqual(3);
    const solidLen = solid.reduce(
      (sum, s) => sum + Math.hypot(s.b[0] - s.a[0], s.b[1] - s.a[1]),
      0
    );
    const full = 6 + 8 + 6 + 8;
    expect(solidLen).toBeLessThan(full - 1);
  });

  it('detects outward-facing entrances', () => {
    expect(entranceFacesOutward(ring, [3, 8.2])).toBe(true);
    expect(entranceFacesOutward(ring, [3, 4])).toBe(false);
  });
});

describe('vertical connector geometry', () => {
  const ring: [number, number][] = [
    [0, 0],
    [4, 0],
    [4, 4],
    [0, 4]
  ];
  const connector = {
    id: 'conn-stairs',
    floorId: 'f0',
    linkedFloorIds: ['f1'],
    direction: 'both' as const,
    point: [-0.1, 2] as [number, number]
  };

  it('resolves u-shaped and straight stair layouts with finite steps', () => {
    const u = resolveStairGeometry({
      connector,
      ring,
      entrances: [{ id: 'e', point: [-0.1, 2] }],
      unitsPerMeter: 1,
      layout: 'u-shaped'
    });
    const s = resolveStairGeometry({
      connector,
      ring,
      entrances: [{ id: 'e', point: [-0.1, 2] }],
      unitsPerMeter: 1,
      layout: 'straight'
    });
    expect(u.layout).toBe('u-shaped');
    expect(s.layout).toBe('straight');
    expect(u.width).toBeGreaterThanOrEqual(1.2);
    expect(u.width).toBeLessThanOrEqual(2.2);
    expect(u.stepRise).toBeGreaterThanOrEqual(0.14);
    expect(u.stepRise).toBeLessThanOrEqual(0.19);
    expect(u.railHeight).toBeGreaterThanOrEqual(0.85);
    expect(u.opening.outer.length).toBe(4);
    expect(pointInOpening(u.openingCenter, u.opening)).toBe(true);
    const counts = stairStepCount(u);
    expect(counts.perFlight).toBeGreaterThanOrEqual(6);
    expect(counts.total).toBe(counts.perFlight * 2);
  });

  it('resolves escalator bank with up/down approaches', () => {
    const bank = resolveEscalatorBankGeometry({
      connector: { ...connector, id: 'conn-esc-up', direction: 'up' },
      ring: [
        [0, 0],
        [4.2, 0],
        [4.2, 1.5],
        [0, 1.5]
      ],
      entrances: [{ id: 'e', point: [2.1, -0.1] }],
      unitsPerMeter: 1,
      upConnectorId: 'conn-esc-up',
      downConnectorId: 'conn-esc-down'
    });
    expect(bank.bandWidth).toBeGreaterThanOrEqual(0.7);
    expect(bank.bankWidth).toBeGreaterThan(bank.bandWidth);
    expect(bank.upConnectorId).toBe('conn-esc-up');
    expect(bank.downConnectorId).toBe('conn-esc-down');
    expect(bank.upApproach[0]).not.toBe(bank.downApproach[0]);
  });

  it('resolves u-shaped layout with connected flights in cutaway', () => {
    const layout = resolveUShapedStairLayout({
      width: 1.55,
      stepRise: 0.165,
      stepRun: 0.29,
      landingDepth: 1.4,
      openingWidth: 2.2,
      openingDepth: 2.4,
      railHeight: 1,
      floorRise: 3.4,
      pitDepth: 0.95,
      displayMode: 'cutaway'
    });
    expect(layout.visibleStepCount).toBeGreaterThanOrEqual(4);
    expect(layout.minY).toBeGreaterThanOrEqual(-1.0);
    expect(layout.boxes.some((b) => b.role === 'stair-landing' && b.cy > 0)).toBe(true);
    expect(layout.boxes.filter((b) => b.role === 'stair-flight').length).toBe(layout.visibleStepCount);
    const rails=resolveStairRailingSegments({layout,connectorId:'conn-stairs',railHeight:1,unitsPerMeter:1});
    expect(rails.filter(segment=>segment.kind==='opening')).toHaveLength(3);
    expect(rails.filter(segment=>segment.kind==='flight')).toHaveLength(4);
    const keys=rails.map(segment=>[segment.start,segment.end].sort().flat().map(value=>Math.round(value*1000)).join(':'));
    expect(new Set(keys).size).toBe(rails.length);
    const cross=(a:typeof rails[number],b:typeof rails[number])=>{const [ax,az]=[a.start[0],a.start[2]],[bx,bz]=[a.end[0],a.end[2]],[cx,cz]=[b.start[0],b.start[2]],[dx,dz]=[b.end[0],b.end[2]],orient=(px:number,pz:number,qx:number,qz:number,rx:number,rz:number)=>(qx-px)*(rz-pz)-(qz-pz)*(rx-px),shared=[a.start,a.end].some(p=>[b.start,b.end].some(q=>Math.hypot(p[0]-q[0],p[2]-q[2])<.08));return!shared&&orient(ax,az,bx,bz,cx,cz)*orient(ax,az,bx,bz,dx,dz)<0&&orient(cx,cz,dx,dz,ax,az)*orient(cx,cz,dx,dz,bx,bz)<0;};
    expect(rails.some((rail,index)=>rails.slice(index+1).some(other=>cross(rail,other)))).toBe(false);
    expect(resolveStairGuardVisibility({guardStyle:'open-railing',displayMode:'cutaway',semanticRole:'stair-pit-wall'})).toBe(false);
    expect(resolveStairGuardVisibility({guardStyle:'open-railing',displayMode:'cutaway',semanticRole:'stair-railing-solid'})).toBe(false);
    expect(resolveStairGuardVisibility({guardStyle:'open-railing',displayMode:'cutaway',semanticRole:'stair-railing-post'})).toBe(true);
  });
});

describe('facility low-poly models', () => {
  const ring: [number, number][] = [
    [0, 0],
    [2, 0],
    [2, 3],
    [0, 3]
  ];
  const cache = new Map<string, MeshStandardMaterial>();

  it('builds elevator with door parts and semantic userData', () => {
    const built = buildFacilityModel(
      {
        kind: 'elevator',
        spaceId: 'g-lift',
        floorId: 'gallery-l0',
        ring,
        entrances: [{ id: 'e', point: [-0.1, 1.5] }],
        poiId: 'poi-space-g-lift',
        connectorId: 'conn-lift-a',
        floorY: 0.02,
        castShadow: false,
        colors: DEFAULT_FACILITY_THEME,
        detailLevel: 1
      },
      cache
    );
    expect(built.selectable.length).toBeGreaterThan(2);
    expect(built.group.userData.semanticRole).toBe('elevator');
    expect(built.selectable.every((m) => m.userData.poiId === 'poi-space-g-lift')).toBe(true);
    expect(built.selectable.some((m) => m.userData.role === 'door')).toBe(true);
  });

  it('builds u-shaped stairs with opening, landings and cutaway flights', () => {
    const built = buildFacilityModel(
      {
        kind: 'stairs',
        spaceId: 'g-stairs',
        floorId: 'gallery-l0',
        ring: [
          [0, 0],
          [4, 0],
          [4, 4],
          [0, 4]
        ],
        entrances: [{ id: 'e', point: [-0.1, 2] }],
        poiId: 'poi-space-g-stairs',
        connectorId: 'conn-stairs',
        direction: 'both',
        floorY: 0.02,
        plateTopY: 0,
        castShadow: false,
        colors: DEFAULT_FACILITY_THEME,
        detailLevel: 1,
        unitsPerMeter: 1,
        stairLayout: 'u-shaped',
        displayMode: 'cutaway',
        connector: {
          id: 'conn-stairs',
          floorId: 'gallery-l0',
          linkedFloorIds: ['gallery-l1'],
          direction: 'both',
          point: [-0.1, 2]
        }
      },
      cache
    );
    const steps = built.selectable.filter((m) => m.userData.role === 'stair-flight');
    expect(steps.length).toBeGreaterThanOrEqual(4);
    expect(steps.length).toBeLessThanOrEqual(8);
    expect(built.selectable.some((m) => m.userData.role === 'stair-opening')).toBe(true);
    expect(built.selectable.some((m) => m.userData.role === 'stair-landing')).toBe(true);
    expect(DEFAULT_FACILITY_THEME.stairs?.guardStyle).toBe('open-railing');
    expect(built.selectable.some((m) => m.userData.role === 'stair-pit-wall')).toBe(false);
    expect(built.selectable.some((m) => m.userData.role === 'stair-railing')).toBe(false);
    expect(built.selectable.some((m) => m.userData.role === 'stair-railing-post')).toBe(true);
    expect(built.selectable.some((m) => m.userData.role === 'stair-handrail')).toBe(true);
    expect(built.selectable.some((m) => m.userData.role === 'stair-landing-railing')).toBe(true);
    expect(built.selectable.some((m) => m.userData.role === 'solid-panel')).toBe(false);
    expect(built.selectable.every((m) => m.userData.role !== 'stair-opening-curb' || m.userData.curbHeight <= .18)).toBe(true);
    const posts=built.selectable.filter(mesh=>mesh.userData.role==='stair-railing-post'||mesh.userData.role==='stair-landing-railing');
    expect(posts.every(mesh=>Math.abs((mesh.userData.railingTopY-mesh.userData.railingBaseY)-mesh.scale.y)<1e-8)).toBe(true);
    expect(built.group.userData.railingSegmentCount).toBe(7);
    expect(built.selectable.every((m) => m.userData.semanticRole === 'stairs' && m.userData.connectorId === 'conn-stairs')).toBe(true);
    expect(built.selectable.every((m) => Number.isFinite(m.position.y))).toBe(true);
    expect(built.visibleBounds!.minY).toBeGreaterThanOrEqual(-1.05);
    expect(built.visibleBounds!.maxY).toBeLessThanOrEqual(1.2);
    const ys = steps.map((m) => m.position.y);
    expect(Math.min(...ys)).toBeLessThan(Math.max(...ys));
  });

  it('keeps solid-wall as an explicit backwards-compatible stair guard variant',()=>{const built=buildFacilityModel({kind:'stairs',spaceId:'solid-stair',floorId:'gallery-l0',ring:[[0,0],[4,0],[4,4],[0,4]],entrances:[{id:'e',point:[2,-.1]}],poiId:'poi-solid',connectorId:'conn-solid',floorY:.02,plateTopY:0,castShadow:false,colors:{...DEFAULT_FACILITY_THEME,stairs:{...DEFAULT_FACILITY_THEME.stairs,guardStyle:'solid-wall'}},detailLevel:1,unitsPerMeter:1,stairLayout:'u-shaped',displayMode:'cutaway'},cache);expect(built.selectable.some(mesh=>mesh.userData.role==='stair-pit-wall')).toBe(true);expect(built.selectable.some(mesh=>mesh.userData.role==='stair-railing')).toBe(true);expect(built.selectable.some(mesh=>mesh.userData.role==='stair-railing-post')).toBe(false);});

  it('full-stack stairs may descend further; cutaway stays near plate', () => {
    const opts = {
      kind: 'stairs' as const,
      spaceId: 'g-stairs',
      floorId: 'gallery-l0',
      ring: [
        [0, 0],
        [4, 0],
        [4, 4],
        [0, 4]
      ] as [number, number][],
      entrances: [{ id: 'e', point: [-0.1, 2] as [number, number] }],
      poiId: 'poi',
      connectorId: 'conn',
      floorY: 0.02,
      plateTopY: 0,
      castShadow: false,
      colors: DEFAULT_FACILITY_THEME,
      detailLevel: 1,
      unitsPerMeter: 1,
      stairLayout: 'u-shaped' as const
    };
    const cut = buildFacilityModel({ ...opts, displayMode: 'cutaway' }, cache);
    const full = buildFacilityModel({ ...opts, displayMode: 'full-stack' }, cache);
    expect(cut.visibleBounds!.minY).toBeGreaterThanOrEqual(-1.05);
    expect(full.visibleBounds!.minY).toBeLessThan(cut.visibleBounds!.minY - 0.5);
  });
  it('builds straight stair variant', () => {
    const built = buildFacilityModel(
      {
        kind: 'stairs',
        spaceId: 'g-stairs-s',
        floorId: 'gallery-l0',
        ring,
        entrances: [{ id: 'e', point: [-0.1, 1.5] }],
        poiId: 'poi-stairs',
        connectorId: 'conn-stairs-s',
        direction: 'down',
        floorY: 0.02,
        plateTopY: 0,
        castShadow: false,
        colors: DEFAULT_FACILITY_THEME,
        detailLevel: 1,
        stairLayout: 'straight'
      },
      cache
    );
    expect(built.selectable.some((m) => m.userData.role === 'stair-flight')).toBe(true);
    expect(built.vertical && 'layout' in built.vertical && built.vertical.layout).toBe('straight');
  });

  it('builds escalator up/down bank with platforms and panels', () => {
    const built = buildFacilityModel(
      {
        kind: 'escalator',
        spaceId: 'g-escalator',
        floorId: 'gallery-l0',
        ring: [
          [0, 0],
          [4, 0],
          [4, 1.5],
          [0, 1.5]
        ],
        entrances: [{ id: 'e', point: [2, -0.1] }],
        poiId: 'poi-esc-up',
        connectorId: 'conn-esc-up',
        floorY: 0.02,
        plateTopY: 0,
        castShadow: false,
        colors: DEFAULT_FACILITY_THEME,
        detailLevel: 1,
        unitsPerMeter: 1,
        upConnectorId: 'conn-esc-up',
        downConnectorId: 'conn-esc-down',
        upPoiId: 'poi-esc-up',
        downPoiId: 'poi-esc-down'
      },
      cache
    );
    expect(built.selectable.some((m) => m.userData.role === 'escalator-opening')).toBe(true);
    expect(built.selectable.some((m) => m.userData.role === 'escalator-landing')).toBe(true);
    expect(built.selectable.some((m) => m.userData.role === 'escalator-panel')).toBe(true);
    expect(built.selectable.some((m) => m.userData.role === 'escalator-flight')).toBe(true);
    expect(built.selectable.some((m) => m.userData.connectorId === 'conn-esc-up')).toBe(true);
    expect(built.selectable.some((m) => m.userData.connectorId === 'conn-esc-down')).toBe(true);
  });

  it('tags detail parts with lodMin for distance LOD', () => {
    const built = buildFacilityModel(
      {
        kind: 'elevator',
        spaceId: 'g-lift',
        floorId: 'gallery-l0',
        ring,
        entrances: [{ id: 'e', point: [-0.1, 1.5] }],
        poiId: 'poi-space-g-lift',
        floorY: 0.02,
        castShadow: false,
        colors: DEFAULT_FACILITY_THEME,
        detailLevel: 0.1
      },
      cache
    );
    expect(built.selectable.some((m) => m.userData.role === 'door' && m.userData.lodMin > 0)).toBe(true);
    expect(built.selectable.some((m) => m.userData.role === 'shaft' && (m.userData.lodMin ?? 0) === 0)).toBe(true);
  });
});
