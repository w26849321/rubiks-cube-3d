import { describe, expect, it } from 'vitest';
import {
  formatMove,
  formatMoves,
  invertMove,
  invertMoves,
  parseMoveToken,
  parseNotation,
} from './notation';

describe('notation 公式解析與格式化', () => {
  it('解析標準公式字串並能反向輸出一致字串', () => {
    const formula = "R U R' U' F2 D' L B2";
    const moves = parseNotation(formula, 3);
    expect(moves).toHaveLength(8);
    expect(formatMoves(moves, 3)).toBe(formula);
  });

  it('支援寬層 Rw / r / 3Rw 與內層 2R / 3R 解析與格式化', () => {
    const rw4 = parseMoveToken('Rw', 4);
    expect(rw4).toMatchObject({ axis: 'x', layers: [2, 3], direction: -1, turns: 1 });
    expect(formatMove(rw4, 4)).toBe('Rw');

    const rLower4 = parseMoveToken("r'", 4);
    expect(rLower4).toMatchObject({ axis: 'x', layers: [2, 3], direction: 1, turns: 1 });
    expect(formatMove(rLower4, 4)).toBe("Rw'");

    const inner2R4 = parseMoveToken('2R', 4);
    expect(inner2R4).toMatchObject({ axis: 'x', layers: [2], direction: -1, turns: 1 });
    expect(formatMove(inner2R4, 4)).toBe('2R');

    const inner2R5 = parseMoveToken("2R'", 5);
    expect(inner2R5).toMatchObject({ axis: 'x', layers: [3], direction: 1, turns: 1 });
    expect(formatMove(inner2R5, 5)).toBe("2R'");

    const wide3Rw5 = parseMoveToken('3Rw2', 5);
    expect(wide3Rw5).toMatchObject({ axis: 'x', layers: [2, 3, 4], turns: 2 });
    expect(formatMove(wide3Rw5, 5)).toBe('3Rw2');
  });

  it('支援中層 M E S 與整顆旋轉 x y z', () => {
    const moves = parseNotation("M E' S2 x y' z2", 3);
    expect(moves.map((m) => m.layers)).toEqual([
      [1],
      [1],
      [1],
      [0, 1, 2],
      [0, 1, 2],
      [0, 1, 2],
    ]);
    expect(formatMoves(moves, 3)).toBe("M E' S2 x y' z2");
  });

  it('容許全形彎曲單引號與多餘空白', () => {
    const moves = parseNotation('  R   U’   R’  ', 3);
    expect(formatMoves(moves, 3)).toBe("R U' R'");
  });

  it('invertMove 與 invertMoves 產生正確逆序列', () => {
    const moves = parseNotation("R U2 F' Rw", 4);
    const inv = invertMoves(moves, 4);
    expect(formatMoves(inv, 4)).toBe("Rw' F U2 R'");

    const r2 = parseMoveToken('R2', 3);
    expect(invertMove(r2, 3).notation).toBe('R2');
  });

  it('空字串回傳空陣列；非法記號或偶數階中層應拋出錯誤', () => {
    expect(parseNotation('   ', 3)).toEqual([]);
    expect(() => parseMoveToken('M', 4)).toThrow();
    expect(() => parseMoveToken('6R', 5)).toThrow(RangeError);
    expect(() => parseMoveToken('Q', 3)).toThrow();
  });
});
