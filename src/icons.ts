/** Paket içi SVG ikon tanımları — dış CDN/font ikon yok. */

export type WayfinderIconName =
  | 'elevator'
  | 'stairs'
  | 'escalator'
  | 'accessible'
  | 'entrance'
  | 'exit'
  | 'wc'
  | 'information'
  | 'parking'
  | 'transit';

export interface WayfinderIconDefinition {
  viewBox: string;
  paths: string[];
}

const VB = '0 0 24 24';

/** Küçük ölçekte okunabilir, tek renk (currentColor) path’ler. */
export const BUILTIN_ICONS: Record<WayfinderIconName, WayfinderIconDefinition> = {
  elevator: {
    viewBox: VB,
    paths: [
      'M6 3h12a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1zm1 2v14h10V5H7zm5 1.2l2.8 3.2h-1.7v2.2H10.9V9.4H9.2L12 6.2zm0 11.6l-2.8-3.2h1.7v-2.2h2.2v2.2h1.7L12 17.8z'
    ]
  },
  stairs: {
    viewBox: VB,
    paths: [
      'M3 20h5v-3.5h4V13h4V9.5h5V4h-3v3.5h-4V11h-4v3.5H6V20H3z'
    ]
  },
  escalator: {
    viewBox: VB,
    paths: [
      'M3.5 18.5h3.2L14 7.5h6.5v-2H13.2L5.8 16.5H3.5v2z',
      'M16.5 7a1.6 1.6 0 1 0 0-3.2 1.6 1.6 0 0 0 0 3.2z',
      'M7.2 19.5l3-3.5 1.4 1.2-3 3.5-1.4-1.2z'
    ]
  },
  accessible: {
    viewBox: VB,
    paths: [
      'M12 6a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM9 9h5.5l1.6 6.5h-2.2l-.9-3.6h-.8l1.2 6.1H10.8L9 9zm-1.2 5.2a6.2 6.2 0 0 0 4.2 4.3c2.4.5 4.6-.6 5.8-2.4l-1.6-1.1c-.8 1.2-2.1 1.8-3.6 1.5a4.2 4.2 0 0 1-3-2.8l-1.8.5z'
    ]
  },
  entrance: {
    viewBox: VB,
    paths: [
      'M3 4h11v16H3V4zm2 2v12h7V6H5zm11 4.5h5.2l-1.8-1.8 1.4-1.4L22.8 12l-2 2.7-1.4-1.4 1.8-1.8H16V10.5z'
    ]
  },
  exit: {
    viewBox: VB,
    paths: [
      'M10 4H3v16h7v-2H5V6h5V4zm4 4.5h5.2l-1.8-1.8 1.4-1.4L22.8 12l-4 4.7-1.4-1.4 1.8-1.8H14V8.5z'
    ]
  },
  wc: {
    viewBox: VB,
    paths: [
      'M7.5 5.5a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM6.2 8h2.6l1.4 11H4.8L6.2 8zM16.5 5.5a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM13.8 8h5.4l-.9 3.5h-1.2L18 19h-2.6l.8-6.2h-1.6L13.8 8z'
    ]
  },
  information: {
    viewBox: VB,
    paths: [
      'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm1 14h-2v-6h2v6zm0-8h-2V6h2v2z'
    ]
  },
  parking: {
    viewBox: VB,
    paths: [
      'M5 3h10a5.5 5.5 0 0 1 0 11H9v7H5V3zm4 3.5v4h5a2 2 0 1 0 0-4H9z'
    ]
  },
  transit: {
    viewBox: VB,
    paths: [
      'M5 3h14a2 2 0 0 1 2 2v10H3V5a2 2 0 0 1 2-2zm-2 13h18v2a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-2zm3 4.5h2.2v1.5H6V20.5zm9.8 0H18v1.5h-2.2v-1.5zM7 7h10v5H7V7z'
    ]
  }
};

const svgElementCache = new WeakMap<WayfinderIconDefinition, SVGSVGElement>();

/** Inline SVG; aynı definition için template klonlanır (innerHTML yok). */
export function createIconSvgElement(definition: WayfinderIconDefinition, className = 'wayfinder-icon'): SVGSVGElement {
  let template = svgElementCache.get(definition);
  if (!template) {
    template = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    template.setAttribute('viewBox', definition.viewBox);
    template.setAttribute('aria-hidden', 'true');
    template.setAttribute('focusable', 'false');
    for (const d of definition.paths) {
      const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      path.setAttribute('d', d);
      path.setAttribute('fill', 'currentColor');
      path.setAttribute('fill-rule', 'evenodd');
      template.append(path);
    }
    svgElementCache.set(definition, template);
  }
  const svg = template.cloneNode(true) as SVGSVGElement;
  if (className) svg.setAttribute('class', className);
  return svg;
}

export class IconRegistry {
  private readonly icons = new Map<string, WayfinderIconDefinition>();
  private readonly typeToIcon = new Map<string, string>();

  constructor() {
    for (const [name, definition] of Object.entries(BUILTIN_ICONS)) {
      this.icons.set(name, definition);
      this.typeToIcon.set(name, name);
    }
    // Aliases for space.type / poi.type
    this.typeToIcon.set('restroom', 'wc');
    this.typeToIcon.set('accessible-restroom', 'accessible');
    this.typeToIcon.set('accessible-wc', 'accessible');
    this.typeToIcon.set('accessible-elevator', 'accessible');
    this.typeToIcon.set('accessible-route', 'accessible');
    this.typeToIcon.set('metro', 'transit');
  }

  registerIcon(name: string, definition: WayfinderIconDefinition): void {
    if (!name.trim()) throw new Error('Icon name is required.');
    if (!definition.viewBox || !definition.paths?.length) throw new Error('Icon definition requires viewBox and paths.');
    this.icons.set(name, {
      viewBox: definition.viewBox,
      paths: [...definition.paths]
    });
  }

  setPoiIcon(poiType: string, iconName: string): void {
    if (!this.icons.has(iconName)) throw new Error(`Unknown icon "${iconName}".`);
    this.typeToIcon.set(poiType, iconName);
  }

  getIcon(name: string): WayfinderIconDefinition | undefined {
    return this.icons.get(name);
  }

  resolveForType(poiType: string): WayfinderIconDefinition {
    const iconName = this.typeToIcon.get(poiType) ?? this.typeToIcon.get(poiType.replace(/^accessible-/, '')) ?? 'information';
    return this.icons.get(iconName) ?? BUILTIN_ICONS.information;
  }

  resolveIconNameForType(poiType: string): string {
    return this.typeToIcon.get(poiType) ?? 'information';
  }

  clearCustom(): void {
    // keep builtins; drop custom names not in BUILTIN
    for (const key of [...this.icons.keys()]) {
      if (!(key in BUILTIN_ICONS)) this.icons.delete(key);
    }
  }
}
