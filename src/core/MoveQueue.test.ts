import { describe, expect, it } from 'vitest';
import { CubeState } from './CubeState';
import { MoveQueue } from './MoveQueue';
import { parseNotation } from './notation';

describe('MoveQueue 轉動佇列', () => {
  it('快速連按 U R F 時嚴格依序執行，不吃鍵、不交錯', () => {
    const state = new CubeState(3);
    const events: string[] = [];
    const activeCallbacks: Array<() => void> = [];

    const queue = new MoveQueue(state, {
      animate: (cmd, affectedIds, onComplete) => {
        // 3×3 單層外層必含 9 顆 cubie
        expect(affectedIds).toHaveLength(9);
        events.push(`start:${cmd.notation}`);
        activeCallbacks.push(onComplete);
      },
      onMoveSettled: (cmd) => {
        events.push(`settled:${cmd.notation}`);
      },
    });

    const [u, r, f] = parseNotation('U R F', 3);
    queue.enqueue(u);
    queue.enqueue(r);
    queue.enqueue(f);

    // 只有第一步啟動動畫，其餘兩步安穩排在佇列內不交錯
    expect(queue.isBusy).toBe(true);
    expect(queue.pendingCount).toBe(2);
    expect(events).toEqual(['start:U']);
    expect(activeCallbacks).toHaveLength(1);

    // 完成 U → 自動啟動 R
    activeCallbacks.shift()!();
    expect(events).toEqual(['start:U', 'settled:U', 'start:R']);
    expect(queue.pendingCount).toBe(1);

    // 完成 R → 自動啟動 F
    activeCallbacks.shift()!();
    expect(events).toEqual(['start:U', 'settled:U', 'start:R', 'settled:R', 'start:F']);
    expect(queue.pendingCount).toBe(0);

    // 完成 F → 佇列清空回歸閒置
    activeCallbacks.shift()!();
    expect(events).toEqual([
      'start:U',
      'settled:U',
      'start:R',
      'settled:R',
      'start:F',
      'settled:F',
    ]);
    expect(queue.isBusy).toBe(false);
  });

  it('每步必先更新 CubeState 再呼叫動畫（驗證唯一真相來源順序）', () => {
    const state = new CubeState(3);
    let solvedWhenAnimateCalled = true;

    const queue = new MoveQueue(state, {
      animate: (_cmd, _ids, onComplete) => {
        // 進到 animate 時，CubeState 應已套用 R 而變成未還原
        solvedWhenAnimateCalled = state.isSolved();
        onComplete();
      },
    });

    queue.enqueueMany(parseNotation('R', 3));
    expect(solvedWhenAnimateCalled).toBe(false);
  });

  it('透過 MoveQueue 連續執行 R U R\' U\' 六次後精準還原', () => {
    const initial = new CubeState(3);
    const state = initial.clone();
    const settledLog: string[] = [];

    const queue = new MoveQueue(state, {
      onMoveSettled: (cmd) => settledLog.push(cmd.notation),
    });

    const sexy = parseNotation("R U R' U'", 3);
    for (let i = 0; i < 6; i++) {
      queue.enqueueMany(sexy);
    }

    expect(settledLog).toHaveLength(24);
    expect(state.isSolved()).toBe(true);
    expect(state.equalsExact(initial)).toBe(true);
  });

  it('連續排入 100 步以上（同步模式）不堆疊溢位且狀態完全正確', () => {
    const initial = new CubeState(3);
    const state = initial.clone();
    const queue = new MoveQueue(state);

    // 4×25 = 100 步 R，必回到原狀
    const moves = parseNotation('R '.repeat(100), 3);
    queue.enqueueMany(moves);

    expect(state.isSolved()).toBe(true);
    expect(state.equalsExact(initial)).toBe(true);
    expect(queue.isBusy).toBe(false);
  });

  it('flushRemaining() 可瞬間跳過剩餘打亂動畫，狀態與逐步執行完全一致', () => {
    const expected = new CubeState(3);
    const sequence = parseNotation("R U F' D2 L B' U2 R'", 3);
    expected.applyMoves(sequence);

    const state = new CubeState(3);
    let abortedCount = 0;
    let drainedCount = 0;
    let settledCount = 0;

    const queue = new MoveQueue(state, {
      animate: (_cmd, _ids, _onComplete) => {
        // 刻意不立即呼叫 onComplete，模擬正在播放第 1 步動畫
      },
      onAbortActiveAnimation: () => {
        abortedCount += 1;
      },
      onMoveSettled: () => {
        settledCount += 1;
      },
      onQueueDrained: () => {
        drainedCount += 1;
      },
    });

    queue.enqueueMany(sequence, { durationMs: 40 });
    expect(queue.isBusy).toBe(true);
    expect(queue.pendingCount).toBe(sequence.length - 1);

    // 模擬玩家再按一次打亂鍵跳過動畫
    queue.flushRemaining();

    expect(queue.isBusy).toBe(false);
    expect(queue.pendingCount).toBe(0);
    expect(abortedCount).toBe(1);
    expect(settledCount).toBe(sequence.length);
    expect(drainedCount).toBe(1);
    expect(state.equalsExact(expected)).toBe(true);
  });
});
