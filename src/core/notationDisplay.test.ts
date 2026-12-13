import { describe, expect, it } from 'vitest';
import {
  DEFAULT_NUMERIC_NOTATION_MAP,
  formatDisplaySequence,
  formatDisplayToken,
  parseStoredNumericMap,
} from './notationDisplay';

describe('notationDisplay 記號三模式轉換', () => {
  it('WCA 模式保留原字串；中文模式輸出清楚方位箭頭', () => {
    expect(formatDisplaySequence("R U R' U'", 'wca')).toBe("R U R' U'");
    expect(formatDisplaySequence("R U R' U'", 'chinese')).toBe('右順↑ 上順← 右逆↓ 上逆→');
    expect(formatDisplayToken('Rw2', 'chinese')).toBe('右雙層180');
    expect(formatDisplayToken('2R', 'chinese')).toBe('右內2順↑');
    expect(formatDisplayToken('x2', 'chinese')).toBe('上下翻面');
  });

  it('數字口訣模式支援預設 1–8 代號編號與自訂對照表', () => {
    expect(formatDisplaySequence("R U R' U'", 'numeric')).toBe('4 5 1 2');
    expect(formatDisplaySequence("F' F L L'", 'numeric')).toBe('3 6 7 8');
    expect(formatDisplayToken('R2', 'numeric')).toBe('4×2');
    expect(formatDisplayToken('Rw', 'numeric')).toBe('寬4');

    const custom = { ...DEFAULT_NUMERIC_NOTATION_MAP, R: '8', U: '6' };
    expect(formatDisplaySequence('R U', 'numeric', custom)).toBe('8 6');
  });

  it('損壞的數字對照 JSON 安全退回預設表', () => {
    expect(parseStoredNumericMap('{bad')).toEqual(DEFAULT_NUMERIC_NOTATION_MAP);
  });
});
