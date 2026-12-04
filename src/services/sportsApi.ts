import {OFFICIAL_SPORTS} from '../constants/sportsCatalog';
import {auth} from '../firebase';
import type {
  ActiveRole,
  AddNamePayload,
  PersonSummaryItem,
  RegisterPayload,
  RegistrationRecord,
  RosterPerson,
  SportConfig,
  SportSummaryItem,
  SportsApiResponse,
} from '../types/sports';

export const SHEET_API_URL =
  'https://script.google.com/macros/s/AKfycbwGN9rgHWea4vrFjFJWr5CTdcDYz00z44_S4x92sEs0QtBo4h9nqEY4Nx7KQOl2-Hqt9w/exec';
const GAS_STORAGE_KEY = 'sports_gas_endpoint_url';

export function getActiveEndpointUrl(): string {
  const stored = typeof window !== 'undefined' ? window.localStorage.getItem(GAS_STORAGE_KEY) : null;
  if (stored && stored.trim()) {
    const trimmed = stored.trim();
    if (
      /^https?:\/\//i.test(trimmed) &&
      !trimmed.includes('docs.google.com/spreadsheets') &&
      !(trimmed.includes('script.google.com') && trimmed.includes('/projects/'))
    ) {
      return trimmed;
    }
  }
  const envUrl = import.meta.env.VITE_GAS_URL;
  if (typeof envUrl === 'string' && envUrl.trim()) {
    return envUrl.trim();
  }
  if (SHEET_API_URL.trim()) {
    return SHEET_API_URL.trim();
  }
  return '/api/sports';
}

export function setCustomGasUrl(url: string): void {
  if (typeof window === 'undefined') return;
  const trimmed = url.trim();
  if (!trimmed) {
    window.localStorage.removeItem(GAS_STORAGE_KEY);
  } else {
    window.localStorage.setItem(GAS_STORAGE_KEY, trimmed);
  }
}

export function isUsingCustomGasUrl(): boolean {
  return getActiveEndpointUrl() !== '/api/sports';
}

function toStringArray(value: unknown): string[] {
  const isRealName = (s: string) => s.length > 0 && s !== '-' && s !== '—' && s !== 'ไม่มี';
  if (Array.isArray(value)) {
    return value.map((item) => String(item).trim()).filter(isRealName);
  }
  if (typeof value === 'string') {
    return value
      .split(/[,、\n]+/)
      .map((s) => s.trim())
      .filter(isRealName);
  }
  return [];
}

function toNumber(value: unknown, fallback = 0): number {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  const num = Number(value);
  return Number.isFinite(num) ? num : fallback;
}

function parseRoleValue(value: unknown): ActiveRole | null {
  if (value === true) return 'ตัวจริง';
  if (typeof value !== 'string') return null;
  const s = value.trim();
  if (!s || s === '-' || s === 'ไม่ลง') return null;
  if (s === 'สำรอง' || s.includes('สำรอง')) return 'สำรอง';
  if (
    s === 'ตัวจริง' ||
    s.includes('ตัวจริง') ||
    s === '✓' ||
    s === 'ลง' ||
    s === 'ลงแข่ง' ||
    s === '1' ||
    s.toLowerCase() === 'true'
  ) {
    return 'ตัวจริง';
  }
  return null;
}

export function extractRolesFromRegistration(
  reg: Partial<RegistrationRecord> & Record<string, unknown>,
  sports: SportConfig[],
): Record<string, ActiveRole> {
  const result: Record<string, ActiveRole> = {};

  if (reg.roles && typeof reg.roles === 'object' && !Array.isArray(reg.roles)) {
    for (const [k, v] of Object.entries(reg.roles as Record<string, unknown>)) {
      const parsed = parseRoleValue(v);
      if (parsed) {
        result[k] = parsed;
      }
    }
  }

  if (Object.keys(result).length === 0 && Array.isArray(reg.sports)) {
    for (const s of reg.sports) {
      const name = String(s).trim();
      if (name) result[name] = 'ตัวจริง';
    }
  }

  if (Object.keys(result).length === 0) {
    const rawSportsStr = reg['กีฬา'] ?? reg['sports'];
    for (const s of toStringArray(rawSportsStr)) {
      result[s] = 'ตัวจริง';
    }
  }

  for (const sport of sports) {
    const parsed = parseRoleValue(reg[sport.name]);
    if (parsed) {
      result[sport.name] = parsed;
    }
  }

  return result;
}

