import {
  Box3,
  Color,
  Line,
  LineSegments,
  Mesh,
  Vector3,
  type BufferAttribute,
  type Material,
  type Object3D
} from 'three';

export type SceneLineCoordinateSpace = 'floor-local' | 'world-space' | 'unknown';
export type SceneLineObjectType = 'Line' | 'LineSegments' | 'ThinMesh' | 'CssOverlay';

export type SceneLineInventoryEntry = {
  uuid: string;
  objectType: SceneLineObjectType;
  name: string;
  semanticRole: string | null;
  ownerSubsystem: string;
  floorId: string | null;
  connectorId: string | null;
  journeyGenerationId: number | null;
  visible: boolean;
  renderedVisible: boolean;
  parentGroup: string | null;
  parentChain: string[];
  materialColor: string | null;
  materialType: string;
  materialOpacity: number | null;
  materialLinewidth: number | null;
  renderOrder: number;
  layer: number;
  coordinateSpace: SceneLineCoordinateSpace;
  classification: 'debug' | 'production';
  debug: boolean;
  createdAt: number | null;
  createdAtFrame: number | null;
  removedAtFrame: number | null;
  worldBoundingBox: { min: [number, number, number]; max: [number, number, number] } | null;
  start: [number, number, number] | null;
  end: [number, number, number] | null;
  worldStart: [number, number, number] | null;
  worldEnd: [number, number, number] | null;
  geometryAttributes: string[];
};

export type SuspiciousLineReason =
  | 'warm-colored-transition-line'
  | 'long-thin-geometry'
  | 'connector-line-spans-floor-elevation';

export type VisibleLineCapture = {
  frameId: number;
  capturedAt: number;
  journeyGenerationId: number | null;
  journeyPhase: string | null;
  entries: SceneLineInventoryEntry[];
  suspicious: Array<{ uuid: string; name: string; reasons: SuspiciousLineReason[] }>;
};

export type LineLifecycleTimelineEntry = {
  frameId: number;
  timestamp: number;
  uuid: string;
  name: string;
  ownerSubsystem: string;
  journeyGenerationId: number | null;
  journeyPhase: string | null;
  event: 'created' | 'became-visible' | 'became-hidden' | 'removed' | 'suspicious-frame';
  suspiciousReasons: SuspiciousLineReason[];
};

export type DebugRegistrySnapshotEntry = {
  owner: string;
  uuid: string;
  name: string;
  attached: boolean;
  visible: boolean;
};

function firstLayer(mask: number): number {
  for (let index = 0; index < 32; index += 1) if ((mask & (1 << index)) !== 0) return index;
  return 0;
}

function effectiveVisibility(object: Object3D): boolean {
  let current: Object3D | null = object;
  while (current) {
    if (!current.visible) return false;
    current = current.parent;
  }
  return true;
}

function firstMaterial(material: Material | Material[]): Material {
  return Array.isArray(material) ? material[0]! : material;
}

function colorOf(material: Material | Material[]): string | null {
  const color = (firstMaterial(material) as Material & { color?: Color }).color;
  return color instanceof Color ? `#${color.getHexString()}` : null;
}

function pointAt(attribute: BufferAttribute | undefined, index: number): [number, number, number] | null {
  if (!attribute || attribute.count === 0) return null;
  const safe = Math.max(0, Math.min(attribute.count - 1, index));
  return [attribute.getX(safe), attribute.getY(safe), attribute.getZ(safe)];
}

function ancestorValue(object: Object3D, key: string): unknown {
  let current: Object3D | null = object;
  while (current) {
    if (current.userData[key] !== undefined) return current.userData[key];
    current = current.parent;
  }
  return undefined;
}

function parentChain(object: Object3D): string[] {
  const result: string[] = [];
  let current = object.parent;
  while (current) {
    result.push(current.name || current.type);
    current = current.parent;
  }
  return result;
}

function ownerOf(object: Object3D): string {
  const explicit = ancestorValue(object, 'ownerSubsystem');
  if (typeof explicit === 'string') return explicit;
  const names = [object.name, ...parentChain(object)].join('/').toLowerCase();
  if (names.includes('vertical-transfer')) return 'vertical-transfer';
  if (names.includes('connector-placement')) return 'connector-placement';
  if (names.includes('routingdebug') || names.includes('route-debug')) return 'routing-graph';
  if (names.includes('atriumdebug')) return 'atrium-geometry';
  if (names.includes('route')) return 'route-renderer';
  return 'scene';
}

