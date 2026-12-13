import { describe, expect, it } from 'vitest';
import { GameSession, formatElapsedMs } from './GameSession';
import { parseMoveToken } from './notation';

describe('GameSession 遊戲狀態機與計時器', () => {
  it('初始為 IDLE、計時顯示 --:--.--，自由轉動還原不誤觸通關', () => {
    const session = new GameSession(3);
    expect(session.getPhase()).toBe('IDLE');
    expect(formatElapsedMs(session.computeElapsedMs(1000))).toBe('--:--.--');

    // 在未打亂狀態下轉動並還原，絕不觸發 SOLVED
    expect(session.onPlayerMoveStarted(parseMoveToken('R', 3), 1100)).toBe(false);
    expect(session.onMoveSettled(true, 1200)).toBeNull();
    expect(session.getPhase()).toBe('IDLE');
    expect(session.needsConfirmationToReset()).toBe(false);
  });

  it('完整流轉 IDLE → SCRAMBLING → READY → SOLVING → SOLVED', () => {
    const session = new GameSession(3);

    session.startScramble("R U R' U'");
    expect(session.getPhase()).toBe('SCRAMBLING');
    expect(formatElapsedMs(session.computeElapsedMs(1000))).toBe('--:--.--');

    session.finishScramble();
    expect(session.getPhase()).toBe('READY');
    expect(formatElapsedMs(session.computeElapsedMs(1500))).toBe('00:00.00');

    // 整顆旋轉 y 在 READY 期間不啟動計時也不計步
    expect(session.onPlayerMoveStarted(parseMoveToken('y', 3), 1600)).toBe(false);
    expect(session.getPhase()).toBe('READY');

    // 第一下有效轉層（180° R2 亦只計 HTM 1 步）啟動計時
    expect(session.onPlayerMoveStarted(parseMoveToken('R2', 3), 2000)).toBe(true);
    expect(session.getPhase()).toBe('SOLVING');
    expect(session.needsConfirmationToReset()).toBe(true);
    expect(session.getSnapshot(2500).moves).toBe(1);
    expect(formatElapsedMs(session.computeElapsedMs(2500))).toBe('00:00.50');

    // 第二步並達成還原 → 凍結計時進入 SOLVED
    expect(session.onPlayerMoveStarted(parseMoveToken('U', 3), 3200)).toBe(true);
    const summary = session.onMoveSettled(true, 3350);
    expect(summary).not.toBeNull();
    expect(summary).toMatchObject({
      size: 3,
      elapsedMs: 1350,
      moves: 2,
      scrambleNotation: "R U R' U'",
    });
    expect(session.getPhase()).toBe('SOLVED');
    // 凍結後時間不再跳動
    expect(session.computeElapsedMs(9999)).toBe(1350);
    expect(formatElapsedMs(session.computeElapsedMs(9999))).toBe('00:01.35');
  });

  it('Esc 暫停與繼續精準累計時間，Reset 後回到 IDLE', () => {
    const session = new GameSession(4);
    session.startScramble('Rw U2');
    session.finishScramble();

    session.onPlayerMoveStarted(parseMoveToken('U2', 4), 1000);
    expect(session.pause(2200)).toBe(true);
    expect(session.getPhase()).toBe('PAUSED');
    expect(session.needsConfirmationToReset()).toBe(true);
    expect(session.computeElapsedMs(5000)).toBe(1200);

    expect(session.resume(5000)).toBe(true);
    expect(session.getPhase()).toBe('SOLVING');
    expect(session.computeElapsedMs(5800)).toBe(2000);

    session.reset(5);
    expect(session.getSize()).toBe(5);
    expect(session.getPhase()).toBe('IDLE');
    expect(session.computeElapsedMs(6000)).toBeNull();
  });

  it('計時中使用 Undo 不增加 HTM 步數，但成績標記 assisted=true', () => {
    const session = new GameSession(3);
    session.startScramble('R');
    session.finishScramble();

    session.onPlayerMoveStarted(parseMoveToken('U', 3), 1000);
    expect(session.getSnapshot(1100).moves).toBe(1);
    expect(session.getSnapshot(1100).assisted).toBe(false);

    // 執行 Undo：呼叫 markAssisted()，不呼叫 onPlayerMoveStarted
    session.markAssisted();
    expect(session.getSnapshot(1200).moves).toBe(1);
    expect(session.getSnapshot(1200).assisted).toBe(true);

    const summary = session.onMoveSettled(true, 1500);
    expect(summary?.moves).toBe(1);
    expect(summary?.assisted).toBe(true);
    expect(summary?.errors).toBe(1);
    expect(summary?.scrambleLength).toBe(1);
    expect(summary?.inputMode).toBe('keyboard');
  });

  it('混合使用滑鼠與鍵盤時自動標記 inputMode 為 mixed', () => {
    const session = new GameSession(3);
    session.startScramble('R U', 2);
    session.finishScramble();

    session.onPlayerMoveStarted(parseMoveToken("U'", 3), 1000, 'mouse');
    session.onPlayerMoveStarted(parseMoveToken("R'", 3), 1400, 'keyboard');
    const summary = session.onMoveSettled(true, 1800);
    expect(summary?.inputMode).toBe('mixed');
    expect(summary?.scrambleLength).toBe(2);
  });
});
