import React, {useEffect, useMemo, useRef, useState} from 'react';
import {
  AlertCircle,
  ArrowDown,
  ArrowLeftRight,
  ArrowUp,
  Check,
  CheckCircle2,
  ChevronDown,
  Clock,
  Download,
  FileSpreadsheet,
  Plus,
  RefreshCw,
  Scale,
  Search,
  UserPlus,
  X,
} from 'lucide-react';
import {submitRegistration} from '../services/sportsApi';
import {downloadAthletesSummaryExcel} from '../utils/exportSummary';
import {
  buildOrderedSportLineup,
  getMissionSuggestionsForSport,
  type SportLineupConfig,
  type SportLineupsMap,
} from '../utils/sportLineup';
import type {
  ActiveRole,
  Gender,
  PersonSummaryItem,
  RegistrationRecord,
  RosterPerson,
  SportConfig,
  SportSummaryItem,
  SportsApiResponse,
  SubstituteWillingness,
} from '../types/sports';

interface SummaryViewProps {
  roster: RosterPerson[];
  sports: SportConfig[];
  sportSummary: SportSummaryItem[];
  registrations: RegistrationRecord[];
  personSummary: PersonSummaryItem[];
  sportLineups: SportLineupsMap;
  loading: boolean;
  onRefresh: () => void;
  onSelectUnregistered: (name: string) => void;
  onDataUpdated: (response: SportsApiResponse) => void;
  onUpdateSportLineup: (sportName: string, lineup: SportLineupConfig) => Promise<void>;
  onOpenGoogleSheetExport: () => void;
}

function getStatusBadgeStyle(statusRaw: string): {
  classes: string;
  label: string;
  kind: 'complete' | 'short' | 'error';
} {
  const status = (statusRaw || '').trim();
  if (status.includes('เกิน') || status.includes('ผิด') || status.includes('ไม่ครบเงื่อนไข')) {
    return {
      classes: 'bg-red-50 text-red-700 border-red-200',
      label: status || 'เกินหรือผิดเงื่อนไข',
      kind: 'error',
    };
  }
  if (status === 'ครบ' || status.startsWith('ครบ')) {
    return {
      classes: 'bg-emerald-50 text-emerald-700 border-emerald-200',
      label: status === 'ครบ' ? 'ครบตามกติกา' : status,
      kind: 'complete',
    };
  }
  return {
    classes: 'bg-amber-50 text-amber-800 border-amber-200',
    label: status === 'ขาด' ? 'ยังไม่ครบ' : status || 'ยังไม่ครบ',
    kind: 'short',
  };
}

