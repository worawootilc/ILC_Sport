import {clearGoogleAccessToken} from '../firebase';
import type {SummarySheetDatasets} from '../utils/exportSummary';

const SHEETS_API_BASE = 'https://sheets.googleapis.com/v4/spreadsheets';

export const GOOGLE_SHEET_TAB_NAMES = [
  'ตารางจัดตัวรายกีฬา',
  'สรุปตามชนิดกีฬา',
  'สรุปรายคน',
  'ยังไม่ลงทะเบียน',
] as const;

export class SheetsApiError extends Error {
  status: number;
  requiresReauth: boolean;

  constructor(message: string, status: number, requiresReauth = false) {
    super(message);
    this.name = 'SheetsApiError';
    this.status = status;
    this.requiresReauth = requiresReauth;
  }
}

export function extractSpreadsheetId(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;
  const urlMatch = trimmed.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
  if (urlMatch?.[1]) {
    return urlMatch[1];
  }
  if (/^[a-zA-Z0-9-_]{20,}$/.test(trimmed)) {
    return trimmed;
  }
  return null;
}

interface SheetMetadataItem {
  properties?: {
    sheetId?: number;
    title?: string;
  };
}

interface SpreadsheetMetadataResponse {
  spreadsheetId: string;
  spreadsheetUrl?: string;
  properties?: {
    title?: string;
  };
  sheets?: SheetMetadataItem[];
}

async function sheetsFetch<T>(url: string, accessToken: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
      ...(init?.headers || {}),
    },
  });

  if (!res.ok) {
    let apiMessage = '';
    try {
      const errBody = (await res.json()) as {error?: {message?: string}};
      apiMessage = errBody?.error?.message || '';
    } catch {
      // ignore non-JSON error payload
    }

    if (res.status === 401) {
      clearGoogleAccessToken();
      throw new SheetsApiError(
        'สิทธิ์เชื่อมต่อ Google Sheets หมดอายุ กรุณากดยืนยันเพื่อเชื่อมต่อใหม่อีกครั้ง',
        401,
        true,
      );
    }
    if (res.status === 403) {
      if (apiMessage.toLowerCase().includes('insufficient')) {
        clearGoogleAccessToken();
        throw new SheetsApiError(
          'ยังไม่ได้อนุญาตสิทธิ์แก้ไข Google Sheets กรุณากดอนุญาตสิทธิ์เพิ่มเติมในหน้าต่าง Google',
          403,
          true,
        );
      }
      throw new SheetsApiError(
        'ไม่มีสิทธิ์เข้าถึงหรือแก้ไขไฟล์ Google Sheet นี้ (กรุณาตรวจสอบว่าใช้บัญชี Google เจ้าของไฟล์)',
        403,
        false,
      );
    }
    if (res.status === 404) {
      throw new SheetsApiError(
        'ไม่พบไฟล์ Google Sheet ที่ระบุ กรุณาตรวจสอบลิงก์หรือรหัสไฟล์อีกครั้ง',
        404,
        false,
      );
    }
    throw new SheetsApiError(
      apiMessage || `เกิดข้อผิดพลาดจาก Google Sheets API (${res.status})`,
      res.status,
      false,
    );
  }

  return (await res.json()) as T;
}

function quoteSheetName(title: string): string {
  return `'${title.replace(/'/g, "''")}'`;
}

