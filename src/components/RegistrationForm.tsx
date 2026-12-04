import React, {useEffect, useMemo, useRef, useState} from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Info,
  Plus,
  RotateCcw,
  Scale,
  Search,
  UserCheck,
  X,
} from 'lucide-react';
import {addRosterName, submitRegistration} from '../services/sportsApi';
import type {
  ActiveRole,
  Gender,
  RegistrationRecord,
  RoleSelection,
  RosterPerson,
  SportConfig,
  SportSummaryItem,
  SportsApiResponse,
  SubstituteWillingness,
} from '../types/sports';

interface RegistrationFormProps {
  roster: RosterPerson[];
  sports: SportConfig[];
  sportSummary: SportSummaryItem[];
  registrations: RegistrationRecord[];
  loadingData: boolean;
  preselectedName: string | null;
  onClearPreselected: () => void;
  onDataUpdated: (response: SportsApiResponse) => void;
  onNavigateToSummary: () => void;
  canViewSummary?: boolean;
}

export const RegistrationForm: React.FC<RegistrationFormProps> = ({
  roster,
  sports,
  sportSummary,
  registrations,
  loadingData,
  preselectedName,
  onClearPreselected,
  onDataUpdated,
  onNavigateToSummary,
  canViewSummary = false,
}) => {
  const [selectedName, setSelectedName] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  const [dropdownOpen, setDropdownOpen] = useState(false);

  const [gender, setGender] = useState<Gender | ''>('');
  const [weight, setWeight] = useState('');
  const [roles, setRoles] = useState<Record<string, RoleSelection>>({});
  const [position, setPosition] = useState('');
  const [willingSubstitute, setWillingSubstitute] = useState<SubstituteWillingness>('ใช่');
  const [note, setNote] = useState('');

  const [expandedRules, setExpandedRules] = useState<Record<string, boolean>>({});
  const [isExistingRegistration, setIsExistingRegistration] = useState(false);

  // Add new name inline panel state
  const [showAddNameBox, setShowAddNameBox] = useState(false);
  const [newPersonName, setNewPersonName] = useState('');
  const [newPersonGender, setNewPersonGender] = useState<Gender>('ชาย');
  const [addingName, setAddingName] = useState(false);
  const [addNameError, setAddNameError] = useState<string | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const dropdownRef = useRef<HTMLDivElement>(null);
  const weightInputRef = useRef<HTMLInputElement>(null);

  const summaryMap = useMemo(() => {
    const map = new Map<string, SportSummaryItem>();
    for (const item of sportSummary) {
      map.set(item.name, item);
    }
    return map;
  }, [sportSummary]);

  const regByNameMap = useMemo(() => {
    const map = new Map<string, RegistrationRecord>();
    for (const r of registrations) {
      map.set(r.name.trim().toLowerCase(), r);
    }
    return map;
  }, [registrations]);

  // Close searchable dropdown when clicking outside
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const selectPerson = (person: RosterPerson, regsSource = registrations, sportsSource = sports) => {
    setSelectedName(person.name);
    setSearchTerm(person.name);
    setDropdownOpen(false);
    setErrorMsg(null);
    setSuccessMsg(null);

    const resolvedGender: Gender | '' =
      person.gender === 'ชาย' || person.gender === 'หญิง' ? person.gender : '';
    setGender(resolvedGender);

    const existing = regsSource.find(
      (r) => r.name.trim().toLowerCase() === person.name.trim().toLowerCase(),
    );

    if (existing) {
      setIsExistingRegistration(true);
      if (existing.gender === 'ชาย' || existing.gender === 'หญิง') {
        setGender(existing.gender);
      }
      setWeight(existing.weight !== null && existing.weight !== undefined ? String(existing.weight) : '');
      setPosition(existing.position || '');
      setWillingSubstitute(existing.substitute === 'ไม่ใช่' ? 'ไม่ใช่' : 'ใช่');
      setNote(existing.note || '');

      const nextRoles: Record<string, RoleSelection> = {};
      for (const s of sportsSource) {
        nextRoles[s.name] = existing.roles?.[s.name] ?? 'ไม่ลง';
      }
      for (const [sportName, role] of Object.entries(existing.roles || {})) {
        nextRoles[sportName] = role;
      }
      setRoles(nextRoles);
    } else {
      setIsExistingRegistration(false);
      setWeight('');
      setPosition('');
      setWillingSubstitute('ใช่');
      setNote('');
      setRoles({});
    }
  };

  useEffect(() => {
    if (!preselectedName) return;
    const found = roster.find(
      (p) => p.name.trim().toLowerCase() === preselectedName.trim().toLowerCase(),
    );
    if (found) {
      selectPerson(found);
    }
    onClearPreselected();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [preselectedName, roster]);

  const filteredRoster = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    // If searchTerm exactly equals selectedName, still show full roster when user opens dropdown to switch
    const effectiveQuery =
      selectedName && q === selectedName.trim().toLowerCase() ? '' : q;
    if (!effectiveQuery) return roster;
    return roster.filter((p) => p.name.toLowerCase().includes(effectiveQuery));
  }, [roster, searchTerm, selectedName]);

  const handleRoleChange = (sportName: string, choice: RoleSelection) => {
    setRoles((prev) => ({
      ...prev,
      [sportName]: choice,
    }));
    setErrorMsg(null);
    setSuccessMsg(null);
  };

  const toggleRule = (sportName: string) => {
    setExpandedRules((prev) => ({
      ...prev,
      [sportName]: !prev[sportName],
    }));
  };

  const handleResetForm = () => {
    setSelectedName('');
    setSearchTerm('');
    setGender('');
    setWeight('');
    setRoles({});
    setPosition('');
    setWillingSubstitute('ใช่');
    setNote('');
    setIsExistingRegistration(false);
    setErrorMsg(null);
    setSuccessMsg(null);
  };

  const handleAddNewName = async () => {
    setAddNameError(null);
    const trimmed = newPersonName.trim();
    if (!trimmed) {
      setAddNameError('กรุณากรอกชื่อ-สกุล');
      return;
    }

    setAddingName(true);
    try {
      const response = await addRosterName({
        action: 'addName',
        name: trimmed,
        gender: newPersonGender,
      });
      onDataUpdated(response);
      const addedPerson =
        response.roster.find((p) => p.name.trim().toLowerCase() === trimmed.toLowerCase()) || {
          name: trimmed,
          gender: newPersonGender,
        };
      selectPerson(addedPerson, response.registrations, response.sports);
      setNewPersonName('');
      setShowAddNameBox(false);
    } catch (err) {
      setAddNameError(err instanceof Error ? err.message : 'เพิ่มรายชื่อไม่สำเร็จ');
    } finally {
      setAddingName(false);
    }
  };

  const selectedTugOfWar = useMemo(() => {
    return Object.entries(roles).some(
      ([sportName, role]) =>
        sportName.includes('ชักเย่อ') && (role === 'ตัวจริง' || role === 'สำรอง'),
    );
  }, [roles]);

  const parsedWeight = weight.trim() === '' ? null : Number(weight);
  const isWeightValid = parsedWeight !== null && Number.isFinite(parsedWeight) && parsedWeight > 0;
  const needsWeightWarning = selectedTugOfWar && !isWeightValid;

  const selectedCounts = useMemo(() => {
    const mainList: string[] = [];
    const subList: string[] = [];
    for (const sport of sports) {
      const role = roles[sport.name] ?? 'ไม่ลง';
      if (role === 'ตัวจริง') mainList.push(sport.name);
      else if (role === 'สำรอง') subList.push(sport.name);
    }
    return {mainList, subList, total: mainList.length + subList.length};
  }, [roles, sports]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    if (!selectedName) {
      setErrorMsg('กรุณาเลือกชื่อ-สกุลจากรายการ หรือกด "+ เพิ่มชื่อใหม่"');
      return;
    }
    if (gender !== 'ชาย' && gender !== 'หญิง') {
      setErrorMsg('ไม่พบข้อมูลเพศสำหรับรายชื่อนี้ กรุณาตรวจสอบรายชื่อ');
      return;
    }
    if (selectedTugOfWar && !isWeightValid) {
      setErrorMsg('กรุณากรอกน้ำหนักโดยประมาณ (กก.) เนื่องจากเลือกกีฬาชักเย่อ (ทั้งตัวจริงและสำรอง)');
      weightInputRef.current?.focus();
      return;
    }

    const selectedRoles: Record<string, ActiveRole> = {};
    for (const [sportName, choice] of Object.entries(roles)) {
      if (choice === 'ตัวจริง' || choice === 'สำรอง') {
        selectedRoles[sportName] = choice;
      }
    }

    const selectedSports = Object.keys(selectedRoles);
    if (selectedSports.length === 0 && !isExistingRegistration) {
      setErrorMsg('กรุณาเลือกกีฬาอย่างน้อย 1 ชนิด (ตัวจริง หรือ สำรอง)');
      return;
    }

    setSubmitting(true);
    try {
      const response = await submitRegistration({
        action: 'register',
        name: selectedName,
        gender,
        weight: isWeightValid && parsedWeight !== null ? parsedWeight : '',
        roles: selectedRoles,
        sports: selectedSports,
        position: position.trim(),
        substitute: willingSubstitute,
        note: note.trim(),
      });
      onDataUpdated(response);
      setIsExistingRegistration(selectedSports.length > 0);
      setSuccessMsg(
        response.message || `บันทึกข้อมูลของ ${selectedName} เรียบร้อยแล้ว และอัปเดตสรุปผลทันที`,
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'เกิดข้อผิดพลาดในการบันทึกข้อมูล');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="grid grid-cols-1 lg:grid-cols-[1fr_340px] gap-6 items-start">
      <div className="space-y-5">
        {/* Google Form Banner Card */}
        <section className="bg-white border border-slate-200 border-t-4 border-t-indigo-600 rounded-xl p-5 sm:p-6">
          <h2 className="text-xl sm:text-2xl font-bold text-slate-900 leading-relaxed text-balance">
            ลงชื่อนักกีฬา 5 สำนัก รวมใจสานสัมพันธ์ สร้างสรรค์องค์กร : ใครลงแข่งกีฬาอะไร เลือกได้เลย!
          </h2>
          <p className="mt-2 text-base text-slate-600 leading-relaxed">
            เลือกชื่อของคุณจากรายชื่อ ตรวจสอบกติกาแต่ละกีฬา แล้วเลือกตำแหน่งตัวจริงหรือสำรองได้มากกว่า 1 ชนิดกีฬา
          </p>
        </section>

        {/* ส่วนที่ 1: ข้อมูลผู้ลงทะเบียน */}
        <section className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-100">
            <div>
              <h3 className="text-lg font-bold text-slate-900">ส่วนที่ 1: ข้อมูลผู้ลงทะเบียน</h3>
              <p className="text-sm text-slate-500 mt-0.5">
                ค้นหาชื่อจากรายชื่อบุคลากร หรือเพิ่มชื่อใหม่หากยังไม่พบในรายการ
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setShowAddNameBox((prev) => !prev);
                  setAddNameError(null);
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-sm font-semibold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 transition-colors whitespace-nowrap shrink-0"
              >
                <Plus className="w-4 h-4" />
                เพิ่มชื่อใหม่
              </button>
              {selectedName && (
                <button
                  type="button"
                  onClick={handleResetForm}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-sm font-medium text-slate-600 hover:text-slate-900 bg-slate-100 hover:bg-slate-200/70 transition-colors whitespace-nowrap shrink-0"
                >
                  <RotateCcw className="w-4 h-4" />
                  ล้างฟอร์ม
                </button>
              )}
            </div>
          </div>

          {/* Inline Add New Name Box */}
          {showAddNameBox && (
            <div className="mt-4 rounded-xl bg-slate-50 border border-slate-200 p-4 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-sm font-semibold text-slate-800">เพิ่มรายชื่อใหม่เข้าสู่ระบบ</span>
                <button
                  type="button"
                  aria-label="ปิดกล่องเพิ่มชื่อ"
                  onClick={() => setShowAddNameBox(false)}
                  className="p-1 text-slate-400 hover:text-slate-700 rounded"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-[1fr_170px_auto] gap-3 items-end">
                <div>
                  <label htmlFor="new-roster-name" className="block text-sm font-medium text-slate-700 mb-1.5">
                    ชื่อ-สกุล <span className="text-red-600">*</span>
                  </label>
                  <input
                    id="new-roster-name"
                    type="text"
                    value={newPersonName}
                    onChange={(e) => {
                      setNewPersonName(e.target.value);
                      setAddNameError(null);
                    }}
                    placeholder="กรอกชื่อ-นามสกุล"
                    className="w-full h-11 px-3.5 rounded-lg border border-slate-300 bg-white text-base text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-600/20 focus:border-indigo-600"
                  />
                </div>
                <div>
                  <span className="block text-sm font-medium text-slate-700 mb-1.5">เพศ</span>
                  <div className="grid grid-cols-2 gap-1 p-1 bg-slate-200/70 rounded-lg h-11">
                    {(['ชาย', 'หญิง'] as const).map((g) => (
                      <button
                        key={g}
                        type="button"
                        onClick={() => setNewPersonGender(g)}
                        className={`rounded-md text-sm font-medium transition-colors ${
                          newPersonGender === g
                            ? 'bg-white text-slate-900 shadow-xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        {g}
                      </button>
                    ))}
                  </div>
                </div>
                <button
                  type="button"
                  disabled={addingName}
                  onClick={() => void handleAddNewName()}
                  className="h-11 px-4 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:bg-indigo-400 text-white text-sm font-semibold transition-colors whitespace-nowrap shrink-0"
                >
                  {addingName ? 'กำลังบันทึก...' : 'บันทึกชื่อ'}
                </button>
              </div>
              {addNameError && (
                <p className="text-sm text-red-600 flex items-center gap-1.5">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  {addNameError}
                </p>
              )}
            </div>
          )}

          {isExistingRegistration && selectedName && (
            <div className="mt-4 flex items-start gap-2.5 rounded-lg bg-sky-50 border border-sky-200 px-4 py-3 text-sm sm:text-base text-sky-900">
              <UserCheck className="w-5 h-5 text-sky-700 mt-0.5 shrink-0" />
              <span>
                <strong className="font-semibold">คุณลงทะเบียนแล้ว แก้ไขได้</strong> — ดึงข้อมูลเดิมของ{' '}
                {selectedName} มาแสดงในฟอร์มเรียบร้อย
              </span>
            </div>
          )}

          <div className="mt-5 grid grid-cols-1 md:grid-cols-2 gap-5">
            {/* Searchable Roster Dropdown */}
            <div ref={dropdownRef} className="relative md:col-span-2">
              <label htmlFor="roster-search" className="block text-base font-medium text-slate-800 mb-1.5">
                ชื่อ-สกุล <span className="text-red-600">*</span>
              </label>
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="roster-search"
                  type="text"
                  role="combobox"
                  aria-expanded={dropdownOpen}
                  aria-controls="roster-listbox"
                  value={searchTerm}
                  onFocus={() => setDropdownOpen(true)}
                  onChange={(e) => {
                    const val = e.target.value;
                    setSearchTerm(val);
                    setDropdownOpen(true);
                    if (selectedName && val !== selectedName) {
                      setSelectedName('');
                      setGender('');
                      setIsExistingRegistration(false);
                    }
                  }}
                  placeholder={loadingData ? 'กำลังโหลดรายชื่อ...' : 'พิมพ์ค้นหาหรือคลิกเพื่อเลือกชื่อ-สกุล...'}
                  className="w-full h-12 pl-10 pr-10 rounded-lg border border-slate-300 bg-white text-base text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-600/20 focus:border-indigo-600"
                />
                <button
                  type="button"
                  aria-label="เปิดปิดรายการชื่อ"
                  onClick={() => setDropdownOpen((o) => !o)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 text-slate-400 hover:text-slate-700"
                >
                  <ChevronDown className="w-5 h-5" />
                </button>
              </div>

              {dropdownOpen && (
                <ul
                  id="roster-listbox"
                  role="listbox"
                  className="absolute z-20 mt-1.5 w-full max-h-72 overflow-y-auto bg-white border border-slate-200 rounded-xl shadow-lg divide-y divide-slate-100"
                >
                  {filteredRoster.length === 0 ? (
                    <li className="px-4 py-3 text-sm text-slate-500 flex items-center justify-between gap-2">
                      <span>ไม่พบชื่อ "{searchTerm}" ในรายชื่อ</span>
                      <button
                        type="button"
                        onClick={() => {
                          setDropdownOpen(false);
                          setNewPersonName(searchTerm.trim());
                          setShowAddNameBox(true);
                        }}
                        className="text-indigo-700 font-semibold hover:underline whitespace-nowrap"
                      >
                        + เพิ่มชื่อนี้
                      </button>
                    </li>
                  ) : (
                    filteredRoster.map((person) => {
                      const isPicked = selectedName === person.name;
                      const isReg = regByNameMap.has(person.name.trim().toLowerCase());
                      return (
                        <li key={person.name} role="option" aria-selected={isPicked}>
                          <button
                            type="button"
                            onClick={() => selectPerson(person)}
                            className={`w-full text-left px-4 py-3 text-base flex items-center justify-between gap-3 transition-colors ${
                              isPicked ? 'bg-indigo-50 text-indigo-950 font-medium' : 'hover:bg-slate-50 text-slate-800'
                            }`}
                          >
                            <span className="flex items-center gap-2 min-w-0">
                              {isPicked && <Check className="w-4 h-4 text-indigo-600 shrink-0" />}
                              <span className="truncate">{person.name}</span>
                            </span>
                            <span className="text-sm text-slate-500 whitespace-nowrap shrink-0">
                              {person.gender}
                              {isReg && (
                                <span className="ml-2 text-emerald-700 font-medium">· ลงแล้ว</span>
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

            {/* Read-only Gender */}
            <div>
              <span className="block text-base font-medium text-slate-800 mb-1.5">
                เพศ (จากรายชื่อ)
              </span>
              <div
                aria-readonly="true"
                className="h-12 px-3.5 rounded-lg border border-slate-200 bg-slate-100/80 text-base flex items-center justify-between text-slate-700"
              >
                <span className={gender ? 'font-medium text-slate-900' : 'text-slate-400'}>
                  {gender || 'เลือกชื่อ-สกุลเพื่อแสดงเพศอัตโนมัติ'}
                </span>
                <span className="text-xs text-slate-400">อ่านอย่างเดียว</span>
              </div>
            </div>

            {/* Weight (required only when ชักเย่อ is selected) */}
            <div>
              <label
                htmlFor="reg-weight"
                className="flex items-center justify-between text-base font-medium text-slate-800 mb-1.5"
              >
                <span>
                  น้ำหนักโดยประมาณ (กก.)
                  {selectedTugOfWar && <span className="text-red-600 ml-1">*</span>}
                </span>
                {selectedTugOfWar && (
                  <span className="text-sm font-medium text-amber-700">บังคับสำหรับชักเย่อ</span>
                )}
              </label>
              <input
                ref={weightInputRef}
                id="reg-weight"
                type="number"
                min={20}
                max={250}
                step="0.1"
                value={weight}
                onChange={(e) => {
                  setWeight(e.target.value);
                  setErrorMsg(null);
                }}
                placeholder={
                  selectedTugOfWar ? 'จำเป็นต้องกรอก (เช่น 65)' : 'กรอกเฉพาะเมื่อลงชักเย่อ'
                }
                className={`w-full h-12 px-3.5 rounded-lg border text-base tabular-nums placeholder:text-slate-400 focus:outline-none focus:ring-2 transition-colors ${
                  needsWeightWarning
                    ? 'border-red-400 bg-red-50/40 text-slate-900 focus:ring-red-500/20 focus:border-red-500'
                    : 'border-slate-300 bg-white text-slate-900 focus:ring-indigo-600/20 focus:border-indigo-600'
                }`}
              />
              {needsWeightWarning && (
                <p className="mt-1.5 text-sm text-red-600 flex items-center gap-1.5">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  กรุณากรอกน้ำหนักเมื่อเลือกชักเย่อ (ทั้งตัวจริงและสำรอง)
                </p>
              )}
            </div>
          </div>
        </section>

        {/* ส่วนที่ 2: เลือกกีฬา */}
        <section className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6">
          <div className="pb-4 border-b border-slate-100">
            <h3 className="text-lg font-bold text-slate-900">ส่วนที่ 2: เลือกกีฬา (เลือกได้หลายชนิด)</h3>
            <p className="text-sm text-slate-500 mt-0.5">
              กดเลือกสถานะ ไม่ลง / ตัวจริง / สำรอง พร้อมกดดูกติกาย่อใต้แต่ละกีฬาได้
            </p>
          </div>

          <div className="divide-y divide-slate-100">
            {sports.map((sport) => {
              const summary = summaryMap.get(sport.name);
              const mainCount = summary?.mainCount ?? 0;
              const subCount = summary?.subCount ?? 0;
              const isMainFull = mainCount >= sport.main;
              const currentChoice: RoleSelection = roles[sport.name] ?? 'ไม่ลง';
              const isExpanded = Boolean(expandedRules[sport.name]);
              const isTugOfWar = sport.name.includes('ชักเย่อ');

              return (
                <div key={sport.name} className="py-5 first:pt-5 last:pb-1">
                  <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-1">
                        <h4 className="text-lg font-bold text-slate-900">{sport.name}</h4>
                        {sport.host && (
                          <span className="text-sm text-slate-500">({sport.host})</span>
                        )}
                      </div>

                      <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
                        <span className="font-semibold text-slate-700 tabular-nums">
                          ตัวจริง {mainCount}/{sport.main}
                          <span className="mx-1.5 text-slate-300" aria-hidden="true">
                            ·
                          </span>
                          สำรอง {subCount}/{sport.sub}
                        </span>
                        {sport.rule && (
                          <span className="text-slate-500">· {sport.rule}</span>
                        )}
                      </div>

                      {isMainFull && (
                        <p className="mt-2 inline-flex items-center gap-1.5 text-sm font-medium text-amber-700">
                          <AlertTriangle className="w-4 h-4 shrink-0" />
                          ตัวจริงครบแล้ว แนะนำให้ลงเป็นสำรอง
                        </p>
                      )}

                      {isTugOfWar &&
                        (currentChoice === 'ตัวจริง' || currentChoice === 'สำรอง') &&
                        !isWeightValid && (
                          <p className="mt-2 flex items-center gap-2 text-sm font-medium text-red-600">
                            <Scale className="w-4 h-4 shrink-0" />
                            <span>กรุณากรอกน้ำหนักในส่วนที่ 1 เพื่อสมัครชักเย่อ</span>
                            <button
                              type="button"
                              onClick={() => weightInputRef.current?.focus()}
                              className="underline hover:text-red-800 whitespace-nowrap"
                            >
                              ไปกรอกน้ำหนัก
                            </button>
                          </p>
                        )}
                    </div>

                    {/* Segmented 3-way control */}
                    <div
                      role="group"
                      aria-label={`เลือกสถานะ ${sport.name}`}
                      className="grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-lg shrink-0 w-full md:w-[290px]"
                    >
                      {(['ไม่ลง', 'ตัวจริง', 'สำรอง'] as const).map((option) => {
                        const isSelected = currentChoice === option;
                        let activeStyle = 'text-slate-600 hover:text-slate-900';
                        if (isSelected) {
                          if (option === 'ตัวจริง') {
                            activeStyle = 'bg-emerald-600 text-white shadow-xs';
                          } else if (option === 'สำรอง') {
                            activeStyle = 'bg-amber-500 text-white shadow-xs';
                          } else {
                            activeStyle = 'bg-white text-slate-900 shadow-xs';
                          }
                        }
                        return (
                          <button
                            key={option}
                            type="button"
                            aria-pressed={isSelected}
                            onClick={() => handleRoleChange(sport.name, option)}
                            className={`min-h-[44px] px-3 py-2 text-sm font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${activeStyle}`}
                          >
                            {option}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Collapsible short rules */}
                  {sport.details && sport.details.length > 0 && (
                    <div className="mt-3">
                      <button
                        type="button"
                        aria-expanded={isExpanded}
                        onClick={() => toggleRule(sport.name)}
                        className="inline-flex items-center gap-1.5 text-sm font-medium text-indigo-700 hover:text-indigo-900 transition-colors"
                      >
                        <Info className="w-4 h-4" />
                        <span>{isExpanded ? 'ซ่อนกติกาย่อ' : 'ดูกติกาย่อ'}</span>
                        {isExpanded ? (
                          <ChevronUp className="w-4 h-4" />
                        ) : (
                          <ChevronDown className="w-4 h-4" />
                        )}
                      </button>

                      {isExpanded && (
                        <ul className="mt-2.5 rounded-lg bg-slate-50 border border-slate-200/80 px-4 py-3.5 space-y-2 text-sm text-slate-700 list-disc list-inside leading-relaxed">
                          {sport.details.map((line, idx) => (
                            <li key={idx}>{line}</li>
                          ))}
                        </ul>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>

        {/* ส่วนที่ 3: ข้อมูลเพิ่มเติม */}
        <section className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6">
          <div className="pb-4 border-b border-slate-100">
            <h3 className="text-lg font-bold text-slate-900">ส่วนที่ 3: ข้อมูลเพิ่มเติม</h3>
          </div>

          <div className="mt-4 space-y-5">
            <div>
              <label htmlFor="reg-position" className="block text-base font-medium text-slate-800 mb-1.5">
                ตำแหน่งที่สนใจ (ไม่บังคับ)
              </label>
              <input
                id="reg-position"
                type="text"
                value={position}
                onChange={(e) => setPosition(e.target.value)}
                placeholder="เช่น ผู้ถือตะกร้า, ตัวเซต, ท้ายเชือก"
                className="w-full h-12 px-3.5 rounded-lg border border-slate-300 bg-white text-base text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-600/20 focus:border-indigo-600"
              />
            </div>

            <div>
              <span className="block text-base font-medium text-slate-800 mb-1.5">
                ยินดีเป็นตัวสำรองหรือลงแทนในกีฬาอื่นหากคนไม่ครบ
              </span>
              <div
                role="group"
                aria-label="ยินดีเป็นตัวสำรอง"
                className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg max-w-xs h-12"
              >
                {(['ใช่', 'ไม่ใช่'] as const).map((option) => (
                  <button
                    key={option}
                    type="button"
                    aria-pressed={willingSubstitute === option}
                    onClick={() => setWillingSubstitute(option)}
                    className={`rounded-md text-base font-medium transition-colors ${
                      willingSubstitute === option
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {option}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label htmlFor="reg-note" className="block text-base font-medium text-slate-800 mb-1.5">
                หมายเหตุ (ไม่บังคับ)
              </label>
              <input
                id="reg-note"
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="เช่น สะดวกช่วงเช้า หรือข้อจำกัดด้านสุขภาพ"
                className="w-full h-12 px-3.5 rounded-lg border border-slate-300 bg-white text-base text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-600/20 focus:border-indigo-600"
              />
            </div>
          </div>
        </section>

        {errorMsg && (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-xl bg-red-50 border border-red-200 px-4 py-3.5 text-base text-red-800"
          >
            <AlertTriangle className="w-5 h-5 text-red-600 mt-0.5 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {successMsg && (
          <div
            role="status"
            className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-3.5 text-base text-emerald-900"
          >
            <div className="flex items-start gap-2.5">
              <CheckCircle2 className="w-5 h-5 text-emerald-600 mt-0.5 shrink-0" />
              <span>{successMsg}</span>
            </div>
            {canViewSummary && (
              <button
                type="button"
                onClick={onNavigateToSummary}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-white border border-emerald-200 text-sm font-semibold text-emerald-800 hover:bg-emerald-100/50 transition-colors whitespace-nowrap shrink-0"
              >
                ดูหน้าสรุปผล
                <ArrowRight className="w-4 h-4" />
              </button>
            )}
          </div>
        )}

        <div className="flex items-center justify-end gap-3 pt-1">
          <button
            type="submit"
            disabled={submitting || loadingData}
            className="w-full sm:w-auto min-h-[48px] px-8 py-3 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:bg-slate-400 text-white text-base font-semibold transition-colors whitespace-nowrap"
          >
            {submitting
              ? 'กำลังบันทึก...'
              : isExistingRegistration
                ? 'บันทึกการแก้ไขข้อมูล'
                : 'ส่งแบบฟอร์มลงทะเบียน'}
          </button>
        </div>
      </div>

      {/* Desktop Sticky Preview Sidebar */}
      <aside className="bg-white border border-slate-200 rounded-xl p-5 lg:sticky lg:top-20 space-y-4">
        <h3 className="text-base font-bold text-slate-900">สรุปข้อมูลที่จะบันทึก</h3>
        <div className="pt-3 border-t border-slate-100 space-y-3 text-sm sm:text-[15px]">
          <div className="flex items-center justify-between gap-2">
            <span className="text-slate-500">ชื่อ-สกุล</span>
            <span className="font-medium text-slate-900 truncate max-w-[185px]">
              {selectedName || 'ยังไม่เลือก'}
            </span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-slate-500">เพศ</span>
            <span className="font-medium text-slate-900">{gender || '-'}</span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-slate-500">น้ำหนัก</span>
            <span className="font-medium text-slate-900 tabular-nums">
              {isWeightValid ? `${parsedWeight} กก.` : selectedTugOfWar ? 'จำเป็นต้องกรอก' : '-'}
            </span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-slate-500">กีฬาที่เลือก</span>
            <span className="font-semibold text-indigo-700 tabular-nums">
              {selectedCounts.total} ชนิด
            </span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-slate-500">ยินดีเป็นสำรอง</span>
            <span className="font-medium text-slate-900">{willingSubstitute}</span>
          </div>
        </div>

        {(selectedCounts.mainList.length > 0 || selectedCounts.subList.length > 0) && (
          <div className="pt-3 border-t border-slate-100 space-y-2.5 text-sm">
            {selectedCounts.mainList.length > 0 && (
              <div>
                <div className="font-semibold text-emerald-800 mb-0.5">
                  ตัวจริง ({selectedCounts.mainList.length})
                </div>
                <p className="text-slate-700 leading-relaxed">{selectedCounts.mainList.join(', ')}</p>
              </div>
            )}
            {selectedCounts.subList.length > 0 && (
              <div>
                <div className="font-semibold text-amber-800 mb-0.5">
                  สำรอง ({selectedCounts.subList.length})
                </div>
                <p className="text-slate-700 leading-relaxed">{selectedCounts.subList.join(', ')}</p>
              </div>
            )}
          </div>
        )}
      </aside>
    </form>
  );
};