function computeStatusForSport(
  sport: SportConfig,
  mainCount: number,
  mainMale: number,
  mainFemale: number,
  mainTotalWeight: number,
  missingWeight: boolean,
): string {
  if (sport.name.includes('กระสอบ')) {
    if (mainCount > sport.main) return `เกิน (เกิน ${sport.main} คน)`;
    if (mainCount === sport.main && (mainMale === 0 || mainFemale === 0)) {
      return 'ผิดเงื่อนไข (ต้องมีทั้งชายและหญิง)';
    }
    if (mainCount === sport.main) return 'ครบ';
    return 'ขาด';
  }
  if (sport.name.includes('แชร์บอล')) {
    if (mainCount >= sport.main && mainFemale < 4) return 'ผิดเงื่อนไข (ต้องมีหญิงอย่างน้อย 4 คน)';
    if (mainCount >= sport.main && mainFemale >= 4) return 'ครบ';
    return 'ขาด';
  }
  if (sport.name.includes('วอลเลย์บอล')) {
    if (mainCount > sport.main) return `เกิน (เกิน ${sport.main} คน)`;
    if (mainCount === sport.main && (mainMale < 3 || mainFemale < 3)) {
      return 'ผิดเงื่อนไข (ต้องชาย ≥ 3 หญิง ≥ 3)';
    }
    if (mainCount === sport.main) return 'ครบ';
    return 'ขาด';
  }
  if (sport.name.includes('ชักเย่อ')) {
    if (mainCount > sport.main) return `เกิน (เกิน ${sport.main} คน)`;
    if (mainTotalWeight > 550) return 'ผิดเงื่อนไข (น้ำหนักเกิน 550 กก.)';
    if (missingWeight) return 'ผิดเงื่อนไข (ขาดน้ำหนัก)';
    if (mainCount === sport.main) return 'ครบ';
    return 'ขาด';
  }
  if (mainCount > sport.main) return 'เกิน';
  if (mainCount === sport.main) return 'ครบ';
  return 'ขาด';
}

