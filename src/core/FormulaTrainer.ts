import type { Formula } from './formulas';
import { formatMove, invertMove, invertMoves, parseNotation } from './notation';
import type { Axis, CubeSize, Direction, MoveCommand } from './types';

export type TeachingMode = 'demo' | 'follow';
export type PlaybackSpeed = 0.5 | 1 | 1.5;

export interface FollowMistake {
  readonly expectedNotation: string;
  readonly actualNotation: string;
  readonly undoCommand: MoveCommand;
}

export type FollowEvaluation =
  | { readonly outcome: 'y_rotation' }
  | { readonly outcome: 'half_turn_progress'; readonly expectedNotation: string }
  | { readonly outcome: 'half_turn_cancelled' }
  | { readonly outcome: 'correct'; readonly completedFormula: boolean }
  | { readonly outcome: 'mistake_reverted' }
  | { readonly outcome: 'mistake'; readonly mistake: FollowMistake }
  | { readonly outcome: 'blocked_by_mistake'; readonly mistake: FollowMistake }
  | { readonly outcome: 'already_completed' };

function sameLayerSet(a: readonly number[], b: readonly number[]): boolean {
  if (a.length !== b.length) return false;
  const sa = [...a].sort((x, y) => x - y);
  const sb = [...b].sort((x, y) => x - y);
  for (let i = 0; i < sa.length; i++) {
    if (sa[i] !== sb[i]) return false;
  }
  return true;
}

function isWholeCubeYRotation(cmd: MoveCommand, size: CubeSize): boolean {
  return cmd.axis === 'y' && new Set(cmd.layers).size === size;
}

/**
 * 將預期 MoveCommand 依目前累積的整顆 y 旋轉（quarterY 次 90° 繞 +Y）轉換至世界座標。
 * 使跟隨模式下玩家做 y / y' 調整角度後，後續步驟比對仍 100% 精準對應同一組實體方塊。
 */
export function rotateCommandAroundY(
  cmd: MoveCommand,
  quarterStepsPlusY: number,
  size: CubeSize,
): MoveCommand {
  const steps = ((quarterStepsPlusY % 4) + 4) % 4;
  if (steps === 0 || cmd.axis === 'y') {
    return cmd;
  }

  // 將單次 +90° 繞 +Y：(x, y, z) -> (z, y, -x) 重複套用 steps 次
  let vx = cmd.axis === 'x' ? 1 : 0;
  let vz = cmd.axis === 'z' ? 1 : 0;

  for (let i = 0; i < steps; i++) {
    const nextX = vz;
    const nextZ = -vx;
    vx = nextX;
    vz = nextZ;
  }

  const newAxis: Axis = vx !== 0 ? 'x' : 'z';
  const sign = vx !== 0 ? vx : vz;
  const newDirection: Direction =
    sign > 0 ? cmd.direction : ((cmd.direction * -1) as Direction);
  const newLayers =
    sign > 0 ? [...cmd.layers] : cmd.layers.map((l) => size - 1 - l).sort((a, b) => a - b);

  const transformed: MoveCommand = {
    axis: newAxis,
    layers: newLayers,
    direction: newDirection,
    turns: cmd.turns,
    notation: '',
  };
  transformed.notation = formatMove(transformed, size);
  return transformed;
}

/**
 * 公式教學與跟隨練習狀態機（純邏輯，無 DOM / Three.js 依賴）：
 * - 獨立於自由遊玩 GameSession，絕不污染計時器與紀錄
 * - 教學預設 0.5x 慢速播放，支援 0.5x / 1x / 1.5x
 * - 跟隨模式支援：整顆 y 旋轉容錯不判錯、180° 步驟分兩次 90° 完成、轉錯提示與一鍵復原該步
 */
export class FormulaTrainer {
  private formula: Formula | null = null;
  private steps: MoveCommand[] = [];
  private setupMoves: MoveCommand[] = [];
  private stepIndex = 0;
  private mode: TeachingMode = 'demo';
  private speed: PlaybackSpeed = 0.5; // SPEC §12 第 2 輪：教學預設 0.5x
  private playing = false;
  private yOffsetQuarterPlusY = 0;
  private halfTurnDirection: Direction | null = null;
  private mistake: FollowMistake | null = null;
  private readonly completedIds: Set<string>;

