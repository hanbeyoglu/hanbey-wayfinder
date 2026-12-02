import { describe, expect, it } from 'vitest';
import {
  collectOverviewFloorRoles,
  formatOverviewBadgeContent,
  resolveLocationFloorId,
  resolveOverviewFloorRole
} from '../src/floor-location';

describe('resolveLocationFloorId', () => {
  it('never falls back to activeFloorId', () => {
    expect(
      resolveLocationFloorId({
        currentLocationFloorId: null,
        journeyOriginFloorId: null,
        activeKioskFloorId: null
      })
    ).toBeNull();
  });

  it('prefers explicit current location over kiosk', () => {
    expect(
      resolveLocationFloorId({
        currentLocationFloorId: 'gallery-l0',
        activeKioskFloorId: 'gallery-l1'
      })
    ).toBe('gallery-l0');
  });

  it('uses kiosk when no current location', () => {
    expect(
      resolveLocationFloorId({
        currentLocationFloorId: null,
        activeKioskFloorId: 'gallery-l0'
      })
    ).toBe('gallery-l0');
  });

  it('followJourneyLocation uses journey current floor', () => {
    expect(
      resolveLocationFloorId({
        currentLocationFloorId: 'gallery-l0',
        followJourneyLocation: true,
        journeyCurrentFloorId: 'gallery-l2'
      })
    ).toBe('gallery-l2');
  });
});

describe('overview roles and badges', () => {
  it('prioritizes location; active floor has no visual role', () => {
    expect(
      resolveOverviewFloorRole('gallery-l0', {
        locationFloorId: 'gallery-l0',
        activeFloorId: 'gallery-l1',
        hoveredFloorId: null,
        selectedFloorId: null,
        destinationFloorId: 'gallery-l2'
      })
    ).toBe('location');
    expect(
      resolveOverviewFloorRole('gallery-l1', {
        locationFloorId: 'gallery-l0',
        activeFloorId: 'gallery-l1',
        hoveredFloorId: null,
        selectedFloorId: null,
        destinationFloorId: 'gallery-l2'
      })
    ).toBe('normal');
  });

  it('combines location and destination on same floor', () => {
    const roles = collectOverviewFloorRoles('gallery-l0', {
      locationFloorId: 'gallery-l0',
      activeFloorId: 'gallery-l0',
      hoveredFloorId: null,
      selectedFloorId: null,
      destinationFloorId: 'gallery-l0'
    });
    expect(roles).toEqual(['location', 'destination']);
    const badge = formatOverviewBadgeContent('Zemin Kat', roles);
    expect(badge.text).toContain('BURADASINIZ');
    expect(badge.text).toContain('HEDEF');
    expect(badge.text).not.toMatch(/görüntülenen/i);
    expect(badge.ariaLabel).toContain('buradasınız');
  });

  it('does not open with automatic selected floor from active', () => {
    expect(
      resolveOverviewFloorRole('gallery-l1', {
        locationFloorId: 'gallery-l0',
        activeFloorId: 'gallery-l1',
        hoveredFloorId: null,
        selectedFloorId: null,
        destinationFloorId: null
      })
    ).toBe('normal');
  });
});
