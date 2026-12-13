import { analyzeCubeProgress, type CoachAdvice, type CoachStyle } from './CubeCoach';
import type { CubeState } from './CubeState';
import { invertMove, parseNotation } from './notation';
import type { CubeSize, Direction, MoveCommand } from './types';

export interface GuideMistake {
  readonly expectedNotation: string;
  readonly actualNotation: string;
  readonly undoCommand: MoveCommand;
}

export interface CoachGuideSnapshot {
  readonly advice: CoachAdvice;
  /** 鎖定中的世界座標系多步引導序列 */
  readonly steps: readonly MoveCommand[];
  /** 目前亮燈等待玩家執行的步驟索引（0..steps.length） */
  readonly stepIndex: number;
  /** 若當前步驟為 180° 且玩家已完成第一下 90°，記錄該半轉方向（提示再轉一次即完成） */
  readonly halfTurnPending: boolean;
  /** 若玩家中途轉錯，記錄錯步資訊與一鍵復原逆指令 */
  readonly mistake: GuideMistake | null;
}

function sameLayerSet(a: readonly number[], b: readonly number[]): boolean {
  if (a.length !== b.length) return false;
  const sa = [...a].sort((x, y) => x - y);
  const sb = [...b].sort((x, y) => x - y);
  return sa.every((v, i) => v === sb[i]);
}

function sameMove(a: MoveCommand, b: MoveCommand): boolean {
  if (a.axis !== b.axis || !sameLayerSet(a.layers, b.layers)) return false;
  if (a.turns !== b.turns) return false;
  return a.turns === 2 || a.direction === b.direction;
}

/**
 * 自由遊玩多步引導鎖定追蹤器（純邏輯，零 Three.js / DOM 依賴）：
 * - 一旦 CoachAdvice 產出多步引導序列（如 4 步翻反邊、8 步中層插邊、14 步 T-perm），
 *   即鎖定該組序列，逐一亮燈顯示玩家按到第幾步，絕不按第一步就跳走或陷入來回死循環。
 * - 180° 步驟同時支援「R2+面鍵一次完成」與「單按面鍵兩次 90° 完成」。
 * - 全部步驟按完後才自動分析最新盤面、銜接下一階段引導，一路從 0% 帶到 100% 還原。
 */
export class CoachGuideTracker {
  private size: CubeSize = 3;
  private style: CoachStyle = 'intermediate';
  private advice: CoachAdvice | null = null;
  private steps: MoveCommand[] = [];
  private stepIndex = 0;
  private halfTurnDirection: Direction | null = null;
  private mistake: GuideMistake | null = null;

  public getStyle(): CoachStyle {
    return this.style;
  }

  public setStyle(style: CoachStyle, state?: CubeState): CoachGuideSnapshot | null {
    this.style = style;
    if (state) {
      return this.syncFromScratch(state);
    }
    return null;
  }

  /** 重新分析盤面並鎖定全新一組引導步驟（開局、打亂、重設、換尺寸、切換流派或按「重新偵測」時呼叫） */
  public syncFromScratch(state: CubeState): CoachGuideSnapshot {
    this.size = state.size;
    this.advice = analyzeCubeProgress(state, this.style);
    this.steps = this.advice.nextMoves
      ? parseNotation(this.advice.nextMoves, state.size)
      : [];
    this.stepIndex = 0;
    this.halfTurnDirection = null;
    this.mistake = null;
    return this.getSnapshot(state);
  }

  public getSnapshot(state: CubeState): CoachGuideSnapshot {
    if (!this.advice || this.size !== state.size) {
      return this.syncFromScratch(state);
    }
    return {
      advice: this.advice,
      steps: this.steps,
      stepIndex: this.stepIndex,
      halfTurnPending: this.halfTurnDirection !== null,
      mistake: this.mistake,
    };
  }

