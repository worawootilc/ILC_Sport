import {useCallback, useEffect, useRef, useState} from 'react';
import {
  AlertTriangle,
  ChevronDown,
  Download,
  FileSpreadsheet,
  Lock,
  RefreshCw,
  ShieldCheck,
  X,
} from 'lucide-react';
import {onAuthStateChanged, type User} from 'firebase/auth';
import {AdminAuthModal} from './components/AdminAuthModal';
import {GoogleSheetExportModal} from './components/GoogleSheetExportModal';
import {PersonSummaryView} from './components/PersonSummaryView';
import {RegistrationForm} from './components/RegistrationForm';
import {SummaryView} from './components/SummaryView';
import {
  auth,
  checkIsUserAdmin,
  loadAllSportLineups,
  readCachedSportLineups,
  saveSportLineup,
  signInAdminWithGoogle,
  signOutAdmin,
} from './firebase';
import {
  deleteRegistration,
  fetchSportsData,
  getActiveEndpointUrl,
  isUsingCustomGasUrl,
  setCustomGasUrl,
} from './services/sportsApi';
import {
  downloadAthletesSummaryExcel,
  downloadPersonSummaryCsv,
  downloadPersonSummaryExcel,
} from './utils/exportSummary';
import type {SportLineupConfig, SportLineupsMap} from './utils/sportLineup';
import type {
  PersonSummaryItem,
  RegistrationRecord,
  RosterPerson,
  SportConfig,
  SportSummaryItem,
  SportsApiResponse,
} from './types/sports';

type ActiveTab = 'register' | 'summary' | 'personSummary';

