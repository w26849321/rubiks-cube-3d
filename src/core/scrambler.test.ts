import { describe, expect, it } from 'vitest';
import { CubeState, checkInvariants3x3 } from './CubeState';
import { DEFAULT_SCRAMBLE_LENGTH, generateScramble } from './scrambler';
import type { CubeSize } from './types';

/** 簡易可重現偽亂數產生器（LCG），確保單元測試穩定不浮動 */
function createSeededRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (1664525 * state + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

function layersKey(layers: readonly number[]): string {
  return [...layers].sort((a, b) => a - b).join(',');
}

describe('scrambler 打亂序列產生器', () => {
  it.each<[CubeSize, number]>([
    [3, 20],
    [4, 40],
    [5, 60],
  ])('%dx%d 預設打亂步數為 %d 步且過濾連續同面與同軸冗餘', (size, expectedLen) => {
    expect(DEFAULT_SCRAMBLE_LENGTH[size]).toBe(expectedLen);

    const rng = createSeededRng(20261212 + size);
    const result = generateScramble(size, { rng });

    expect(result.commands).toHaveLength(expectedLen);
    expect(result.notation.split(' ')).toHaveLength(expectedLen);

    // 驗證沒有連續同面與連續同軸重複層集合（如 R R' 或 R L R'）
    let currentAxis: string | null = null;
    const seenLayers = new Set<string>();
    for (const cmd of result.commands) {
      const key = layersKey(cmd.layers);
      if (cmd.axis !== currentAxis) {
        currentAxis = cmd.axis;
        seenLayers.clear();
      } else {
        expect(seenLayers.has(key)).toBe(false);
      }
      seenLayers.add(key);
    }

    // 套用後確實處於打亂狀態
    const cube = new CubeState(size);
    cube.applyMoves(result.commands);
    expect(cube.isSolved()).toBe(false);
  });

  it('3×3 打亂結果恆滿足群論合法性不變量', () => {
    const rng = createSeededRng(999);
    for (let trial = 0; trial < 10; trial++) {
      const { commands } = generateScramble(3, { rng });
      const cube = new CubeState(3);
      cube.applyMoves(commands);

      expect(cube.isSolved()).toBe(false);
      expect(checkInvariants3x3(cube).valid).toBe(true);
    }
  });
});
