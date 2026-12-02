import type { PoiCategory } from './poi-types';

export type PoiLabelMode = 'adaptive' | 'always' | 'selected-only' | 'hidden';

export interface PoiLayoutCandidate {
  id: string;
  x: number;
  y: number;
  category: PoiCategory;
  selected: boolean;
  /** Aynı bank/space — uzak görünümde tek ikon, yakın görünümde ayrı. */
  bankId?: string;
  /** Yakın mesafede kümeleme yapılmasın (escalator up/down). */
  preferSeparate?: boolean;
}

export interface PoiLayoutOptions {
  labelMode: PoiLabelMode;
  clusterDistance: number;
  cameraDistance: number;
  /** Bu mesafenin altında adaptive caption açılır. */
  captionNearDistance?: number;
}

export interface PoiLayoutResult {
  iconVisible: boolean;
  captionVisible: boolean;
  /** >1 ise stack göstergesi. */
  clusterCount: number;
  /** Cluster temsilcisi değilse false — marker gizlenir. */
  isClusterRepresentative: boolean;
}

/**
 * Dünya/XZ düzleminde basit mesafe kümeleme + caption LOD.
 * Escalator bank: yakında ayrı ikonlar; uzakta tek ikon (anlamsız “2” rozeti yok).
 */
export function layoutPoiMarkers(
  candidates: readonly PoiLayoutCandidate[],
  options: PoiLayoutOptions
): Map<string, PoiLayoutResult> {
  const near = options.captionNearDistance ?? 22;
  const results = new Map<string, PoiLayoutResult>();
  if (!candidates.length) return results;

  const sorted = [...candidates].sort((a, b) => {
    if (a.selected !== b.selected) return a.selected ? -1 : 1;
    if (a.category !== b.category) return a.category === 'connector' ? -1 : 1;
    return a.id.localeCompare(b.id);
  });

  const assigned = new Set<string>();
  const clusters: { rep: PoiLayoutCandidate; members: PoiLayoutCandidate[] }[] = [];
  const nearView = options.cameraDistance <= near;
  const effectiveCluster = nearView ? 0 : options.clusterDistance;

  for (const candidate of sorted) {
    if (assigned.has(candidate.id)) continue;
    const members = [candidate];
    assigned.add(candidate.id);
    if (effectiveCluster > 0) {
      for (const other of sorted) {
        if (assigned.has(other.id)) continue;
        // Aynı escalator bank: uzakta tek temsilci, rozetsiz birleştir
        if (candidate.bankId && other.bankId === candidate.bankId) {
          members.push(other);
          assigned.add(other.id);
          continue;
        }
        if (candidate.preferSeparate || other.preferSeparate) continue;
        const dist = Math.hypot(other.x - candidate.x, other.y - candidate.y);
        if (dist <= effectiveCluster) {
          members.push(other);
          assigned.add(other.id);
        }
      }
    }
    clusters.push({ rep: candidate, members });
  }

  for (const cluster of clusters) {
    const count = cluster.members.length;
    const bankMerge = Boolean(cluster.rep.bankId)
      && cluster.members.every((m) => m.bankId === cluster.rep.bankId);
    // Bank birleşiminde son kullanıcıya “2” gösterme
    const displayCount = bankMerge ? 1 : count;

    for (const member of cluster.members) {
      const isRep = member.id === cluster.rep.id;
      const selected = member.selected || cluster.members.some((m) => m.selected);
      let captionVisible = false;
      if (member.selected || (selected && isRep)) {
        captionVisible = options.labelMode !== 'hidden';
      } else if (options.labelMode === 'always') {
        captionVisible = isRep;
      } else if (options.labelMode === 'adaptive') {
        captionVisible = isRep && options.cameraDistance <= near && displayCount === 1;
      } else if (options.labelMode === 'selected-only') {
        captionVisible = false;
      }

      results.set(member.id, {
        iconVisible: isRep,
        captionVisible,
        clusterCount: isRep ? displayCount : 1,
        isClusterRepresentative: isRep
      });
    }
  }

  return results;
}
