import type { RouteInstruction } from '../src/routing-types';
import type { RouteJourney, RouteJourneyLeg, VerticalTransferLeg } from '../src/route-journey-types';

const FLOOR_LABELS: Record<string, string> = {
  'gallery-b1': 'B1',
  'gallery-l0': 'Zemin Kat',
  'gallery-l1': '1. Kat',
  'gallery-l2': '2. Kat'
};

const CONNECTOR_LABELS: Record<string, string> = {
  elevator: 'Asansör',
  'accessible-elevator': 'Erişilebilir asansör',
  escalator: 'Yürüyen merdiven',
  stairs: 'Merdiven'
};

export function floorLabelTr(floorId: string): string {
  return FLOOR_LABELS[floorId] ?? floorId;
}

export function localizeJourneyInstruction(instruction: RouteInstruction): string {
  const payload = instruction.label ?? '';
  switch (instruction.type) {
    case 'connector-approach': {
      const kind = CONNECTOR_LABELS[payload] ?? 'Bağlantı';
      return `${kind}lere doğru ilerleyin.`;
    }
    case 'go-up':
    case 'go-down': {
      const [kind, floorId] = payload.split('|');
      const connector = CONNECTOR_LABELS[kind ?? ''] ?? 'Bağlantı';
      const floor = floorLabelTr(floorId ?? '');
      return instruction.type === 'go-up'
        ? `${connector}le ${floor} çıkın.`
        : `${connector}le ${floor} inin.`;
    }
    case 'pass-floor':
      return `${floorLabelTr(payload)} geçiliyor.`;
    case 'exit-connector': {
      const [kind] = payload.split('|');
      const connector = CONNECTOR_LABELS[kind ?? ''] ?? 'Bağlantı';
      return `${connector}den çıkın.`;
    }
    case 'arrive':
      return payload ? `${payload} girişine ulaştınız` : 'Hedefe ulaştınız.';
    case 'start':
      return 'Başlangıç noktasından ilerleyin.';
    case 'turn-left':
      return 'Sola dönün.';
    case 'turn-right':
      return 'Sağa dönün.';
    case 'continue':
      return 'Düz devam edin.';
    default:
      return payload || instruction.type;
  }
}

export type JourneyStepCard = {
  id: string;
  state: 'passed' | 'current' | 'upcoming';
  title: string;
  detail: string;
  kind: RouteJourneyLeg['kind'];
};

export function buildJourneyStepCards(journey: RouteJourney, activeLegIndex: number): JourneyStepCard[] {
  return journey.legs.map((leg, index) => {
    const state: JourneyStepCard['state'] =
      index < activeLegIndex ? 'passed' : index === activeLegIndex ? 'current' : 'upcoming';
    if (leg.kind === 'walk') {
      const next = journey.legs[index + 1];
      let detail = 'Koridorda ilerleyin';
      if (next?.kind === 'vertical-transfer') {
        const c = CONNECTOR_LABELS[next.connectorType] ?? 'Bağlantı';
        detail = `${c}lere ilerleyin`;
      } else if (next?.kind === 'arrival') {
        detail = 'Hedefe ilerleyin';
      }
      return { id: leg.id, state, title: floorLabelTr(leg.floorId), detail, kind: 'walk' as const };
    }
    if (leg.kind === 'vertical-transfer') {
      return {
        id: leg.id,
        state,
        title: 'Kat değiştir',
        detail: verticalDetail(leg),
        kind: 'vertical-transfer' as const
      };
    }
    return {
      id: leg.id,
      state,
      title: 'Varış',
      detail: journey.destination.label
        ? `${journey.destination.label} girişine ulaştınız`
        : leg.destinationId,
      kind: 'arrival' as const
    };
  });
}

function verticalDetail(leg: VerticalTransferLeg): string {
  const c = CONNECTOR_LABELS[leg.connectorType] ?? 'Bağlantı';
  return leg.direction === 'up'
    ? `${c}le ${floorLabelTr(leg.toFloorId)} çıkın`
    : `${c}le ${floorLabelTr(leg.toFloorId)} inin`;
}

/** Semantic vertical-transfer event → Türkçe cue (SDK çekirdeğinde metin yok). */
export function localizeVerticalTransferCue(input: {
  kind: 'direction' | 'arrived' | 'passed-floor' | 'boarding' | 'approach';
  direction?: 'up' | 'down';
  connectorType?: string;
  targetFloorId?: string;
  targetFloorLabel?: string;
  passedFloorId?: string;
}): { title: string; detail: string } {
  const floor =
    input.targetFloorLabel ??
    (input.targetFloorId ? floorLabelTr(input.targetFloorId) : '');
  if (input.kind === 'direction') {
    const arrow = input.direction === 'down' ? '↓' : '↑';
    const verb = input.direction === 'down' ? 'İNİLİYOR' : 'ÇIKILIYOR';
    const connector =
      input.connectorType === 'elevator' || input.connectorType === 'accessible-elevator'
        ? 'Asansörü kullanın'
        : 'Yürüyen merdiveni kullanın';
    return {
      title: `${arrow} ${floor.toUpperCase()} ${verb}`,
      detail: connector
    };
  }
  if (input.kind === 'arrived') {
    return {
      title: `${floor.toUpperCase()} ULAŞTINIZ`,
      detail: ''
    };
  }
  if (input.kind === 'passed-floor') {
    const passed = input.passedFloorId ? floorLabelTr(input.passedFloorId) : floor;
    return {
      title: `${passed.toUpperCase()} · GEÇİLİYOR`,
      detail: ''
    };
  }
  if (input.kind === 'boarding') {
    return { title: 'Biniş hazır', detail: 'Yürüyen merdivene binin' };
  }
  return { title: 'Bağlantıya ulaşıldı', detail: '' };
}
