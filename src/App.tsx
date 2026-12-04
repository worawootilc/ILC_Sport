import {useCallback, useEffect, useState} from 'react';
import {AlertTriangle, RefreshCw, X} from 'lucide-react';
import {PersonSummaryView} from './components/PersonSummaryView';
import {RegistrationForm} from './components/RegistrationForm';
import {SummaryView} from './components/SummaryView';
import {
  deleteRegistration,
  fetchSportsData,
  getActiveEndpointUrl,
  isUsingCustomGasUrl,
  setCustomGasUrl,
} from './services/sportsApi';
import type {
  PersonSummaryItem,
  RegistrationRecord,
  RosterPerson,
  SportConfig,
  SportSummaryItem,
  SportsApiResponse,
} from './types/sports';

type ActiveTab = 'register' | 'summary' | 'personSummary';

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

  const [showEndpointModal, setShowEndpointModal] = useState(false);
  const [endpointInput, setEndpointInput] = useState('');
  const [endpointError, setEndpointError] = useState<string | null>(null);
  const [customActive, setCustomActive] = useState(() => isUsingCustomGasUrl());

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

  const handleOpenEndpointModal = () => {
    const active = getActiveEndpointUrl();
    setEndpointInput(active === '/api/sports' ? '' : active);
    setEndpointError(null);
    setShowEndpointModal(true);
  };

  const handleSaveEndpoint = () => {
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
        setEndpointError('กรุณาวาง URL ที่ขึ้นต้นด้วย https:// (เช่น https://script.google.com/macros/s/.../exec)');
        return;
      }
    }
    setEndpointError(null);
    setCustomGasUrl(trimmed);
    setCustomActive(isUsingCustomGasUrl());
    setShowEndpointModal(false);
    void loadAll();
  };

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
            {(
              [
                {id: 'register', label: 'ลงทะเบียน'},
                {id: 'summary', label: 'สรุปผล'},
                {id: 'personSummary', label: 'สรุปรายคน'},
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`h-16 inline-flex items-center text-sm sm:text-base font-semibold border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                  activeTab === tab.id
                    ? 'border-indigo-600 text-indigo-700'
                    : 'border-transparent text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </nav>

          <div className="flex items-center shrink-0">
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

        {activeTab === 'register' && (
          <RegistrationForm
            roster={roster}
            sports={sports}
            sportSummary={sportSummary}
            registrations={registrations}
            loadingData={loading}
            preselectedName={preselectedName}
            onClearPreselected={() => setPreselectedName(null)}
            onDataUpdated={applyApiData}
            onNavigateToSummary={() => {
              setActiveTab('summary');
              window.scrollTo({top: 0, behavior: 'smooth'});
            }}
          />
        )}

        {activeTab === 'summary' && (
          <SummaryView
            roster={roster}
            sportSummary={sportSummary}
            registrations={registrations}
            loading={loading}
            onRefresh={() => void loadAll()}
            onSelectUnregistered={handleEditPerson}
          />
        )}

        {activeTab === 'personSummary' && (
          <PersonSummaryView
            personSummary={personSummary}
            sports={sports}
            loading={loading}
            canDelete={!customActive}
            onEditPerson={handleEditPerson}
            onDeletePerson={handleDeletePerson}
          />
        )}
      </main>

      <footer className="border-t border-slate-200 bg-white mt-12">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4 flex flex-wrap items-center justify-between gap-4 text-sm text-slate-500">
          <span>
            แหล่งข้อมูล:{' '}
            <span className="font-medium text-slate-700">
              {customActive ? 'Google Sheet Apps Script (SHEET_API_URL)' : 'เซิร์ฟเวอร์ในระบบ (/api/sports)'}
            </span>
          </span>
          <button
            type="button"
            onClick={handleOpenEndpointModal}
            className="text-slate-600 hover:text-slate-900 underline underline-offset-2"
          >
            ตั้งค่าเชื่อมต่อ Google Sheet (SHEET_API_URL)
          </button>
        </div>
      </footer>

      {showEndpointModal && (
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
              วาง URL ของ <strong>Google Apps Script Web App</strong> (ไม่ใช่ลิงก์หน้า docs.google.com/spreadsheets)
              หรือเว้นว่างไว้เพื่อใช้ฐานข้อมูลในเซิร์ฟเวอร์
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