function buildStyleRequests(
  sheetIdsByTitle: Map<string, number>,
  datasets: SummarySheetDatasets,
): Array<Record<string, unknown>> {
  const requests: Array<Record<string, unknown>> = [];

  // Sheet 1: ตารางจัดตัวรายกีฬา (block-bordered layout matching user screenshot)
  const lineupSheetId = sheetIdsByTitle.get(GOOGLE_SHEET_TAB_NAMES[0]);
  if (lineupSheetId !== undefined) {
    const blackThin = {style: 'SOLID', color: {red: 0, green: 0, blue: 0}};
    const blackThick = {style: 'SOLID_MEDIUM', color: {red: 0, green: 0, blue: 0}};
    const clearBorder = {style: 'NONE'};

    // Clear previous borders/formatting so repeated updates stay clean
    requests.push({
      updateBorders: {
        range: {
          sheetId: lineupSheetId,
          startRowIndex: 0,
          endRowIndex: Math.max(50, datasets.lineupRows.length + 20),
          startColumnIndex: 0,
          endColumnIndex: 4,
        },
        top: clearBorder,
        bottom: clearBorder,
        left: clearBorder,
        right: clearBorder,
        innerHorizontal: clearBorder,
        innerVertical: clearBorder,
      },
    });
    requests.push({
      repeatCell: {
        range: {
          sheetId: lineupSheetId,
          startRowIndex: 0,
          endRowIndex: Math.max(50, datasets.lineupRows.length + 20),
          startColumnIndex: 0,
          endColumnIndex: 4,
        },
        cell: {
          userEnteredFormat: {
            backgroundColor: {red: 1, green: 1, blue: 1},
            textFormat: {
              foregroundColor: {red: 0.06, green: 0.09, blue: 0.16},
              bold: false,
              fontSize: 11,
            },
            verticalAlignment: 'MIDDLE',
          },
        },
        fields: 'userEnteredFormat(backgroundColor,textFormat,verticalAlignment)',
      },
    });

    for (const block of datasets.lineupBlocks) {
      // Sport title cell in column B (index 1)
      requests.push({
        updateBorders: {
          range: {
            sheetId: lineupSheetId,
            startRowIndex: block.titleRowIndex,
            endRowIndex: block.titleRowIndex + 1,
            startColumnIndex: 1,
            endColumnIndex: 2,
          },
          top: blackThick,
          bottom: blackThick,
          left: blackThick,
          right: blackThick,
        },
      });
      requests.push({
        repeatCell: {
          range: {
            sheetId: lineupSheetId,
            startRowIndex: block.titleRowIndex,
            endRowIndex: block.titleRowIndex + 1,
            startColumnIndex: 1,
            endColumnIndex: 2,
          },
          cell: {
            userEnteredFormat: {
              textFormat: {
                bold: true,
                fontSize: 12,
                foregroundColor: {red: 0, green: 0, blue: 0},
              },
              horizontalAlignment: 'LEFT',
              verticalAlignment: 'MIDDLE',
            },
          },
          fields: 'userEnteredFormat(textFormat,horizontalAlignment,verticalAlignment)',
        },
      });

      // Main athlete table rows (cols A..C)
      if (block.bodyEndRowIndex > block.bodyStartRowIndex) {
        requests.push({
          updateBorders: {
            range: {
              sheetId: lineupSheetId,
              startRowIndex: block.bodyStartRowIndex,
              endRowIndex: block.bodyEndRowIndex,
              startColumnIndex: 0,
              endColumnIndex: 3,
            },
            top: blackThick,
            bottom: blackThick,
            left: blackThick,
            right: blackThick,
            innerHorizontal: blackThin,
            innerVertical: blackThin,
          },
        });
        requests.push({
          repeatCell: {
            range: {
              sheetId: lineupSheetId,
              startRowIndex: block.bodyStartRowIndex,
              endRowIndex: block.bodyEndRowIndex,
              startColumnIndex: 0,
              endColumnIndex: 1,
            },
            cell: {
              userEnteredFormat: {
                horizontalAlignment: 'CENTER',
                verticalAlignment: 'MIDDLE',
              },
            },
            fields: 'userEnteredFormat(horizontalAlignment,verticalAlignment)',
          },
        });
        requests.push({
          repeatCell: {
            range: {
              sheetId: lineupSheetId,
              startRowIndex: block.bodyStartRowIndex,
              endRowIndex: block.bodyEndRowIndex,
              startColumnIndex: 1,
              endColumnIndex: 3,
            },
            cell: {
              userEnteredFormat: {
                horizontalAlignment: 'LEFT',
                verticalAlignment: 'MIDDLE',
              },
            },
            fields: 'userEnteredFormat(horizontalAlignment,verticalAlignment)',
          },
        });
      }

      // Reserve rows (if any)
      if (
        block.subTitleRowIndex !== undefined &&
        block.subStartRowIndex !== undefined &&
        block.subEndRowIndex !== undefined &&
        block.subEndRowIndex > block.subStartRowIndex
      ) {
        requests.push({
          repeatCell: {
            range: {
              sheetId: lineupSheetId,
              startRowIndex: block.subTitleRowIndex,
              endRowIndex: block.subTitleRowIndex + 1,
              startColumnIndex: 1,
              endColumnIndex: 2,
            },
            cell: {
              userEnteredFormat: {
                textFormat: {
                  bold: true,
                  fontSize: 10,
                  foregroundColor: {red: 0.45, green: 0.25, blue: 0.05},
                },
                horizontalAlignment: 'LEFT',
                verticalAlignment: 'MIDDLE',
              },
            },
            fields: 'userEnteredFormat(textFormat,horizontalAlignment,verticalAlignment)',
          },
        });
        requests.push({
          updateBorders: {
            range: {
              sheetId: lineupSheetId,
              startRowIndex: block.subStartRowIndex,
              endRowIndex: block.subEndRowIndex,
              startColumnIndex: 0,
              endColumnIndex: 3,
            },
            top: blackThin,
            bottom: blackThin,
            left: blackThin,
            right: blackThin,
            innerHorizontal: blackThin,
            innerVertical: blackThin,
          },
        });
        requests.push({
          repeatCell: {
            range: {
              sheetId: lineupSheetId,
              startRowIndex: block.subStartRowIndex,
              endRowIndex: block.subEndRowIndex,
              startColumnIndex: 0,
              endColumnIndex: 1,
            },
            cell: {
              userEnteredFormat: {
                horizontalAlignment: 'CENTER',
                verticalAlignment: 'MIDDLE',
              },
            },
            fields: 'userEnteredFormat(horizontalAlignment,verticalAlignment)',
          },
        });
      }
    }

    requests.push({
      autoResizeDimensions: {
        dimensions: {
          sheetId: lineupSheetId,
          dimension: 'COLUMNS',
          startIndex: 0,
          endIndex: 3,
        },
      },
    });
  }

  // Sheets 2, 3, 4: Standard tabular sheets with frozen header row
  const tableTabs: Array<{title: string; rows: Array<Array<string | number>>}> = [
    {title: GOOGLE_SHEET_TAB_NAMES[1], rows: datasets.overviewRows},
    {title: GOOGLE_SHEET_TAB_NAMES[2], rows: datasets.personRows},
    {title: GOOGLE_SHEET_TAB_NAMES[3], rows: datasets.unregisteredRows},
  ];

  for (const tab of tableTabs) {
    const sheetId = sheetIdsByTitle.get(tab.title);
    if (sheetId === undefined) continue;
    const colCount = Math.max(1, tab.rows[0]?.length ?? 1);

    requests.push({
      updateSheetProperties: {
        properties: {
          sheetId,
          gridProperties: {
            frozenRowCount: 1,
          },
        },
        fields: 'gridProperties.frozenRowCount',
      },
    });

    requests.push({
      repeatCell: {
        range: {
          sheetId,
          startRowIndex: 0,
          endRowIndex: 1,
          startColumnIndex: 0,
          endColumnIndex: colCount,
        },
        cell: {
          userEnteredFormat: {
            backgroundColor: {red: 0.06, green: 0.46, blue: 0.43},
            textFormat: {
              foregroundColor: {red: 1, green: 1, blue: 1},
              bold: true,
              fontSize: 10,
            },
            horizontalAlignment: 'LEFT',
            verticalAlignment: 'MIDDLE',
          },
        },
        fields:
          'userEnteredFormat(backgroundColor,textFormat,horizontalAlignment,verticalAlignment)',
      },
    });

    requests.push({
      autoResizeDimensions: {
        dimensions: {
          sheetId,
          dimension: 'COLUMNS',
          startIndex: 0,
          endIndex: colCount,
        },
      },
    });
  }

  return requests;
}