export const SummaryView: React.FC<SummaryViewProps> = ({
  roster,
  sports,
  sportSummary,
  registrations,
  personSummary,
  sportLineups,
  loading,
  onRefresh,
  onSelectUnregistered,
  onDataUpdated,
  onUpdateSportLineup,
  onOpenGoogleSheetExport,
}) => {
  const [addingSport, setAddingSport] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [selectedPersonName, setSelectedPersonName] = useState('');
  const [selectedRole, setSelectedRole] = useState<ActiveRole>('ตัวจริง');
  const [weightInput, setWeightInput] = useState('');
  const [missionDrafts, setMissionDrafts] = useState<Record<string, string>>({});

  const [confirmRemoveKey, setConfirmRemoveKey] = useState<string | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [cardFeedback, setCardFeedback] = useState<
    Record<string, {type: 'error' | 'success'; text: string}>
  >({});

  const dropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const registrationLookup = useMemo(() => {
    const map = new Map<string, RegistrationRecord>();
    for (const r of registrations) {
      map.set(r.name.trim().toLowerCase(), r);
    }
    return map;
  }, [registrations]);

  const rosterLookup = useMemo(() => {
    const map = new Map<string, RosterPerson>();
    for (const p of roster) {
      map.set(p.name.trim().toLowerCase(), p);
    }
    return map;
  }, [roster]);

  const personSummaryLookup = useMemo(() => {
    const map = new Map<string, PersonSummaryItem>();
    for (const p of personSummary) {
      map.set(p.name.trim().toLowerCase(), p);
    }
    return map;
  }, [personSummary]);

  const unregisteredRoster = useMemo(() => {
    return roster.filter((person) => {
      const reg = registrationLookup.get(person.name.trim().toLowerCase());
      if (!reg) return true;
      return Object.keys(reg.roles || {}).length === 0;
    });
  }, [roster, registrationLookup]);

  const overviewStats = useMemo(() => {
    const totalRoster = roster.length;
    const registeredCount = totalRoster - unregisteredRoster.length;
    const totalSports = sportSummary.length;
    const completeSports = sportSummary.filter(
      (s) => getStatusBadgeStyle(s['สถานะ'] ?? s.status ?? '').kind === 'complete',
    ).length;
    const issueSports = sportSummary.filter(
      (s) => getStatusBadgeStyle(s['สถานะ'] ?? s.status ?? '').kind === 'error',
    ).length;
    return {totalRoster, registeredCount, totalSports, completeSports, issueSports};
  }, [roster.length, unregisteredRoster.length, sportSummary]);

  const filteredRosterForAdd = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    const effectiveQuery =
      selectedPersonName && q === selectedPersonName.trim().toLowerCase() ? '' : q;
    const list = effectiveQuery
      ? roster.filter((p) => p.name.toLowerCase().includes(effectiveQuery))
      : roster;
    if (!addingSport) return list;
    return [...list].sort((a, b) => {
      const aReg = registrationLookup.get(a.name.trim().toLowerCase());
      const bReg = registrationLookup.get(b.name.trim().toLowerCase());
      const aInSport = Boolean(aReg?.roles?.[addingSport]);
      const bInSport = Boolean(bReg?.roles?.[addingSport]);
      if (aInSport !== bInSport) return aInSport ? 1 : -1;
      const aCount = Object.keys(aReg?.roles || {}).length;
      const bCount = Object.keys(bReg?.roles || {}).length;
      return aCount - bCount;
    });
  }, [roster, searchTerm, selectedPersonName, addingSport, registrationLookup]);

  const setFeedback = (sportName: string, type: 'error' | 'success', text: string) => {
    setCardFeedback((prev) => ({...prev, [sportName]: {type, text}}));
  };

  const clearFeedback = (sportName: string) => {
    setCardFeedback((prev) => {
      if (!prev[sportName]) return prev;
      const next = {...prev};
      delete next[sportName];
      return next;
    });
  };

  const openAddDrawer = (sport: SportSummaryItem) => {
    setAddingSport(sport.name);
    setSelectedPersonName('');
    setSearchTerm('');
    setWeightInput('');
    setDropdownOpen(false);
    setConfirmRemoveKey(null);
    setSelectedRole(sport.mainCount < sport.main ? 'ตัวจริง' : 'สำรอง');
    clearFeedback(sport.name);
  };

  const closeAddDrawer = () => {
    setAddingSport(null);
    setSelectedPersonName('');
    setSearchTerm('');
    setWeightInput('');
    setDropdownOpen(false);
  };

  const handleSelectCandidate = (person: RosterPerson) => {
    setSelectedPersonName(person.name);
    setSearchTerm(person.name);
    setDropdownOpen(false);
    const key = person.name.trim().toLowerCase();
    const existingReg = registrationLookup.get(key);
    const existingSummary = personSummaryLookup.get(key);
    const knownWeight = existingReg?.weight ?? existingSummary?.weight ?? null;
    setWeightInput(knownWeight ? String(knownWeight) : '');
    if (addingSport) {
      clearFeedback(addingSport);
      const currentRoleInSport = existingReg?.roles?.[addingSport];
      if (currentRoleInSport === 'ตัวจริง') setSelectedRole('ตัวจริง');
      else if (currentRoleInSport === 'สำรอง') setSelectedRole('สำรอง');
    }
  };

  const updatePlayerSportRole = async (
    sportName: string,
    playerName: string,
    targetRole: ActiveRole | null,
    actionKey: string,
    weightOverride?: number | null,
  ) => {
    const key = playerName.trim().toLowerCase();
    const existingReg = registrationLookup.get(key);
    const rosterPerson = rosterLookup.get(key);
    const summaryPerson = personSummaryLookup.get(key);

    const resolvedName = rosterPerson?.name || existingReg?.name || summaryPerson?.name || playerName;
    const rawGender = rosterPerson?.gender || existingReg?.gender || summaryPerson?.gender || '';
    const resolvedGender: Gender | '' =
      rawGender === 'ชาย' || rawGender === 'หญิง' ? rawGender : '';

    if (!resolvedGender) {
      setFeedback(sportName, 'error', `ไม่พบข้อมูลเพศของ ${resolvedName} ในทะเบียนรายชื่อ`);
      return;
    }

    const nextRoles: Record<string, ActiveRole> = {...(existingReg?.roles || {})};
    if (targetRole === null) {
      delete nextRoles[sportName];
    } else {
      nextRoles[sportName] = targetRole;
    }

    const existingWeight = existingReg?.weight ?? summaryPerson?.weight ?? null;
    const finalWeight =
      weightOverride !== undefined && weightOverride !== null && Number.isFinite(weightOverride) && weightOverride > 0
        ? weightOverride
        : existingWeight;

    const includesTugOfWar = Object.keys(nextRoles).some((s) => s.includes('ชักเย่อ'));
    if (includesTugOfWar && !(finalWeight && finalWeight > 0)) {
      setFeedback(
        sportName,
        'error',
        `กรุณาระบุน้ำหนัก (กก.) ของ ${resolvedName} เนื่องจากมีรายชื่อในกีฬาชักเย่อ`,
      );
      return;
    }

    const substituteVal: SubstituteWillingness =
      existingReg?.substitute === 'ไม่ใช่' ? 'ไม่ใช่' : 'ใช่';

    clearFeedback(sportName);
    setBusyKey(actionKey);
    try {
      const response = await submitRegistration({
        action: 'register',
        name: resolvedName,
        gender: resolvedGender,
        weight: finalWeight && finalWeight > 0 ? finalWeight : '',
        roles: nextRoles,
        sports: Object.keys(nextRoles),
        position: existingReg?.position || '',
        substitute: substituteVal,
        note: existingReg?.note || '',
      });
      onDataUpdated(response);
      setConfirmRemoveKey(null);
      if (targetRole === null) {
        setFeedback(sportName, 'success', `นำ ${resolvedName} ออกจาก ${sportName} เรียบร้อยแล้ว`);
      } else if (actionKey.startsWith('switch:')) {
        setFeedback(sportName, 'success', `ย้าย ${resolvedName} เป็น${targetRole} เรียบร้อยแล้ว`);
      } else {
        setFeedback(sportName, 'success', `เพิ่ม ${resolvedName} เป็น${targetRole} เรียบร้อยแล้ว`);
        closeAddDrawer();
      }
    } catch (err) {
      setFeedback(
        sportName,
        'error',
        err instanceof Error ? err.message : 'ไม่สามารถอัปเดตรายชื่อได้ กรุณาลองใหม่อีกครั้ง',
      );
    } finally {
      setBusyKey(null);
    }
  };

  const handleConfirmAddToSport = async (sportName: string) => {
    if (!selectedPersonName) {
      setFeedback(sportName, 'error', 'กรุณาเลือกชื่อ-สกุลจากรายการ');
      return;
    }
    const isTugOfWar = sportName.includes('ชักเย่อ');
    const parsedWeight = weightInput.trim() === '' ? null : Number(weightInput);
    if (isTugOfWar && !(parsedWeight !== null && Number.isFinite(parsedWeight) && parsedWeight > 0)) {
      setFeedback(sportName, 'error', 'กรุณากรอกน้ำหนักโดยประมาณ (กก.) สำหรับกีฬาชักเย่อ');
      return;
    }
    await updatePlayerSportRole(
      sportName,
      selectedPersonName,
      selectedRole,
      `add:${sportName}`,
      parsedWeight,
    );
  };

  const handleMoveMainPlayer = async (
    sportName: string,
    orderedNames: string[],
    index: number,
    direction: -1 | 1,
  ) => {
    const targetIdx = index + direction;
    if (targetIdx < 0 || targetIdx >= orderedNames.length) return;
    const nextOrder = [...orderedNames];
    const [moved] = nextOrder.splice(index, 1);
    nextOrder.splice(targetIdx, 0, moved);
    const current = sportLineups[sportName] || {mainOrder: [], missions: {}};
    try {
      await onUpdateSportLineup(sportName, {
        mainOrder: nextOrder,
        missions: {...current.missions},
      });
    } catch (err) {
      setFeedback(
        sportName,
        'error',
        err instanceof Error ? err.message : 'ไม่สามารถบันทึกลำดับได้',
      );
    }
  };

  const handleCommitMission = async (
    sportName: string,
    orderedNames: string[],
    playerName: string,
    newValue: string,
    currentDisplayValue: string,
  ) => {
    const draftKey = `${sportName}::${playerName}`;
    setMissionDrafts((prev) => {
      if (!(draftKey in prev)) return prev;
      const next = {...prev};
      delete next[draftKey];
      return next;
    });
    const trimmed = newValue.trim();
    if (trimmed === currentDisplayValue.trim()) return;
    const current = sportLineups[sportName] || {mainOrder: orderedNames, missions: {}};
    const nextMissions = {...current.missions, [playerName]: trimmed};
    try {
      await onUpdateSportLineup(sportName, {
        mainOrder: current.mainOrder.length > 0 ? current.mainOrder : orderedNames,
        missions: nextMissions,
      });
    } catch (err) {
      setFeedback(
        sportName,
        'error',
        err instanceof Error ? err.message : 'ไม่สามารถบันทึกภารกิจ/ตำแหน่งได้',
      );
    }
  };

  if (loading && sportSummary.length === 0) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-64 rounded-xl bg-white border border-slate-200 animate-pulse" />
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      {/* KPI Overview */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl px-5 py-4">
          <div className="text-sm font-medium text-slate-500">ลงทะเบียนแล้ว</div>
          <div className="mt-1 text-2xl sm:text-3xl font-bold text-slate-900 tabular-nums">
            {overviewStats.registeredCount}
            <span className="text-base font-normal text-slate-500">/{overviewStats.totalRoster} คน</span>
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl px-5 py-4">
          <div className="text-sm font-medium text-slate-500">ยังไม่ลงกีฬาใดเลย</div>
          <div className="mt-1 text-2xl sm:text-3xl font-bold text-amber-700 tabular-nums">
            {unregisteredRoster.length}{' '}
            <span className="text-base font-normal text-slate-500">คน</span>
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl px-5 py-4">
          <div className="text-sm font-medium text-slate-500">กีฬาที่ครบตามกติกา</div>
          <div className="mt-1 text-2xl sm:text-3xl font-bold text-emerald-700 tabular-nums">
            {overviewStats.completeSports}
            <span className="text-base font-normal text-slate-500">/{overviewStats.totalSports}</span>
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl px-5 py-4">
          <div className="text-sm font-medium text-slate-500">เกิน / ผิดเงื่อนไข</div>
          <div
            className={`mt-1 text-2xl sm:text-3xl font-bold tabular-nums ${
              overviewStats.issueSports > 0 ? 'text-red-600' : 'text-slate-900'
            }`}
          >
            {overviewStats.issueSports}{' '}
            <span className="text-base font-normal text-slate-500">กีฬา</span>
          </div>
        </div>
      </div>

      {/* Sport Summary Cards */}
      <section>
        <div className="flex flex-wrap items-center justify-between gap-4 mb-4">
          <div>
            <h2 className="text-xl font-bold text-slate-900">สรุปสถานะแยกตามชนิดกีฬา</h2>
            <p className="text-sm sm:text-base text-slate-500 mt-0.5">
              เทียบจำนวนผู้สมัคร ชาย/หญิง และน้ำหนักรวม พร้อมเพิ่ม สลับ หรือเอาชื่อออกได้ทันที
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onOpenGoogleSheetExport}
              disabled={loading || sportSummary.length === 0}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:bg-slate-300 text-white text-sm font-semibold transition-colors whitespace-nowrap shrink-0"
            >
              <FileSpreadsheet className="w-4 h-4" />
              สรุปลง Google Sheet
            </button>
            <button
              type="button"
              onClick={() =>
                downloadAthletesSummaryExcel(
                  sportSummary,
                  roster,
                  registrations,
                  personSummary,
                  sports,
                  sportLineups,
                )
              }
              disabled={loading || sportSummary.length === 0}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 disabled:bg-slate-300 text-white text-sm font-semibold transition-colors whitespace-nowrap shrink-0"
            >
              <Download className="w-4 h-4" />
              ดาวน์โหลด Excel
            </button>
            <button
              type="button"
              onClick={onRefresh}
              disabled={loading}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-white border border-slate-200 hover:bg-slate-50 text-sm font-medium text-slate-700 transition-colors whitespace-nowrap shrink-0"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
              รีเฟรชข้อมูล
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5 items-start">
          {sportSummary.map((sport) => {
            const statusText = sport['สถานะ'] ?? sport.status ?? 'ขาด';
            const badge = getStatusBadgeStyle(statusText);
            const isTugOfWar = sport.name.includes('ชักเย่อ');
            const isAddingHere = addingSport === sport.name;
            const feedback = cardFeedback[sport.name];
            const isAddingBusy = busyKey === `add:${sport.name}`;
            const {orderedMain, orderedSub} = buildOrderedSportLineup(
              sport,
              registrations,
              roster,
              sportLineups[sport.name],
            );
            const orderedMainNames = orderedMain.map((m) => m.name);
            const missionSuggestions = getMissionSuggestionsForSport(sport.name);
            const datalistId = `missions-${sport.name.replace(/\s+/g, '-')}`;

            const renderRowActions = (playerName: string, role: ActiveRole) => {
              const nextSwitchRole: ActiveRole = role === 'ตัวจริง' ? 'สำรอง' : 'ตัวจริง';
              const rowKey = `${sport.name}::${playerName}`;
              const isConfirming = confirmRemoveKey === rowKey;
              const isRowBusy =
                busyKey === `remove:${rowKey}` || busyKey === `switch:${rowKey}`;

              if (isConfirming) {
                return (
                  <div className="inline-flex items-center gap-1">
                    <button
                      type="button"
                      disabled={isRowBusy}
                      onClick={() =>
                        void updatePlayerSportRole(
                          sport.name,
                          playerName,
                          null,
                          `remove:${rowKey}`,
                        )
                      }
                      className="px-2 py-1 rounded text-xs font-semibold bg-red-600 hover:bg-red-700 disabled:bg-red-300 text-white whitespace-nowrap"
                    >
                      {isRowBusy ? 'ลบ...' : 'ยืนยัน'}
                    </button>
                    <button
                      type="button"
                      disabled={isRowBusy}
                      onClick={() => setConfirmRemoveKey(null)}
                      className="px-2 py-1 rounded text-xs font-medium text-slate-600 hover:bg-slate-200/70 whitespace-nowrap"
                    >
                      ยกเลิก
                    </button>
                  </div>
                );
              }

              return (
                <div className="inline-flex items-center gap-0.5">
                  <button
                    type="button"
                    disabled={Boolean(busyKey)}
                    title={`ย้ายเป็น${nextSwitchRole}`}
                    aria-label={`ย้าย ${playerName} ไปเป็น${nextSwitchRole} ใน ${sport.name}`}
                    onClick={() =>
                      void updatePlayerSportRole(
                        sport.name,
                        playerName,
                        nextSwitchRole,
                        `switch:${rowKey}`,
                      )
                    }
                    className="p-1.5 rounded-md text-slate-400 hover:text-indigo-700 hover:bg-indigo-50 disabled:opacity-40 transition-colors"
                  >
                    <ArrowLeftRight className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={Boolean(busyKey)}
                    title="เอาออกจากกีฬานี้"
                    aria-label={`เอา ${playerName} ออกจาก ${sport.name}`}
                    onClick={() => {
                      setConfirmRemoveKey(rowKey);
                      clearFeedback(sport.name);
                    }}
                    className="p-1.5 rounded-md text-slate-400 hover:text-red-700 hover:bg-red-50 disabled:opacity-40 transition-colors"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              );
            };

            return (
              <article
                key={sport.name}
                className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 flex flex-col justify-between"
              >
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-baseline gap-2">
                        <h3 className="text-lg font-bold text-slate-900">{sport.name}</h3>
                        {sport.host && (
                          <span className="text-sm text-slate-500">({sport.host})</span>
                        )}
                      </div>
                      {sport.rule && (
                        <p className="text-sm text-slate-500 mt-1 leading-relaxed">{sport.rule}</p>
                      )}
                    </div>
                    <span
                      className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-md border text-sm font-semibold whitespace-nowrap shrink-0 ${badge.classes}`}
                    >
                      {badge.kind === 'complete' && <CheckCircle2 className="w-4 h-4" />}
                      {badge.kind === 'short' && <Clock className="w-4 h-4" />}
                      {badge.kind === 'error' && <AlertCircle className="w-4 h-4" />}
                      {badge.label}
                    </span>
                  </div>

                  {/* Metrics */}
                  <div className="mt-4 pt-4 border-t border-slate-100 grid grid-cols-3 gap-3">
                    <div>
                      <div className="text-xs sm:text-sm font-medium text-slate-500">ตัวจริง</div>
                      <div className="mt-0.5 text-lg font-bold text-slate-900 tabular-nums">
                        {sport.mainCount}/{sport.main} คน
                      </div>
                    </div>
                    <div>
                      <div className="text-xs sm:text-sm font-medium text-slate-500">สำรอง</div>
                      <div className="mt-0.5 text-lg font-bold text-slate-900 tabular-nums">
                        {sport.subCount}/{sport.sub} คน
                      </div>
                    </div>
                    <div>
                      <div className="text-xs sm:text-sm font-medium text-slate-500">ชาย / หญิง (ตัวจริง)</div>
                      <div className="mt-0.5 text-base font-bold text-slate-900 tabular-nums">
                        ช {sport.mainMale} · ญ {sport.mainFemale}
                      </div>
                    </div>
                  </div>

                  {/* Total Weight for Tug of War */}
                  {isTugOfWar && (
                    <div className="mt-3 pt-3 border-t border-slate-100 flex items-center justify-between text-sm">
                      <span className="inline-flex items-center gap-1.5 text-slate-600 font-medium">
                        <Scale className="w-4 h-4 text-slate-500" />
                        น้ำหนักรวมตัวจริง (เกณฑ์ ≤ 550 กก.)
                      </span>
                      <span
                        className={`font-semibold tabular-nums ${
                          sport.mainTotalWeight > 550 ? 'text-red-600' : 'text-slate-900'
                        }`}
                      >
                        {sport.mainTotalWeight.toLocaleString('th-TH')} / 550 กก.
                      </span>
                    </div>
                  )}

                  {/* Inline Add Action Bar */}
                  <div className="mt-4 pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs sm:text-sm text-slate-500">
                      กด <ArrowLeftRight className="w-3.5 h-3.5 inline mx-0.5" /> เพื่อสลับตัวจริง/สำรอง หรือ{' '}
                      <X className="w-3.5 h-3.5 inline mx-0.5" /> เพื่อเอาออก
                    </span>
                    <button
                      type="button"
                      onClick={() => (isAddingHere ? closeAddDrawer() : openAddDrawer(sport))}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-semibold border transition-colors whitespace-nowrap shrink-0 ${
                        isAddingHere
                          ? 'bg-slate-100 text-slate-700 border-slate-300'
                          : 'bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border-indigo-200'
                      }`}
                    >
                      {isAddingHere ? (
                        <>
                          <X className="w-4 h-4" />
                          ปิดช่องเพิ่มชื่อ
                        </>
                      ) : (
                        <>
                          <Plus className="w-4 h-4" />
                          เพิ่มชื่อเข้ากีฬานี้
                        </>
                      )}
                    </button>
                  </div>

                  {/* Inline Add Player Drawer */}
                  {isAddingHere && (
                    <div className="mt-3 rounded-xl bg-slate-50 border border-slate-200 p-4 space-y-3">
                      <div ref={dropdownRef} className="relative">
                        <label
                          htmlFor={`add-search-${sport.name}`}
                          className="block text-sm font-semibold text-slate-800 mb-1.5"
                        >
                          เลือกบุคลากรเข้า {sport.name}
                        </label>
                        <div className="relative">
                          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                          <input
                            id={`add-search-${sport.name}`}
                            type="text"
                            value={searchTerm}
                            onFocus={() => setDropdownOpen(true)}
                            onChange={(e) => {
                              const val = e.target.value;
                              setSearchTerm(val);
                              setDropdownOpen(true);
                              if (selectedPersonName && val !== selectedPersonName) {
                                setSelectedPersonName('');
                              }
                            }}
                            placeholder="พิมพ์ค้นหาหรือคลิกเพื่อเลือกรายชื่อ..."
                            className="w-full h-11 pl-9 pr-9 rounded-lg border border-slate-300 bg-white text-base text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-600/20 focus:border-indigo-600"
                          />
                          <button
                            type="button"
                            aria-label="เปิดปิดรายการรายชื่อ"
                            onClick={() => setDropdownOpen((o) => !o)}
                            className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700"
                          >
                            <ChevronDown className="w-4 h-4" />
                          </button>
                        </div>

                        {dropdownOpen && (
                          <ul className="absolute z-20 mt-1 w-full max-h-56 overflow-y-auto bg-white border border-slate-200 rounded-xl shadow-lg divide-y divide-slate-100">
                            {filteredRosterForAdd.length === 0 ? (
                              <li className="px-3.5 py-2.5 text-sm text-slate-500">
                                ไม่พบรายชื่อที่ตรงกับ "{searchTerm}"
                              </li>
                            ) : (
                              filteredRosterForAdd.map((person) => {
                                const pKey = person.name.trim().toLowerCase();
                                const pReg = registrationLookup.get(pKey);
                                const roleInThisSport = pReg?.roles?.[sport.name];
                                const totalCount = Object.keys(pReg?.roles || {}).length;
                                const isPicked = selectedPersonName === person.name;
                                return (
                                  <li key={person.name}>
                                    <button
                                      type="button"
                                      onClick={() => handleSelectCandidate(person)}
                                      className={`w-full text-left px-3.5 py-2.5 text-sm flex items-center justify-between gap-2 transition-colors ${
                                        isPicked
                                          ? 'bg-indigo-50 text-indigo-950 font-semibold'
                                          : 'hover:bg-slate-50 text-slate-800'
                                      }`}
                                    >
                                      <span className="flex items-center gap-1.5 min-w-0">
                                        {isPicked && <Check className="w-4 h-4 text-indigo-600 shrink-0" />}
                                        <span className="truncate">{person.name}</span>
                                      </span>
                                      <span className="text-xs text-slate-500 whitespace-nowrap shrink-0">
                                        {person.gender}
                                        {roleInThisSport ? (
                                          <span className="ml-1.5 font-semibold text-indigo-700">
                                            · {roleInThisSport}อยู่แล้ว
                                          </span>
                                        ) : totalCount > 0 ? (
                                          <span className="ml-1.5 text-slate-400">· ลง {totalCount} กีฬา</span>
                                        ) : (
                                          <span className="ml-1.5 text-amber-700">· ยังไม่ลง</span>
                                        )}
                                      </span>
                                    </button>
                                  </li>
                                );
                              })
                            )}
                          </ul>
                        )}
                      </div>

                      <div className="flex flex-wrap items-end gap-3">
                        <div>
                          <span className="block text-sm font-medium text-slate-700 mb-1">ตำแหน่ง</span>
                          <div className="grid grid-cols-2 gap-1 p-1 bg-slate-200/70 rounded-lg h-11 w-44">
                            {(['ตัวจริง', 'สำรอง'] as const).map((rOption) => (
                              <button
                                key={rOption}
                                type="button"
                                onClick={() => setSelectedRole(rOption)}
                                className={`rounded-md text-sm font-semibold transition-colors ${
                                  selectedRole === rOption
                                    ? rOption === 'ตัวจริง'
                                      ? 'bg-emerald-600 text-white shadow-xs'
                                      : 'bg-amber-500 text-white shadow-xs'
                                    : 'text-slate-600 hover:text-slate-900'
                                }`}
                              >
                                {rOption}
                              </button>
                            ))}
                          </div>
                        </div>

                        {isTugOfWar && (
                          <div className="flex-1 min-w-[130px]">
                            <label
                              htmlFor={`add-weight-${sport.name}`}
                              className="block text-sm font-medium text-slate-700 mb-1"
                            >
                              น้ำหนัก (กก.) <span className="text-red-600">*</span>
                            </label>
                            <input
                              id={`add-weight-${sport.name}`}
                              type="number"
                              min={20}
                              max={250}
                              step="0.1"
                              value={weightInput}
                              onChange={(e) => setWeightInput(e.target.value)}
                              placeholder="เช่น 65"
                              className="w-full h-11 px-3 rounded-lg border border-slate-300 bg-white text-base tabular-nums text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-600/20 focus:border-indigo-600"
                            />
                          </div>
                        )}

                        <div className="flex items-center gap-2 ml-auto">
                          <button
                            type="button"
                            onClick={closeAddDrawer}
                            disabled={isAddingBusy}
                            className="h-11 px-3.5 rounded-lg text-sm font-medium text-slate-600 hover:bg-slate-200/70"
                          >
                            ยกเลิก
                          </button>
                          <button
                            type="button"
                            disabled={isAddingBusy || !selectedPersonName}
                            onClick={() => void handleConfirmAddToSport(sport.name)}
                            className="h-11 px-4 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:bg-slate-300 text-white text-sm font-semibold transition-colors whitespace-nowrap"
                          >
                            {isAddingBusy ? 'กำลังบันทึก...' : 'เพิ่มรายชื่อ'}
                          </button>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Feedback Banner */}
                  {feedback && (
                    <div
                      role={feedback.type === 'error' ? 'alert' : 'status'}
                      className={`mt-3 flex items-center justify-between gap-2 rounded-lg px-3.5 py-2.5 text-sm border ${
                        feedback.type === 'error'
                          ? 'bg-red-50 border-red-200 text-red-800'
                          : 'bg-emerald-50 border-emerald-200 text-emerald-800'
                      }`}
                    >
                      <span>{feedback.text}</span>
                      <button
                        type="button"
                        aria-label="ปิดข้อความ"
                        onClick={() => clearFeedback(sport.name)}
                        className="p-0.5 rounded opacity-70 hover:opacity-100"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  )}

                  {/* Bordered Lineup Table matching reference screenshot */}
                  <div className="mt-4 pt-4 border-t border-slate-100 space-y-4">
                    {missionSuggestions.length > 0 && (
                      <datalist id={datalistId}>
                        {missionSuggestions.map((item) => (
                          <option key={item} value={item} />
                        ))}
                      </datalist>
                    )}

                    <div>
                      <div className="flex items-end justify-between gap-2">
                        <div className="inline-block border-2 border-slate-900 bg-white px-3 py-1.5 text-sm sm:text-base font-bold text-slate-900 -mb-[2px] relative z-10">
                          {sport.name}
                        </div>
                        <span className="text-xs font-medium text-emerald-700 pb-1">
                          ตัวจริง {orderedMain.length} คน (เรียงลำดับ / แก้ไขภารกิจได้)
                        </span>
                      </div>

                      {orderedMain.length === 0 ? (
                        <div className="border-2 border-slate-900 bg-white px-4 py-3 text-sm text-slate-400">
                          ยังไม่มีรายชื่อตัวจริง
                        </div>
                      ) : (
                        <div className="overflow-x-auto border-2 border-slate-900 bg-white">
                          <table className="w-full border-collapse text-sm">
                            <tbody>
                              {orderedMain.map((entry, idx) => {
                                const draftKey = `${sport.name}::${entry.name}`;
                                const inputVal =
                                  draftKey in missionDrafts
                                    ? missionDrafts[draftKey]
                                    : entry.mission;
                                return (
                                  <tr
                                    key={`${entry.name}-${idx}`}
                                    className="border-b border-slate-800 last:border-b-0 hover:bg-slate-50/70"
                                  >
                                    <td className="w-14 border-r border-slate-800 px-1.5 py-2 text-center font-semibold text-slate-800 tabular-nums align-middle">
                                      <div className="inline-flex items-center gap-0.5">
                                        {orderedMain.length > 1 && (
                                          <div className="flex flex-col">
                                            <button
                                              type="button"
                                              disabled={idx === 0}
                                              title="เลื่อนขึ้น"
                                              aria-label={`เลื่อน ${entry.name} ขึ้น`}
                                              onClick={() =>
                                                void handleMoveMainPlayer(
                                                  sport.name,
                                                  orderedMainNames,
                                                  idx,
                                                  -1,
                                                )
                                              }
                                              className="text-slate-400 hover:text-slate-800 disabled:opacity-20 leading-none"
                                            >
                                              <ArrowUp className="w-3 h-3" />
                                            </button>
                                            <button
                                              type="button"
                                              disabled={idx === orderedMain.length - 1}
                                              title="เลื่อนลง"
                                              aria-label={`เลื่อน ${entry.name} ลง`}
                                              onClick={() =>
                                                void handleMoveMainPlayer(
                                                  sport.name,
                                                  orderedMainNames,
                                                  idx,
                                                  1,
                                                )
                                              }
                                              className="text-slate-400 hover:text-slate-800 disabled:opacity-20 leading-none"
                                            >
                                              <ArrowDown className="w-3 h-3" />
                                            </button>
                                          </div>
                                        )}
                                        <span className="min-w-[16px]">{entry.order}</span>
                                      </div>
                                    </td>
                                    <td className="border-r border-slate-800 px-3 py-2 text-slate-900 font-medium align-middle">
                                      <div className="flex items-center justify-between gap-2">
                                        <span className="truncate">{entry.name}</span>
                                        {entry.gender && (
                                          <span className="text-xs text-slate-400 shrink-0">
                                            {entry.gender === 'ชาย' ? 'ช' : 'ญ'}
                                          </span>
                                        )}
                                      </div>
                                    </td>
                                    <td className="w-36 sm:w-44 border-r border-slate-200 px-2 py-1 align-middle">
                                      <input
                                        type="text"
                                        list={
                                          missionSuggestions.length > 0 ? datalistId : undefined
                                        }
                                        value={inputVal}
                                        placeholder="ระบุภารกิจ/ตำแหน่ง"
                                        aria-label={`ภารกิจหรือตำแหน่งของ ${entry.name}`}
                                        onChange={(e) =>
                                          setMissionDrafts((prev) => ({
                                            ...prev,
                                            [draftKey]: e.target.value,
                                          }))
                                        }
                                        onBlur={(e) =>
                                          void handleCommitMission(
                                            sport.name,
                                            orderedMainNames,
                                            entry.name,
                                            e.target.value,
                                            entry.mission,
                                          )
                                        }
                                        onKeyDown={(e) => {
                                          if (e.key === 'Enter') {
                                            e.currentTarget.blur();
                                          }
                                        }}
                                        className="w-full px-2 py-1 rounded text-sm text-slate-800 placeholder:text-slate-300 bg-transparent hover:bg-slate-100/80 focus:bg-white focus:outline-none focus:ring-1 focus:ring-indigo-500"
                                      />
                                    </td>
                                    <td className="w-20 px-1.5 py-1 text-right align-middle">
                                      {renderRowActions(entry.name, 'ตัวจริง')}
                                    </td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>

                    {/* Sub list */}
                    <div>
                      <div className="text-xs font-semibold text-amber-800 mb-1.5">
                        รายชื่อสำรอง ({orderedSub.length})
                      </div>
                      {orderedSub.length === 0 ? (
                        <p className="text-sm text-slate-400">ยังไม่มีสำรอง</p>
                      ) : (
                        <div className="overflow-x-auto border border-slate-400 bg-white">
                          <table className="w-full border-collapse text-sm">
                            <tbody>
                              {orderedSub.map((sub, idx) => (
                                <tr
                                  key={`${sub.name}-${idx}`}
                                  className="border-b border-slate-300 last:border-b-0 hover:bg-slate-50/70"
                                >
                                  <td className="w-10 border-r border-slate-300 px-2 py-1.5 text-center text-slate-500 tabular-nums">
                                    {sub.order}
                                  </td>
                                  <td className="border-r border-slate-300 px-3 py-1.5 text-slate-800">
                                    <div className="flex items-center justify-between gap-2">
                                      <span className="truncate">{sub.name}</span>
                                      {sub.gender && (
                                        <span className="text-xs text-slate-400 shrink-0">
                                          {sub.gender === 'ชาย' ? 'ช' : 'ญ'}
                                        </span>
                                      )}
                                    </div>
                                  </td>
                                  <td className="w-28 border-r border-slate-200 px-2.5 py-1.5 text-xs text-slate-600">
                                    {sub.mission || '-'}
                                  </td>
                                  <td className="w-20 px-1.5 py-1 text-right">
                                    {renderRowActions(sub.name, 'สำรอง')}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      </section>

      {/* Unregistered Roster Table */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="p-5 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-slate-900">
              ใครยังไม่ได้ลงกีฬาใดเลย ({unregisteredRoster.length} คน)
            </h2>
            <p className="text-sm text-slate-500 mt-0.5">
              รายชื่อจาก roster ที่ยังไม่มีรายการลงแข่งกีฬา
            </p>
          </div>
        </div>

        {unregisteredRoster.length === 0 ? (
          <div className="p-8 text-center text-base text-emerald-700 font-medium">
            ทุกคนในรายชื่อได้ลงทะเบียนกีฬาเรียบร้อยแล้ว
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-sm font-semibold text-slate-600">
                  <th className="py-3.5 px-4 w-16 text-center">ลำดับ</th>
                  <th className="py-3.5 px-4">ชื่อ-สกุล</th>
                  <th className="py-3.5 px-4">เพศ</th>
                  <th className="py-3.5 px-4 text-right">ดำเนินการ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-base">
                {unregisteredRoster.map((person, index) => (
                  <tr key={person.name} className="hover:bg-slate-50/80 transition-colors">
                    <td className="py-3.5 px-4 text-center text-slate-400 tabular-nums">
                      {index + 1}
                    </td>
                    <td className="py-3.5 px-4 font-medium text-slate-900">{person.name}</td>
                    <td className="py-3.5 px-4 text-slate-600">{person.gender}</td>
                    <td className="py-3.5 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => onSelectUnregistered(person.name)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 text-sm font-semibold transition-colors whitespace-nowrap"
                      >
                        <UserPlus className="w-4 h-4" />
                        ลงทะเบียนให้คนนี้
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
};
