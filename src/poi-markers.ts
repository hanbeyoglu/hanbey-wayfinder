import {
  defaultPoiCaption,
  defaultPoiColor,
  type MapPoi
} from './poi-types';
import { createIconSvgElement, type IconRegistry } from './icons';
import {
  createPointerGesture,
  shouldActivateDomPointerGesture,
  updatePointerGestureMove,
  type PointerGestureState
} from './pointer-gesture';

export interface PoiMarkerDom {
  root: HTMLButtonElement;
  caption: HTMLSpanElement;
  badge: HTMLSpanElement;
  stack: HTMLSpanElement;
}

export interface PoiMarkerSelectHandlers {
  onSelect: (poiId: string) => void;
  /** OrbitControls drag başladıysa true — seçimi iptal. */
  isControlsDragging?: () => boolean;
}

export function createPoiMarkerDom(
  poi: MapPoi,
  icons: IconRegistry,
  onSelectOrHandlers: ((poiId: string) => void) | PoiMarkerSelectHandlers
): PoiMarkerDom {
  const handlers: PoiMarkerSelectHandlers =
    typeof onSelectOrHandlers === 'function'
      ? { onSelect: onSelectOrHandlers }
      : onSelectOrHandlers;

  const captionText = defaultPoiCaption(poi.type, poi.label);
  const root = document.createElement('button');
  root.type = 'button';
  root.className = 'wayfinder-poi';
  root.dataset.poiId = poi.id;
  root.dataset.poiType = poi.type;
  root.setAttribute('aria-label', captionText);
  root.title = captionText;
  root.style.setProperty('--poi-color', defaultPoiColor(poi.type));

  const hit = document.createElement('span');
  hit.className = 'wayfinder-poi__hit';

  const badge = document.createElement('span');
  badge.className = 'wayfinder-poi__badge';
  badge.append(createIconSvgElement(icons.resolveForType(poi.type)));

  const stack = document.createElement('span');
  stack.className = 'wayfinder-poi__stack';
  stack.hidden = true;

  const caption = document.createElement('span');
  caption.className = 'wayfinder-poi__caption';
  caption.textContent = captionText;
  caption.hidden = true;

  hit.append(badge, stack);
  root.append(hit, caption);

  let gesture: PointerGestureState | null = null;

  root.addEventListener('pointerdown', (event) => {
    if (event.button !== 0) return;
    gesture = createPointerGesture(event, { kind: 'poi', id: poi.id }, poi.id);
  });
  root.addEventListener('pointermove', (event) => {
    if (!gesture || gesture.pointerId !== event.pointerId) return;
    updatePointerGestureMove(gesture, event);
    if (handlers.isControlsDragging?.()) gesture.controlsMoved = true;
  });
  root.addEventListener('pointerup', (event) => {
    const g = gesture;
    gesture = null;
    if (!shouldActivateDomPointerGesture(g, event)) return;
    if (handlers.isControlsDragging?.()) return;
    event.preventDefault();
    event.stopPropagation();
    handlers.onSelect(poi.id);
  });
  root.addEventListener('pointercancel', () => {
    if (gesture) gesture.cancelled = true;
    gesture = null;
  });
  // Synthetic click (drag sonrası) — pointerup zaten seçtiyse veya drag ise yok say
  root.addEventListener('click', (event) => {
    event.preventDefault();
    event.stopPropagation();
  });
  root.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      event.stopPropagation();
      handlers.onSelect(poi.id);
    }
  });

  return { root, caption, badge, stack };
}

export function refreshPoiMarkerIcon(dom: PoiMarkerDom, poi: MapPoi, icons: IconRegistry): void {
  dom.badge.replaceChildren(createIconSvgElement(icons.resolveForType(poi.type)));
}
