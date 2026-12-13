import type { CubeSize } from './types';

export type InputModeTag = 'mouse' | 'keyboard' | 'gamepad' | 'mixed';

/** 單局實驗與成績紀錄（欄位對齊 SPEC §9 CSV 實驗輸出規格） */
export interface TrialRecord {
  readonly trial_id: number;
  readonly size: CubeSize;
  readonly scramble_len: number;
  readonly moves: number;
  readonly elapsed_ms: number;
  readonly errors: number;
  readonly solved: boolean;
  readonly assisted: boolean;
  readonly tps: number;
  readonly input_mode: InputModeTag;
  readonly timestamp: string;
}

export interface SizeStatsSummary {
  readonly size: CubeSize;
  readonly totalSolved: number;
  readonly bestMs: number | null;
  readonly ao5Ms: number | null;
  readonly ao12Ms: number | null;
  readonly averageTps: number | null;
}

/** 計算指定尺寸已還原紀錄中之最佳時間（毫秒） */
export function computeBestMs(records: readonly TrialRecord[], size: CubeSize): number | null {
  let best: number | null = null;
  for (const r of records) {
    if (r.size !== size || !r.solved) continue;
    if (best === null || r.elapsed_ms < best) {
      best = r.elapsed_ms;
    }
  }
  return best;
}

/**
 * 依 WCA 競速標準計算最近 N 局截尾平均（ao5 / ao12）：
 * 取該尺寸最近 N 筆已還原紀錄，移除最快 1 筆與最慢 1 筆後計算其餘 N-2 筆平均；
 * 筆數不足 N 時回傳 null。
 */
export function computeAoN(
  records: readonly TrialRecord[],
  size: CubeSize,
  n: number,
): number | null {
  if (n < 3) return null;
  const solvedForSize = records.filter((r) => r.size === size && r.solved);
  if (solvedForSize.length < n) return null;

  const recent = solvedForSize.slice(-n).map((r) => r.elapsed_ms);
  recent.sort((a, b) => a - b);

  let sum = 0;
  for (let i = 1; i < recent.length - 1; i++) {
    sum += recent[i];
  }
  return Math.round(sum / (n - 2));
}

/** 彙整指定尺寸之完整統計摘要（最佳、ao5、ao12、平均 TPS） */
export function computeSizeSummary(
  records: readonly TrialRecord[],
  size: CubeSize,
): SizeStatsSummary {
  const solvedForSize = records.filter((r) => r.size === size && r.solved);
  let tpsSum = 0;
  for (const r of solvedForSize) {
    tpsSum += r.tps;
  }

  return {
    size,
    totalSolved: solvedForSize.length,
    bestMs: computeBestMs(records, size),
    ao5Ms: computeAoN(records, size, 5),
    ao12Ms: computeAoN(records, size, 12),
    averageTps:
      solvedForSize.length > 0
        ? Number((tpsSum / solvedForSize.length).toFixed(2))
        : null,
  };
}

/** 計算每秒轉動步數（TPS） */
export function computeTps(moves: number, elapsedMs: number): number {
  if (moves <= 0 || elapsedMs <= 0) return 0;
  return Number((moves / (elapsedMs / 1000)).toFixed(2));
}

function escapeCsvCell(value: string | number | boolean): string {
  const str = String(value);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/**
 * 匯出實驗數據 CSV（SPEC §9）：
 * - 前置 UTF-8 BOM 確保 Windows Excel 直接開啟繁中零亂碼
 * - 必含欄位：trial_id,size,scramble_len,moves,elapsed_ms,errors,solved
 */
export function exportTrialsToCsv(records: readonly TrialRecord[]): string {
  const headers = [
    'trial_id',
    'size',
    'scramble_len',
    'moves',
    'elapsed_ms',
    'errors',
    'solved',
    'assisted',
    'tps',
    'input_mode',
    'timestamp',
  ];

  const lines = [headers.join(',')];
  for (const r of records) {
    lines.push(
      [
        r.trial_id,
        `${r.size}x${r.size}`,
        r.scramble_len,
        r.moves,
        Math.round(r.elapsed_ms),
        r.errors,
        r.solved,
        r.assisted,
        r.tps.toFixed(2),
        r.input_mode,
        r.timestamp,
      ]
        .map(escapeCsvCell)
        .join(','),
    );
  }

  return `\uFEFF${lines.join('\r\n')}\r\n`;
}

function isValidTrialRecord(raw: unknown): raw is TrialRecord {
  if (!raw || typeof raw !== 'object') return false;
  const r = raw as Record<string, unknown>;
  return (
    typeof r.trial_id === 'number' &&
    (r.size === 3 || r.size === 4 || r.size === 5) &&
    typeof r.scramble_len === 'number' &&
    typeof r.moves === 'number' &&
    typeof r.elapsed_ms === 'number' &&
    typeof r.errors === 'number' &&
    typeof r.solved === 'boolean' &&
    typeof r.assisted === 'boolean' &&
    typeof r.tps === 'number' &&
    typeof r.input_mode === 'string' &&
    typeof r.timestamp === 'string'
  );
}

/**
 * 安全反序列化 localStorage JSON（SPEC §12 第 5 輪）：
 * 遇到損壞字串或異常結構時回傳 corrupted=true 與空陣列，由呼叫端自動重置不崩潰。
 */
export function parseStoredTrials(raw: string | null): {
  records: TrialRecord[];
  corrupted: boolean;
} {
  if (!raw) return { records: [], corrupted: false };
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      return { records: [], corrupted: true };
    }
    const valid = parsed.filter(isValidTrialRecord);
    return {
      records: valid,
      corrupted: valid.length !== parsed.length,
    };
  } catch {
    return { records: [], corrupted: true };
  }
}

/** 計算下一筆遞增 trial_id */
export function getNextTrialId(records: readonly TrialRecord[]): number {
  let maxId = 0;
  for (const r of records) {
    if (r.trial_id > maxId) maxId = r.trial_id;
  }
  return maxId + 1;
}
