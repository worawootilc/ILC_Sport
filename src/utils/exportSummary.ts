import * as XLSX from 'xlsx';
import {buildOrderedSportLineup, type SportLineupsMap} from './sportLineup';
import type {
  PersonSummaryItem,
  RegistrationRecord,
  RosterPerson,
  SportConfig,
  SportSummaryItem,
} from '../types/sports';

const DEFAULT_SPORT_COLUMNS = [
  'เดินผลัดกระสอบวิบาก',
  'แชร์บอล 4 ทีม',
  'วอลเลย์บอลยักษ์',
  'ชักเย่อ',
];

export function escapeCsvCell(value: string | number): string {
  const str = String(value ?? '');
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function triggerFileDownload(content: string, mimeType: string, filename: string): void {
  const blob = new Blob([content], {type: mimeType});
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

function buildLookupMaps(
  roster: RosterPerson[],
  registrations: RegistrationRecord[],
  personSummary: PersonSummaryItem[],
) {
  const regMap = new Map<string, RegistrationRecord>();
  for (const r of registrations) {
    regMap.set(r.name.trim().toLowerCase(), r);
  }
  const rosterMap = new Map<string, RosterPerson>();
  for (const p of roster) {
    rosterMap.set(p.name.trim().toLowerCase(), p);
  }
  const personMap = new Map<string, PersonSummaryItem>();
  for (const p of personSummary) {
    personMap.set(p.name.trim().toLowerCase(), p);
  }
  return {regMap, rosterMap, personMap};
}

function autoFitColumns(rows: Array<Array<string | number>>): XLSX.ColInfo[] {
  const maxLengths: number[] = [];
  for (const row of rows) {
    row.forEach((cell, idx) => {
      const text = String(cell ?? '');
      const len = Math.max(8, Math.min(48, text.length + 4));
      if (!maxLengths[idx] || len > maxLengths[idx]) {
        maxLengths[idx] = len;
      }
    });
  }
  return maxLengths.map((wch) => ({wch}));
}

function buildPersonMatrixRows(
  rows: PersonSummaryItem[],
  sports: SportConfig[],
): Array<Array<string | number>> {
  const sportColumns = sports.length > 0 ? sports.map((s) => s.name) : DEFAULT_SPORT_COLUMNS;
  const footerTotals: Record<string, {total: number; male: number; female: number}> = {};
  for (const sportName of sportColumns) {
    footerTotals[sportName] = {total: 0, male: 0, female: 0};
  }
  for (const person of rows) {
    for (const sportName of sportColumns) {
      const val = person.sportValues[sportName] ?? '';
      if (val === '✓' || val === 'ตัวจริง') {
        footerTotals[sportName].total++;
        if (person.gender === 'ชาย') footerTotals[sportName].male++;
        else if (person.gender === 'หญิง') footerTotals[sportName].female++;
      }
    }
  }

  const headers: Array<string | number> = [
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

  const dataRows: Array<Array<string | number>> = rows.map((p) => [
    p.name,
    p.gender || '-',
    p.status,
    p.weight ?? '-',
    ...sportColumns.map((col) => p.sportValues[col] || '-'),
    p.totalSports,
    p.mainCount,
    p.subCount,
    p.mainSports.join(', ') || '-',
    p.subSports.join(', ') || '-',
    p.substitute || '-',
  ]);

  const summaryRow: Array<string | number> = [
    'รวม ✓ ตัวจริง (ชาย/หญิง)',
    '',
    '',
    '',
    ...sportColumns.map((col) => {
      const t = footerTotals[col];
      return `${t.total} (ช ${t.male} / ญ ${t.female})`;
    }),
    rows.reduce((s, r) => s + r.totalSports, 0),
    rows.reduce((s, r) => s + r.mainCount, 0),
    rows.reduce((s, r) => s + r.subCount, 0),
    '',
    '',
    '',
  ];

  return [headers, ...dataRows, summaryRow];
}

export interface LineupBlockMetadata {
  sportName: string;
  titleRowIndex: number;
  bodyStartRowIndex: number;
  bodyEndRowIndex: number; // exclusive
  subTitleRowIndex?: number;
  subStartRowIndex?: number;
  subEndRowIndex?: number; // exclusive
}

export interface SummarySheetDatasets {
  lineupRows: Array<Array<string | number>>;
  lineupBlocks: LineupBlockMetadata[];
  overviewRows: Array<Array<string | number>>;
  personRows: Array<Array<string | number>>;
  unregisteredRows: Array<Array<string | number>>;
  registeredAthleteRowCount: number;
  unregisteredCount: number;
}

export function buildSummarySheetDatasets(
  sportSummary: SportSummaryItem[],
  roster: RosterPerson[],
  registrations: RegistrationRecord[],
  personSummary: PersonSummaryItem[],
  sports: SportConfig[],
  sportLineups?: SportLineupsMap,
): SummarySheetDatasets {
  const {regMap} = buildLookupMaps(roster, registrations, personSummary);

  // Sheet 1: ตารางจัดตัวรายกีฬา (3-column clean block format matching user screenshot)
  const lineupRows: Array<Array<string | number>> = [];
  const lineupBlocks: LineupBlockMetadata[] = [];
  let registeredAthleteRowCount = 0;

  for (const sport of sportSummary) {
    const {orderedMain, orderedSub} = buildOrderedSportLineup(
      sport,
      registrations,
      roster,
      sportLineups?.[sport.name],
    );

    const titleRowIndex = lineupRows.length;
    lineupRows.push(['', sport.name, '']);

    const bodyStartRowIndex = lineupRows.length;
    if (orderedMain.length > 0) {
      for (const item of orderedMain) {
        registeredAthleteRowCount++;
        lineupRows.push([item.order, item.name, item.mission]);
      }
    } else {
      lineupRows.push(['', 'ยังไม่มีตัวจริง', '']);
    }
    if (sport.name.includes('ชักเย่อ') && orderedMain.length > 0) {
      lineupRows.push(['', 'น้ำหนักรวมตัวจริง', `${sport.mainTotalWeight} / 550 กก.`]);
    }
    const bodyEndRowIndex = lineupRows.length;

    let subTitleRowIndex: number | undefined;
    let subStartRowIndex: number | undefined;
    let subEndRowIndex: number | undefined;
    if (orderedSub.length > 0) {
      subTitleRowIndex = lineupRows.length;
      lineupRows.push(['', 'สำรอง', '']);
      subStartRowIndex = lineupRows.length;
      for (const sub of orderedSub) {
        registeredAthleteRowCount++;
        lineupRows.push([sub.order, sub.name, sub.mission]);
      }
      subEndRowIndex = lineupRows.length;
    }

    lineupBlocks.push({
      sportName: sport.name,
      titleRowIndex,
      bodyStartRowIndex,
      bodyEndRowIndex,
      subTitleRowIndex,
      subStartRowIndex,
      subEndRowIndex,
    });

    // Blank spacer row between sport blocks
    lineupRows.push(['', '', '']);
  }

  // Sheet 2: สรุปตามชนิดกีฬา
  const overviewRows: Array<Array<string | number>> = [
    [
      'กีฬา',
      'เจ้าภาพ',
      'ตัวจริง (คน)',
      'ต้องการตัวจริง',
      'สำรอง (คน)',
      'ต้องการสำรอง',
      'ตัวจริง ชาย',
      'ตัวจริง หญิง',
      'น้ำหนักรวมตัวจริง (กก.)',
      'สถานะ',
      'กติกา',
      'รายชื่อตัวจริง',
      'รายชื่อสำรอง',
    ],
  ];
  for (const sport of sportSummary) {
    const {orderedMain, orderedSub} = buildOrderedSportLineup(
      sport,
      registrations,
      roster,
      sportLineups?.[sport.name],
    );
    overviewRows.push([
      sport.name,
      sport.host || '-',
      sport.mainCount,
      sport.main,
      sport.subCount,
      sport.sub,
      sport.mainMale,
      sport.mainFemale,
      sport.name.includes('ชักเย่อ') ? sport.mainTotalWeight : '-',
      sport['สถานะ'] ?? sport.status ?? '-',
      sport.rule || '-',
      orderedMain.map((m) => m.name).join(', ') || '-',
      orderedSub.map((s) => s.name).join(', ') || '-',
    ]);
  }

  // Sheet 3: สรุปรายคน
  const personRows = buildPersonMatrixRows(personSummary, sports);

  // Sheet 4: ยังไม่ลงทะเบียน
  const unregisteredRows: Array<Array<string | number>> = [['ลำดับ', 'ชื่อ-สกุล', 'เพศ']];
  const unregistered = roster.filter((person) => {
    const reg = regMap.get(person.name.trim().toLowerCase());
    return !reg || Object.keys(reg.roles || {}).length === 0;
  });
  unregistered.forEach((person, idx) => {
    unregisteredRows.push([idx + 1, person.name, person.gender || '-']);
  });

  return {
    lineupRows,
    lineupBlocks,
    overviewRows,
    personRows,
    unregisteredRows,
    registeredAthleteRowCount,
    unregisteredCount: unregistered.length,
  };
}

export function downloadAthletesSummaryExcel(
  sportSummary: SportSummaryItem[],
  roster: RosterPerson[],
  registrations: RegistrationRecord[],
  personSummary: PersonSummaryItem[],
  sports: SportConfig[],
  sportLineups?: SportLineupsMap,
): void {
  const {lineupRows, overviewRows, personRows, unregisteredRows} = buildSummarySheetDatasets(
    sportSummary,
    roster,
    registrations,
    personSummary,
    sports,
    sportLineups,
  );
  const workbook = XLSX.utils.book_new();

  const lineupSheet = XLSX.utils.aoa_to_sheet(lineupRows);
  lineupSheet['!cols'] = [{wch: 8}, {wch: 36}, {wch: 24}];
  XLSX.utils.book_append_sheet(workbook, lineupSheet, 'ตารางจัดตัวรายกีฬา');

  const overviewSheet = XLSX.utils.aoa_to_sheet(overviewRows);
  overviewSheet['!cols'] = autoFitColumns(overviewRows);
  XLSX.utils.book_append_sheet(workbook, overviewSheet, 'สรุปตามชนิดกีฬา');

  const personSheet = XLSX.utils.aoa_to_sheet(personRows);
  personSheet['!cols'] = autoFitColumns(personRows);
  XLSX.utils.book_append_sheet(workbook, personSheet, 'สรุปรายคน');

  const unregSheet = XLSX.utils.aoa_to_sheet(unregisteredRows);
  unregSheet['!cols'] = autoFitColumns(unregisteredRows);
  XLSX.utils.book_append_sheet(workbook, unregSheet, 'ยังไม่ลงทะเบียน');

  const dateTag = new Date().toISOString().slice(0, 10);
  XLSX.writeFile(workbook, `สรุปรายชื่อนักกีฬา-กีฬาสี5สำนัก-${dateTag}.xlsx`);
}

export function downloadPersonSummaryExcel(
  rows: PersonSummaryItem[],
  sports: SportConfig[],
): void {
  const workbook = XLSX.utils.book_new();
  const matrixRows = buildPersonMatrixRows(rows, sports);
  const sheet = XLSX.utils.aoa_to_sheet(matrixRows);
  sheet['!cols'] = autoFitColumns(matrixRows);
  XLSX.utils.book_append_sheet(workbook, sheet, 'สรุปรายคน');
  const dateTag = new Date().toISOString().slice(0, 10);
  XLSX.writeFile(workbook, `สรุปรายชื่อรายคน-${dateTag}.xlsx`);
}

export function downloadPersonSummaryCsv(
  rows: PersonSummaryItem[],
  sports: SportConfig[],
): void {
  const matrixRows = buildPersonMatrixRows(rows, sports);
  const csvLines = matrixRows.map((r) => r.map(escapeCsvCell).join(',')).join('\r\n');
  const dateTag = new Date().toISOString().slice(0, 10);
  triggerFileDownload('\uFEFF' + csvLines, 'text/csv;charset=utf-8;', `person-summary-${dateTag}.csv`);
}
