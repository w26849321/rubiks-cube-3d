import { describe, expect, it } from 'vitest';
import { CubeState } from './CubeState';
import { MoveHistory } from './MoveHistory';
import { parseMoveToken, parseNotation } from './notation';
import { generateScramble } from './scrambler';

describe('MoveHistory Undo / Redo 堆疊管理', () => {
  it('空堆疊執行 popUndo / popRedo 安全回傳 null 不報錯', () => {
    const history = new MoveHistory();
    expect(history.canUndo).toBe(false);
    expect(history.canRedo).toBe(false);
    expect(history.popUndo(3)).toBeNull();
    expect(history.popRedo()).toBeNull();
  });

  it('打亂後逐步 Undo 退回可精準還原至初始狀態（SPEC §10 驗收）', () => {
    const initial = new CubeState(3);
    const cube = initial.clone();
    const history = new MoveHistory();

    const { commands } = generateScramble(3, { length: 20 });
    cube.applyMoves(commands);
    history.pushScrambleMoves(commands);

    expect(cube.isSolved()).toBe(false);
    expect(history.undoCount).toBe(20);

    for (let i = 0; i < 20; i++) {
      const undo = history.popUndo(3);
      expect(undo).not.toBeNull();
      cube.applyMove(undo!.inverseCommand);
    }

    expect(cube.isSolved()).toBe(true);
    expect(cube.equalsExact(initial)).toBe(true);
    expect(history.canUndo).toBe(false);
    expect(history.redoCount).toBe(20);
  });

  it('Undo 後執行新轉動會立即清空 Redo 堆疊', () => {
    const history = new MoveHistory();
    const moves = parseNotation('R U F', 3);
    for (const m of moves) history.pushPlayerMove(m);

    const undone = history.popUndo(3);
    expect(undone?.inverseCommand.notation).toBe("F'");
    expect(history.canRedo).toBe(true);
    expect(history.getPlayerNotations()).toEqual(['R', 'U']);

    // 執行新轉動 L → Redo 必須立刻失效
    history.pushPlayerMove(parseMoveToken('L', 3));
    expect(history.canRedo).toBe(false);
    expect(history.popRedo()).toBeNull();
    expect(history.getPlayerNotations()).toEqual(['R', 'U', 'L']);
  });

  it('4×4 寬層 Rw 與 5×5 內層 2R 經 Undo / Redo 後狀態完全一致', () => {
    const cube4 = new CubeState(4);
    const history4 = new MoveHistory();
    const rw = parseMoveToken('Rw', 4);
    cube4.applyMove(rw);
    history4.pushPlayerMove(rw);

    const undo4 = history4.popUndo(4)!;
    cube4.applyMove(undo4.inverseCommand);
    expect(cube4.isSolved()).toBe(true);

    const redo4 = history4.popRedo()!;
    cube4.applyMove(redo4.command);
    expect(cube4.isSolved()).toBe(false);

    const cube5 = new CubeState(5);
    const history5 = new MoveHistory();
    const inner = parseMoveToken("2R'", 5);
    cube5.applyMove(inner);
    history5.pushPlayerMove(inner);

    cube5.applyMove(history5.popUndo(5)!.inverseCommand);
    expect(cube5.isSolved()).toBe(true);
  });
});