  /**
   * 玩家剛完成一步轉動（playerCommand 已套用至 updatedState）後更新引導進度：
   * - 命中當前步 → stepIndex 前進（若全部完成則自動載入下一階段引導）
   * - 180° 步驟轉了 90° → 進入半轉進度（1/2），不跳走也不判錯
   * - 轉錯 → 記錄錯步並保留當前進度，讓玩家復原或選擇重新偵測
   */
  public onPlayerMove(playerCommand: MoveCommand, updatedState: CubeState): CoachGuideSnapshot {
    if (updatedState.isSolved()) {
      return this.syncFromScratch(updatedState);
    }
    if (!this.advice || this.size !== updatedState.size || this.steps.length === 0) {
      return this.syncFromScratch(updatedState);
    }

    // 1. 若尚有未復原錯步：玩家主動轉出其逆指令即清除錯步，否則重新規劃以免越偏越遠
    if (this.mistake) {
      if (sameMove(playerCommand, this.mistake.undoCommand)) {
        this.mistake = null;
        return this.getSnapshot(updatedState);
      }
      // 玩家無視錯步繼續自由轉 → 自動順應玩家從最新盤面重新規劃
      return this.syncFromScratch(updatedState);
    }

    const expected = this.steps[this.stepIndex];
    if (!expected) {
      return this.syncFromScratch(updatedState);
    }

    const sameAxisAndLayers =
      playerCommand.axis === expected.axis &&
      sameLayerSet(playerCommand.layers, expected.layers);

    // 2. 180° 目標步（允許 1 次 180° 或同方向連轉 2 次 90°）
    if (expected.turns === 2) {
      if (sameAxisAndLayers && playerCommand.turns === 2 && this.halfTurnDirection === null) {
        return this.advanceStep(updatedState);
      }
      if (sameAxisAndLayers && playerCommand.turns === 1) {
        if (this.halfTurnDirection === null) {
          this.halfTurnDirection = playerCommand.direction;
          return this.getSnapshot(updatedState);
        }
        if (this.halfTurnDirection === playerCommand.direction) {
          this.halfTurnDirection = null;
          return this.advanceStep(updatedState);
        }
        // 反向轉回原位 → 取消半轉狀態
        this.halfTurnDirection = null;
        return this.getSnapshot(updatedState);
      }
    } else if (
      sameAxisAndLayers &&
      playerCommand.turns === 1 &&
      playerCommand.direction === expected.direction
    ) {
      return this.advanceStep(updatedState);
    }

    // 3. 轉錯步：鎖定並提示應按哪步＋提供一鍵復原（保留原本步驟位置不丟失）
    this.mistake = {
      expectedNotation: expected.notation,
      actualNotation: playerCommand.notation,
      undoCommand: invertMove(playerCommand, this.size),
    };
    return this.getSnapshot(updatedState);
  }

  /** 玩家按下 Undo（Ctrl+Z / Backspace / 觸控板）時智慧同步引導游標 */
  public onUndoMove(inverseCommand: MoveCommand, updatedState: CubeState): CoachGuideSnapshot {
    if (updatedState.isSolved()) {
      return this.syncFromScratch(updatedState);
    }
    if (!this.advice || this.size !== updatedState.size || this.steps.length === 0) {
      return this.syncFromScratch(updatedState);
    }

    if (this.mistake && sameMove(inverseCommand, this.mistake.undoCommand)) {
      this.mistake = null;
      return this.getSnapshot(updatedState);
    }

    if (this.halfTurnDirection !== null) {
      const expected = this.steps[this.stepIndex];
      if (
        expected &&
        inverseCommand.axis === expected.axis &&
        sameLayerSet(inverseCommand.layers, expected.layers) &&
        inverseCommand.turns === 1 &&
        inverseCommand.direction === ((this.halfTurnDirection * -1) as Direction)
      ) {
        this.halfTurnDirection = null;
        return this.getSnapshot(updatedState);
      }
    }

    if (this.stepIndex > 0) {
      const prevStep = this.steps[this.stepIndex - 1];
      if (sameMove(inverseCommand, invertMove(prevStep, this.size))) {
        this.stepIndex -= 1;
        this.mistake = null;
        return this.getSnapshot(updatedState);
      }
    }

    return this.syncFromScratch(updatedState);
  }

  private advanceStep(updatedState: CubeState): CoachGuideSnapshot {
    this.stepIndex += 1;
    this.halfTurnDirection = null;
    this.mistake = null;
    // 全部步驟完成後，才重新分析盤面進入下一階段／下一組公式！
    if (this.stepIndex >= this.steps.length) {
      return this.syncFromScratch(updatedState);
    }
    return this.getSnapshot(updatedState);
  }
}
