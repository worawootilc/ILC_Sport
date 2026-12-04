import React, {useMemo} from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  RefreshCw,
  Scale,
  UserPlus,
} from 'lucide-react';
import type {
  RegistrationRecord,
  RosterPerson,
  SportSummaryItem,
} from '../types/sports';

interface SummaryViewProps {
  roster: RosterPerson[];
  sportSummary: SportSummaryItem[];
  registrations: RegistrationRecord[];
  loading: boolean;
  onRefresh: () => void;
  onSelectUnregistered: (name: string) => void;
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
  sportSummary,
  registrations,
  loading,
  onRefresh,
  onSelectUnregistered,
}) => {
  const registrationLookup = useMemo(() => {
    const map = new Map<string, RegistrationRecord>();
    for (const r of registrations) {
      map.set(r.name.trim().toLowerCase(), r);
    }
    return map;
  }, [registrations]);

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
              เทียบจำนวนผู้สมัคร ชาย/หญิง และน้ำหนักรวมกับเกณฑ์กติกาของแต่ละสำนัก
            </p>
          </div>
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

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {sportSummary.map((sport) => {
            const statusText = sport['สถานะ'] ?? sport.status ?? 'ขาด';
            const badge = getStatusBadgeStyle(statusText);
            const isTugOfWar = sport.name.includes('ชักเย่อ');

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

                  {/* Separate Main & Sub lists */}
                  <div className="mt-4 pt-4 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <div className="text-sm font-semibold text-emerald-800 mb-2">
                        รายชื่อตัวจริง ({sport.mainNames.length})
                      </div>
                      {sport.mainNames.length === 0 ? (
                        <p className="text-sm text-slate-400">ยังไม่มีตัวจริง</p>
                      ) : (
                        <ol className="space-y-1.5 text-sm text-slate-700">
                          {sport.mainNames.map((playerName, idx) => {
                            const reg = registrationLookup.get(playerName.trim().toLowerCase());
                            return (
                              <li
                                key={`${playerName}-${idx}`}
                                className="flex items-baseline justify-between gap-2"
                              >
                                <span className="truncate">
                                  <span className="text-slate-400 tabular-nums mr-1.5">{idx + 1}.</span>
                                  {playerName}
                                </span>
                                {isTugOfWar && reg?.weight ? (
                                  <span className="text-xs sm:text-sm text-slate-500 tabular-nums shrink-0">
                                    {reg.weight} กก.
                                  </span>
                                ) : reg?.gender ? (
                                  <span className="text-xs sm:text-sm text-slate-400 shrink-0">
                                    {reg.gender === 'ชาย' ? 'ช' : 'ญ'}
                                  </span>
                                ) : null}
                              </li>
                            );
                          })}
                        </ol>
                      )}
                    </div>

                    <div>
                      <div className="text-sm font-semibold text-amber-800 mb-2">
                        รายชื่อสำรอง ({sport.subNames.length})
                      </div>
                      {sport.subNames.length === 0 ? (
                        <p className="text-sm text-slate-400">ยังไม่มีสำรอง</p>
                      ) : (
                        <ol className="space-y-1.5 text-sm text-slate-700">
                          {sport.subNames.map((playerName, idx) => {
                            const reg = registrationLookup.get(playerName.trim().toLowerCase());
                            return (
                              <li
                                key={`${playerName}-${idx}`}
                                className="flex items-baseline justify-between gap-2"
                              >
                                <span className="truncate">
                                  <span className="text-slate-400 tabular-nums mr-1.5">{idx + 1}.</span>
                                  {playerName}
                                </span>
                                {isTugOfWar && reg?.weight ? (
                                  <span className="text-xs sm:text-sm text-slate-500 tabular-nums shrink-0">
                                    {reg.weight} กก.
                                  </span>
                                ) : reg?.gender ? (
                                  <span className="text-xs sm:text-sm text-slate-400 shrink-0">
                                    {reg.gender === 'ชาย' ? 'ช' : 'ญ'}
                                  </span>
                                ) : null}
                              </li>
                            );
                          })}
                        </ol>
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
