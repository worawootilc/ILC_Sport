import React, {useMemo, useState} from 'react';
import {Check, Download, Edit3, Search, Trash2} from 'lucide-react';
import type {PersonSummaryItem, SportConfig} from '../types/sports';

interface PersonSummaryViewProps {
  personSummary: PersonSummaryItem[];
  sports: SportConfig[];
  loading: boolean;
  canDelete: boolean;
  onEditPerson: (name: string) => void;
  onDeletePerson: (name: string) => Promise<void>;
}

type StatusFilter = 'all' | 'registered' | 'unregistered';

const DEFAULT_SPORT_COLUMNS = [
  'เดินผลัดกระสอบวิบาก',
  'แชร์บอล 4 ทีม',
  'วอลเลย์บอลยักษ์',
  'ชักเย่อ',
];

function escapeCsvCell(value: string | number): string {
  const str = String(value ?? '');
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export const PersonSummaryView: React.FC<PersonSummaryViewProps> = ({
  personSummary,
  sports,
  loading,
  canDelete,
  onEditPerson,
  onDeletePerson,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [confirmDeleteName, setConfirmDeleteName] = useState<string | null>(null);
  const [deletingName, setDeletingName] = useState<string | null>(null);

  const sportColumns = useMemo(() => {
    if (sports.length > 0) return sports.map((s) => s.name);
    return DEFAULT_SPORT_COLUMNS;
  }, [sports]);

  const countsByFilter = useMemo(() => {
    let registered = 0;
    let unregistered = 0;
    for (const p of personSummary) {
      if (p.status === 'ลงทะเบียนแล้ว') registered++;
      else unregistered++;
    }
    return {all: personSummary.length, registered, unregistered};
  }, [personSummary]);

  const filteredRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return personSummary.filter((p) => {
      if (statusFilter === 'registered' && p.status !== 'ลงทะเบียนแล้ว') return false;
      if (statusFilter === 'unregistered' && p.status !== 'ยังไม่ลงทะเบียน') return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.mainSports.join(' ').toLowerCase().includes(q) ||
        p.subSports.join(' ').toLowerCase().includes(q)
      );
    });
  }, [personSummary, statusFilter, searchQuery]);

  // Footer totals: count of ✓ per sport split by ชาย / หญิง
  const footerTotals = useMemo(() => {
    const totals: Record<string, {total: number; male: number; female: number}> = {};
    for (const sportName of sportColumns) {
      totals[sportName] = {total: 0, male: 0, female: 0};
    }
    for (const person of filteredRows) {
      for (const sportName of sportColumns) {
        const val = person.sportValues[sportName] ?? '';
        if (val === '✓' || val === 'ตัวจริง') {
          totals[sportName].total++;
          if (person.gender === 'ชาย') totals[sportName].male++;
          else if (person.gender === 'หญิง') totals[sportName].female++;
        }
      }
    }
    return totals;
  }, [filteredRows, sportColumns]);

  const handleDownloadCsv = () => {
    const headers = [
      'ชื่อ-สกุล',
      'เพศ',
      'สถานะ',
      'น้ำหนัก (กก.)',
      ...sportColumns,
      'จำนวนกีฬาที่ลง',
      '✓ ตัวจริง',
      'สำรอง',
      'ตัวจริง (กีฬา)',
      'สำรอง (กีฬา)',
      'ยินดีเป็นตัวสำรอง',
    ];

    const rows = filteredRows.map((p) => [
      p.name,
      p.gender || '-',
      p.status,
      p.weight ?? '-',
      ...sportColumns.map((col) => p.sportValues[col] || '-'),
      p.totalSports,
      p.mainCount,
      p.subCount,
      p.mainSports.join('; ') || '-',
      p.subSports.join('; ') || '-',
      p.substitute || '-',
    ]);

    const summaryRow = [
      'รวม ✓ ตัวจริง (ชาย/หญิง)',
      '',
      '',
      '',
      ...sportColumns.map((col) => {
        const t = footerTotals[col];
        return `${t.total} (ช ${t.male} / ญ ${t.female})`;
      }),
      filteredRows.reduce((s, r) => s + r.totalSports, 0),
      filteredRows.reduce((s, r) => s + r.mainCount, 0),
      filteredRows.reduce((s, r) => s + r.subCount, 0),
      '',
      '',
      '',
    ];

    const csvLines = [
      headers.map(escapeCsvCell).join(','),
      ...rows.map((r) => r.map(escapeCsvCell).join(',')),
      summaryRow.map(escapeCsvCell).join(','),
    ].join('\r\n');

    const blob = new Blob(['\uFEFF' + csvLines], {type: 'text/csv;charset=utf-8;'});
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `person-summary-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleConfirmDelete = async (name: string) => {
    setDeletingName(name);
    try {
      await onDeletePerson(name);
      setConfirmDeleteName(null);
    } finally {
      setDeletingName(null);
    }
  };

  if (loading && personSummary.length === 0) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
        {[1, 2, 3, 4, 5].map((i) => (
          <div key={i} className="h-10 rounded bg-slate-100 animate-pulse" />
        ))}
      </div>
    );
  }

  return (
    <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
      {/* Toolbar */}
      <div className="p-5 border-b border-slate-200 flex flex-col xl:flex-row xl:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900">
            ตารางสรุปรายคน ({personSummary.length} คน)
          </h2>
          <p className="text-sm text-slate-500 mt-0.5">
            แสดงรายชื่อทุกคนในระบบจาก personSummary · แถวสีแดงอ่อนคือผู้ที่ยังไม่ลงทะเบียน
          </p>
        </div>

        <div className="flex flex-col sm:flex-row flex-wrap items-stretch sm:items-center gap-3">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="ค้นหาชื่อ-สกุล..."
              className="h-11 pl-10 pr-3.5 w-full sm:w-56 rounded-lg border border-slate-300 bg-white text-base text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-600/20 focus:border-indigo-600"
            />
          </div>

          <div
            role="group"
            aria-label="กรองสถานะการลงทะเบียน"
            className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto"
          >
            {(
              [
                {id: 'all', label: `ทั้งหมด (${countsByFilter.all})`},
                {id: 'registered', label: `ลงทะเบียนแล้ว (${countsByFilter.registered})`},
                {id: 'unregistered', label: `ยังไม่ลงทะเบียน (${countsByFilter.unregistered})`},
              ] as const
            ).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setStatusFilter(item.id)}
                className={`px-3.5 py-2 text-sm font-medium rounded-md transition-colors whitespace-nowrap shrink-0 tabular-nums ${
                  statusFilter === item.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={handleDownloadCsv}
            disabled={filteredRows.length === 0}
            className="inline-flex items-center justify-center gap-2 h-11 px-4 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:bg-slate-300 text-white text-sm font-semibold transition-colors whitespace-nowrap shrink-0"
          >
            <Download className="w-4 h-4" />
            ดาวน์โหลด CSV
          </button>
        </div>
      </div>

      {/* Horizontal scroll table with sticky name column on mobile */}
      {filteredRows.length === 0 ? (
        <div className="py-12 px-6 text-center text-base text-slate-500">
          ไม่พบรายชื่อที่ตรงกับเงื่อนไขการค้นหา
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-sm font-semibold text-slate-700">
                <th className="sticky left-0 z-20 bg-slate-50 py-3.5 px-4 whitespace-nowrap shadow-[1px_0_0_0_rgba(226,232,240,1)]">
                  ชื่อ-สกุล
                </th>
                <th className="py-3.5 px-3 whitespace-nowrap">เพศ</th>
                <th className="py-3.5 px-3 whitespace-nowrap">สถานะ</th>
                <th className="py-3.5 px-3 text-right whitespace-nowrap">น้ำหนัก</th>
                {sportColumns.map((sportName) => (
                  <th key={sportName} className="py-3.5 px-3 text-center whitespace-nowrap">
                    {sportName}
                  </th>
                ))}
                <th className="py-3.5 px-3 text-center whitespace-nowrap">จำนวนกีฬาที่ลง</th>
                <th className="py-3.5 px-3 text-center whitespace-nowrap">✓ ตัวจริง</th>
                <th className="py-3.5 px-3 text-center whitespace-nowrap">สำรอง</th>
                <th className="py-3.5 px-4 whitespace-nowrap">ตัวจริง (กีฬา)</th>
                <th className="py-3.5 px-4 whitespace-nowrap">สำรอง (กีฬา)</th>
                <th className="py-3.5 px-3 text-center whitespace-nowrap">ยินดีเป็นตัวสำรอง</th>
                <th className="py-3.5 px-4 text-right whitespace-nowrap">จัดการ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/70 text-base">
              {filteredRows.map((person) => {
                const isUnregistered = person.status === 'ยังไม่ลงทะเบียน';
                const rowBg = isUnregistered ? 'bg-red-50/90 hover:bg-red-100/70' : 'bg-white hover:bg-slate-50';
                const stickyBg = isUnregistered ? 'bg-red-50' : 'bg-white';
                const isConfirming = confirmDeleteName === person.name;

                return (
                  <tr key={person.name} className={`transition-colors ${rowBg}`}>
                    <td
                      className={`sticky left-0 z-10 py-3.5 px-4 font-medium text-slate-900 whitespace-nowrap shadow-[1px_0_0_0_rgba(226,232,240,1)] ${stickyBg}`}
                    >
                      {person.name}
                    </td>
                    <td className="py-3.5 px-3 text-slate-700 whitespace-nowrap">
                      {person.gender || '-'}
                    </td>
                    <td className="py-3.5 px-3 whitespace-nowrap">
                      <span
                        className={`text-sm font-semibold ${
                          isUnregistered ? 'text-red-700' : 'text-emerald-700'
                        }`}
                      >
                        {person.status}
                      </span>
                    </td>
                    <td className="py-3.5 px-3 text-right text-slate-700 tabular-nums whitespace-nowrap">
                      {person.weight ? `${person.weight} กก.` : '-'}
                    </td>

                    {sportColumns.map((sportName) => {
                      const val = person.sportValues[sportName] ?? '';
                      return (
                        <td key={sportName} className="py-3.5 px-3 text-center whitespace-nowrap">
                          {val === '✓' || val === 'ตัวจริง' ? (
                            <span
                              title="ตัวจริง"
                              aria-label="ตัวจริง"
                              className="inline-flex items-center justify-center w-7 h-7 rounded-full bg-emerald-100 text-emerald-700"
                            >
                              <Check className="w-4 h-4 stroke-[2.5]" />
                            </span>
                          ) : val === 'สำรอง' ? (
                            <span className="inline-flex items-center px-2.5 py-0.5 rounded bg-amber-100 text-amber-800 border border-amber-200 text-xs font-semibold">
                              สำรอง
                            </span>
                          ) : (
                            <span className="text-slate-300">-</span>
                          )}
                        </td>
                      );
                    })}

                    <td className="py-3.5 px-3 text-center font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                      {person.totalSports}
                    </td>
                    <td className="py-3.5 px-3 text-center whitespace-nowrap">
                      {person.mainCount > 0 ? (
                        <span className="inline-flex items-center justify-center px-2.5 py-1 rounded-md bg-emerald-100 text-emerald-800 border border-emerald-200 text-sm font-semibold tabular-nums">
                          ✓ ตัวจริง ({person.mainCount})
                        </span>
                      ) : (
                        <span className="text-sm text-slate-400">-</span>
                      )}
                    </td>
                    <td className="py-3.5 px-3 text-center whitespace-nowrap">
                      {person.subCount > 0 ? (
                        <span className="inline-flex items-center justify-center px-2.5 py-1 rounded-md bg-amber-100 text-amber-800 border border-amber-200 text-sm font-semibold tabular-nums">
                          สำรอง ({person.subCount})
                        </span>
                      ) : (
                        <span className="text-sm text-slate-400">-</span>
                      )}
                    </td>
                    <td className="py-3.5 px-4 text-sm text-slate-700 min-w-[170px]">
                      {person.mainSports.length > 0 ? person.mainSports.join(', ') : '-'}
                    </td>
                    <td className="py-3.5 px-4 text-sm text-slate-600 min-w-[150px]">
                      {person.subSports.length > 0 ? person.subSports.join(', ') : '-'}
                    </td>
                    <td className="py-3.5 px-3 text-center text-sm text-slate-700 whitespace-nowrap">
                      {person.substitute || '-'}
                    </td>
                    <td className="py-3.5 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => onEditPerson(person.name)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-sm font-medium text-slate-700 hover:text-slate-900 bg-slate-100 hover:bg-slate-200/80 transition-colors"
                        >
                          <Edit3 className="w-4 h-4" />
                          {isUnregistered ? 'ลงทะเบียน' : 'แก้ไข'}
                        </button>
                        {canDelete && !isUnregistered && (
                          isConfirming ? (
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                disabled={deletingName === person.name}
                                onClick={() => handleConfirmDelete(person.name)}
                                className="px-2.5 py-1.5 rounded-md text-sm font-semibold bg-red-600 text-white hover:bg-red-700"
                              >
                                ยืนยัน
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteName(null)}
                                className="px-2.5 py-1.5 rounded-md text-sm font-medium text-slate-600 hover:bg-slate-100"
                              >
                                ยกเลิก
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              aria-label={`ยกเลิกลงทะเบียน ${person.name}`}
                              onClick={() => setConfirmDeleteName(person.name)}
                              className="p-2 rounded-md text-slate-400 hover:text-red-600 hover:bg-red-100/70 transition-colors"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>

            {/* Footer Total Row */}
            <tfoot>
              <tr className="border-t-2 border-slate-200 bg-slate-50 text-sm font-semibold text-slate-800">
                <td className="sticky left-0 z-10 bg-slate-50 py-3.5 px-4 whitespace-nowrap shadow-[1px_0_0_0_rgba(226,232,240,1)]">
                  รวม ✓ ตัวจริง (ชาย / หญิง)
                </td>
                <td className="py-3.5 px-3" />
                <td className="py-3.5 px-3" />
                <td className="py-3.5 px-3" />
                {sportColumns.map((sportName) => {
                  const stat = footerTotals[sportName];
                  return (
                    <td key={sportName} className="py-3.5 px-3 text-center whitespace-nowrap tabular-nums">
                      <div className="text-emerald-700 font-bold">✓ {stat.total} คน</div>
                      <div className="text-xs font-normal text-slate-500 mt-0.5">
                        ช {stat.male} · ญ {stat.female}
                      </div>
                    </td>
                  );
                })}
                <td className="py-3.5 px-3 text-center tabular-nums">
                  {filteredRows.reduce((s, r) => s + r.totalSports, 0)}
                </td>
                <td className="py-3.5 px-3 text-center tabular-nums text-emerald-700">
                  {filteredRows.reduce((s, r) => s + r.mainCount, 0)}
                </td>
                <td className="py-3.5 px-3 text-center tabular-nums text-amber-700">
                  {filteredRows.reduce((s, r) => s + r.subCount, 0)}
                </td>
                <td colSpan={4} className="py-3.5 px-4" />
              </tr>
            </tfoot>
          </table>
        </div>
      )}
    </section>
  );
};