function formatAuthErrorMessage(err: unknown): string {
  const code =
    err && typeof err === 'object' && 'code' in err ? String((err as {code?: unknown}).code) : '';
  if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
    return 'ยกเลิกการเข้าสู่ระบบก่อนเสร็จสิ้น';
  }
  if (code === 'auth/popup-blocked') {
    return 'เบราว์เซอร์บล็อกหน้าต่างป๊อปอัป กรุณาอนุญาตป๊อปอัปแล้วลองใหม่';
  }
  if (code === 'auth/unauthorized-domain') {
    const host = typeof window !== 'undefined' ? window.location.hostname : '';
    return `โดเมน ${host ? `"${host}" ` : ''}ยังไม่ได้รับอนุญาตใน Firebase Authentication — กรุณาเพิ่มโดเมนนี้ใน Firebase Console > Authentication > Settings > Authorized domains`;
  }
  const msg = err instanceof Error ? err.message : '';
  if (
    msg.includes('missing initial state') ||
    msg.includes('sessionStorage') ||
    code === 'auth/missing-or-invalid-nonce'
  ) {
    return 'เบราว์เซอร์บล็อก sessionStorage ข้ามโดเมน (มักเกิดในแอป LINE/Messenger, โหมดไม่ระบุตัวตน หรือ Safari ที่ปิดคุกกี้ข้ามเว็บไซต์) กรุณาเปิดลิงก์ในเบราว์เซอร์ Chrome หรือ Safari ปกติแล้วลองใหม่ครับ';
  }
  return msg || 'เข้าสู่ระบบไม่สำเร็จ กรุณาลองใหม่อีกครั้ง';
}

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('register');
  const [roster, setRoster] = useState<RosterPerson[]>([]);
  const [sports, setSports] = useState<SportConfig[]>([]);
  const [registrations, setRegistrations] = useState<RegistrationRecord[]>([]);
  const [sportSummary, setSportSummary] = useState<SportSummaryItem[]>([]);
  const [personSummary, setPersonSummary] = useState<PersonSummaryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [preselectedName, setPreselectedName] = useState<string | null>(null);

  const [authUser, setAuthUser] = useState<User | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [isPrimaryAdmin, setIsPrimaryAdmin] = useState(false);
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [showAdminModal, setShowAdminModal] = useState(false);

  const [showEndpointModal, setShowEndpointModal] = useState(false);
  const [endpointInput, setEndpointInput] = useState('');
  const [endpointError, setEndpointError] = useState<string | null>(null);
  const [customActive, setCustomActive] = useState(() => isUsingCustomGasUrl());
  const [showDownloadMenu, setShowDownloadMenu] = useState(false);
  const [showGoogleSheetModal, setShowGoogleSheetModal] = useState(false);
  const [sportLineups, setSportLineups] = useState<SportLineupsMap>(() => readCachedSportLineups());
  const downloadMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (downloadMenuRef.current && !downloadMenuRef.current.contains(event.target as Node)) {
        setShowDownloadMenu(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  useEffect(() => {
    let active = true;
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      if (!active) return;
      setAuthUser(user);
      setAuthError(null);
      if (!user) {
        setIsAdmin(false);
        setIsPrimaryAdmin(false);
        setActiveTab('register');
        return;
      }
      setAuthLoading(true);
      try {
        const status = await checkIsUserAdmin(user);
        if (!active) return;
        setIsAdmin(status.isAdmin);
        setIsPrimaryAdmin(status.isPrimaryAdmin);
        if (!status.isAdmin) {
          setActiveTab('register');
        } else {
          void loadAllSportLineups().then((loaded) => {
            if (active) setSportLineups(loaded);
          });
        }
      } catch {
        if (!active) return;
        setIsAdmin(false);
        setIsPrimaryAdmin(false);
        setActiveTab('register');
        setAuthError('ไม่สามารถตรวจสอบสิทธิ์ Admin ได้ กรุณาลองใหม่อีกครั้ง');
      } finally {
        if (active) {
          setAuthLoading(false);
        }
      }
    });
    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  const handleAdminSignIn = useCallback(async () => {
    setAuthLoading(true);
    setAuthError(null);
    try {
      const signedInUser = await signInAdminWithGoogle();
      const status = await checkIsUserAdmin(signedInUser);
      setIsAdmin(status.isAdmin);
      setIsPrimaryAdmin(status.isPrimaryAdmin);
      if (status.isAdmin) {
        setShowAdminModal(false);
        void loadAll();
        void loadAllSportLineups().then((loaded) => setSportLineups(loaded));
      }
    } catch (err) {
      setAuthError(formatAuthErrorMessage(err));
    } finally {
      setAuthLoading(false);
    }
  }, []);

  const handleAdminSignOut = useCallback(async () => {
    setAuthLoading(true);
    setAuthError(null);
    try {
      await signOutAdmin();
      setIsAdmin(false);
      setIsPrimaryAdmin(false);
      setActiveTab('register');
      setShowAdminModal(false);
    } catch (err) {
      setAuthError(formatAuthErrorMessage(err));
    } finally {
      setAuthLoading(false);
    }
  }, []);

  const applyApiData = useCallback((data: SportsApiResponse) => {
    if (data.roster.length > 0) {
      setRoster(data.roster);
    }
    if (data.sports.length > 0) {
      setSports(data.sports);
    }
    setRegistrations((prev) =>
      data.registrations.length > 0 || data.roster.length > 0 ? data.registrations : prev,
    );
    setSportSummary(data.sportSummary);
    setPersonSummary(data.personSummary);
  }, []);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const data = await fetchSportsData();
      applyApiData(data);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'ไม่สามารถโหลดข้อมูลได้');
    } finally {
      setLoading(false);
    }
  }, [applyApiData]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleEditPerson = useCallback((name: string) => {
    setPreselectedName(name);
    setActiveTab('register');
    window.scrollTo({top: 0, behavior: 'smooth'});
  }, []);

  const handleDeletePerson = useCallback(
    async (name: string) => {
      const response = await deleteRegistration(name);
      applyApiData(response);
    },
    [applyApiData],
  );

  const handleUpdateSportLineup = useCallback(
    async (sportName: string, lineup: SportLineupConfig) => {
      setSportLineups((prev) => ({...prev, [sportName]: lineup}));
      await saveSportLineup(sportName, lineup);
    },
    [],
  );

  const handleOpenEndpointModal = () => {
    if (!isAdmin) return;
    const active = getActiveEndpointUrl();
    setEndpointInput(active === '/api/sports' ? '' : active);
    setEndpointError(null);
    setShowEndpointModal(true);
  };

  const handleSaveEndpoint = () => {
    if (!isAdmin) return;
    let trimmed = endpointInput.trim();
    if (trimmed) {
      // Auto-clean accidentally pasted duplicate URLs (e.g. .../exechttps://.../exec)
      const secondHttpIdx = trimmed.indexOf('https://', 8);
      if (secondHttpIdx > 0) {
        trimmed = trimmed.slice(0, secondHttpIdx).trim();
        setEndpointInput(trimmed);
      }
      if (trimmed.includes('docs.google.com/spreadsheets')) {
        setEndpointError(
          'ลิงก์นี้เป็นลิงก์หน้า Google Sheet (docs.google.com) ไม่สามารถใช้งานโดยตรงได้ กรุณา Deploy Apps Script เป็น Web App แล้วนำลิงก์ https://script.google.com/macros/s/.../exec มาวางแทน',
        );
        return;
      }
      if (trimmed.includes('script.google.com') && trimmed.includes('/projects/')) {
        setEndpointError(
          'ลิงก์นี้เป็นลิงก์หน้าแก้ไขโปรเจกต์ Apps Script — กรุณากด "ทำให้ใช้งานได้ (Deploy)" > "เว็บแอป" แล้วคัดลอกลิงก์ที่ลงท้ายด้วย /exec มาวางแทน',
        );
        return;
      }
      if (!/^https?:\/\//i.test(trimmed)) {
        setEndpointError(
          'กรุณาวาง URL ที่ขึ้นต้นด้วย https:// (เช่น https://script.google.com/macros/s/.../exec)',
        );
        return;
      }
    }
    setEndpointError(null);
    setCustomGasUrl(trimmed);
    setCustomActive(isUsingCustomGasUrl());
    setShowEndpointModal(false);
    void loadAll();
  };

  const visibleTabs: Array<{id: ActiveTab; label: string}> = isAdmin
    ? [
        {id: 'register', label: 'ลงทะเบียน'},
        {id: 'summary', label: 'สรุปผล'},
        {id: 'personSummary', label: 'สรุปรายคน'},
      ]
    : [{id: 'register', label: 'ลงทะเบียน'}];

  const currentTab: ActiveTab = isAdmin ? activeTab : 'register';

  return (
    <div className="min-h-screen flex flex-col bg-slate-100/70 text-slate-900">
      {/* Top Bar: 3-zone contract */}
      <header className="bg-white border-b border-slate-200 sticky top-0 z-30">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4 sm:gap-8">
          <button
            type="button"
            onClick={() => setActiveTab('register')}
            className="text-lg sm:text-xl font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 text-left"
          >
            กีฬาสี 5 สำนัก
          </button>

          <nav aria-label="เมนูหลัก" className="flex items-center gap-5 sm:gap-7 overflow-x-auto">
            {visibleTabs.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setActiveTab(tab.id);
                  if (tab.id === 'summary' || tab.id === 'personSummary') {
                    void loadAll();
                  }
                }}
                className={`h-16 inline-flex items-center text-sm sm:text-base font-semibold border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                  currentTab === tab.id
                    ? 'border-indigo-600 text-indigo-700'
                    : 'border-transparent text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            {isAdmin && (
              <div ref={downloadMenuRef} className="relative">
                <button
                  type="button"
                  aria-expanded={showDownloadMenu}
                  aria-haspopup="menu"
                  disabled={loading && sportSummary.length === 0}
                  onClick={() => setShowDownloadMenu((prev) => !prev)}
                  className="inline-flex items-center gap-1.5 px-3 sm:px-3.5 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 disabled:bg-slate-300 text-white text-sm font-semibold transition-colors whitespace-nowrap shrink-0"
                >
                  <Download className="w-4 h-4" />
                  <span className="hidden md:inline">ส่งออกสรุป</span>
                  <span className="md:hidden">ส่งออก</span>
                  <ChevronDown className="w-3.5 h-3.5" />
                </button>

                {showDownloadMenu && (
                  <div
                    role="menu"
                    className="absolute right-0 mt-2 w-80 bg-white border border-slate-200 rounded-xl shadow-lg py-1.5 z-40"
                  >
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setShowDownloadMenu(false);
                        setShowGoogleSheetModal(true);
                      }}
                      className="w-full text-left px-4 py-2.5 hover:bg-indigo-50 transition-colors flex items-start gap-2.5"
                    >
                      <FileSpreadsheet className="w-4 h-4 text-indigo-600 shrink-0 mt-0.5" />
                      <div>
                        <div className="text-sm font-semibold text-indigo-950">
                          สรุปลงใน Google Sheet
                        </div>
                        <div className="text-xs text-slate-500 mt-0.5">
                          สร้างไฟล์ใหม่หรืออัปเดตลง Google Sheet เดิม 4 ชีต
                        </div>
                      </div>
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setShowDownloadMenu(false);
                        downloadAthletesSummaryExcel(
                          sportSummary,
                          roster,
                          registrations,
                          personSummary,
                          sports,
                          sportLineups,
                        );
                      }}
                      className="w-full text-left px-4 py-2.5 hover:bg-emerald-50 transition-colors border-t border-slate-100"
                    >
                      <div className="text-sm font-semibold text-slate-900">
                        ดาวน์โหลด Excel ทั้งหมด (.xlsx)
                      </div>
                      <div className="text-xs text-slate-500 mt-0.5">
                        ครบ 4 ชีต: ตารางจัดตัวรายกีฬา, สรุปกีฬา, สรุปรายคน, ยังไม่ลง
                      </div>
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setShowDownloadMenu(false);
                        downloadPersonSummaryExcel(personSummary, sports);
                      }}
                      className="w-full text-left px-4 py-2.5 hover:bg-slate-50 transition-colors border-t border-slate-100"
                    >
                      <div className="text-sm font-semibold text-slate-900">
                        เฉพาะตารางสรุปรายคน (.xlsx)
                      </div>
                      <div className="text-xs text-slate-500 mt-0.5">
                        ตารางเมทริกซ์รายชื่อทุกคนในระบบ
                      </div>
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setShowDownloadMenu(false);
                        downloadPersonSummaryCsv(personSummary, sports);
                      }}
                      className="w-full text-left px-4 py-2.5 hover:bg-slate-50 transition-colors border-t border-slate-100"
                    >
                      <div className="text-sm font-medium text-slate-700">
                        ตารางสรุปรายคน (.csv)
                      </div>
                    </button>
                  </div>
                )}
              </div>
            )}

            <button
              type="button"
              onClick={() => {
                setAuthError(null);
                setShowAdminModal(true);
              }}
              className={`inline-flex items-center gap-1.5 px-3 sm:px-3.5 py-2 rounded-lg border text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
                isAdmin
                  ? 'bg-indigo-50 border-indigo-200 text-indigo-700 hover:bg-indigo-100'
                  : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
              }`}
            >
              {isAdmin ? (
                <>
                  <ShieldCheck className="w-4 h-4" />
                  <span>Admin</span>
                </>
              ) : (
                <>
                  <Lock className="w-4 h-4" />
                  <span className="hidden sm:inline">สำหรับ Admin</span>
                  <span className="sm:hidden">Admin</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => void loadAll()}
              disabled={loading}
              className="inline-flex items-center gap-2 px-3.5 sm:px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:bg-slate-400 text-white text-sm font-medium transition-colors whitespace-nowrap shrink-0"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">รีเฟรชข้อมูล</span>
              <span className="sm:hidden">รีเฟรช</span>
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8">
        {loadError && (
          <div
            role="alert"
            className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-red-50 border border-red-200 px-4 py-3.5 text-base text-red-800"
          >
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-5 h-5 text-red-600 shrink-0" />
              <span>{loadError}</span>
            </div>
            <button
              type="button"
              onClick={() => void loadAll()}
              className="px-3.5 py-2 rounded-md bg-white border border-red-200 text-sm font-medium text-red-800 hover:bg-red-100/60"
            >
              ลองอีกครั้ง
            </button>
          </div>
        )}

        {currentTab === 'register' && (
          <RegistrationForm
            roster={roster}
            sports={sports}
            sportSummary={sportSummary}
            registrations={registrations}
            loadingData={loading}
            preselectedName={preselectedName}
            onClearPreselected={() => setPreselectedName(null)}
            onDataUpdated={applyApiData}
            canViewSummary={isAdmin}
            onNavigateToSummary={() => {
              if (!isAdmin) return;
              setActiveTab('summary');
              window.scrollTo({top: 0, behavior: 'smooth'});
            }}
          />
        )}

        {currentTab === 'summary' && isAdmin && (
          <SummaryView
            roster={roster}
            sports={sports}
            sportSummary={sportSummary}
            registrations={registrations}
            personSummary={personSummary}
            sportLineups={sportLineups}
            loading={loading}
            onRefresh={() => void loadAll()}
            onSelectUnregistered={handleEditPerson}
            onDataUpdated={applyApiData}
            onUpdateSportLineup={handleUpdateSportLineup}
            onOpenGoogleSheetExport={() => setShowGoogleSheetModal(true)}
          />
        )}

        {currentTab === 'personSummary' && isAdmin && (
          <PersonSummaryView
            personSummary={personSummary}
            sports={sports}
            loading={loading}
            canDelete={!customActive}
            onEditPerson={handleEditPerson}
            onDeletePerson={handleDeletePerson}
            onOpenGoogleSheetExport={() => setShowGoogleSheetModal(true)}
          />
        )}
      </main>

      <footer className="border-t border-slate-200 bg-white mt-12">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4 flex flex-wrap items-center justify-between gap-4 text-sm text-slate-500">
          {isAdmin ? (
            <>
              <span>
                แหล่งข้อมูล:{' '}
                <span className="font-medium text-slate-700">
                  {customActive
                    ? 'Google Sheet Apps Script (SHEET_API_URL)'
                    : 'เซิร์ฟเวอร์ในระบบ (/api/sports)'}
                </span>
              </span>
              <button
                type="button"
                onClick={handleOpenEndpointModal}
                className="text-slate-600 hover:text-slate-900 underline underline-offset-2"
              >
                ตั้งค่าเชื่อมต่อ Google Sheet (SHEET_API_URL)
              </button>
            </>
          ) : (
            <>
              <span>ระบบลงทะเบียนนักกีฬา กีฬาสี 5 สำนัก</span>
              <button
                type="button"
                onClick={() => {
                  setAuthError(null);
                  setShowAdminModal(true);
                }}
                className="text-slate-600 hover:text-slate-900 underline underline-offset-2"
              >
                เข้าสู่ระบบ Admin เพื่อดูสรุปผล
              </button>
            </>
          )}
        </div>
      </footer>

      <AdminAuthModal
        open={showAdminModal}
        user={authUser}
        isAdmin={isAdmin}
        isPrimaryAdmin={isPrimaryAdmin}
        authLoading={authLoading}
        authError={authError}
        onClose={() => setShowAdminModal(false)}
        onSignIn={handleAdminSignIn}
        onSignOut={handleAdminSignOut}
      />

      <GoogleSheetExportModal
        open={showGoogleSheetModal && isAdmin}
        sportSummary={sportSummary}
        roster={roster}
        registrations={registrations}
        personSummary={personSummary}
        sports={sports}
        sportLineups={sportLineups}
        onClose={() => setShowGoogleSheetModal(false)}
      />

      {showEndpointModal && isAdmin && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="endpoint-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
        >
          <div className="bg-white border border-slate-200 rounded-xl max-w-lg w-full p-6 shadow-lg">
            <div className="flex items-center justify-between gap-4">
              <h2 id="endpoint-modal-title" className="text-lg font-semibold text-slate-900">
                เชื่อมต่อ Google Apps Script Web App
              </h2>
              <button
                type="button"
                aria-label="ปิดหน้าต่าง"
                onClick={() => setShowEndpointModal(false)}
                className="p-1.5 rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="mt-2 text-sm text-slate-600 leading-relaxed">
              วาง URL ของ <strong>Google Apps Script Web App</strong> (ไม่ใช่ลิงก์หน้า
              docs.google.com/spreadsheets) หรือเว้นว่างไว้เพื่อใช้ฐานข้อมูลในเซิร์ฟเวอร์
            </p>
            <input
              type="text"
              autoFocus
              value={endpointInput}
              onChange={(e) => {
                setEndpointInput(e.target.value);
                setEndpointError(null);
              }}
              placeholder="https://script.google.com/macros/s/.../exec"
              className="mt-4 w-full h-11 px-3.5 rounded-lg border border-slate-300 text-base text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-600/20 focus:border-indigo-600"
            />
            {endpointError && (
              <p className="mt-2 text-sm text-red-600 leading-relaxed">{endpointError}</p>
            )}
            <div className="mt-5 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setEndpointInput('');
                  setEndpointError(null);
                  setCustomGasUrl('');
                  setCustomActive(isUsingCustomGasUrl());
                  setShowEndpointModal(false);
                  void loadAll();
                }}
                className="px-4 py-2.5 rounded-lg text-sm font-medium text-slate-600 hover:bg-slate-100"
              >
                ใช้ค่าเริ่มต้นของระบบ
              </button>
              <button
                type="button"
                onClick={handleSaveEndpoint}
                className="px-4 py-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold"
              >
                บันทึกการเชื่อมต่อ
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
