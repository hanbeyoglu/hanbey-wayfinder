import type { RouteInstruction } from './routing-types';
import type {
  FloorWalkingLeg,
  RouteJourney,
  RouteJourneyLeg,
  VerticalTransferLeg
} from './route-journey-types';

/**
 * Journey semantik talimatları — `label` payload’ı localization adapter’a bırakılır.
 * SDK çekirdeğine sabit dil metni yazılmaz.
 */
export function buildJourneySemanticInstructions(journey: RouteJourney): RouteInstruction[] {
  const out: RouteInstruction[] = [];
  for (const leg of journey.legs) {
    out.push(...instructionsForLeg(leg, journey));
  }
  return out;
}

function instructionsForLeg(leg: RouteJourneyLeg, journey: RouteJourney): RouteInstruction[] {
  if (leg.kind === 'walk') return enrichWalkInstructions(leg, journey);
  if (leg.kind === 'vertical-transfer') return verticalInstructions(leg);
  return [
    {
      type: 'arrive',
      distance: 0,
      label: journey.destination.label ?? leg.destinationId
    }
  ];
}

function enrichWalkInstructions(leg: FloorWalkingLeg, journey: RouteJourney): RouteInstruction[] {
  const base = [...leg.instructions];
  const next = nextNonWalk(journey, leg.id);
  if (next?.kind === 'vertical-transfer') {
    return [
      {
        type: 'connector-approach',
        distance: 0,
        atNodeId: leg.toNodeId,
        label: next.connectorType
      },
      ...base.filter((item) => item.type !== 'arrive')
    ];
  }
  return base;
}

function verticalInstructions(leg: VerticalTransferLeg): RouteInstruction[] {
  const goType = leg.direction === 'up' ? 'go-up' : 'go-down';
  const items: RouteInstruction[] = [
    {
      type: goType,
      distance: 0,
      label: `${leg.connectorType}|${leg.toFloorId}`
    }
  ];
  for (const floorId of leg.traversedFloorIds) {
    items.push({ type: 'pass-floor', distance: 0, label: floorId });
  }
  items.push({
    type: 'exit-connector',
    distance: 0,
    label: `${leg.connectorType}|${leg.toFloorId}`
  });
  return items;
}

function nextNonWalk(journey: RouteJourney, walkLegId: string): RouteJourneyLeg | null {
  const idx = journey.legs.findIndex((leg) => leg.id === walkLegId);
  if (idx < 0) return null;
  for (let i = idx + 1; i < journey.legs.length; i += 1) {
    const leg = journey.legs[i]!;
    if (leg.kind !== 'walk') return leg;
  }
  return null;
}

export function journeyHasMultipleFloors(journey: RouteJourney): boolean {
  const floors = new Set<string>();
  for (const leg of journey.legs) {
    if (leg.kind === 'walk') floors.add(leg.floorId);
    if (leg.kind === 'vertical-transfer') {
      floors.add(leg.fromFloorId);
      floors.add(leg.toFloorId);
    }
    if (leg.kind === 'arrival') floors.add(leg.floorId);
  }
  return floors.size > 1;
}