function isThinMesh(object: Object3D): object is Mesh {
  if (!(object instanceof Mesh)) return false;
  if (object.userData.thinGeometry === true || object.userData.semanticRole === 'leader-line') return true;
  if (!object.geometry.getAttribute('position')) return false;
  object.geometry.computeBoundingBox();
  const box = object.geometry.boundingBox;
  if (!box) return false;
  const size = box.getSize(new Vector3());
  const dimensions = [size.x, size.y, size.z].sort((a, b) => a - b);
  return dimensions[2]! > 0.5 && dimensions[0]! < 0.04 && dimensions[1]! < 0.12;
}

function worldPoint(object: Object3D, point: [number, number, number] | null): [number, number, number] | null {
  if (!point) return null;
  const result = object.localToWorld(new Vector3(...point));
  return [result.x, result.y, result.z];
}

const overlayIds = new WeakMap<Element, string>();
let overlayId = 0;

function inventoryOverlayLines(overlayRoot: HTMLElement): SceneLineInventoryEntry[] {
  const selector = '[data-semantic-role*="line"], [class*="leader"], [class*="trajectory"], svg line, svg polyline';
  return [...overlayRoot.querySelectorAll<HTMLElement | SVGElement>(selector)].map((element) => {
    let uuid = overlayIds.get(element);
    if (!uuid) {
      uuid = `css-overlay-${++overlayId}`;
      overlayIds.set(element, uuid);
    }
    const style = globalThis.getComputedStyle?.(element);
    const debug = element.getAttribute('data-classification') === 'debug' ||
      element.getAttribute('data-semantic-role')?.includes('debug') === true;
    return {
      uuid,
      objectType: 'CssOverlay' as const,
      name: element.getAttribute('data-name') || element.getAttribute('class') || element.tagName.toLowerCase(),
      semanticRole: element.getAttribute('data-semantic-role'),
      ownerSubsystem: element.getAttribute('data-owner') || 'css-overlay',
      floorId: element.getAttribute('data-floor-id'),
      connectorId: element.getAttribute('data-connector-id'),
      journeyGenerationId: Number.isFinite(Number(element.getAttribute('data-journey-generation')))
        ? Number(element.getAttribute('data-journey-generation'))
        : null,
      visible: !element.hasAttribute('hidden'),
      renderedVisible: !element.hasAttribute('hidden') && style?.display !== 'none' && style?.visibility !== 'hidden',
      parentGroup: element.parentElement?.className || element.parentElement?.tagName.toLowerCase() || null,
      parentChain: [],
      materialColor: style?.borderColor || style?.backgroundColor || null,
      materialType: 'CSS/SVG',
      materialOpacity: style?.opacity ? Number(style.opacity) : null,
      materialLinewidth: style?.borderWidth ? Number.parseFloat(style.borderWidth) : null,
      renderOrder: style?.zIndex && Number.isFinite(Number(style.zIndex)) ? Number(style.zIndex) : 0,
      layer: 0,
      coordinateSpace: 'unknown' as const,
      classification: debug ? 'debug' as const : 'production' as const,
      debug,
      createdAt: null,
      createdAtFrame: null,
      removedAtFrame: null,
      worldBoundingBox: null,
      start: null,
      end: null,
      worldStart: null,
      worldEnd: null,
      geometryAttributes: ['css-overlay']
    };
  });
}

