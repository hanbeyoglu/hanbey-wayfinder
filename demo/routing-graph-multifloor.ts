import type { RouteEdge, RouteNode, RoutingGraph } from '../src/routing-types';
import { demoRoutingGraph } from './routing-graph';

const n = (
  id: string,
  floorId: string,
  x: number,
  y: number,
  kind: RouteNode['kind'],
  extra: Partial<RouteNode> = {}
): RouteNode => ({
  id,
  floorId,
  position: [x, y],
  kind,
  accessible: true,
  ...extra
});

const e = (id: string, from: string, to: string, extra: Partial<RouteEdge> = {}): RouteEdge => ({
  id,
  from,
  to,
  bidirectional: true,
  accessible: true,
  status: 'active',
  ...extra
});

/**
 * L1 / L2 / B1 corridor + connector landings + visitor store entrances.
 * L0 graph korunur; dikey edge’ler vertical-routing tarafından connector’lardan üretilir.
 *
 * Corridor centers: south Y=14.0 · north Y=31.45 · west X=5.8 · east X=52.25
 * Bridges: X=28.65 / 40.65
 */
const upperFloorNodes: RouteNode[] = [
  // —— L1 south spine ——
  n('l1-p-s-05', 'gallery-l1', 5.4, 14.0, 'path'),
  n('l1-p-s-16', 'gallery-l1', 16.5, 14.0, 'junction'),
  n('l1-p-s-23', 'gallery-l1', 23.4, 14.0, 'path'),
  n('l1-p-s-28', 'gallery-l1', 28.65, 14.0, 'junction'),
  n('l1-p-s-32', 'gallery-l1', 32.4, 14.0, 'junction'),
  n('l1-p-s-36', 'gallery-l1', 36.4, 14.0, 'junction'),
  n('l1-p-s-37', 'gallery-l1', 37.5, 14.0, 'path'),
  n('l1-p-s-40', 'gallery-l1', 40.65, 14.0, 'junction'),
  n('l1-p-s-45', 'gallery-l1', 45.25, 14.0, 'path'),
  n('l1-p-s-51', 'gallery-l1', 51.25, 14.0, 'path'),
  n('l1-p-s-52', 'gallery-l1', 52.25, 14.0, 'junction'),

  // —— L1 north spine ——
  n('l1-p-n-05', 'gallery-l1', 5.5, 31.45, 'path'),
  n('l1-p-n-10', 'gallery-l1', 10.5, 31.45, 'path'),
  n('l1-p-n-28', 'gallery-l1', 28.65, 31.45, 'junction'),
  n('l1-p-n-33', 'gallery-l1', 33.5, 31.45, 'path'),
  n('l1-p-n-39', 'gallery-l1', 39.75, 31.45, 'path'),
  n('l1-p-n-40', 'gallery-l1', 40.65, 31.45, 'junction'),
  n('l1-p-n-46', 'gallery-l1', 46.0, 31.45, 'path'),
  n('l1-p-n-52', 'gallery-l1', 51.9, 31.45, 'path'),
  n('l1-p-n-53', 'gallery-l1', 52.25, 31.45, 'junction'),

  // —— L1 west / east / bridges ——
  n('l1-p-w-19', 'gallery-l1', 5.8, 19.0, 'path'),
  n('l1-p-w-24', 'gallery-l1', 5.8, 24.8, 'path'),
  n('l1-p-w-28', 'gallery-l1', 5.8, 28.9, 'junction'),
  n('l1-p-bw-22', 'gallery-l1', 28.65, 22.5, 'junction'),
  n('l1-p-be-22', 'gallery-l1', 40.65, 22.5, 'junction'),
  n('l1-p-e-14', 'gallery-l1', 52.25, 18.5, 'path'),
  n('l1-p-e-22', 'gallery-l1', 52.25, 22.5, 'junction'),
  n('l1-p-e-28', 'gallery-l1', 52.25, 28.0, 'path'),
  n('l1-p-lift', 'gallery-l1', 54.75, 19.55, 'connector', {
    connectorId: 'conn-lift-a-l1',
    poiId: 'poi-space-u-lift',
    spaceId: 'u-lift'
  }),
  n('l1-p-lift-w', 'gallery-l1', 5.4, 28.9, 'connector', {
    connectorId: 'conn-lift-w-l1',
    poiId: 'poi-space-u-lift-w',
    spaceId: 'u-lift-w2'
  }),
  n('l1-p-east-se', 'gallery-l1', 52.25, 12.5, 'path'),
  n('l1-p-east-16', 'gallery-l1', 55.5, 27.5, 'path'),
  n('l1-p-east-gap', 'gallery-l1', 55.5, 24.1, 'path'),
  // —— L1 escalators ——
  n('l1-esc-up', 'gallery-l1', 32.4, 15.25, 'entrance', {
    connectorId: 'conn-esc-up-arrive-l1',
    poiId: 'poi-esc-up-l1',
    accessible: false,
    spaceId: 'u-escalator'
  }),
  n('l1-esc-up-to-l2', 'gallery-l1', 32.4, 15.4, 'entrance', {
    connectorId: 'conn-esc-up-l1',
    poiId: 'poi-esc-up-l1',
    accessible: false,
    spaceId: 'u-escalator'
  }),
  n('l1-esc-down', 'gallery-l1', 36.4, 15.25, 'entrance', {
    connectorId: 'conn-esc-down-l1',
    poiId: 'poi-esc-down-l1',
    accessible: false,
    spaceId: 'u-escalator'
  }),
  n('l1-esc-down-from-l2', 'gallery-l1', 36.4, 15.4, 'entrance', {
    connectorId: 'conn-esc-down-arrive-l1',
    poiId: 'poi-esc-down-l1',
    accessible: false,
    spaceId: 'u-escalator'
  }),

  // —— L1 store entrances (corridor side) ——
  n('e-u-01', 'gallery-l1', 17.25, 12.25, 'entrance', { spaceId: 'u-01' }),
  n('e-u-02', 'gallery-l1', 23.4, 12.25, 'entrance', { spaceId: 'u-02' }),
  n('e-u-03', 'gallery-l1', 37.5, 12.25, 'entrance', { spaceId: 'u-03' }),
  n('e-u-04', 'gallery-l1', 45.25, 12.25, 'entrance', { spaceId: 'u-04' }),
  n('e-u-05', 'gallery-l1', 51.25, 12.25, 'entrance', { spaceId: 'u-05' }),
  n('e-u-06', 'gallery-l1', 5.6, 32.9, 'entrance', { spaceId: 'u-06' }),
  n('e-u-07', 'gallery-l1', 10.5, 32.9, 'entrance', { spaceId: 'u-07' }),
  n('e-u-08', 'gallery-l1', 28.25, 32.9, 'entrance', { spaceId: 'u-08' }),
  n('e-u-09', 'gallery-l1', 33.5, 32.9, 'entrance', { spaceId: 'u-09' }),
  n('e-u-10', 'gallery-l1', 39.75, 32.9, 'entrance', { spaceId: 'u-10' }),
  n('e-u-11', 'gallery-l1', 46.0, 32.9, 'entrance', { spaceId: 'u-11' }),
  n('e-u-12', 'gallery-l1', 51.9, 32.9, 'entrance', { spaceId: 'u-12' }),
  n('e-u-13', 'gallery-l1', 5.15, 19.0, 'entrance', { spaceId: 'u-13' }),
  n('e-u-14', 'gallery-l1', 5.15, 24.8, 'entrance', { spaceId: 'u-14' }),
  n('e-u-15', 'gallery-l1', 58.4, 12.5, 'entrance', { spaceId: 'u-15' }),
  n('e-u-16', 'gallery-l1', 58.4, 27.5, 'entrance', { spaceId: 'u-16' }),
  n('e-u-wc', 'gallery-l1', 54.5, 14.0, 'entrance', { spaceId: 'u-wc' }),

  // —— L2 south spine ——
  n('l2-p-s-05', 'gallery-l2', 5.4, 14.0, 'path'),
  n('l2-p-s-13', 'gallery-l2', 13.0, 14.0, 'path'),
  n('l2-p-s-16', 'gallery-l2', 16.5, 14.0, 'junction'),
  n('l2-p-s-21', 'gallery-l2', 21.25, 14.0, 'path'),
  n('l2-p-s-28', 'gallery-l2', 28.65, 14.0, 'junction'),
  n('l2-p-s-32', 'gallery-l2', 32.4, 14.0, 'junction'),
  n('l2-p-s-36', 'gallery-l2', 36.4, 14.0, 'junction'),
  n('l2-p-s-39', 'gallery-l2', 39.25, 14.0, 'path'),
  n('l2-p-s-40', 'gallery-l2', 40.65, 14.0, 'junction'),
  n('l2-p-s-46', 'gallery-l2', 46.75, 14.0, 'path'),
  n('l2-p-s-52', 'gallery-l2', 52.25, 14.0, 'junction'),

  // —— L2 north spine ——
  n('l2-p-n-05', 'gallery-l2', 5.8, 31.45, 'junction'),
  n('l2-p-n-11', 'gallery-l2', 11.5, 31.45, 'path'),
  n('l2-p-n-28', 'gallery-l2', 28.65, 31.45, 'junction'),
  n('l2-p-n-31', 'gallery-l2', 31.0, 31.45, 'path'),
  n('l2-p-n-40', 'gallery-l2', 40.65, 31.45, 'junction'),
  n('l2-p-n-43', 'gallery-l2', 43.25, 31.45, 'path'),
  n('l2-p-n-52', 'gallery-l2', 52.75, 31.45, 'path'),
  n('l2-p-n-53', 'gallery-l2', 52.25, 31.45, 'junction'),

  // —— L2 west / east / bridges ——
  n('l2-p-w-28', 'gallery-l2', 5.8, 28.9, 'junction'),
  n('l2-p-bw-22', 'gallery-l2', 28.65, 22.5, 'junction'),
  n('l2-p-be-22', 'gallery-l2', 40.65, 22.5, 'junction'),
  n('l2-p-e-14', 'gallery-l2', 52.25, 18.5, 'path'),
  n('l2-p-e-22', 'gallery-l2', 52.25, 22.5, 'junction'),
  n('l2-p-e-28', 'gallery-l2', 52.25, 28.0, 'path'),
  n('l2-p-lift', 'gallery-l2', 54.75, 19.55, 'connector', {
    connectorId: 'conn-lift-a-l2',
    poiId: 'poi-space-v-lift'
  }),
  n('l2-p-lift-w', 'gallery-l2', 5.4, 28.9, 'connector', {
    connectorId: 'conn-lift-w-l2',
    poiId: 'poi-space-v-lift-w'
  }),
  n('l2-esc-up-arrive', 'gallery-l2', 32.4, 15.25, 'entrance', {
    connectorId: 'conn-esc-up-arrive-l2',
    poiId: 'poi-esc-down-l2',
    accessible: false,
    spaceId: 'v-escalator'
  }),
  n('l2-esc-down', 'gallery-l2', 36.4, 15.25, 'entrance', {
    connectorId: 'conn-esc-down-l2',
    poiId: 'poi-esc-down-l2',
    accessible: false,
    spaceId: 'v-escalator'
  }),

  // —— L2 store entrances ——
  n('e-v-01', 'gallery-l2', 13.0, 12.25, 'entrance', { spaceId: 'v-01' }),
  n('e-v-02', 'gallery-l2', 21.25, 12.25, 'entrance', { spaceId: 'v-02' }),
  n('e-v-03', 'gallery-l2', 39.25, 12.25, 'entrance', { spaceId: 'v-03' }),
  n('e-v-04', 'gallery-l2', 46.75, 12.25, 'entrance', { spaceId: 'v-04' }),
  n('e-v-05', 'gallery-l2', 11.5, 32.9, 'entrance', { spaceId: 'v-05' }),
  n('e-v-06', 'gallery-l2', 31.0, 32.9, 'entrance', { spaceId: 'v-06' }),
  n('e-v-07', 'gallery-l2', 43.25, 32.9, 'entrance', { spaceId: 'v-07' }),
  n('e-v-08', 'gallery-l2', 52.75, 32.9, 'entrance', { spaceId: 'v-08' }),
  n('e-v-wc', 'gallery-l2', 54.5, 14.0, 'entrance', { spaceId: 'v-wc' }),

  // —— B1 ——
  n('b1-p-s-28', 'gallery-b1', 28.65, 14.0, 'junction'),
  n('b1-p-s-52', 'gallery-b1', 52.25, 14.0, 'junction'),
  n('b1-p-e-14', 'gallery-b1', 52.25, 18.5, 'path'),
  n('b1-p-lift', 'gallery-b1', 54.75, 19.55, 'connector', {
    connectorId: 'conn-lift-a-b1',
    poiId: 'poi-space-b-lift',
    spaceId: 'b-lift'
  }),
  n('b1-p-lift-w', 'gallery-b1', 5.4, 28.9, 'connector', {
    connectorId: 'conn-lift-w-b1',
    poiId: 'poi-space-b-lift-w',
    spaceId: 'b-lift-w'
  }),
  n('b1-p-w-28', 'gallery-b1', 5.8, 28.9, 'junction'),
  n('b1-p-park', 'gallery-b1', 20.0, 16.0, 'path', { spaceId: 'b-p01' }),
  n('e-b-p01', 'gallery-b1', 14.0, 16.0, 'entrance', { spaceId: 'b-p01' }),
  n('e-b-entry', 'gallery-b1', 2.4, 14.0, 'entrance', { spaceId: 'b-entry' })
];

