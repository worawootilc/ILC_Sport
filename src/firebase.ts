import {initializeApp} from 'firebase/app';
import {
  GoogleAuthProvider,
  browserLocalPersistence,
  browserPopupRedirectResolver,
  getAuth,
  onAuthStateChanged,
  setPersistence,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  getFirestore,
  serverTimestamp,
  setDoc,
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';
import {
  getSportLineupId,
  type SportLineupConfig,
  type SportLineupsMap,
} from './utils/sportLineup';

const app = initializeApp(firebaseConfig);

const configWithOptionalDb = firebaseConfig as Record<string, unknown>;
const firestoreDatabaseId =
  typeof configWithOptionalDb.firestoreDatabaseId === 'string' &&
  configWithOptionalDb.firestoreDatabaseId.trim()
    ? configWithOptionalDb.firestoreDatabaseId.trim()
    : undefined;

export const db = firestoreDatabaseId
  ? getFirestore(app, firestoreDatabaseId)
  : getFirestore(app);
export const auth = getAuth(app);

export const PRIMARY_ADMIN_EMAIL = 'worawoot@g.swu.ac.th';
export const GOOGLE_SHEETS_SCOPES = ['https://www.googleapis.com/auth/spreadsheets'] as const;

let cachedGoogleAccessToken: string | null = null;

onAuthStateChanged(auth, (user) => {
  if (!user) {
    cachedGoogleAccessToken = null;
  }
});

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

void testConnection();

export function emailToAdminId(email: string): string {
  return email.trim().toLowerCase().replace(/[^a-z0-9]/g, '_');
}

export interface AdminUserRecord {
  id: string;
  email: string;
  role: 'admin';
  addedByUid: string;
}

let pendingSignIn: Promise<User> | null = null;

function createGoogleProvider(forceConsent = false): GoogleAuthProvider {
  const provider = new GoogleAuthProvider();
  for (const scope of GOOGLE_SHEETS_SCOPES) {
    provider.addScope(scope);
  }
  const params: Record<string, string> = {
    prompt: forceConsent ? 'consent select_account' : 'select_account',
  };
  if (auth.currentUser?.email) {
    params.login_hint = auth.currentUser.email;
  }
  provider.setCustomParameters(params);
  return provider;
}

export function getGoogleAccessToken(): string | null {
  return cachedGoogleAccessToken;
}

export function clearGoogleAccessToken(): void {
  cachedGoogleAccessToken = null;
}

export async function signInAdminWithGoogle(): Promise<User> {
  if (pendingSignIn) {
    return pendingSignIn;
  }
  pendingSignIn = (async () => {
    try {
      await setPersistence(auth, browserLocalPersistence);
      const provider = createGoogleProvider(false);
      const result = await signInWithPopup(auth, provider, browserPopupRedirectResolver);
      const credential = GoogleAuthProvider.credentialFromResult(result);
      if (credential?.accessToken) {
        cachedGoogleAccessToken = credential.accessToken;
      }
      return result.user;
    } finally {
      pendingSignIn = null;
    }
  })();
  return pendingSignIn;
}

export async function authorizeGoogleSheetsAccess(): Promise<string> {
  if (pendingSignIn) {
    await pendingSignIn;
    if (cachedGoogleAccessToken) {
      return cachedGoogleAccessToken;
    }
  }
  let resolvedToken: string | null = null;
  pendingSignIn = (async () => {
    try {
      await setPersistence(auth, browserLocalPersistence);
      const provider = createGoogleProvider(true);
      const result = await signInWithPopup(auth, provider, browserPopupRedirectResolver);
      const credential = GoogleAuthProvider.credentialFromResult(result);
      if (!credential?.accessToken) {
        throw new Error('ไม่ได้รับสิทธิ์เข้าถึง Google Sheets จากบัญชี Google');
      }
      cachedGoogleAccessToken = credential.accessToken;
      resolvedToken = credential.accessToken;
      return result.user;
    } finally {
      pendingSignIn = null;
    }
  })();
  await pendingSignIn;
  if (!resolvedToken) {
    throw new Error('ไม่สามารถยืนยันสิทธิ์ Google Sheets ได้ กรุณาลองใหม่อีกครั้ง');
  }
  return resolvedToken;
}

export async function signOutAdmin(): Promise<void> {
  cachedGoogleAccessToken = null;
  await signOut(auth);
}

export async function checkIsUserAdmin(
  user: User | null,
): Promise<{isAdmin: boolean; isPrimaryAdmin: boolean}> {
  if (!user || !user.email || !user.emailVerified) {
    return {isAdmin: false, isPrimaryAdmin: false};
  }
  const normalizedEmail = user.email.trim().toLowerCase();
  if (normalizedEmail === PRIMARY_ADMIN_EMAIL) {
    return {isAdmin: true, isPrimaryAdmin: true};
  }

  const adminId = emailToAdminId(normalizedEmail);
  const path = `admins/${adminId}`;
  try {
    const snap = await getDoc(doc(db, 'admins', adminId));
    const isAdmin = snap.exists() && snap.data()?.role === 'admin';
    return {isAdmin, isPrimaryAdmin: false};
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function listAdditionalAdmins(): Promise<AdminUserRecord[]> {
  const path = 'admins';
  try {
    const snapshot = await getDocs(collection(db, 'admins'));
    return snapshot.docs
      .map((d) => {
        const data = d.data();
        return {
          id: d.id,
          email: typeof data.email === 'string' ? data.email : '',
          role: 'admin' as const,
          addedByUid: typeof data.addedByUid === 'string' ? data.addedByUid : '',
        };
      })
      .filter((item) => item.email.length > 0);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function addAdminEmail(emailInput: string): Promise<void> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('กรุณาเข้าสู่ระบบก่อนดำเนินการ');
  }
  const normalizedEmail = emailInput.trim().toLowerCase();
  if (
    normalizedEmail.length < 3 ||
    normalizedEmail.length > 254 ||
    !EMAIL_PATTERN.test(normalizedEmail)
  ) {
    throw new Error('รูปแบบอีเมลไม่ถูกต้อง');
  }
  if (normalizedEmail === PRIMARY_ADMIN_EMAIL) {
    throw new Error('อีเมลนี้เป็น Admin หลักของระบบอยู่แล้ว');
  }

  const adminId = emailToAdminId(normalizedEmail);
  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(adminId)) {
    throw new Error('รหัสอีเมลไม่รองรับ กรุณาตรวจสอบอีเมลอีกครั้ง');
  }

  const path = `admins/${adminId}`;
  try {
    await setDoc(doc(db, 'admins', adminId), {
      email: normalizedEmail,
      role: 'admin',
      addedByUid: user.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function removeAdminEmail(adminId: string): Promise<void> {
  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(adminId)) {
    throw new Error('ไม่พบรหัสผู้ดูแลระบบที่ต้องการลบ');
  }
  const path = `admins/${adminId}`;
  try {
    await deleteDoc(doc(db, 'admins', adminId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

const LINEUP_CACHE_KEY = 'sports_lineups_cache_v1';

export function readCachedSportLineups(): SportLineupsMap {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(LINEUP_CACHE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === 'object' ? (parsed as SportLineupsMap) : {};
  } catch {
    return {};
  }
}

function writeCachedSportLineups(map: SportLineupsMap): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(LINEUP_CACHE_KEY, JSON.stringify(map));
  } catch {
    // ignore storage quota errors
  }
}

export async function loadAllSportLineups(): Promise<SportLineupsMap> {
  const cached = readCachedSportLineups();
  if (!auth.currentUser) {
    return cached;
  }
  try {
    const snapshot = await getDocs(collection(db, 'sportLineups'));
    const next: SportLineupsMap = {...cached};
    for (const d of snapshot.docs) {
      const data = d.data();
      const sportName = typeof data.sportName === 'string' ? data.sportName.trim() : '';
      const lineupJson = typeof data.lineupJson === 'string' ? data.lineupJson : '';
      if (!sportName || !lineupJson) continue;
      try {
        const parsed = JSON.parse(lineupJson) as Partial<SportLineupConfig>;
        next[sportName] = {
          mainOrder: Array.isArray(parsed.mainOrder)
            ? parsed.mainOrder.map((n) => String(n))
            : [],
          missions:
            parsed.missions && typeof parsed.missions === 'object' && !Array.isArray(parsed.missions)
              ? (parsed.missions as Record<string, string>)
              : {},
        };
      } catch {
        // ignore malformed entry
      }
    }
    writeCachedSportLineups(next);
    return next;
  } catch {
    return cached;
  }
}

export async function saveSportLineup(
  sportName: string,
  lineup: SportLineupConfig,
): Promise<void> {
  const cleanSportName = sportName.trim().slice(0, 120);
  if (!cleanSportName) {
    throw new Error('ไม่พบชื่อชนิดกีฬา');
  }
  const currentCached = readCachedSportLineups();
  currentCached[cleanSportName] = lineup;
  writeCachedSportLineups(currentCached);

  const user = auth.currentUser;
  if (!user) return;

  const sportId = getSportLineupId(cleanSportName);
  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(sportId)) {
    throw new Error('รหัสชนิดกีฬาไม่ถูกต้อง');
  }
  const lineupJson = JSON.stringify({
    mainOrder: lineup.mainOrder,
    missions: lineup.missions,
  });
  if (lineupJson.length > 16000) {
    throw new Error('ข้อมูลจัดลำดับยาวเกินกำหนด');
  }

  const path = `sportLineups/${sportId}`;
  try {
    await setDoc(doc(db, 'sportLineups', sportId), {
      sportName: cleanSportName,
      lineupJson,
      updatedByUid: user.uid,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}
