import type { Point2D } from './types';
import type { WayfinderIconName } from './icons';

/**
 * Tesis / connector semantik türleri.
 * `restroom` mevcut space.type ile uyumlu; `wc` alias olarak kabul edilir.
 */
export type PoiType =
  | 'elevator'
  | 'stairs'
  | 'escalator'
  | 'accessible-elevator'
  | 'accessible-route'
  | 'entrance'
  | 'exit'
  | 'restroom'
  | 'accessible-restroom'
  | 'information'
  | 'parking'
  | 'transit';

export type ConnectorKind = Extract<PoiType, 'elevator' | 'stairs' | 'escalator' | 'accessible-elevator'>;
export type PoiCategory = 'connector' | 'facility';

/** Görsel harita işaretçisi — geometri belgesinde nokta olarak saklanır. */
export interface MapPoi {
  id: string;
  floorId: string;
  type: PoiType;
  label: string;
  point: Point2D;
  /** İsteğe bağlı: bu POI’nin bağlı olduğu alan (servis hacmi). */
  spaceId?: string;
  /** Routing connector kaydına bağ (aynı fiziksel asansör). */
  connectorId?: string;
  accessible?: boolean;
}

/**
 * Katlar arası bağlantı — routing graph için hazırlık.
 * Görsel POI’den ayrı tutulur; `poiId` ile ilişkilendirilebilir.
 */
export interface MapConnector {
  id: string;
  type: ConnectorKind;
  floorId: string;
  point: Point2D;
  /** Aynı fiziksel şaft / merdiven grubu. */
  shaftId?: string;
  linkedFloorIds?: readonly string[];
  /** Asansörün doğrudan hizmet ettiği katlar (şaft seviyesinde). */
  servedFloorIds?: readonly string[];
  direction?: 'up' | 'down' | 'both';
  /** Geriye uyum: active≈open, inactive≈closed. */
  operationalState?: 'active' | 'inactive' | 'open' | 'closed' | 'maintenance';
  accessible?: boolean;
  poiId?: string;
  routeNodeId?: string;
  /** Transfer / bekleme süresi (saniye). */
  transferSeconds?: number;
  /** Visitor routing eligibility; service connectors are excluded. */
  role?: 'public' | 'visitor' | 'service';
}

export function normalizeConnectorOperationalState(
  state: MapConnector['operationalState'] | undefined
): 'open' | 'closed' | 'maintenance' {
  if (state === 'inactive' || state === 'closed') return 'closed';
  if (state === 'maintenance') return 'maintenance';
  return 'open';
}

export function connectorIsOpen(connector: MapConnector): boolean {
  return normalizeConnectorOperationalState(connector.operationalState) === 'open';
}

const CONNECTOR_TYPES = new Set<string>(['elevator', 'stairs', 'escalator', 'accessible-elevator', 'entrance', 'exit', 'accessible-route']);
const FACILITY_TYPES = new Set<string>(['restroom', 'accessible-restroom', 'information', 'parking', 'transit', 'wc', 'accessible-wc']);

const TYPE_ALIASES: Record<string, PoiType> = {
  wc: 'restroom',
  'accessible-wc': 'accessible-restroom',
  metro: 'transit',
  toilet: 'restroom'
};

export function normalizePoiType(raw: string | undefined): PoiType | null {
  if (!raw) return null;
  const aliased = TYPE_ALIASES[raw] ?? raw;
  const allowed: PoiType[] = [
    'elevator', 'stairs', 'escalator', 'accessible-elevator', 'accessible-route',
    'entrance', 'exit', 'restroom', 'accessible-restroom', 'information', 'parking', 'transit'
  ];
  return (allowed as string[]).includes(aliased) ? aliased as PoiType : null;
}

export function poiCategory(type: PoiType): PoiCategory {
  if (CONNECTOR_TYPES.has(type)) return 'connector';
  return 'facility';
}

export function isPoiSpaceType(type: string | undefined): boolean {
  return normalizePoiType(type) !== null;
}

export function defaultIconNameForPoi(type: PoiType): WayfinderIconName {
  if (type === 'restroom') return 'wc';
  if (type === 'accessible-restroom' || type === 'accessible-elevator' || type === 'accessible-route') return 'accessible';
  if (type === 'transit') return 'transit';
  if (type === 'parking') return 'parking';
  if (type === 'information') return 'information';
  if (type === 'entrance') return 'entrance';
  if (type === 'exit') return 'exit';
  if (type === 'stairs') return 'stairs';
  if (type === 'escalator') return 'escalator';
  return 'elevator';
}

export function defaultPoiColor(type: PoiType): string {
  switch (type) {
    case 'elevator':
    case 'accessible-elevator':
      return '#0d9488';
    case 'stairs':
      return '#1e3a5f';
    case 'escalator':
      return '#2563eb';
    case 'entrance':
    case 'exit':
      return '#0f766e';
    case 'restroom':
    case 'accessible-restroom':
      return '#475569';
    case 'information':
      return '#0369a1';
    case 'parking':
      return '#1d4ed8';
    case 'transit':
      return '#7c3aed';
    default:
      return '#334155';
  }
}

export function defaultPoiCaption(type: PoiType, label?: string): string {
  if (label && !['WC', 'Asansör', 'Merdiven', 'Giriş', 'Çıkış', 'Danışma'].includes(label)) {
    // keep custom brand-like labels; still prefer short Turkish captions for known types when label is generic
  }
  switch (type) {
    case 'elevator':
    case 'accessible-elevator':
      return 'Asansör';
    case 'stairs':
      return 'Merdiven';
    case 'escalator':
      return 'Yürüyen merdiven';
    case 'restroom':
      return 'WC';
    case 'accessible-restroom':
      return 'Erişilebilir WC';
    case 'entrance':
      return 'Giriş';
    case 'exit':
      return 'Çıkış';
    case 'information':
      return 'Danışma';
    case 'parking':
      return 'Otopark';
    case 'transit':
      return 'Ulaşım';
    case 'accessible-route':
      return 'Erişilebilir rota';
    default:
      return label ?? 'POI';
  }
}

export function isConnectorType(type: PoiType): boolean {
  return CONNECTOR_TYPES.has(type);
}

export function isFacilityType(type: PoiType): boolean {
  return FACILITY_TYPES.has(type) || type === 'restroom' || type === 'accessible-restroom' || type === 'information' || type === 'parking' || type === 'transit';
}
