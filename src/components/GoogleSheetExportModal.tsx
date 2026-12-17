import React, {useEffect, useMemo, useState} from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  FilePlus2,
  FileSpreadsheet,
  FolderSync,
  Loader2,
  X,
} from 'lucide-react';
import {authorizeGoogleSheetsAccess, getGoogleAccessToken} from '../firebase';
import {
  GOOGLE_SHEET_TAB_NAMES,
  SheetsApiError,
  exportSummaryToGoogleSheet,
  extractSpreadsheetId,
  type ExportGoogleSheetResult,
} from '../services/googleSheetsExport';
import {buildSummarySheetDatasets} from '../utils/exportSummary';
import type {SportLineupsMap} from '../utils/sportLineup';
import type {
  PersonSummaryItem,
  RegistrationRecord,
  RosterPerson,
  SportConfig,
  SportSummaryItem,
} from '../types/sports';

interface GoogleSheetExportModalProps {
  open: boolean;
  sportSummary: SportSummaryItem[];
  roster: RosterPerson[];
  registrations: RegistrationRecord[];
  personSummary: PersonSummaryItem[];
  sports: SportConfig[];
  sportLineups: SportLineupsMap;
  onClose: () => void;
}

const LAST_SHEET_INPUT_KEY = 'sports_last_google_sheet_target';

