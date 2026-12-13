import { describe, expect, it } from 'vitest';
import {
  computeAoN,
  computeBestMs,
  computeSizeSummary,
  exportTrialsToCsv,
  parseStoredTrials,
  type TrialRecord,
} from './StatsStore';

function makeTrial(id: number, elapsedMs: number, overrides: Partial<TrialRecord> = {}): TrialRecord {
  return {
    trial_id: id,
    size: 3,
    scramble_len: 20,
    moves: 40,
    elapsed_ms: elapsedMs,
    errors: 0,
    solved: true,
    assisted: false,
    tps: Number((40 / (elapsedMs / 1000)).toFixed(2)),
    input_mode: 'keyboard',
    timestamp: '2026-12-13T14:00:00.000Z',
    ...overrides,
  };
}

describe('StatsStore 成績統計與實驗 CSV 匯出', () => {
  it('依 WCA 規則精準計算 Best、ao5 與 ao12（去最快與最慢各一筆）', () => {
    // 5 筆：10000, 12000, 14000, 16000, 30000 → 去 10000 與 30000，平均 (12+14+16)/3 = 14000
    const five = [
      makeTrial(1, 30000),
      makeTrial(2, 12000),
      makeTrial(3, 10000),
      makeTrial(4, 16000),
      makeTrial(5, 14000),
    ];
    expect(computeBestMs(five, 3)).toBe(10000);
    expect(computeAoN(five, 3, 5)).toBe(14000);
    expect(computeAoN(five, 3, 12)).toBeNull(); // 不足 12 筆回傳 null
    expect(computeBestMs(five, 4)).toBeNull(); // 不同尺寸獨立統計

    // 12 筆：1000, 2000..11000, 50000 → 去 1000 與 50000，中位 10 筆為 2000..11000 平均 6500
    const twelve = [
      makeTrial(1, 50000),
      makeTrial(2, 2000),
      makeTrial(3, 3000),
      makeTrial(4, 4000),
      makeTrial(5, 5000),
      makeTrial(6, 6000),
      makeTrial(7, 7000),
      makeTrial(8, 8000),
      makeTrial(9, 9000),
      makeTrial(10, 10000),
      makeTrial(11, 11000),
      makeTrial(12, 1000),
    ];
    expect(computeAoN(twelve, 3, 12)).toBe(6500);

    const summary = computeSizeSummary(twelve, 3);
    expect(summary.totalSolved).toBe(12);
    expect(summary.bestMs).toBe(1000);
    expect(summary.ao12Ms).toBe(6500);
  });

  it('未完成（solved=false）紀錄不計入 Best / ao5，但仍保留於 CSV 匯出', () => {
    const records = [
      makeTrial(1, 12000, { solved: true }),
      makeTrial(2, 5000, { solved: false, errors: 3 }),
    ];
    expect(computeBestMs(records, 3)).toBe(12000);

    const csv = exportTrialsToCsv(records);
    expect(csv.startsWith('\uFEFF')).toBe(true);
    const lines = csv.replace(/^\uFEFF/, '').trim().split('\r\n');
    expect(lines[0]).toBe(
      'trial_id,size,scramble_len,moves,elapsed_ms,errors,solved,assisted,tps,input_mode,timestamp',
    );
    expect(lines).toHaveLength(3);
    expect(lines[2]).toContain('2,3x3,20,40,5000,3,false');
  });

  it('localStorage 資料損壞時安全回傳空陣列與 corrupted=true，絕不崩潰', () => {
    expect(parseStoredTrials('{broken json')).toEqual({ records: [], corrupted: true });
    expect(parseStoredTrials('{"not":"array"}')).toEqual({ records: [], corrupted: true });
    expect(parseStoredTrials(null)).toEqual({ records: [], corrupted: false });

    const validJson = JSON.stringify([makeTrial(1, 15000)]);
    const parsed = parseStoredTrials(validJson);
    expect(parsed.corrupted).toBe(false);
    expect(parsed.records).toHaveLength(1);
  });
});