  constructor(initialCompletedIds: Iterable<string> = []) {
    this.completedIds = new Set(initialCompletedIds);
  }

  public getFormula(): Formula | null {
    return this.formula;
  }

  public getSteps(): readonly MoveCommand[] {
    return this.steps;
  }

  public getSetupMoves(): readonly MoveCommand[] {
    return this.setupMoves;
  }

  public getStepIndex(): number {
    return this.stepIndex;
  }

  public getMode(): TeachingMode {
    return this.mode;
  }

  public getSpeed(): PlaybackSpeed {
    return this.speed;
  }

  public isPlaying(): boolean {
    return this.playing;
  }

  public getMistake(): FollowMistake | null {
    return this.mistake;
  }

  public isHalfTurnPending(): boolean {
    return this.halfTurnDirection !== null;
  }

  public isCompleted(formulaId: string): boolean {
    return this.completedIds.has(formulaId);
  }

  public getCompletedIds(): string[] {
    return [...this.completedIds];
  }

  public isAtEnd(): boolean {
    return this.formula !== null && this.stepIndex >= this.steps.length;
  }

  /** 取得目前待執行的下一步指令（已套用累積 y 旋轉偏移）；若已完成則回傳 null */
  public getExpectedNextMove(): MoveCommand | null {
    if (!this.formula || this.stepIndex >= this.steps.length) return null;
    const raw = this.steps[this.stepIndex];
    return rotateCommandAroundY(raw, this.yOffsetQuarterPlusY, this.formula.size);
  }

  /** 依目前倍速計算單步動畫時長（毫秒） */
  public getStepAnimationDurationMs(command: MoveCommand): number {
    const baseMs = command.turns === 2 ? 320 : 240;
    return Math.round(baseMs / this.speed);
  }

  /** 載入並擺盤指定公式（先停住觀察，不自動開始播放） */
  public selectFormula(formula: Formula): MoveCommand[] {
    this.formula = formula;
    this.steps = parseNotation(formula.moves, formula.size);
    this.setupMoves = invertMoves(this.steps, formula.size);
    this.stepIndex = 0;
    this.playing = false;
    this.yOffsetQuarterPlusY = 0;
    this.halfTurnDirection = null;
    this.mistake = null;
    return this.setupMoves;
  }

  public setMode(mode: TeachingMode): void {
    this.mode = mode;
    if (mode === 'follow') {
      this.playing = false;
    } else {
      this.mistake = null;
      this.halfTurnDirection = null;
    }
  }

  public setSpeed(speed: PlaybackSpeed): void {
    this.speed = speed;
  }

  public setPlaying(playing: boolean): void {
    this.playing = playing;
  }

  /** 單步往前（示範模式）：回傳要執行的指令並推進游標 */
  public consumeStepForward(): MoveCommand | null {
    const next = this.getExpectedNextMove();
    if (!next) {
      this.playing = false;
      return null;
    }
    this.stepIndex += 1;
    this.halfTurnDirection = null;
    this.mistake = null;
    if (this.stepIndex >= this.steps.length) {
      this.playing = false;
    }
    return next;
  }

  /** 單步往後（示範模式）：回退游標並回傳逆指令 */
  public consumeStepBackward(): MoveCommand | null {
    if (!this.formula || this.stepIndex <= 0) return null;
    this.playing = false;
    this.halfTurnDirection = null;
    this.mistake = null;
    this.stepIndex -= 1;
    const prev = rotateCommandAroundY(
      this.steps[this.stepIndex],
      this.yOffsetQuarterPlusY,
      this.formula.size,
    );
    return invertMove(prev, this.formula.size);
  }

  /** 一鍵復原跟隨模式中的錯誤步驟，回傳應執行之逆指令 */
  public consumeMistakeUndo(): MoveCommand | null {
    if (!this.mistake) return null;
    const undo = this.mistake.undoCommand;
    this.mistake = null;
    return undo;
  }