export function normalizeApiResponse(raw: unknown): SportsApiResponse {
  const obj = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;

  const rawSports = Array.isArray(obj.sports) && obj.sports.length > 0 ? obj.sports : OFFICIAL_SPORTS;
  const sports: SportConfig[] = rawSports
    .map((item) => {
      const s = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
      const name = String(s.name ?? s['กีฬา'] ?? '').trim();
      const catalogMatch = OFFICIAL_SPORTS.find((c) => c.name === name);
      return {
        name,
        main: toNumber(s.main ?? s['ต้องการตัวจริง'], catalogMatch?.main ?? 0),
        sub: toNumber(s.sub ?? s['ต้องการสำรอง'], catalogMatch?.sub ?? 0),
        rule: String(s.rule ?? s['กติกา'] ?? catalogMatch?.rule ?? '').trim(),
        host: typeof s.host === 'string' ? s.host : catalogMatch?.host,
        details: Array.isArray(s.details)
          ? (s.details as string[])
          : catalogMatch?.details,
      };
    })
    .filter((s) => s.name.length > 0);

  const rawRoster = Array.isArray(obj.roster) ? obj.roster : [];
  const roster: RosterPerson[] = rawRoster
    .map((item) => {
      const p = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
      return {
        name: String(p.name ?? p['ชื่อ-สกุล'] ?? p['ชื่อ'] ?? '').trim(),
        gender: String(p.gender ?? p['เพศ'] ?? '').trim(),
      };
    })
    .filter((p) => p.name.length > 0);

  const rawRegs = Array.isArray(obj.registrations) ? obj.registrations : [];
  const registrations: RegistrationRecord[] = rawRegs
    .map((item) => {
      const r = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
      const weightRaw = r.weight ?? r['น้ำหนัก (กก.)'] ?? r['น้ำหนัก'];
      const weightNum =
        weightRaw === '' || weightRaw === null || weightRaw === undefined ? null : Number(weightRaw);
      const roles = extractRolesFromRegistration(r, sports);
      return {
        name: String(r.name ?? r['ชื่อ-สกุล'] ?? r['ชื่อ'] ?? '').trim(),
        gender: String(r.gender ?? r['เพศ'] ?? '').trim(),
        weight: weightNum !== null && Number.isFinite(weightNum) && weightNum > 0 ? weightNum : null,
        roles,
        sports: Object.keys(roles),
        position: String(r.position ?? r['ตำแหน่งที่สนใจ'] ?? '').trim(),
        substitute: String(
          r.substitute ?? r['ยินดีเป็นตัวสำรองกีฬาอื่น'] ?? r['ยินดีเป็นตัวสำรอง'] ?? 'ไม่ใช่',
        ).trim(),
        note: String(r.note ?? r['หมายเหตุ'] ?? '').trim(),
        updatedAt: typeof r.updatedAt === 'string' ? r.updatedAt : undefined,
      };
    })
    .filter((r) => r.name.length > 0);

  // Build personSummary first so registrations & sportSummary stay 100% synced with Google Sheet
  const rawPersonSummary = Array.isArray(obj.personSummary) ? obj.personSummary : [];
  let personSummary: PersonSummaryItem[];

  if (rawPersonSummary.length > 0) {
    personSummary = rawPersonSummary
      .map((item) => {
        const p = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
        const sportValues: Record<string, string> = {};
        const rawSportValues =
          p.sportValues && typeof p.sportValues === 'object'
            ? (p.sportValues as Record<string, unknown>)
            : null;

        const rawMainList = p.mainSports ?? (typeof p['ตัวจริง (กีฬา)'] === 'string' || Array.isArray(p['ตัวจริง (กีฬา)']) ? p['ตัวจริง (กีฬา)'] : undefined);
        const rawSubList = p.subSports ?? (typeof p['สำรอง (กีฬา)'] === 'string' || Array.isArray(p['สำรอง (กีฬา)']) ? p['สำรอง (กีฬา)'] : undefined);
        const mainSports = toStringArray(rawMainList);
        const subSports = toStringArray(rawSubList);

        for (const sport of sports) {
          const val = rawSportValues ? rawSportValues[sport.name] : p[sport.name];
          const parsedRole = parseRoleValue(val);
          if (parsedRole === 'ตัวจริง') {
            sportValues[sport.name] = '✓';
            if (!mainSports.includes(sport.name)) {
              mainSports.push(sport.name);
            }
          } else if (parsedRole === 'สำรอง') {
            sportValues[sport.name] = 'สำรอง';
            if (!subSports.includes(sport.name)) {
              subSports.push(sport.name);
            }
          } else if (mainSports.includes(sport.name)) {
            sportValues[sport.name] = '✓';
          } else if (subSports.includes(sport.name)) {
            sportValues[sport.name] = 'สำรอง';
          } else {
            sportValues[sport.name] = '';
          }
        }

        const weightRaw = p.weight ?? p['น้ำหนัก (กก.)'] ?? p['น้ำหนัก'];
        const weightNum =
          weightRaw === '' || weightRaw === null || weightRaw === undefined ? null : Number(weightRaw);
        const totalSports = toNumber(
          p.totalSports ?? p['จำนวนกีฬาที่ลง'],
          mainSports.length + subSports.length,
        );
        const statusStr = String(p.status ?? p['สถานะ'] ?? '').trim();
        const status: 'ลงทะเบียนแล้ว' | 'ยังไม่ลงทะเบียน' =
          statusStr === 'ลงทะเบียนแล้ว' || (statusStr !== 'ยังไม่ลงทะเบียน' && totalSports > 0)
            ? 'ลงทะเบียนแล้ว'
            : 'ยังไม่ลงทะเบียน';

        return {
          name: String(p.name ?? p['ชื่อ-สกุล'] ?? p['ชื่อ'] ?? '').trim(),
          gender: String(p.gender ?? p['เพศ'] ?? '').trim(),
          status,
          weight: weightNum !== null && Number.isFinite(weightNum) && weightNum > 0 ? weightNum : null,
          sportValues,
          totalSports,
          mainCount: toNumber(
            p.mainCount ??
              p['✓ ตัวจริง'] ??
              (typeof p['ตัวจริง (กีฬา)'] === 'number' ? p['ตัวจริง (กีฬา)'] : undefined),
            mainSports.length,
          ),
          subCount: toNumber(
            p.subCount ??
              p['สำรอง'] ??
              (typeof p['สำรอง (กีฬา)'] === 'number' ? p['สำรอง (กีฬา)'] : undefined),
            subSports.length,
          ),
          mainSports,
          subSports,
          position: String(p.position ?? p['ตำแหน่งที่สนใจ'] ?? '').trim(),
          substitute:
            String(
              p.substitute ?? p['ยินดีเป็นตัวสำรองกีฬาอื่น'] ?? p['ยินดีเป็นตัวสำรอง'] ?? '-',
            ).trim() || '-',
          note: String(p.note ?? p['หมายเหตุ'] ?? '').trim(),
        };
      })
      .filter((p) => p.name.length > 0);
  } else {
    const regMap = new Map<string, RegistrationRecord>();
    for (const r of registrations) {
      regMap.set(r.name.trim().toLowerCase(), r);
    }
    personSummary = roster.map((person) => {
      const reg = regMap.get(person.name.trim().toLowerCase());
      const sportValues: Record<string, string> = {};
      const mainSports: string[] = [];
      const subSports: string[] = [];
      for (const sport of sports) {
        const role = reg?.roles[sport.name];
        if (role === 'ตัวจริง') {
          sportValues[sport.name] = '✓';
          mainSports.push(sport.name);
        } else if (role === 'สำรอง') {
          sportValues[sport.name] = 'สำรอง';
          subSports.push(sport.name);
        } else {
          sportValues[sport.name] = '';
        }
      }
      const totalSports = mainSports.length + subSports.length;
      return {
        name: person.name,
        gender: reg?.gender || person.gender,
        status: reg && totalSports > 0 ? 'ลงทะเบียนแล้ว' : 'ยังไม่ลงทะเบียน',
        weight: reg?.weight ?? null,
        sportValues,
        totalSports,
        mainCount: mainSports.length,
        subCount: subSports.length,
        mainSports,
        subSports,
        position: reg?.position || '',
        substitute: reg?.substitute || '-',
        note: reg?.note || '',
      };
    });
  }

  // Ensure registrations & personSummary stay aligned (prefer explicit ตัวจริง/สำรอง from registrations)
  const regByName = new Map<string, RegistrationRecord>();
  for (const reg of registrations) {
    regByName.set(reg.name.trim().toLowerCase(), reg);
  }
  for (const person of personSummary) {
    const key = person.name.trim().toLowerCase();
    const existingReg = regByName.get(key);
    if (existingReg && Object.keys(existingReg.roles).length > 0) {
      const nextMain: string[] = [];
      const nextSub: string[] = [];
      const nextSportValues: Record<string, string> = {};
      for (const sport of sports) {
        const role = existingReg.roles[sport.name];
        if (role === 'สำรอง') {
          nextSportValues[sport.name] = 'สำรอง';
          nextSub.push(sport.name);
        } else if (role === 'ตัวจริง') {
          nextSportValues[sport.name] = '✓';
          nextMain.push(sport.name);
        } else {
          nextSportValues[sport.name] = '';
        }
      }
      person.sportValues = nextSportValues;
      person.mainSports = nextMain;
      person.subSports = nextSub;
      person.mainCount = nextMain.length;
      person.subCount = nextSub.length;
      person.totalSports = nextMain.length + nextSub.length;
      if (!person.position && existingReg.position) person.position = existingReg.position;
      if (!person.note && existingReg.note) person.note = existingReg.note;
      continue;
    }

    if (person.mainSports.length === 0 && person.subSports.length === 0) continue;
    const derivedRoles: Record<string, ActiveRole> = {};
    for (const s of person.mainSports) derivedRoles[s] = 'ตัวจริง';
    for (const s of person.subSports) derivedRoles[s] = 'สำรอง';
    if (!existingReg) {
      const synthesized: RegistrationRecord = {
        name: person.name,
        gender: person.gender,
        weight: person.weight,
        roles: derivedRoles,
        sports: Object.keys(derivedRoles),
        position: person.position,
        substitute: person.substitute,
        note: person.note,
      };
      registrations.push(synthesized);
      regByName.set(key, synthesized);
    } else {
      existingReg.roles = derivedRoles;
      existingReg.sports = Object.keys(derivedRoles);
    }
  }

  // Build sportSummary from response or compute dynamically from enriched registrations
  const rawSportSummary = obj.sportSummary;
  let sportSummaryList: Array<Record<string, unknown>> = [];
  if (Array.isArray(rawSportSummary)) {
    sportSummaryList = rawSportSummary as Array<Record<string, unknown>>;
  } else if (rawSportSummary && typeof rawSportSummary === 'object') {
    sportSummaryList = Object.entries(rawSportSummary as Record<string, unknown>).map(([k, v]) => ({
      name: k,
      ...((v && typeof v === 'object' ? v : {}) as Record<string, unknown>),
    }));
  }

  let sportSummary: SportSummaryItem[];
  if (sportSummaryList.length > 0) {
    sportSummary = sportSummaryList
      .map((s) => {
        const name = String(s.name ?? s['กีฬา'] ?? '').trim();
        const catalog = sports.find((sp) => sp.name === name);
        const mainRegs = registrations.filter((r) => r.roles[name] === 'ตัวจริง');
        const mainNames = toStringArray(s.mainNames ?? s.mainPlayers ?? s['รายชื่อตัวจริง']);
        const subNames = toStringArray(s.subNames ?? s.subPlayers ?? s['รายชื่อสำรอง']);
        const mainCount = toNumber(
          s.mainCount ?? s.mainCurrent ?? s['ตัวจริง (คน)'] ?? s['ตัวจริง'],
          mainNames.length,
        );
        const subCount = toNumber(
          s.subCount ?? s.subCurrent ?? s['สำรอง (คน)'] ?? s['สำรอง'],
          subNames.length,
        );
        const main = toNumber(s.main ?? s['ต้องการตัวจริง'], catalog?.main ?? 0);
        const sub = toNumber(s.sub ?? s['ต้องการสำรอง'], catalog?.sub ?? 0);
        const statusText = String(s['สถานะ'] ?? s.status ?? (mainCount >= main && main > 0 ? 'ครบ' : 'ขาด'));
        const computedMainMale = mainRegs.filter((r) => r.gender === 'ชาย').length;
        const computedMainFemale = mainRegs.filter((r) => r.gender === 'หญิง').length;
        const computedWeight =
          Math.round(mainRegs.reduce((sum, r) => sum + (r.weight ?? 0), 0) * 10) / 10;
        const rawWeight =
          s.mainTotalWeight ??
          s['น้ำหนักรวมตัวจริง (กก.)'] ??
          s['น้ำหนักรวมตัวจริง'] ??
          s['น้ำหนักรวม'];

        return {
          name,
          main,
          sub,
          rule:
            typeof s.rule === 'string'
              ? s.rule
              : typeof s['เกณฑ์'] === 'string'
                ? s['เกณฑ์']
                : catalog?.rule,
          host: typeof s.host === 'string' ? s.host : catalog?.host,
          mainCount,
          subCount,
          mainMale: toNumber(s.mainMale ?? s['ตัวจริง ชาย'] ?? s['ชาย'], computedMainMale),
          mainFemale: toNumber(s.mainFemale ?? s['ตัวจริง หญิง'] ?? s['หญิง'], computedMainFemale),
          totalMale: s.totalMale !== undefined ? toNumber(s.totalMale, 0) : undefined,
          totalFemale: s.totalFemale !== undefined ? toNumber(s.totalFemale, 0) : undefined,
          mainTotalWeight: toNumber(rawWeight, computedWeight),
          สถานะ: statusText,
          status: statusText,
          mainNames,
          subNames,
        };
      })
      .filter((s) => s.name.length > 0);
  } else {
    sportSummary = sports.map((sport) => {
      const mainRegs = registrations.filter((r) => r.roles[sport.name] === 'ตัวจริง');
      const subRegs = registrations.filter((r) => r.roles[sport.name] === 'สำรอง');
      const allRegs = [...mainRegs, ...subRegs];
      const mainMale = mainRegs.filter((r) => r.gender === 'ชาย').length;
      const mainFemale = mainRegs.filter((r) => r.gender === 'หญิง').length;
      const mainTotalWeight = mainRegs.reduce((sum, r) => sum + (r.weight ?? 0), 0);
      const missingWeight =
        sport.name.includes('ชักเย่อ') && mainRegs.some((r) => !(r.weight && r.weight > 0));
      const statusText = computeStatusForSport(
        sport,
        mainRegs.length,
        mainMale,
        mainFemale,
        mainTotalWeight,
        missingWeight,
      );
      return {
        name: sport.name,
        main: sport.main,
        sub: sport.sub,
        rule: sport.rule,
        host: sport.host,
        mainCount: mainRegs.length,
        subCount: subRegs.length,
        mainMale,
        mainFemale,
        totalMale: allRegs.filter((r) => r.gender === 'ชาย').length,
        totalFemale: allRegs.filter((r) => r.gender === 'หญิง').length,
        mainTotalWeight: Math.round(mainTotalWeight * 10) / 10,
        สถานะ: statusText,
        status: statusText,
        mainNames: mainRegs.map((r) => r.name),
        subNames: subRegs.map((r) => r.name),
      };
    });
  }

  return {
    ok: obj.ok !== false && obj.success !== false,
    success: obj.ok !== false && obj.success !== false,
    roster,
    sports,
    registrations,
    sportSummary,
    personSummary,
    message: typeof obj.message === 'string' ? obj.message : undefined,
  };
}

