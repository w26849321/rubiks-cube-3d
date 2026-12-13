import { describe, expect, it } from 'vitest';
import { CoachGuideTracker } from './CoachGuideTracker';
import { CubeState } from './CubeState';
import { invertMove, parseMoveToken, parseNotation } from './notation';

describe('CoachGuideTracker 多步引導鎖定與 180° 兩次半轉追蹤', () => {
  it('多步序列執行過程中鎖定不跳走，逐一推進 stepIndex，全部按完才載入下一階段', () => {
    // 構造 DF 原地翻反（需要 4 步才能進十字）
    const cube = new CubeState(3);
    cube.applyMoves(parseNotation("F' D R' D'", 3));

    const tracker = new CoachGuideTracker();
    const initial = tracker.syncFromScratch(cube);
    expect(initial.steps.length).toBeGreaterThanOrEqual(2);
    expect(initial.stepIndex).toBe(0);

    const lockedPlan = initial.steps.map((s) => s.notation);

    // 執行第一步：stepIndex 應為 1，且鎖定序列不可跳成別組公式
    const step0 = initial.steps[0];
    cube.applyMove(step0);
    const after1 = tracker.onPlayerMove(step0, cube);
    expect(after1.steps.map((s) => s.notation)).toEqual(lockedPlan);
    expect(after1.stepIndex).toBe(1);

    // 執行剩餘全部步驟直到本組完成 → 自動推進至下一階段（離開 CROSS 且 stepIndex 歸零）
    let finalSnap = after1;
    for (let i = 1; i < initial.steps.length; i++) {
      const cmd = initial.steps[i];
      cube.applyMove(cmd);
      finalSnap = tracker.onPlayerMove(cmd, cube);
    }
    expect(finalSnap.stepIndex).toBe(0);
    expect(finalSnap.advice.stageId).not.toBe('CROSS');
  });

  it('180° 步驟支援「單按 90° 兩次」完成，按第一下亮 1/2 提示不跳走，第二下完成推進', () => {
    // 構造只差 U2 就還原的 AUF 盤面
    const cube = new CubeState(3);
    cube.applyMoves(parseNotation('U2', 3));

    const tracker = new CoachGuideTracker();
    const init = tracker.syncFromScratch(cube);
    expect(init.steps.map((s) => s.notation)).toEqual(['U2']);

    // 玩家不按 R2，改按第一下 U（90°）→ 進入 halfTurnPending，不報錯不重算
    const u1 = parseMoveToken('U', 3);
    cube.applyMove(u1);
    const mid = tracker.onPlayerMove(u1, cube);
    expect(mid.halfTurnPending).toBe(true);
    expect(mid.mistake).toBeNull();
    expect(mid.stepIndex).toBe(0);

    // 再按第二下 U（90°）→ 完成 U2 並直接還原至 SOLVED！
    cube.applyMove(u1);
    const done = tracker.onPlayerMove(u1, cube);
    expect(done.advice.stageId).toBe('SOLVED');
  });

  it('中途轉錯記錄 mistake 且支援 Undo 復原回原進度不遺失步驟', () => {
    const cube = new CubeState(3);
    cube.applyMoves(parseNotation("F' D R' D'", 3));

    const tracker = new CoachGuideTracker();
    const init = tracker.syncFromScratch(cube);
    const firstExpected = init.steps[0];
    // 刻意轉一個不對的面（U）
    const wrongCmd = parseMoveToken(firstExpected.notation.startsWith('U') ? 'L' : 'U', 3);
    cube.applyMove(wrongCmd);
    const errSnap = tracker.onPlayerMove(wrongCmd, cube);
    expect(errSnap.mistake).not.toBeNull();
    expect(errSnap.stepIndex).toBe(0);

    // Undo 該錯步 → 清除錯步並維持在 stepIndex = 0
    const undo = invertMove(wrongCmd, 3);
    cube.applyMove(undo);
    const recovered = tracker.onUndoMove(undo, cube);
    expect(recovered.mistake).toBeNull();
    expect(recovered.stepIndex).toBe(0);
  });
});