export const GoogleSheetExportModal: React.FC<GoogleSheetExportModalProps> = ({
  open,
  sportSummary,
  roster,
  registrations,
  personSummary,
  sports,
  sportLineups,
  onClose,
}) => {
  const defaultTitle = useMemo(() => {
    const today = new Date().toISOString().slice(0, 10);
    return `สรุปรายชื่อนักกีฬา กีฬาสี 5 สำนัก (${today})`;
  }, []);

  const [mode, setMode] = useState<'create' | 'update'>('create');
  const [titleInput, setTitleInput] = useState(defaultTitle);
  const [targetInput, setTargetInput] = useState(() => {
    if (typeof window === 'undefined') return '';
    return window.localStorage.getItem(LAST_SHEET_INPUT_KEY) || '';
  });
  const [hasToken, setHasToken] = useState(() => Boolean(getGoogleAccessToken()));
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [result, setResult] = useState<ExportGoogleSheetResult | null>(null);

  useEffect(() => {
    if (open) {
      setHasToken(Boolean(getGoogleAccessToken()));
      setErrorMsg(null);
      setResult(null);
      setTitleInput(defaultTitle);
    }
  }, [open, defaultTitle]);

  const datasets = useMemo(
    () =>
      buildSummarySheetDatasets(
        sportSummary,
        roster,
        registrations,
        personSummary,
        sports,
        sportLineups,
      ),
    [sportSummary, roster, registrations, personSummary, sports, sportLineups],
  );

  if (!open) return null;

  const parsedTargetId = mode === 'update' ? extractSpreadsheetId(targetInput) : null;

  const handleConfirmExport = async () => {
    setErrorMsg(null);
    if (mode === 'create' && !titleInput.trim()) {
      setErrorMsg('กรุณาระบุชื่อไฟล์ Google Sheet ที่ต้องการสร้าง');
      return;
    }
    if (mode === 'update' && !parsedTargetId) {
      setErrorMsg(
        'กรุณาวางลิงก์ Google Sheet (https://docs.google.com/spreadsheets/d/...) หรือรหัส Spreadsheet ID ให้ถูกต้อง',
      );
      return;
    }

    setSubmitting(true);
    try {
      let token = getGoogleAccessToken();
      if (!token) {
        token = await authorizeGoogleSheetsAccess();
        setHasToken(true);
      }

      if (mode === 'update' && typeof window !== 'undefined') {
        window.localStorage.setItem(LAST_SHEET_INPUT_KEY, targetInput.trim());
      }

      const exported = await exportSummaryToGoogleSheet({
        accessToken: token,
        mode,
        title: titleInput.trim(),
        existingSpreadsheetId: parsedTargetId || undefined,
        datasets,
      });
      setResult(exported);
    } catch (err) {
      if (err instanceof SheetsApiError && err.requiresReauth) {
        setHasToken(false);
      }
      setErrorMsg(
        err instanceof Error ? err.message : 'ไม่สามารถส่งออกข้อมูลไปยัง Google Sheet ได้',
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleConnectSheetsOnly = async () => {
    setErrorMsg(null);
    setSubmitting(true);
    try {
      await authorizeGoogleSheetsAccess();
      setHasToken(true);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'ไม่สามารถเชื่อมต่อสิทธิ์ Google Sheets ได้',
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="google-sheet-export-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
    >
      <div className="bg-white border border-slate-200 rounded-2xl max-w-xl w-full p-6 shadow-xl max-h-[90vh] overflow-y-auto">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-center text-emerald-700 shrink-0">
              <FileSpreadsheet className="w-5 h-5" />
            </div>
            <div>
              <h2 id="google-sheet-export-title" className="text-lg font-bold text-slate-900">
                สรุปข้อมูลลง Google Sheet
              </h2>
              <p className="text-sm text-slate-500">
                บันทึกตารางสรุปนักกีฬาทั้ง 4 ชีตลง Google Sheets ของคุณโดยตรง
              </p>
            </div>
          </div>
          <button
            type="button"
            aria-label="ปิดหน้าต่าง"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {result ? (
          <div className="mt-5 space-y-4">
            <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-4">
              <div className="flex items-start gap-3">
                <CheckCircle2 className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" />
                <div>
                  <h3 className="text-base font-bold text-emerald-900">
                    {result.mode === 'create'
                      ? 'สร้างไฟล์ Google Sheet เรียบร้อยแล้ว'
                      : 'อัปเดตข้อมูลลง Google Sheet เรียบร้อยแล้ว'}
                  </h3>
                  <p className="text-sm text-emerald-800 mt-1">
                    ไฟล์: <span className="font-semibold">{result.title}</span> (4 ชีต)
                  </p>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2.5 rounded-lg text-sm font-medium text-slate-600 hover:bg-slate-100"
              >
                ปิดหน้าต่าง
              </button>
              <a
                href={result.spreadsheetUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-semibold transition-colors"
              >
                เปิด Google Sheet
                <ExternalLink className="w-4 h-4" />
              </a>
            </div>
          </div>
        ) : (
          <div className="mt-5 space-y-4">
            {/* Mode Switch */}
            <div className="grid grid-cols-2 gap-2 p-1 bg-slate-100 rounded-xl">
              <button
                type="button"
                onClick={() => {
                  setMode('create');
                  setErrorMsg(null);
                }}
                className={`inline-flex items-center justify-center gap-2 py-2.5 px-3 rounded-lg text-sm font-semibold transition-colors ${
                  mode === 'create'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <FilePlus2 className="w-4 h-4" />
                สร้างไฟล์ใหม่
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('update');
                  setErrorMsg(null);
                }}
                className={`inline-flex items-center justify-center gap-2 py-2.5 px-3 rounded-lg text-sm font-semibold transition-colors ${
                  mode === 'update'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <FolderSync className="w-4 h-4" />
                เขียนลงไฟล์เดิม
              </button>
            </div>

            {mode === 'create' ? (
              <div>
                <label
                  htmlFor="gs-export-title"
                  className="block text-sm font-semibold text-slate-800 mb-1.5"
                >
                  ชื่อไฟล์ Google Sheet ใหม่
                </label>
                <input
                  id="gs-export-title"
                  type="text"
                  value={titleInput}
                  onChange={(e) => setTitleInput(e.target.value)}
                  className="w-full h-11 px-3.5 rounded-lg border border-slate-300 text-base text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
                />
              </div>
            ) : (
              <div className="space-y-3">
                <div>
                  <label
                    htmlFor="gs-export-target"
                    className="block text-sm font-semibold text-slate-800 mb-1.5"
                  >
                    ลิงก์ Google Sheet หรือ Spreadsheet ID
                  </label>
                  <input
                    id="gs-export-target"
                    type="text"
                    value={targetInput}
                    onChange={(e) => setTargetInput(e.target.value)}
                    placeholder="https://docs.google.com/spreadsheets/d/.../edit"
                    className="w-full h-11 px-3.5 rounded-lg border border-slate-300 text-base text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
                  />
                  {parsedTargetId && (
                    <p className="mt-1.5 text-xs text-slate-500">
                      Spreadsheet ID: <span className="font-mono text-slate-700">{parsedTargetId}</span>
                    </p>
                  )}
                </div>

                <div className="rounded-xl bg-amber-50 border border-amber-200 px-3.5 py-3 flex items-start gap-2.5 text-sm text-amber-900">
                  <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                  <div>
                    ระบบจะสร้างหรือ<strong>เขียนทับข้อมูลทั้งหมด</strong>ใน 4 ชีตของไฟล์ที่เลือก (
                    {GOOGLE_SHEET_TAB_NAMES.join(', ')}) โดยไม่กระทบชีตอื่นที่มีชื่อต่างออกไป
                  </div>
                </div>
              </div>
            )}

            {/* Confirmation Summary Box */}
            <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 space-y-2">
              <div className="text-sm font-semibold text-slate-800">
                ยืนยันรายการข้อมูลที่จะบันทึก (4 ชีต):
              </div>
              <ul className="text-sm text-slate-600 space-y-1">
                <li>
                  1. <span className="font-medium text-slate-800">ตารางจัดตัวรายกีฬา</span> —{' '}
                  {datasets.registeredAthleteRowCount} รายการ (เรียงลำดับพร้อมภารกิจ/ตำแหน่ง)
                </li>
                <li>
                  2. <span className="font-medium text-slate-800">สรุปตามชนิดกีฬา</span> —{' '}
                  {sportSummary.length} ชนิดกีฬา
                </li>
                <li>
                  3. <span className="font-medium text-slate-800">สรุปรายคน</span> —{' '}
                  {personSummary.length} คน
                </li>
                <li>
                  4. <span className="font-medium text-slate-800">ยังไม่ลงทะเบียน</span> —{' '}
                  {datasets.unregisteredCount} คน
                </li>
              </ul>
            </div>

            {!hasToken && (
              <div className="rounded-xl bg-indigo-50/70 border border-indigo-200 p-3.5 flex flex-wrap items-center justify-between gap-3">
                <p className="text-sm text-indigo-950">
                  กรุณาอนุญาตการเข้าถึง <strong>Google Sheets</strong> เพื่อสร้างหรืออัปเดตไฟล์
                </p>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => void handleConnectSheetsOnly()}
                  className="inline-flex items-center gap-2.5 h-10 px-4 rounded-lg bg-white border border-slate-300 hover:bg-slate-50 text-sm font-semibold text-slate-800 shadow-xs whitespace-nowrap"
                >
                  <svg className="w-4 h-4" viewBox="0 0 48 48" aria-hidden="true">
                    <path
                      fill="#EA4335"
                      d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                    />
                    <path
                      fill="#4285F4"
                      d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                    />
                    <path
                      fill="#FBBC05"
                      d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                    />
                    <path
                      fill="#34A853"
                      d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                    />
                  </svg>
                  Sign in with Google
                </button>
              </div>
            )}

            {errorMsg && (
              <div
                role="alert"
                className="rounded-xl bg-red-50 border border-red-200 px-3.5 py-2.5 text-sm text-red-800"
              >
                {errorMsg}
              </div>
            )}

            <div className="pt-2 flex items-center justify-end gap-2.5">
              <button
                type="button"
                disabled={submitting}
                onClick={onClose}
                className="px-4 py-2.5 rounded-lg text-sm font-medium text-slate-600 hover:bg-slate-100"
              >
                ยกเลิก
              </button>
              <button
                type="button"
                disabled={submitting || sportSummary.length === 0}
                onClick={() => void handleConfirmExport()}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 disabled:bg-slate-300 text-white text-sm font-semibold transition-colors"
              >
                {submitting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    กำลังบันทึก...
                  </>
                ) : mode === 'create' ? (
                  'ยืนยันสร้าง Google Sheet'
                ) : (
                  'ยืนยันเขียนทับข้อมูลลง Google Sheet'
                )}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