export function inventorySceneLines(root: Object3D, overlayRoot?: HTMLElement): SceneLineInventoryEntry[] {
  root.updateMatrixWorld(true);
  const entries: SceneLineInventoryEntry[] = [];
  root.traverse((object) => {
    const isLine = object instanceof Line || object instanceof LineSegments;
    if (!isLine && !isThinMesh(object)) return;
    const drawable = object as Line | LineSegments | Mesh;
    const positions = drawable.geometry.getAttribute('position') as BufferAttribute | undefined;
    const semanticRole = ancestorValue(object, 'semanticRole');
    const debugKind = ancestorValue(object, 'debugKind');
    const semanticGroup = ancestorValue(object, 'semanticGroup');
    const isDebug = Boolean(debugKind) || ancestorValue(object, 'classification') === 'debug' ||
      (typeof semanticRole === 'string' && semanticRole.includes('debug')) ||
      (typeof semanticGroup === 'string' && semanticGroup.toLowerCase().includes('debug'));
    const start = pointAt(positions, 0);
    const end = pointAt(positions, (positions?.count ?? 1) - 1);
    const box = new Box3().setFromObject(object);
    const material = firstMaterial(drawable.material);
    const floorId = ancestorValue(object, 'floorId');
    const connectorId = ancestorValue(object, 'connectorId');
    const generation = ancestorValue(object, 'journeyGenerationId');
    entries.push({
      uuid: object.uuid,
      objectType: object instanceof LineSegments ? 'LineSegments' : object instanceof Line ? 'Line' : 'ThinMesh',
      name: object.name || '(unnamed)',
      semanticRole: typeof semanticRole === 'string' ? semanticRole : null,
      ownerSubsystem: ownerOf(object),
      floorId: typeof floorId === 'string' ? floorId : null,
      connectorId: typeof connectorId === 'string' ? connectorId : null,
      journeyGenerationId: typeof generation === 'number' ? generation : null,
      visible: object.visible,
      renderedVisible: effectiveVisibility(object),
      parentGroup: object.parent?.name || null,
      parentChain: parentChain(object),
      materialColor: colorOf(drawable.material),
      materialType: material.type,
      materialOpacity: typeof material.opacity === 'number' ? material.opacity : null,
      materialLinewidth: typeof (material as Material & { linewidth?: number }).linewidth === 'number'
        ? (material as Material & { linewidth: number }).linewidth
        : null,
      renderOrder: object.renderOrder,
      layer: firstLayer(object.layers.mask),
      coordinateSpace: (ancestorValue(object, 'coordinateSpace') as SceneLineCoordinateSpace) ?? 'unknown',
      classification: isDebug ? 'debug' : 'production',
      debug: isDebug,
      createdAt: typeof ancestorValue(object, 'createdAt') === 'number' ? Number(ancestorValue(object, 'createdAt')) : null,
      createdAtFrame: null,
      removedAtFrame: null,
      worldBoundingBox: box.isEmpty() ? null : {
        min: [box.min.x, box.min.y, box.min.z],
        max: [box.max.x, box.max.y, box.max.z]
      },
      start,
      end,
      worldStart: worldPoint(object, start),
      worldEnd: worldPoint(object, end),
      geometryAttributes: Object.keys(drawable.geometry.attributes)
    });
  });
  if (overlayRoot) entries.push(...inventoryOverlayLines(overlayRoot));
  return entries;
}

function suspiciousReasons(entry: SceneLineInventoryEntry): SuspiciousLineReason[] {
  if (!entry.renderedVisible || !entry.worldBoundingBox) return [];
  const size = entry.worldBoundingBox.max.map((value, index) => value - entry.worldBoundingBox!.min[index]!) as [number, number, number];
  const sorted = [...size].sort((a, b) => a - b);
  const warm = entry.materialColor != null && ['#e35a38', '#ff0000', '#ff8800', '#ff5533'].includes(entry.materialColor);
  const reasons: SuspiciousLineReason[] = [];
  if (warm && entry.ownerSubsystem === 'vertical-transfer') reasons.push('warm-colored-transition-line');
  if (sorted[2]! > 8 && sorted[0]! < 0.05) reasons.push('long-thin-geometry');
  if (entry.connectorId && size[1] > 1.5) reasons.push('connector-line-spans-floor-elevation');
  return reasons;
}

export class VisibleLineCaptureRecorder {
  private lastCapture: VisibleLineCapture | null = null;
  private readonly timeline: LineLifecycleTimelineEntry[] = [];
  private previous = new Map<string, SceneLineInventoryEntry>();
  private readonly createdFrames = new Map<string, number>();
  private readonly warned = new Set<string>();