  /**
   * 跟隨模式：檢核玩家實際輸入的 MoveCommand。
   * - 整顆 y 旋轉不判錯，同步更新內部座標偏移
   * - 180° 步驟允許用兩次同向 90° 完成（方便鍵盤操作）
   * - 轉錯只提示不懲罰，並保留一鍵復原逆指令
   */
  public evaluateFollowMove(playerCommand: MoveCommand): FollowEvaluation {
    if (!this.formula) {
      return { outcome: 'already_completed' };
    }
    const size = this.formula.size;

    // 1. 整顆 y 旋轉容錯（SPEC §12 第 2 輪）：不判錯
    if (isWholeCubeYRotation(playerCommand, size)) {
      this.yOffsetQuarterPlusY =
        (this.yOffsetQuarterPlusY + playerCommand.direction * playerCommand.turns + 4) % 4;
      return { outcome: 'y_rotation' };
    }

    // 2. 若尚有未復原的錯步：允許玩家直接手轉其逆指令來復原，否則提示先一鍵復原
    if (this.mistake) {
      const undo = this.mistake.undoCommand;
      const matchesUndo =
        playerCommand.axis === undo.axis &&
        sameLayerSet(playerCommand.layers, undo.layers) &&
        playerCommand.turns === undo.turns &&
        (undo.turns === 2 || playerCommand.direction === undo.direction);

      if (matchesUndo) {
        this.mistake = null;
        return { outcome: 'mistake_reverted' };
      }
      return { outcome: 'blocked_by_mistake', mistake: this.mistake };
    }

    const expected = this.getExpectedNextMove();
    if (!expected) {
      return { outcome: 'already_completed' };
    }

    const sameAxisAndLayers =
      playerCommand.axis === expected.axis &&
      sameLayerSet(playerCommand.layers, expected.layers);

    // 3. 處理 180° 目標步（允許一次 180° 或兩次同向 90°）
    if (expected.turns === 2) {
      if (sameAxisAndLayers && playerCommand.turns === 2 && this.halfTurnDirection === null) {
        return this.advanceFollowStep();
      }
      if (sameAxisAndLayers && playerCommand.turns === 1) {
        if (this.halfTurnDirection === null) {
          this.halfTurnDirection = playerCommand.direction;
          return {
            outcome: 'half_turn_progress',
            expectedNotation: expected.notation,
          };
        }
        if (this.halfTurnDirection === playerCommand.direction) {
          this.halfTurnDirection = null;
          return this.advanceFollowStep();
        }
        // 反轉回原位，取消半步狀態
        this.halfTurnDirection = null;
        return { outcome: 'half_turn_cancelled' };
      }
    } else if (
      sameAxisAndLayers &&
      playerCommand.turns === 1 &&
      playerCommand.direction === expected.direction
    ) {
      return this.advanceFollowStep();
    }

    // 4. 轉錯：記錄錯步與一鍵復原逆指令
    const mistake: FollowMistake = {
      expectedNotation: expected.notation,
      actualNotation: playerCommand.notation,
      undoCommand: invertMove(playerCommand, size),
    };
    this.mistake = mistake;
    return { outcome: 'mistake', mistake };
  }

  private advanceFollowStep(): FollowEvaluation {
    this.stepIndex += 1;
    const completedFormula = this.formula !== null && this.stepIndex >= this.steps.length;
    if (completedFormula && this.formula) {
      this.completedIds.add(this.formula.id);
    }
    return { outcome: 'correct', completedFormula };
  }

  /** 手動標記某公式已完成（例如完整看完或測試） */
  public markCompleted(formulaId: string): void {
    this.completedIds.add(formulaId);
  }

  /** 從清單中找出「建議下一條」（第一個尚未完成的公式） */
  public getRecommendedNext(formulas: readonly Formula[]): Formula | null {
    return formulas.find((f) => !this.completedIds.has(f.id)) ?? null;
  }
}
