import type {RegistrationRecord, RosterPerson, SportSummaryItem} from '../types/sports';

export interface SportLineupConfig {
  mainOrder: string[];
  missions: Record<string, string>;
}

export type SportLineupsMap = Record<string, SportLineupConfig>;

export const SACK_RELAY_DEFAULT_MISSIONS = [
  'ตักปิงปอง',
  'กล้วย',
  'jigsaw',
  'คีบถั่ว',
  'เหยียบลูกโป่ง',
] as const;

export function getMissionSuggestionsForSport(sportName: string): string[] {
  if (sportName.includes('กระสอบ')) {
    return [...SACK_RELAY_DEFAULT_MISSIONS];
  }
  if (sportName.includes('แชร์บอล')) {
    return ['ผู้ถือตะกร้า', 'ผู้ป้องกันตะกร้า', 'ผู้เล่นในสนาม'];
  }
  if (sportName.includes('วอลเลย์บอล')) {
    return ['ลงสนาม', 'ตัวเซต', 'ตัวตบ', 'ตัวรับ'];
  }
  if (sportName.includes('ชักเย่อ')) {
    return ['หัวเชือก', 'กลางเชือก', 'ท้ายเชือก'];
  }
  return [];
}

export function getSportLineupId(sportName: string): string {
  if (sportName.includes('กระสอบ')) return 'sack_relay';
  if (sportName.includes('แชร์บอล')) return 'chairball';
  if (sportName.includes('วอลเลย์บอล')) return 'volleyball';
  if (sportName.includes('ชักเย่อ')) return 'tug_of_war';
  const ascii = sportName
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  if (ascii.length > 0 && ascii.length <= 64) {
    return `sport_${ascii}`;
  }
  // Stable ASCII hex key for custom non-ASCII sport names
  let hex = '';
  for (let i = 0; i < sportName.length && hex.length < 96; i++) {
    hex += sportName.charCodeAt(i).toString(16);
  }
  return `sport_${hex || 'custom'}`;
}

export interface OrderedLineupEntry {
  order: number;
  name: string;
  gender: string;
  weight: number | null;
  mission: string;
}

export interface OrderedSportLineup {
  orderedMain: OrderedLineupEntry[];
  orderedSub: OrderedLineupEntry[];
}

export function buildOrderedSportLineup(
  sport: SportSummaryItem,
  registrations: RegistrationRecord[],
  roster: RosterPerson[],
  savedLineup?: SportLineupConfig,
): OrderedSportLineup {
  const regMap = new Map<string, RegistrationRecord>();
  for (const r of registrations) {
    regMap.set(r.name.trim().toLowerCase(), r);
  }
  const rosterMap = new Map<string, RosterPerson>();
  for (const p of roster) {
    rosterMap.set(p.name.trim().toLowerCase(), p);
  }

  const savedOrder = Array.isArray(savedLineup?.mainOrder) ? savedLineup.mainOrder : [];
  const orderIndex = new Map<string, number>();
  savedOrder.forEach((n, idx) => {
    const key = n.trim().toLowerCase();
    if (!orderIndex.has(key)) {
      orderIndex.set(key, idx);
    }
  });

  const sortedMainNames = [...sport.mainNames].sort((a, b) => {
    const idxA = orderIndex.get(a.trim().toLowerCase());
    const idxB = orderIndex.get(b.trim().toLowerCase());
    if (idxA !== undefined && idxB !== undefined) return idxA - idxB;
    if (idxA !== undefined) return -1;
    if (idxB !== undefined) return 1;
    return 0;
  });

  const savedMissions = savedLineup?.missions || {};
  const isSackRelay = sport.name.includes('กระสอบ');
  const isTugOfWar = sport.name.includes('ชักเย่อ');

  const orderedMain: OrderedLineupEntry[] = sortedMainNames.map((name, idx) => {
    const key = name.trim().toLowerCase();
    const reg = regMap.get(key);
    const ros = rosterMap.get(key);
    const gender = reg?.gender || ros?.gender || '';
    const weight = reg?.weight ?? null;

    let mission = '';
    if (Object.prototype.hasOwnProperty.call(savedMissions, name)) {
      mission = savedMissions[name] ?? '';
    } else if (isSackRelay) {
      mission = SACK_RELAY_DEFAULT_MISSIONS[idx] ?? '';
    } else if (isTugOfWar) {
      const baseWeight = weight ? `${weight} กก.` : '';
      mission = reg?.position ? (baseWeight ? `${baseWeight} (${reg.position})` : reg.position) : baseWeight;
    } else {
      mission = reg?.position || '';
    }

    return {
      order: idx + 1,
      name,
      gender,
      weight,
      mission,
    };
  });

  const orderedSub: OrderedLineupEntry[] = sport.subNames.map((name, idx) => {
    const key = name.trim().toLowerCase();
    const reg = regMap.get(key);
    const ros = rosterMap.get(key);
    const gender = reg?.gender || ros?.gender || '';
    const weight = reg?.weight ?? null;

    let mission = '';
    if (Object.prototype.hasOwnProperty.call(savedMissions, name)) {
      mission = savedMissions[name] ?? '';
    } else if (isTugOfWar) {
      mission = weight ? `${weight} กก.` : '';
    } else {
      mission = reg?.position || '';
    }

    return {
      order: idx + 1,
      name,
      gender,
      weight,
      mission,
    };
  });

  return {orderedMain, orderedSub};
}