  capture(root: Object3D, context: Omit<VisibleLineCapture, 'capturedAt' | 'entries' | 'suspicious'>, overlayRoot?: HTMLElement): VisibleLineCapture {
    const entries = inventorySceneLines(root, overlayRoot);
    const capturedAt = performance.now();
    const current = new Map(entries.map((entry) => [entry.uuid, entry]));
    for (const entry of entries) {
      const prior = this.previous.get(entry.uuid);
      if (!this.createdFrames.has(entry.uuid)) this.createdFrames.set(entry.uuid, context.frameId);
      entry.createdAtFrame = this.createdFrames.get(entry.uuid) ?? context.frameId;
      const reasons = suspiciousReasons(entry);
      if (!prior) this.push(context, capturedAt, entry, 'created', []);
      if (entry.renderedVisible && !prior?.renderedVisible) this.push(context, capturedAt, entry, 'became-visible', []);
      if (!entry.renderedVisible && prior?.renderedVisible) this.push(context, capturedAt, entry, 'became-hidden', []);
      if (reasons.length > 0) this.push(context, capturedAt, entry, 'suspicious-frame', reasons);
      const development = (import.meta as ImportMeta & { env?: { DEV?: boolean } }).env?.DEV === true;
      if (reasons.length > 0 && development) {
        const warningKey = `${context.journeyGenerationId}:${context.journeyPhase}:${entry.uuid}`;
        if (!this.warned.has(warningKey)) {
          this.warned.add(warningKey);
          console.warn('[Wayfinder] Suspicious visible line', { frameId: context.frameId, entry, reasons });
        }
      }
    }
    for (const entry of this.previous.values()) {
      if (!current.has(entry.uuid)) {
        entry.removedAtFrame = context.frameId;
        this.push(context, capturedAt, entry, 'removed', []);
      }
    }
    const suspicious = entries.map((entry) => ({ entry, reasons: suspiciousReasons(entry) }))
      .filter(({ reasons }) => reasons.length > 0)
      .map(({ entry, reasons }) => ({ uuid: entry.uuid, name: entry.name, reasons }));
    this.lastCapture = { ...context, capturedAt, entries, suspicious };
    this.previous = current;
    return structuredClone(this.lastCapture);
  }

  getLastCapture(): VisibleLineCapture | null { return this.lastCapture ? structuredClone(this.lastCapture) : null; }
  getTimeline(): LineLifecycleTimelineEntry[] { return structuredClone(this.timeline); }
  reset(): void { this.lastCapture = null; this.timeline.length = 0; this.previous.clear(); this.createdFrames.clear(); this.warned.clear(); }

  private push(context: Omit<VisibleLineCapture, 'capturedAt' | 'entries' | 'suspicious'>, timestamp: number, entry: SceneLineInventoryEntry, event: LineLifecycleTimelineEntry['event'], suspicious: SuspiciousLineReason[]): void {
    this.timeline.push({ frameId: context.frameId, timestamp, uuid: entry.uuid, name: entry.name, ownerSubsystem: entry.ownerSubsystem, journeyGenerationId: context.journeyGenerationId, journeyPhase: context.journeyPhase, event, suspiciousReasons: suspicious });
    if (this.timeline.length > 1000) this.timeline.shift();
  }
}

export class DebugObjectRegistry {
  private readonly byOwner = new Map<string, Set<Object3D>>();
  private readonly ownerByUuid = new Map<string, string>();

  register(owner: string, object: Object3D): void {
    const existing = this.ownerByUuid.get(object.uuid);
    if (existing && existing !== owner) throw new Error(`Debug object ${object.uuid} already belongs to ${existing}`);
    object.userData.ownerSubsystem = owner;
    object.userData.classification = 'debug';
    object.userData.createdAt ??= performance.now();
    this.ownerByUuid.set(object.uuid, owner);
    const objects = this.byOwner.get(owner) ?? new Set<Object3D>();
    objects.add(object);
    this.byOwner.set(owner, objects);
  }

  disposeOwner(owner: string): void {
    for (const object of this.byOwner.get(owner) ?? []) {
      object.traverse((child) => {
        const drawable = child as Object3D & { geometry?: { dispose(): void }; material?: Material | Material[] };
        drawable.geometry?.dispose();
        const materials = drawable.material ? (Array.isArray(drawable.material) ? drawable.material : [drawable.material]) : [];
        materials.forEach((material) => material.dispose());
        this.ownerByUuid.delete(child.uuid);
      });
      object.removeFromParent();
      this.ownerByUuid.delete(object.uuid);
    }
    this.byOwner.delete(owner);
  }

  disposeAll(): void { for (const owner of [...this.byOwner.keys()]) this.disposeOwner(owner); }
  snapshot(): DebugRegistrySnapshotEntry[] {
    return [...this.byOwner].flatMap(([owner, objects]) => [...objects].map((object) => ({ owner, uuid: object.uuid, name: object.name || '(unnamed)', attached: object.parent !== null, visible: effectiveVisibility(object) })));
  }
}
