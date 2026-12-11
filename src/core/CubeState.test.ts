import { describe, expect, it } from 'vitest';
import { CubeState, checkInvariants3x3 } from './CubeState';
import { invertMove, invertMoves, parseMoveToken, parseNotation } from './notation';
import type { CubeSize } from './types';

describe('CubeState 核心狀態引擎', () => {
  it.each<[CubeSize, number, number[]]>([
    [3, 26, [-2, 0, 2]],
    [4, 56, [-3, -1, 1, 3]],
    [5, 98, [-4, -2, 0, 2, 4]],
  ])('%dx%d 初始狀態應包含 %d 個可見 cubie、整數座標正確且 isSolved=true', (size, expectedCount, expectedCoords) => {
    const cube = new CubeState(size);
    expect(cube.cubieCount).toBe(expectedCount);
    expect(cube.isSolved()).toBe(true);

    const coordSet = new Set<number>();
    for (const cubie of cube.getCubies()) {
      for (const v of cubie.position) {
        expect(Number.isInteger(v)).toBe(true);
        coordSet.add(v);
      }
    }
    expect([...coordSet].sort((a, b) => a - b)).toEqual(expectedCoords);
  });

  it('3×3 執行 R 後 isSolved=false，再執行 R\' 回到精準還原', () => {
    const initial = new CubeState(3);
    const cube = initial.clone();

    cube.applyMove(parseMoveToken('R', 3));
    expect(cube.isSolved()).toBe(false);

    cube.applyMove(parseMoveToken("R'", 3));
    expect(cube.isSolved()).toBe(true);
    expect(cube.equalsExact(initial)).toBe(true);
  });

  it('3×3 執行 R U R\' U\' 重複 6 次精準還原（SPEC §10 驗收底線）', () => {
    const initial = new CubeState(3);
    const cube = initial.clone();
    const sexyMove = parseNotation("R U R' U'", 3);

    for (let i = 1; i <= 5; i++) {
      cube.applyMoves(sexyMove);
      expect(cube.isSolved()).toBe(false);
    }

    cube.applyMoves(sexyMove);
    expect(cube.isSolved()).toBe(true);
    expect(cube.equalsExact(initial)).toBe(true);
  });

  it('3×3 六個基本面各轉 4 次 90° 或 2 次 180° 皆精準還原', () => {
    const faces = ['U', 'D', 'L', 'R', 'F', 'B'];
    const initial = new CubeState(3);

    for (const face of faces) {
      const cube90 = initial.clone();
      const move90 = parseMoveToken(face, 3);
      for (let i = 0; i < 4; i++) {
        cube90.applyMove(move90);
      }
      expect(cube90.isSolved()).toBe(true);
      expect(cube90.equalsExact(initial)).toBe(true);

      const cube180 = initial.clone();
      const move180 = parseMoveToken(`${face}2`, 3);
      cube180.applyMove(move180);
      expect(cube180.isSolved()).toBe(false);
      cube180.applyMove(move180);
      expect(cube180.isSolved()).toBe(true);
      expect(cube180.equalsExact(initial)).toBe(true);
    }
  });

  it('4×4 寬層 Rw / r 轉動後以反向指令精準還原', () => {
    const initial = new CubeState(4);
    const cube = initial.clone();

    const rw = parseMoveToken('Rw', 4);
    expect(rw.layers).toEqual([2, 3]);
    cube.applyMove(rw);
    expect(cube.isSolved()).toBe(false);

    const rwInv = invertMove(rw, 4);
    expect(rwInv.notation).toBe("Rw'");
    cube.applyMove(rwInv);
    expect(cube.isSolved()).toBe(true);
    expect(cube.equalsExact(initial)).toBe(true);

    // 小寫 r 與 Rw 等價
    const rLower = parseMoveToken('r', 4);
    cube.applyMove(rLower);
    expect(cube.isSolved()).toBe(false);
    cube.applyMove(invertMove(rLower, 4));
    expect(cube.equalsExact(initial)).toBe(true);
  });

  it('5×5 內層 2R、3R 與寬層 3Rw 轉動後以反向指令精準還原', () => {
    const initial = new CubeState(5);

    for (const token of ['2R', '3R', 'Rw', '3Rw', "2U'"]) {
      const cube = initial.clone();
      const move = parseMoveToken(token, 5);
      cube.applyMove(move);
      expect(cube.isSolved()).toBe(false);

      cube.applyMove(invertMove(move, 5));
      expect(cube.isSolved()).toBe(true);
      expect(cube.equalsExact(initial)).toBe(true);
    }
  });

  it('3×3 與 5×5 中層 M / E / S 轉 4 次或反向指令皆還原', () => {
    for (const size of [3, 5] as CubeSize[]) {
      const initial = new CubeState(size);
      for (const slice of ['M', 'E', 'S']) {
        const cube = initial.clone();
        const move = parseMoveToken(slice, size);
        cube.applyMove(move);
        expect(cube.isSolved()).toBe(false);

        cube.applyMove(invertMove(move, size));
        expect(cube.equalsExact(initial)).toBe(true);
      }
    }
  });

  it('整顆旋轉 x / y / z 後 isSolved 仍應為 true（不綁定白上綠前）', () => {
    const cube = new CubeState(3);
    const rotations = parseNotation("x y' z2 x' y", 3);

    for (const rot of rotations) {
      cube.applyMove(rot);
      expect(cube.isSolved()).toBe(true);
    }
  });

  it('連續執行 120 步並接完整逆序列後精準歸位，無任何浮點漂移', () => {
    const baseSequence = parseNotation("R U2 F' L D' B2 M' Rw x U' F R2", 3);
    const forward = Array.from({ length: 10 }, () => baseSequence).flat();
    expect(forward.length).toBe(120);

    const initial = new CubeState(3);
    const cube = initial.clone();

    cube.applyMoves(forward);
    cube.applyMoves(invertMoves(forward, 3));

    expect(cube.isSolved()).toBe(true);
    expect(cube.equalsExact(initial)).toBe(true);

    // 確認所有旋轉矩陣元素皆保持精準整數 {-1, 0, 1}
    for (const cubie of cube.getCubies()) {
      for (const row of cubie.rotation) {
        for (const val of row) {
          expect([-1, 0, 1]).toContain(val);
        }
      }
    }
  });

  it('3×3 群論合法性不變量在各種操作與整顆旋轉後皆恆成立', () => {
    const testCases = [
      '',
      'R',
      'F',
      "R U R' U'",
      "R U R' U R U2 R'", // Sune
      "R U R' U' R' F R2 U' R' U' R U R' F'", // T-perm
      "x y' R U2 D' B L' F2 M E' S R'",
    ];

    for (const alg of testCases) {
      const cube = new CubeState(3);
      cube.applyMoves(parseNotation(alg, 3));
      const result = checkInvariants3x3(cube);

      expect(result.valid).toBe(true);
      expect(result.cornerTwistSum % 3).toBe(0);
      expect(result.edgeFlipSum % 2).toBe(0);
      expect(result.cornerParity).toBe(result.edgeParity);
    }
  });

  it('Sune 公式不破壞前兩層（F2L），僅作用於頂層（幾何方向雙重確認）', () => {
    const initial = new CubeState(3);
    const cube = initial.clone();
    cube.applyMoves(parseNotation("R U R' U R U2 R'", 3));

    // 所有原本在 y <= 0（中層與底層）的 cubie 應完全不動
    const initCubies = initial.getCubies();
    const afterCubies = cube.getCubies();
    for (let i = 0; i < initCubies.length; i++) {
      if (initCubies[i].position[1] <= 0) {
        expect(afterCubies[i].position).toEqual(initCubies[i].position);
        expect(afterCubies[i].rotation).toEqual(initCubies[i].rotation);
      }
    }
  });

  it('applyMove 傳入越界層序號應拋出 RangeError', () => {
    const cube = new CubeState(3);
    expect(() =>
      cube.applyMove({
        axis: 'x',
        layers: [3],
        direction: -1,
        turns: 1,
        notation: 'invalid',
      }),
    ).toThrow(RangeError);
  });
});
