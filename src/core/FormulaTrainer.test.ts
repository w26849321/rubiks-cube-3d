import { describe, expect, it } from 'vitest';
import { CubeState } from './CubeState';
import { FORMULAS, getFormulaById } from './formulas';
import { FormulaTrainer } from './FormulaTrainer';
import { parseMoveToken } from './notation';

describe('FormulaTrainer 公式教學與跟隨狀態機', () => {
  it('教學預設倍速為 0.5x，載入公式後先停在步驟 0 供觀察', () => {
    const trainer = new FormulaTrainer();
    expect(trainer.getSpeed()).toBe(0.5);

    const sune = getFormulaById('l1-sune')!;
    const setup = trainer.selectFormula(sune);
    expect(setup.length).toBeGreaterThan(0);
    expect(trainer.getStepIndex()).toBe(0);
    expect(trainer.isPlaying()).toBe(false);
    expect(trainer.getExpectedNextMove()?.notation).toBe('R');
  });

  it('跟隨模式支援 180° 分兩次 90° 完成，整條做完自動打勾且方塊精準還原', () => {
    const trainer = new FormulaTrainer();
    const sune = getFormulaById('l1-sune')!; // R U R' U R U2 R'
    const setup = trainer.selectFormula(sune);
    trainer.setMode('follow');

    const cube = new CubeState(3);
    cube.applyMoves(setup);
    expect(cube.isSolved()).toBe(false);

    // 用兩次 U 完成 U2（模擬鍵盤操作）
    const inputTokens = ['R', 'U', "R'", 'U', 'R', 'U', 'U', "R'"];
    let finished = false;
    for (const token of inputTokens) {
      const cmd = parseMoveToken(token, 3);
      const res = trainer.evaluateFollowMove(cmd);
      cube.applyMove(cmd);
      if (res.outcome === 'correct' && res.completedFormula) {
        finished = true;
      }
    }

    expect(finished).toBe(true);
    expect(cube.isSolved()).toBe(true);
    expect(trainer.isCompleted('l1-sune')).toBe(true);
  });

  it('跟隨模式容錯：整顆 y 旋轉不判錯，且後續步驟自動對齊新朝向', () => {
    const trainer = new FormulaTrainer();
    const rightInsert = getFormulaById('l1-right-insert')!; // U R U' R'
    const setup = trainer.selectFormula(rightInsert);
    trainer.setMode('follow');

    const cube = new CubeState(3);
    cube.applyMoves(setup);

    // 先做一次整顆 y 旋轉（不應判錯）
    const yCmd = parseMoveToken('y', 3);
    const yRes = trainer.evaluateFollowMove(yCmd);
    expect(yRes.outcome).toBe('y_rotation');
    cube.applyMove(yCmd);

    // 原本 R 經過 y 旋轉後對應 F，依序執行 U F U' F' 應精準還原並完成
    const rotatedSteps = ['U', 'F', "U'", "F'"];
    let done = false;
    for (const tok of rotatedSteps) {
      const cmd = parseMoveToken(tok, 3);
      const res = trainer.evaluateFollowMove(cmd);
      expect(res.outcome).toBe('correct');
      cube.applyMove(cmd);
      if (res.outcome === 'correct' && res.completedFormula) done = true;
    }
    expect(done).toBe(true);
    expect(cube.isSolved()).toBe(true);
  });

  it('跟隨模式轉錯會明確提示應轉步法，並可一鍵復原該錯步後繼續完成', () => {
    const trainer = new FormulaTrainer();
    const rightInsert = getFormulaById('l1-right-insert')!; // U R U' R'
    trainer.selectFormula(rightInsert);
    trainer.setMode('follow');

    // 第一步應為 U，故意轉 U'
    const wrong = parseMoveToken("U'", 3);
    const errRes = trainer.evaluateFollowMove(wrong);
    expect(errRes.outcome).toBe('mistake');
    if (errRes.outcome === 'mistake') {
      expect(errRes.mistake.expectedNotation).toBe('U');
      expect(errRes.mistake.actualNotation).toBe("U'");
      expect(errRes.mistake.undoCommand.notation).toBe('U');
    }

    // 一鍵復原錯步
    const undoCmd = trainer.consumeMistakeUndo();
    expect(undoCmd?.notation).toBe('U');
    expect(trainer.getMistake()).toBeNull();
    expect(trainer.getStepIndex()).toBe(0);

    // 建議下一條指向第一個未完成公式
    expect(trainer.getRecommendedNext(FORMULAS)?.id).toBe('l1-right-insert');
  });
});