export async function fetchSportsData(): Promise<SportsApiResponse> {
  const endpoint = getActiveEndpointUrl();
  const separator = endpoint.includes('?') ? '&' : '?';
  const freshUrl = `${endpoint}${separator}_t=${Date.now()}`;
  const res = await fetch(freshUrl, {method: 'GET'});

  if (!res.ok) {
    throw new Error(`โหลดข้อมูลไม่สำเร็จ (${res.status})`);
  }

  const data = (await res.json()) as Record<string, unknown>;
  if (data.ok === false || data.success === false) {
    throw new Error(String(data.message || data.error || 'โหลดข้อมูลไม่สำเร็จ'));
  }
  return normalizeApiResponse(data);
}

async function postSheetAction(
  payload: RegisterPayload | AddNamePayload,
): Promise<SportsApiResponse> {
  const endpoint = getActiveEndpointUrl();
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'text/plain;charset=utf-8',
    },
    body: JSON.stringify(payload),
  });

  const data = (await res.json()) as Record<string, unknown>;
  if (!res.ok || data.ok === false || data.success === false) {
    throw new Error(String(data.message || data.error || `ดำเนินการไม่สำเร็จ (${res.status})`));
  }

  const hasSummaryOrRoster =
    Array.isArray(data.personSummary) ||
    Array.isArray(data.sportSummary) ||
    Array.isArray(data.registrations) ||
    Array.isArray(data.roster);

  if (!hasSummaryOrRoster) {
    const latest = await fetchSportsData();
    return {
      ...latest,
      message: typeof data.message === 'string' ? data.message : latest.message,
    };
  }

  const normalized = normalizeApiResponse(data);
  if (normalized.roster.length === 0 || normalized.personSummary.length === 0) {
    try {
      const latest = await fetchSportsData();
      return {
        ...latest,
        sportSummary:
          Array.isArray(data.sportSummary) && normalized.sportSummary.length > 0
            ? normalized.sportSummary
            : latest.sportSummary,
        personSummary:
          Array.isArray(data.personSummary) && normalized.personSummary.length > 0
            ? normalized.personSummary
            : latest.personSummary,
        message: normalized.message ?? latest.message,
      };
    } catch {
      return normalized;
    }
  }
  return normalized;
}

export async function addRosterName(payload: AddNamePayload): Promise<SportsApiResponse> {
  return postSheetAction(payload);
}

export async function submitRegistration(payload: RegisterPayload): Promise<SportsApiResponse> {
  return postSheetAction(payload);
}

export async function deleteRegistration(name: string): Promise<SportsApiResponse> {
  const endpoint = getActiveEndpointUrl();
  if (!endpoint.startsWith('/api/')) {
    throw new Error('การลบรายชื่อรองรับเฉพาะโหมดเซิร์ฟเวอร์ในระบบ');
  }
  const token = await auth.currentUser?.getIdToken();
  if (!token) {
    throw new Error('กรุณาเข้าสู่ระบบ Admin ก่อนลบข้อมูล');
  }
  const res = await fetch(`/api/sports/${encodeURIComponent(name)}`, {
    method: 'DELETE',
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });
  const data = (await res.json()) as Record<string, unknown>;
  if (!res.ok || data.ok === false || data.success === false) {
    throw new Error(String(data.message || 'ลบข้อมูลไม่สำเร็จ'));
  }
  return normalizeApiResponse(data);
}
