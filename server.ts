import express, {type Request} from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {OFFICIAL_SPORTS} from './src/constants/sportsCatalog.ts';
import type {
  ActiveRole,
  PersonSummaryItem,
  RegistrationRecord,
  RosterPerson,
  SportConfig,
  SportSummaryItem,
  SportsApiResponse,
} from './src/types/sports.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DATA_DIR = path.resolve(__dirname, 'data');
const DB_PATH = path.join(DATA_DIR, 'sports-db.json');
const PRIMARY_ADMIN_EMAIL = 'worawoot@g.swu.ac.th';
const FIREBASE_CERTS_URL =
  'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';

interface FirebaseClientConfig {
  projectId: string;
  firestoreDatabaseId: string;
}

function loadFirebaseConfig(): FirebaseClientConfig | null {
  try {
    const raw = fs.readFileSync(path.resolve(__dirname, 'firebase-applet-config.json'), 'utf8');
    const parsed = JSON.parse(raw) as Partial<FirebaseClientConfig>;
    if (parsed.projectId && parsed.firestoreDatabaseId) {
      return {
        projectId: parsed.projectId,
        firestoreDatabaseId: parsed.firestoreDatabaseId,
      };
    }
  } catch {
    return null;
  }
  return null;
}

let cachedCerts: {certs: Record<string, string>; expiresAt: number} | null = null;

async function getFirebasePublicCerts(): Promise<Record<string, string>> {
  if (cachedCerts && Date.now() < cachedCerts.expiresAt) {
    return cachedCerts.certs;
  }
  const res = await fetch(FIREBASE_CERTS_URL);
  if (!res.ok) {
    throw new Error('ไม่สามารถตรวจสอบใบรับรองความปลอดภัยได้');
  }
  const cacheControl = res.headers.get('cache-control') || '';
  const maxAgeMatch = /max-age=(\d+)/i.exec(cacheControl);
  const maxAgeSec = maxAgeMatch ? Number(maxAgeMatch[1]) : 3600;
  const certs = (await res.json()) as Record<string, string>;
  cachedCerts = {certs, expiresAt: Date.now() + maxAgeSec * 1000};
  return certs;
}

