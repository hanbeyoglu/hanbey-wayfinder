import { describe, expect, it } from 'vitest';
import {
  cameraPoseDeltaExceedsDrag,
  createPointerGesture,
  dragThresholdForPointerType,
  samePointerHit,
  shouldActivateDomPointerGesture,
  shouldActivatePointerGesture,
  updatePointerGestureMove
} from '../src/pointer-gesture';

describe('pointer gesture classification', () => {
  it('selects on short mouse click with same target', () => {
    const down = createPointerGesture(
      { pointerId: 1, pointerType: 'mouse', clientX: 100, clientY: 100 },
      { kind: 'space', id: 'store-a' }
    );
    updatePointerGestureMove(down, { clientX: 103, clientY: 101 });
    expect(
      shouldActivatePointerGesture(
        down,
        { pointerId: 1, button: 0, pointerType: 'mouse' },
        { kind: 'space', id: 'store-a' }
      )
    ).toBe(true);
  });

  it('selects with 0 px movement', () => {
    const down = createPointerGesture(
      { pointerId: 1, pointerType: 'mouse', clientX: 50, clientY: 50 },
      { kind: 'space', id: 'store-a' }
    );
    expect(
      shouldActivatePointerGesture(
        down,
        { pointerId: 1, button: 0, pointerType: 'mouse' },
        { kind: 'space', id: 'store-a' }
      )
    ).toBe(true);
  });

  it('selects with 3 px jitter under threshold', () => {
    const down = createPointerGesture(
      { pointerId: 1, pointerType: 'mouse', clientX: 100, clientY: 100 },
      { kind: 'space', id: 'store-a' },
      null,
      null,
      6
    );
    updatePointerGestureMove(down, { clientX: 103, clientY: 100 });
    expect(
      shouldActivatePointerGesture(
        down,
        { pointerId: 1, button: 0, pointerType: 'mouse' },
        { kind: 'space', id: 'store-a' },
        { movementThresholdPx: 6 }
      )
    ).toBe(true);
  });

  it('rejects mouse drag beyond threshold', () => {
    const down = createPointerGesture(
      { pointerId: 1, pointerType: 'mouse', clientX: 100, clientY: 100 },
      { kind: 'space', id: 'store-a' }
    );
    updatePointerGestureMove(down, { clientX: 120, clientY: 100 });
    expect(
      shouldActivatePointerGesture(
        down,
        { pointerId: 1, button: 0, pointerType: 'mouse' },
        { kind: 'space', id: 'store-a' }
      )
    ).toBe(false);
  });

  it('rejects background-to-store drag release', () => {
    const down = createPointerGesture(
      { pointerId: 1, pointerType: 'mouse', clientX: 10, clientY: 10 },
      { kind: 'background', id: null }
    );
    updatePointerGestureMove(down, { clientX: 12, clientY: 11 });
    expect(
      shouldActivatePointerGesture(
        down,
        { pointerId: 1, button: 0, pointerType: 'mouse' },
        { kind: 'space', id: 'store-a' }
      )
    ).toBe(false);
  });

  it('rejects store-to-other-store gesture', () => {
    const down = createPointerGesture(
      { pointerId: 1, pointerType: 'mouse', clientX: 10, clientY: 10 },
      { kind: 'space', id: 'store-a' }
    );
    expect(
      shouldActivatePointerGesture(
        down,
        { pointerId: 1, button: 0, pointerType: 'mouse' },
        { kind: 'space', id: 'store-b' }
      )
    ).toBe(false);
  });

  it('treats floor down / wall up as same semantic space', () => {
    const down = createPointerGesture(
      { pointerId: 1, pointerType: 'mouse', clientX: 10, clientY: 10 },
      { kind: 'space', id: 'store-a' }
    );
    expect(
      shouldActivatePointerGesture(
        down,
        { pointerId: 1, button: 0, pointerType: 'mouse' },
        { kind: 'space', id: 'store-a' }
      )
    ).toBe(true);
  });

  it('cancels only when controlsMoved is set from real drag', () => {
    const down = createPointerGesture(
      { pointerId: 1, pointerType: 'mouse', clientX: 10, clientY: 10 },
      { kind: 'space', id: 'store-a' }
    );
    expect(
      shouldActivatePointerGesture(
        down,
        { pointerId: 1, button: 0, pointerType: 'mouse' },
        { kind: 'space', id: 'store-a' }
      )
    ).toBe(true);
    down.controlsMoved = true;
    expect(
      shouldActivatePointerGesture(
        down,
        { pointerId: 1, button: 0, pointerType: 'mouse' },
        { kind: 'space', id: 'store-a' }
      )
    ).toBe(false);
  });

  it('detects meaningful camera pose drag', () => {
    const start = {
      azimuth: 0,
      elevation: 1,
      distance: 20,
      targetX: 0,
      targetY: 0,
      targetZ: 0
    };
    expect(cameraPoseDeltaExceedsDrag(start, { ...start, azimuth: 0.02 })).toBe(true);
    expect(cameraPoseDeltaExceedsDrag(start, { ...start, azimuth: 0.001, distance: 20.02 })).toBe(false);
  });

  it('uses higher touch threshold', () => {
    expect(dragThresholdForPointerType('touch')).toBeGreaterThan(dragThresholdForPointerType('mouse'));
    const down = createPointerGesture(
      { pointerId: 2, pointerType: 'touch', clientX: 0, clientY: 0 },
      { kind: 'space', id: 's' }
    );
    updatePointerGestureMove(down, { clientX: 8, clientY: 0 });
    expect(
      shouldActivatePointerGesture(
        down,
        { pointerId: 2, button: 0, pointerType: 'touch' },
        { kind: 'space', id: 's' }
      )
    ).toBe(true);
  });

  it('rejects multi-touch / pinch', () => {
    const down = createPointerGesture(
      { pointerId: 1, pointerType: 'touch', clientX: 0, clientY: 0 },
      { kind: 'space', id: 's' }
    );
    expect(
      shouldActivatePointerGesture(
        down,
        { pointerId: 1, button: 0, pointerType: 'touch' },
        { kind: 'space', id: 's' },
        { multiTouch: true }
      )
    ).toBe(false);
  });

  it('rejects cancelled and mismatched pointer ids', () => {
    const down = createPointerGesture(
      { pointerId: 1, pointerType: 'mouse', clientX: 0, clientY: 0 },
      { kind: 'space', id: 's' }
    );
    down.cancelled = true;
    expect(
      shouldActivatePointerGesture(
        down,
        { pointerId: 1, button: 0, pointerType: 'mouse' },
        { kind: 'space', id: 's' }
      )
    ).toBe(false);
    down.cancelled = false;
    expect(
      shouldActivatePointerGesture(
        down,
        { pointerId: 9, button: 0, pointerType: 'mouse' },
        { kind: 'space', id: 's' }
      )
    ).toBe(false);
  });

  it('DOM tap gate ignores target mismatch (POI child normalize)', () => {
    const down = createPointerGesture(
      { pointerId: 1, pointerType: 'mouse', clientX: 0, clientY: 0 },
      { kind: 'poi', id: 'poi-1' },
      'poi-1'
    );
    expect(shouldActivateDomPointerGesture(down, { pointerId: 1, button: 0 })).toBe(true);
    down.maxDistance = 40;
    expect(shouldActivateDomPointerGesture(down, { pointerId: 1, button: 0 })).toBe(false);
  });

  it('samePointerHit requires matching kind+id', () => {
    expect(samePointerHit({ kind: 'space', id: 'a' }, { kind: 'space', id: 'a' })).toBe(true);
    expect(samePointerHit({ kind: 'background', id: null }, { kind: 'background', id: null })).toBe(true);
    expect(samePointerHit({ kind: 'space', id: 'a' }, { kind: 'kiosk', id: 'a' })).toBe(false);
  });
});