const upperFloorEdges: RouteEdge[] = [
  // L1 south
  e('l1-es-1', 'l1-p-s-05', 'l1-p-s-16'),
  e('l1-es-2', 'l1-p-s-16', 'l1-p-s-23'),
  e('l1-es-3', 'l1-p-s-23', 'l1-p-s-28'),
  e('l1-es-4', 'l1-p-s-28', 'l1-p-s-32'),
  e('l1-es-5', 'l1-p-s-32', 'l1-p-s-36'),
  e('l1-es-6', 'l1-p-s-36', 'l1-p-s-37'),
  e('l1-es-6b', 'l1-p-s-37', 'l1-p-s-40'),
  e('l1-es-7', 'l1-p-s-40', 'l1-p-s-45'),
  e('l1-es-8', 'l1-p-s-45', 'l1-p-s-51'),
  e('l1-es-9', 'l1-p-s-51', 'l1-p-s-52'),

  // L1 north
  e('l1-en-1', 'l1-p-n-05', 'l1-p-n-10'),
  e('l1-en-2', 'l1-p-n-10', 'l1-p-n-28'),
  e('l1-en-3', 'l1-p-n-28', 'l1-p-n-33'),
  e('l1-en-4', 'l1-p-n-33', 'l1-p-n-39'),
  e('l1-en-4b', 'l1-p-n-39', 'l1-p-n-40'),
  e('l1-en-5', 'l1-p-n-40', 'l1-p-n-46'),
  e('l1-en-6', 'l1-p-n-46', 'l1-p-n-52'),
  e('l1-en-7', 'l1-p-n-52', 'l1-p-n-53'),

  // L1 west / east / bridges
  e('l1-ew-1', 'l1-p-s-05', 'l1-p-w-19'),
  e('l1-ew-2', 'l1-p-w-19', 'l1-p-w-24'),
  e('l1-ew-3', 'l1-p-w-24', 'l1-p-w-28'),
  e('l1-ew-4', 'l1-p-w-28', 'l1-p-n-05'),
  e('l1-ew-5', 'l1-p-w-28', 'l1-p-lift-w'),
  e('l1-ebw-1', 'l1-p-s-28', 'l1-p-bw-22'),
  e('l1-ebw-2', 'l1-p-bw-22', 'l1-p-n-28'),
  e('l1-ebe-1', 'l1-p-s-40', 'l1-p-be-22'),
  e('l1-ebe-2', 'l1-p-be-22', 'l1-p-n-40'),
  e('l1-ee-1', 'l1-p-s-52', 'l1-p-e-14'),
  e('l1-ee-2', 'l1-p-e-14', 'l1-p-e-22'),
  e('l1-ee-3', 'l1-p-e-22', 'l1-p-e-28'),
  e('l1-ee-4', 'l1-p-e-28', 'l1-p-n-53'),
  e('l1-ex-1', 'l1-p-e-14', 'l1-p-lift'),
  e('l1-ex-east-2', 'l1-p-n-53', 'l1-p-east-gap'),
  e('l1-ex-east-3', 'l1-p-east-gap', 'l1-p-east-16'),
  e('l1-ex-east-se', 'l1-p-s-52', 'l1-p-east-se'),
  e('l1-ex-east-se2', 'l1-p-east-se', 'e-u-15'),

  // L1 escalators
  e('l1-esc-1', 'l1-p-s-32', 'l1-esc-up'),
  e('l1-esc-1b', 'l1-esc-up', 'l1-esc-up-to-l2'),
  e('l1-esc-2', 'l1-p-s-36', 'l1-esc-down'),
  e('l1-esc-2b', 'l1-esc-down', 'l1-esc-down-from-l2'),

  // L1 entrances
  e('l1-eu01', 'l1-p-s-16', 'e-u-01'),
  e('l1-eu02', 'l1-p-s-23', 'e-u-02'),
  e('l1-eu03', 'l1-p-s-37', 'e-u-03'),
  e('l1-eu04', 'l1-p-s-45', 'e-u-04'),
  e('l1-eu05', 'l1-p-s-51', 'e-u-05'),
  e('l1-eu06', 'l1-p-n-05', 'e-u-06'),
  e('l1-eu07', 'l1-p-n-10', 'e-u-07'),
  e('l1-eu08', 'l1-p-n-28', 'e-u-08'),
  e('l1-eu09', 'l1-p-n-33', 'e-u-09'),
  e('l1-eu10', 'l1-p-n-39', 'e-u-10'),
  e('l1-eu11', 'l1-p-n-46', 'e-u-11'),
  e('l1-eu12', 'l1-p-n-52', 'e-u-12'),
  e('l1-eu13', 'l1-p-w-19', 'e-u-13'),
  e('l1-eu14', 'l1-p-w-24', 'e-u-14'),
  e('l1-eu16', 'l1-p-east-16', 'e-u-16'),
  e('l1-ewc', 'l1-p-s-52', 'e-u-wc'),

  // L2 south
  e('l2-es-1', 'l2-p-s-05', 'l2-p-s-13'),
  e('l2-es-2', 'l2-p-s-13', 'l2-p-s-16'),
  e('l2-es-3', 'l2-p-s-16', 'l2-p-s-21'),
  e('l2-es-4', 'l2-p-s-21', 'l2-p-s-28'),
  e('l2-es-5', 'l2-p-s-28', 'l2-p-s-32'),
  e('l2-es-6', 'l2-p-s-32', 'l2-p-s-36'),
  e('l2-es-7', 'l2-p-s-36', 'l2-p-s-39'),
  e('l2-es-7b', 'l2-p-s-39', 'l2-p-s-40'),
  e('l2-es-8', 'l2-p-s-40', 'l2-p-s-46'),
  e('l2-es-9', 'l2-p-s-46', 'l2-p-s-52'),

  // L2 north
  e('l2-en-0', 'l2-p-n-05', 'l2-p-n-11'),
  e('l2-en-1', 'l2-p-n-11', 'l2-p-n-28'),
  e('l2-en-2', 'l2-p-n-28', 'l2-p-n-31'),
  e('l2-en-3', 'l2-p-n-31', 'l2-p-n-40'),
  e('l2-en-3b', 'l2-p-n-40', 'l2-p-n-43'),
  e('l2-en-4', 'l2-p-n-43', 'l2-p-n-52'),
  e('l2-en-5', 'l2-p-n-52', 'l2-p-n-53'),

  // L2 west / east / bridges
  e('l2-ew-1', 'l2-p-s-05', 'l2-p-w-28'),
  e('l2-ew-2', 'l2-p-w-28', 'l2-p-lift-w'),
  e('l2-ew-3', 'l2-p-w-28', 'l2-p-n-05'),
  e('l2-ebw-1', 'l2-p-s-28', 'l2-p-bw-22'),
  e('l2-ebw-2', 'l2-p-bw-22', 'l2-p-n-28'),
  e('l2-ebe-1', 'l2-p-s-40', 'l2-p-be-22'),
  e('l2-ebe-2', 'l2-p-be-22', 'l2-p-n-40'),
  e('l2-ee-1', 'l2-p-s-52', 'l2-p-e-14'),
  e('l2-ee-2', 'l2-p-e-14', 'l2-p-e-22'),
  e('l2-ee-3', 'l2-p-e-22', 'l2-p-e-28'),
  e('l2-ee-4', 'l2-p-e-28', 'l2-p-n-53'),
  e('l2-ex-1', 'l2-p-e-14', 'l2-p-lift'),
  e('l2-ewc', 'l2-p-s-52', 'e-v-wc'),

  e('l2-esc-1', 'l2-p-s-32', 'l2-esc-up-arrive'),
  e('l2-esc-2', 'l2-p-s-36', 'l2-esc-down'),

  e('l2-ev01', 'l2-p-s-13', 'e-v-01'),
  e('l2-ev02', 'l2-p-s-21', 'e-v-02'),
  e('l2-ev03', 'l2-p-s-39', 'e-v-03'),
  e('l2-ev04', 'l2-p-s-46', 'e-v-04'),
  e('l2-ev05', 'l2-p-n-11', 'e-v-05'),
  e('l2-ev06', 'l2-p-n-31', 'e-v-06'),
  e('l2-ev07', 'l2-p-n-43', 'e-v-07'),
  e('l2-ev08', 'l2-p-n-52', 'e-v-08'),

  // B1 — otopark drive aisle + lift apron
  e('b1-es-1', 'b1-p-park', 'b1-p-s-28'),
  e('b1-es-2', 'b1-p-s-28', 'b1-p-s-52'),
  e('b1-ee-1', 'b1-p-s-52', 'b1-p-e-14'),
  e('b1-ex-1', 'b1-p-e-14', 'b1-p-lift'),
  e('b1-ew-1', 'b1-p-s-28', 'b1-p-w-28'),
  e('b1-ew-2', 'b1-p-w-28', 'b1-p-lift-w'),
  e('b1-ep01', 'b1-p-park', 'e-b-p01'),
  e('b1-eentry', 'b1-p-w-28', 'e-b-entry')
];

/** L0 + üst/alt katlar birleşik demo graph. */
export const demoMultiFloorRoutingGraph: RoutingGraph = {
  nodes: [...demoRoutingGraph.nodes, ...upperFloorNodes],
  edges: [...demoRoutingGraph.edges, ...upperFloorEdges]
};