export interface ExportGoogleSheetResult {
  spreadsheetId: string;
  spreadsheetUrl: string;
  title: string;
  mode: 'create' | 'update';
}

export async function exportSummaryToGoogleSheet(params: {
  accessToken: string;
  mode: 'create' | 'update';
  title?: string;
  existingSpreadsheetId?: string;
  datasets: SummarySheetDatasets;
}): Promise<ExportGoogleSheetResult> {
  const {accessToken, mode, datasets} = params;
  const tabEntries: Array<{
    title: string;
    rows: Array<Array<string | number>>;
    freezeHeader: boolean;
  }> = [
    {title: GOOGLE_SHEET_TAB_NAMES[0], rows: datasets.lineupRows, freezeHeader: false},
    {title: GOOGLE_SHEET_TAB_NAMES[1], rows: datasets.overviewRows, freezeHeader: true},
    {title: GOOGLE_SHEET_TAB_NAMES[2], rows: datasets.personRows, freezeHeader: true},
    {title: GOOGLE_SHEET_TAB_NAMES[3], rows: datasets.unregisteredRows, freezeHeader: true},
  ];

  let spreadsheetId = '';
  let spreadsheetUrl = '';
  let resolvedTitle = params.title?.trim() || 'สรุปรายชื่อนักกีฬา กีฬาสี 5 สำนัก';
  const sheetIdsByTitle = new Map<string, number>();

  if (mode === 'create') {
    const created = await sheetsFetch<SpreadsheetMetadataResponse>(SHEETS_API_BASE, accessToken, {
      method: 'POST',
      body: JSON.stringify({
        properties: {
          title: resolvedTitle,
          locale: 'th_TH',
        },
        sheets: tabEntries.map((tab) => ({
          properties: {
            title: tab.title,
            gridProperties: {
              frozenRowCount: tab.freezeHeader ? 1 : 0,
            },
          },
        })),
      }),
    });

    spreadsheetId = created.spreadsheetId;
    spreadsheetUrl =
      created.spreadsheetUrl || `https://docs.google.com/spreadsheets/d/${spreadsheetId}/edit`;
    resolvedTitle = created.properties?.title || resolvedTitle;
    for (const s of created.sheets || []) {
      if (s.properties?.title && typeof s.properties.sheetId === 'number') {
        sheetIdsByTitle.set(s.properties.title, s.properties.sheetId);
      }
    }
  } else {
    const targetId = params.existingSpreadsheetId?.trim() || '';
    if (!targetId) {
      throw new SheetsApiError('กรุณาระบุลิงก์หรือรหัส Google Sheet ที่ต้องการอัปเดต', 400, false);
    }

    // Read existing metadata first (never assume "Sheet1" or fixed tab names)
    const meta = await sheetsFetch<SpreadsheetMetadataResponse>(
      `${SHEETS_API_BASE}/${encodeURIComponent(targetId)}?fields=spreadsheetId,spreadsheetUrl,properties.title,sheets(properties(sheetId,title))`,
      accessToken,
      {method: 'GET'},
    );

    spreadsheetId = meta.spreadsheetId;
    spreadsheetUrl =
      meta.spreadsheetUrl || `https://docs.google.com/spreadsheets/d/${spreadsheetId}/edit`;
    resolvedTitle = meta.properties?.title || spreadsheetId;

    for (const s of meta.sheets || []) {
      if (s.properties?.title && typeof s.properties.sheetId === 'number') {
        sheetIdsByTitle.set(s.properties.title, s.properties.sheetId);
      }
    }

    const addSheetRequests = tabEntries
      .filter((tab) => !sheetIdsByTitle.has(tab.title))
      .map((tab) => ({
        addSheet: {
          properties: {
            title: tab.title,
            gridProperties: {
              frozenRowCount: tab.freezeHeader ? 1 : 0,
            },
          },
        },
      }));

    if (addSheetRequests.length > 0) {
      const addRes = await sheetsFetch<{
        replies?: Array<{addSheet?: {properties?: {sheetId?: number; title?: string}}}>;
      }>(`${SHEETS_API_BASE}/${encodeURIComponent(spreadsheetId)}:batchUpdate`, accessToken, {
        method: 'POST',
        body: JSON.stringify({requests: addSheetRequests}),
      });
      for (const reply of addRes.replies || []) {
        const props = reply.addSheet?.properties;
        if (props?.title && typeof props.sheetId === 'number') {
          sheetIdsByTitle.set(props.title, props.sheetId);
        }
      }
    }

    // Clear existing values in the 4 summary tabs before writing fresh data
    await sheetsFetch<unknown>(
      `${SHEETS_API_BASE}/${encodeURIComponent(spreadsheetId)}/values:batchClear`,
      accessToken,
      {
        method: 'POST',
        body: JSON.stringify({
          ranges: tabEntries.map((tab) => `${quoteSheetName(tab.title)}!A1:ZZ5000`),
        }),
      },
    );
  }

  // Write all 4 tabs using RAW values so literal strings are never parsed as formulas
  await sheetsFetch<unknown>(
    `${SHEETS_API_BASE}/${encodeURIComponent(spreadsheetId)}/values:batchUpdate`,
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify({
        valueInputOption: 'RAW',
        data: tabEntries.map((tab) => ({
          range: `${quoteSheetName(tab.title)}!A1`,
          majorDimension: 'ROWS',
          values: tab.rows,
        })),
      }),
    },
  );

  // Format header rows & auto-resize columns
  const styleRequests = buildStyleRequests(sheetIdsByTitle, datasets);
  if (styleRequests.length > 0) {
    await sheetsFetch<unknown>(
      `${SHEETS_API_BASE}/${encodeURIComponent(spreadsheetId)}:batchUpdate`,
      accessToken,
      {
        method: 'POST',
        body: JSON.stringify({requests: styleRequests}),
      },
    );
  }

  return {
    spreadsheetId,
    spreadsheetUrl,
    title: resolvedTitle,
    mode,
  };
}