async function verifyAdminRequest(
  req: Request,
): Promise<{ok: true; email: string} | {ok: false; status: number; message: string}> {
  const fbConfig = loadFirebaseConfig();
  if (!fbConfig) {
    return {ok: false, status: 503, message: 'ยังไม่ได้ตั้งค่าระบบยืนยันตัวตน Firebase'};
  }
  const authHeader = req.headers.authorization || '';
  const match = /^Bearer\s+(.+)$/i.exec(authHeader);
  if (!match) {
    return {ok: false, status: 401, message: 'ต้องเข้าสู่ระบบ Admin ก่อนดำเนินการ'};
  }
  const token = match[1].trim();
  const parts = token.split('.');
  if (parts.length !== 3) {
    return {ok: false, status: 401, message: 'โทเคนยืนยันตัวตนไม่ถูกต้อง'};
  }
  const [headerB64, payloadB64, sigB64] = parts;
  let header: {alg?: string; kid?: string};
  let payload: Record<string, unknown>;
  try {
    header = JSON.parse(Buffer.from(headerB64, 'base64url').toString('utf8')) as {
      alg?: string;
      kid?: string;
    };
    payload = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8')) as Record<
      string,
      unknown
    >;
  } catch {
    return {ok: false, status: 401, message: 'รูปแบบโทเคนไม่ถูกต้อง'};
  }

  if (header.alg !== 'RS256' || !header.kid) {
    return {ok: false, status: 401, message: 'อัลกอริทึมโทเคนไม่ถูกต้อง'};
  }

  let certs: Record<string, string>;
  try {
    certs = await getFirebasePublicCerts();
  } catch {
    return {ok: false, status: 503, message: 'ไม่สามารถตรวจสอบโทเคนได้ในขณะนี้'};
  }
  const pem = certs[header.kid];
  if (!pem) {
    return {ok: false, status: 401, message: 'โทเคนหมดอายุหรือไม่ถูกต้อง'};
  }

  const verifier = crypto.createVerify('RSA-SHA256');
  verifier.update(`${headerB64}.${payloadB64}`);
  verifier.end();
  const signatureValid = verifier.verify(pem, Buffer.from(sigB64, 'base64url'));
  if (!signatureValid) {
    return {ok: false, status: 401, message: 'ลายเซ็นโทเคนไม่ถูกต้อง'};
  }

  const nowSec = Math.floor(Date.now() / 1000);
  const exp = typeof payload.exp === 'number' ? payload.exp : 0;
  const iat = typeof payload.iat === 'number' ? payload.iat : 0;
  if (exp <= nowSec || iat > nowSec + 300) {
    return {ok: false, status: 401, message: 'เซสชันหมดอายุ กรุณาเข้าสู่ระบบใหม่'};
  }
  if (
    payload.aud !== fbConfig.projectId ||
    payload.iss !== `https://securetoken.google.com/${fbConfig.projectId}` ||
    typeof payload.sub !== 'string' ||
    !payload.sub
  ) {
    return {ok: false, status: 401, message: 'โทเคนไม่ตรงกับโปรเจกต์'};
  }

  const email = typeof payload.email === 'string' ? payload.email.trim().toLowerCase() : '';
  const emailVerified = payload.email_verified === true;
  if (!email || !emailVerified) {
    return {ok: false, status: 403, message: 'บัญชีนี้ยังไม่ได้ยืนยันอีเมล'};
  }

  if (email === PRIMARY_ADMIN_EMAIL) {
    return {ok: true, email};
  }

  const adminId = email.replace(/[^a-z0-9]/g, '_');
  const firestoreUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    fbConfig.projectId,
  )}/databases/${encodeURIComponent(fbConfig.firestoreDatabaseId)}/documents/admins/${encodeURIComponent(
    adminId,
  )}`;
  try {
    const docRes = await fetch(firestoreUrl, {
      headers: {Authorization: `Bearer ${token}`},
    });
    if (!docRes.ok) {
      return {ok: false, status: 403, message: 'ไม่มีสิทธิ์ Admin สำหรับดำเนินการนี้'};
    }
    const docJson = (await docRes.json()) as {fields?: {role?: {stringValue?: string}}};
    if (docJson.fields?.role?.stringValue !== 'admin') {
      return {ok: false, status: 403, message: 'ไม่มีสิทธิ์ Admin สำหรับดำเนินการนี้'};
    }
    return {ok: true, email};
  } catch {
    return {ok: false, status: 403, message: 'ไม่สามารถตรวจสอบสิทธิ์ Admin ได้'};
  }
}

interface DatabaseShape {
  sports: SportConfig[];
  roster: RosterPerson[];
  registrations: RegistrationRecord[];
}

const DEFAULT_ROSTER: RosterPerson[] = [
  {name: 'กิตติพงษ์ วัฒนา', gender: 'ชาย'},
  {name: 'ปิยะดา ศรีสุข', gender: 'หญิง'},
  {name: 'ธนากร ชัยยศ', gender: 'ชาย'},
  {name: 'ณัฐวุฒิ อินทร์แก้ว', gender: 'ชาย'},
  {name: 'วรรณิศา แก้วมณี', gender: 'หญิง'},
  {name: 'ศิริพร รัตนกุล', gender: 'หญิง'},
  {name: 'อรรถพล บุญมี', gender: 'ชาย'},
  {name: 'ภัทรพล สุขเจริญ', gender: 'ชาย'},
  {name: 'กมลชนก พงษ์ไพบูลย์', gender: 'หญิง'},
  {name: 'สุภาวดี ทองคำ', gender: 'หญิง'},
  {name: 'ธีรภัทร วงศ์สวัสดิ์', gender: 'ชาย'},
  {name: 'ชนาธิป มั่นคง', gender: 'ชาย'},
  {name: 'นันทพร แสงจันทร์', gender: 'หญิง'},
  {name: 'พิชญาภา เดชะ', gender: 'หญิง'},
];

const DEFAULT_REGISTRATIONS: RegistrationRecord[] = [
  {
    name: 'กิตติพงษ์ วัฒนา',
    gender: 'ชาย',
    weight: 74,
    roles: {
      เดินผลัดกระสอบวิบาก: 'ตัวจริง',
      ชักเย่อ: 'ตัวจริง',
      วอลเลย์บอลยักษ์: 'ตัวจริง',
    },
    sports: ['เดินผลัดกระสอบวิบาก', 'ชักเย่อ', 'วอลเลย์บอลยักษ์'],
    position: 'ท้ายเชือก / ตัวตบ',
    substitute: 'ใช่',
    note: 'พร้อมลงทุกช่วงเวลา',
    updatedAt: '2026-12-01T09:00:00.000Z',
  },
  {
    name: 'ปิยะดา ศรีสุข',
    gender: 'หญิง',
    weight: 52,
    roles: {
      เดินผลัดกระสอบวิบาก: 'ตัวจริง',
      'แชร์บอล 4 ทีม': 'ตัวจริง',
      วอลเลย์บอลยักษ์: 'ตัวจริง',
    },
    sports: ['เดินผลัดกระสอบวิบาก', 'แชร์บอล 4 ทีม', 'วอลเลย์บอลยักษ์'],
    position: 'ผู้เล่นในสนาม / ตัวรับ',
    substitute: 'ใช่',
    note: '',
    updatedAt: '2026-12-01T09:15:00.000Z',
  },
  {
    name: 'ธนากร ชัยยศ',
    gender: 'ชาย',
    weight: 78,
    roles: {
      ชักเย่อ: 'ตัวจริง',
      เดินผลัดกระสอบวิบาก: 'สำรอง',
    },
    sports: ['ชักเย่อ', 'เดินผลัดกระสอบวิบาก'],
    position: 'หัวแถวชักเย่อ',
    substitute: 'ใช่',
    note: 'ถนัดชักเย่อ',
    updatedAt: '2026-12-01T09:30:00.000Z',
  },
  {
    name: 'ณัฐวุฒิ อินทร์แก้ว',
    gender: 'ชาย',
    weight: 71,
    roles: {
      เดินผลัดกระสอบวิบาก: 'ตัวจริง',
      ชักเย่อ: 'ตัวจริง',
      'แชร์บอล 4 ทีม': 'ตัวจริง',
    },
    sports: ['เดินผลัดกระสอบวิบาก', 'ชักเย่อ', 'แชร์บอล 4 ทีม'],
    position: 'ป้องกันตะกร้า',
    substitute: 'ไม่ใช่',
    note: '',
    updatedAt: '2026-12-01T10:00:00.000Z',
  },
  {
    name: 'วรรณิศา แก้วมณี',
    gender: 'หญิง',
    weight: 55,
    roles: {
      เดินผลัดกระสอบวิบาก: 'ตัวจริง',
      'แชร์บอล 4 ทีม': 'ตัวจริง',
      วอลเลย์บอลยักษ์: 'ตัวจริง',
      ชักเย่อ: 'สำรอง',
    },
    sports: ['เดินผลัดกระสอบวิบาก', 'แชร์บอล 4 ทีม', 'วอลเลย์บอลยักษ์', 'ชักเย่อ'],
    position: 'ผู้ถือตะกร้า',
    substitute: 'ใช่',
    note: '',
    updatedAt: '2026-12-01T10:20:00.000Z',
  },
  {
    name: 'ศิริพร รัตนกุล',
    gender: 'หญิง',
    weight: 56,
    roles: {
      'แชร์บอล 4 ทีม': 'ตัวจริง',
      วอลเลย์บอลยักษ์: 'ตัวจริง',
      ชักเย่อ: 'ตัวจริง',
    },
    sports: ['แชร์บอล 4 ทีม', 'วอลเลย์บอลยักษ์', 'ชักเย่อ'],
    position: 'ตัวเซต',
    substitute: 'ใช่',
    note: '',
    updatedAt: '2026-12-01T11:00:00.000Z',
  },
  {
    name: 'อรรถพล บุญมี',
    gender: 'ชาย',
    weight: 82,
    roles: {
      ชักเย่อ: 'ตัวจริง',
      วอลเลย์บอลยักษ์: 'ตัวจริง',
    },
    sports: ['ชักเย่อ', 'วอลเลย์บอลยักษ์'],
    position: '',
    substitute: 'ใช่',
    note: '',
    updatedAt: '2026-12-01T11:30:00.000Z',
  },
  {
    name: 'กมลชนก พงษ์ไพบูลย์',
    gender: 'หญิง',
    weight: 50,
    roles: {
      'แชร์บอล 4 ทีม': 'ตัวจริง',
      วอลเลย์บอลยักษ์: 'สำรอง',
    },
    sports: ['แชร์บอล 4 ทีม', 'วอลเลย์บอลยักษ์'],
    position: 'ผู้เล่นในสนาม',
    substitute: 'ใช่',
    note: '',
    updatedAt: '2026-12-01T12:00:00.000Z',
  },
  {
    name: 'สุภาวดี ทองคำ',
    gender: 'หญิง',
    weight: 54,
    roles: {
      เดินผลัดกระสอบวิบาก: 'ตัวจริง',
      'แชร์บอล 4 ทีม': 'ตัวจริง',
    },
    sports: ['เดินผลัดกระสอบวิบาก', 'แชร์บอล 4 ทีม'],
    position: '',
    substitute: 'ไม่ใช่',
    note: 'สะดวกช่วงเช้า',
    updatedAt: '2026-12-01T12:30:00.000Z',
  },
  {
    name: 'ธีรภัทร วงศ์สวัสดิ์',
    gender: 'ชาย',
    weight: 76,
    roles: {
      ชักเย่อ: 'ตัวจริง',
      วอลเลย์บอลยักษ์: 'ตัวจริง',
    },
    sports: ['ชักเย่อ', 'วอลเลย์บอลยักษ์'],
    position: '',
    substitute: 'ใช่',
    note: '',
    updatedAt: '2026-12-01T13:00:00.000Z',
  },
];

function ensureDatabase(): DatabaseShape {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, {recursive: true});
  }
  if (!fs.existsSync(DB_PATH)) {
    const initial: DatabaseShape = {
      sports: OFFICIAL_SPORTS,
      roster: DEFAULT_ROSTER,
      registrations: DEFAULT_REGISTRATIONS,
    };
    fs.writeFileSync(DB_PATH, JSON.stringify(initial, null, 2), 'utf8');
    return initial;
  }
  try {
    const raw = fs.readFileSync(DB_PATH, 'utf8');
    const parsed = JSON.parse(raw) as Partial<DatabaseShape>;
    return {
      sports:
        Array.isArray(parsed.sports) && parsed.sports.length > 0 ? parsed.sports : OFFICIAL_SPORTS,
      roster: Array.isArray(parsed.roster) && parsed.roster.length > 0 ? parsed.roster : DEFAULT_ROSTER,
      registrations: Array.isArray(parsed.registrations) ? parsed.registrations : [],
    };
  } catch {
    const fallback: DatabaseShape = {
      sports: OFFICIAL_SPORTS,
      roster: DEFAULT_ROSTER,
      registrations: DEFAULT_REGISTRATIONS,
    };
    fs.writeFileSync(DB_PATH, JSON.stringify(fallback, null, 2), 'utf8');
    return fallback;
  }
}

function saveDatabase(db: DatabaseShape): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, {recursive: true});
  }
  fs.writeFileSync(DB_PATH, JSON.stringify(db, null, 2), 'utf8');
}

function computeSportStatus(
  sport: SportConfig,
  mainCount: number,
  mainMale: number,
  mainFemale: number,
  mainTotalWeight: number,
  missingWeightInTugOfWar: boolean,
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
    if (mainCount >= sport.main && mainFemale < 4) {
      return 'ผิดเงื่อนไข (ต้องมีหญิงอย่างน้อย 4 คน)';
    }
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
    if (missingWeightInTugOfWar) return 'ผิดเงื่อนไข (ขาดน้ำหนัก)';
    if (mainCount === sport.main) return 'ครบ';
    return 'ขาด';
  }
  if (mainCount > sport.main) return 'เกิน';
  if (mainCount === sport.main) return 'ครบ';
  return 'ขาด';
}

function buildSummaries(db: DatabaseShape): SportsApiResponse {
  const sportSummary: SportSummaryItem[] = db.sports.map((sport) => {
    const mainRegs = db.registrations.filter((r) => r.roles?.[sport.name] === 'ตัวจริง');
    const subRegs = db.registrations.filter((r) => r.roles?.[sport.name] === 'สำรอง');
    const allRegs = [...mainRegs, ...subRegs];

    const mainCount = mainRegs.length;
    const subCount = subRegs.length;
    const mainMale = mainRegs.filter((r) => r.gender === 'ชาย').length;
    const mainFemale = mainRegs.filter((r) => r.gender === 'หญิง').length;
    const totalMale = allRegs.filter((r) => r.gender === 'ชาย').length;
    const totalFemale = allRegs.filter((r) => r.gender === 'หญิง').length;

    const mainTotalWeight = mainRegs.reduce((sum, r) => {
      const w = typeof r.weight === 'number' ? r.weight : Number(r.weight);
      return Number.isFinite(w) && w > 0 ? sum + w : sum;
    }, 0);
    const missingWeightInTugOfWar =
      sport.name.includes('ชักเย่อ') &&
      mainRegs.some((r) => !(typeof r.weight === 'number' && r.weight > 0));

    const statusText = computeSportStatus(
      sport,
      mainCount,
      mainMale,
      mainFemale,
      mainTotalWeight,
      missingWeightInTugOfWar,
    );

    return {
      name: sport.name,
      main: sport.main,
      sub: sport.sub,
      rule: sport.rule,
      host: sport.host,
      mainCount,
      subCount,
      mainMale,
      mainFemale,
      totalMale,
      totalFemale,
      mainTotalWeight: Math.round(mainTotalWeight * 10) / 10,
      สถานะ: statusText,
      status: statusText,
      mainNames: mainRegs.map((r) => r.name),
      subNames: subRegs.map((r) => r.name),
    };
  });

  // 1 row per person in roster (plus any extra registrations not yet in roster)
  const regMap = new Map<string, RegistrationRecord>();
  for (const reg of db.registrations) {
    regMap.set(reg.name.trim().toLowerCase(), reg);
  }

  const allRoster: RosterPerson[] = [...db.roster];
  const rosterKeys = new Set(allRoster.map((p) => p.name.trim().toLowerCase()));
  for (const reg of db.registrations) {
    const key = reg.name.trim().toLowerCase();
    if (!rosterKeys.has(key)) {
      allRoster.push({name: reg.name, gender: reg.gender});
      rosterKeys.add(key);
    }
  }

  const personSummary: PersonSummaryItem[] = allRoster.map((person) => {
    const reg = regMap.get(person.name.trim().toLowerCase());
    const sportValues: Record<string, string> = {};
    const mainSports: string[] = [];
    const subSports: string[] = [];

    for (const sport of db.sports) {
      const role = reg?.roles?.[sport.name];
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
    const isRegistered = Boolean(reg && totalSports > 0);

    return {
      name: person.name,
      gender: reg?.gender || person.gender,
      status: isRegistered ? 'ลงทะเบียนแล้ว' : 'ยังไม่ลงทะเบียน',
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

  return {
    ok: true,
    success: true,
    roster: allRoster,
    sports: db.sports,
    registrations: db.registrations,
    sportSummary,
    personSummary,
  };
}

async function startServer() {
  const app = express();
  app.use(express.json());
  app.use(express.text({type: 'text/plain'}));

  app.get('/api/sports', (_req, res) => {
    const db = ensureDatabase();
    res.json(buildSummaries(db));
  });

  app.post('/api/sports', (req, res) => {
    let body: Record<string, unknown>;
    if (typeof req.body === 'string') {
      try {
        body = JSON.parse(req.body) as Record<string, unknown>;
      } catch {
        res.status(400).json({ok: false, success: false, message: 'รูปแบบข้อมูล JSON ไม่ถูกต้อง'});
        return;
      }
    } else if (req.body && typeof req.body === 'object') {
      body = req.body as Record<string, unknown>;
    } else {
      body = {};
    }

    const action = body.action;

    if (action === 'addName') {
      const name = typeof body.name === 'string' ? body.name.trim() : '';
      const gender = typeof body.gender === 'string' ? body.gender.trim() : '';
      if (!name) {
        res.status(400).json({ok: false, success: false, message: 'กรุณากรอกชื่อ-สกุล'});
        return;
      }
      if (gender !== 'ชาย' && gender !== 'หญิง') {
        res.status(400).json({ok: false, success: false, message: 'กรุณาเลือกเพศ (ชาย หรือ หญิง)'});
        return;
      }

      const db = ensureDatabase();
      const duplicate = db.roster.some(
        (p) => p.name.trim().toLowerCase() === name.toLowerCase(),
      );
      if (duplicate) {
        res.status(409).json({
          ok: false,
          success: false,
          message: `มีชื่อ "${name}" อยู่ในรายชื่อแล้ว กรุณาค้นหาและเลือกจากรายการ`,
        });
        return;
      }

      db.roster.push({name, gender});
      saveDatabase(db);
      res.json({
        ...buildSummaries(db),
        message: `เพิ่มรายชื่อ "${name}" เรียบร้อยแล้ว`,
      });
      return;
    }

    if (action !== 'register') {
      res.status(400).json({ok: false, success: false, message: 'ไม่รองรับ action นี้'});
      return;
    }

    const name = typeof body.name === 'string' ? body.name.trim() : '';
    const gender = typeof body.gender === 'string' ? body.gender.trim() : '';
    const rawWeight = body.weight;
    const weightNum =
      rawWeight === '' || rawWeight === null || rawWeight === undefined ? null : Number(rawWeight);
    const note = typeof body.note === 'string' ? body.note.trim() : '';
    const position = typeof body.position === 'string' ? body.position.trim() : '';
    const substitute = typeof body.substitute === 'string' ? body.substitute.trim() : 'ไม่ใช่';

    if (!name) {
      res.status(400).json({ok: false, success: false, message: 'กรุณาเลือกชื่อ-สกุลผู้ลงทะเบียน'});
      return;
    }
    if (gender !== 'ชาย' && gender !== 'หญิง') {
      res.status(400).json({ok: false, success: false, message: 'กรุณาระบุเพศ'});
      return;
    }

    const cleanRoles: Record<string, ActiveRole> = {};
    if (body.roles && typeof body.roles === 'object' && !Array.isArray(body.roles)) {
      for (const [sportName, roleValue] of Object.entries(body.roles as Record<string, unknown>)) {
        if (roleValue === 'ตัวจริง' || roleValue === 'สำรอง') {
          cleanRoles[sportName] = roleValue;
        }
      }
    } else if (Array.isArray(body.sports)) {
      for (const s of body.sports) {
        if (typeof s === 'string' && s.trim()) {
          cleanRoles[s.trim()] = 'ตัวจริง';
        }
      }
    }

    const selectedTugOfWar = Object.keys(cleanRoles).some((sportName) =>
      sportName.includes('ชักเย่อ'),
    );
    if (selectedTugOfWar && (weightNum === null || !Number.isFinite(weightNum) || weightNum <= 0)) {
      res.status(400).json({
        ok: false,
        success: false,
        message: 'กรุณากรอกน้ำหนักโดยประมาณ (กก.) เมื่อเลือกกีฬาชักเย่อ (ทั้งตัวจริงและสำรอง)',
      });
      return;
    }

    const db = ensureDatabase();
    // Ensure person exists in roster
    const inRoster = db.roster.some((p) => p.name.trim().toLowerCase() === name.toLowerCase());
    if (!inRoster) {
      db.roster.push({name, gender});
    }

    const sportsList = Object.keys(cleanRoles);
    const record: RegistrationRecord = {
      name,
      gender,
      weight: weightNum !== null && Number.isFinite(weightNum) && weightNum > 0 ? weightNum : null,
      roles: cleanRoles,
      sports: sportsList,
      position,
      substitute: substitute === 'ใช่' || substitute === 'ไม่ใช่' ? substitute : 'ไม่ใช่',
      note,
      updatedAt: new Date().toISOString(),
    };

    const existingIdx = db.registrations.findIndex(
      (r) => r.name.trim().toLowerCase() === name.toLowerCase(),
    );

    if (existingIdx >= 0) {
      if (sportsList.length === 0) {
        db.registrations.splice(existingIdx, 1);
      } else {
        db.registrations[existingIdx] = record;
      }
    } else {
      if (sportsList.length === 0) {
        res.status(400).json({
          ok: false,
          success: false,
          message: 'กรุณาเลือกกีฬาอย่างน้อย 1 รายการ (ตัวจริง หรือ สำรอง)',
        });
        return;
      }
      db.registrations.push(record);
    }

    saveDatabase(db);
    res.json({
      ...buildSummaries(db),
      message:
        existingIdx >= 0
          ? `อัปเดตข้อมูลการลงทะเบียนของ ${name} เรียบร้อยแล้ว`
          : `ลงทะเบียน ${name} เรียบร้อยแล้ว`,
    });
  });

  app.delete('/api/sports/:name', async (req, res) => {
    const authResult = await verifyAdminRequest(req);
    if (!authResult.ok) {
      res.status(authResult.status).json({ok: false, success: false, message: authResult.message});
      return;
    }
    const targetName = decodeURIComponent(req.params.name || '').trim().toLowerCase();
    const db = ensureDatabase();
    const before = db.registrations.length;
    db.registrations = db.registrations.filter((r) => r.name.trim().toLowerCase() !== targetName);
    if (db.registrations.length === before) {
      res.status(404).json({ok: false, success: false, message: 'ไม่พบข้อมูลการลงทะเบียนของรายชื่อนี้'});
      return;
    }
    saveDatabase(db);
    res.json({
      ...buildSummaries(db),
      message: 'ยกเลิกการลงทะเบียนเรียบร้อยแล้ว',
    });
  });

  if (process.env.NODE_ENV !== 'production') {
    const {createServer: createViteServer} = await import('vite');
    const vite = await createViteServer({
      server: {middlewareMode: true},
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('/{*splat}', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const port = Number(process.env.PORT) || 3000;
  app.listen(port, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
