import type { InputModeTag } from './StatsStore';
import type { CubeSize, MoveCommand } from './types';

export type InputSource = 'mouse' | 'keyboard' | 'gamepad';

/** 遊戲狀態機（SPEC §6：IDLE → SCRAMBLING → READY → SOLVING ↔ PAUSED → SOLVED） */
export type GamePhase =
  | 'IDLE'
  | 'SCRAMBLING'
  | 'READY'
  | 'SOLVING'
  | 'PAUSED'
  | 'SOLVED';

export interface SolveSummary {
  size: CubeSize;
  elapsedMs: number;
  moves: number;
  scrambleLength: number;
  scrambleNotation: string;
  /** 本局是否曾使用 Undo / Redo 輔助（SPEC §12 第 5 輪） */
  assisted: boolean;
  /** 本局 Undo / 誤觸次數（供 SPEC §9 實驗 CSV errors 欄位使用） */
  errors: number;
  /** 本局實際使用之輸入來源（mouse / keyboard / gamepad / mixed） */
  inputMode: InputModeTag;
}

export interface GameSnapshot {
  phase: GamePhase;
  size: CubeSize;
  /** 尚未打亂（IDLE）時為 null，對應畫面顯示 "--:--.--" */
  elapsedMs: number | null;
  /** HTM 步數（90° / 180° 皆計 1 步；整顆旋轉 x/y/z 與 Undo 不計步） */
  moves: number;
  assisted: boolean;
  scrambleNotation: string;
  lastSummary: SolveSummary | null;
}

/** 判斷指令是否為有效面／層轉動（排除整顆旋轉 x/y/z） */
export function isEffectiveFaceMove(command: MoveCommand, size: CubeSize): boolean {
  const uniqueLayers = new Set(command.layers);
  return uniqueLayers.size > 0 && uniqueLayers.size < size;
}

/** 將毫秒格式化為 MM:SS.cc；未開始（null）顯示 "--:--.--"（SPEC §12 第 1 輪） */
export function formatElapsedMs(elapsedMs: number | null): string {
  if (elapsedMs === null || !Number.isFinite(elapsedMs)) {
    return '--:--.--';
  }
  const clamped = Math.max(0, Math.floor(elapsedMs));
  const minutes = Math.floor(clamped / 60000);
  const seconds = Math.floor((clamped % 60000) / 1000);
  const centis = Math.floor((clamped % 1000) / 10);

  const mm = String(minutes).padStart(2, '0');
  const ss = String(seconds).padStart(2, '0');
  const cc = String(centis).padStart(2, '0');
  return `${mm}:${ss}.${cc}`;
}

/**
 * 單局遊戲狀態機（純邏輯，無 DOM / Three.js 依賴）：
 * - IDLE：自由試轉，計時顯示 --:--.--，不誤觸通關
 * - SCRAMBLING：打亂進行中，可再按打亂鍵跳過並進入 READY
 * - READY：打亂完成待命，顯示 00:00.00，第一下有效轉層才啟動計時
 * - SOLVING：計時與 HTM 計步中，還原即刻凍結停表進入 SOLVED
 * - PAUSED：暫停計時並累計先前經過時間
 * - SOLVED：完成本局並保存結算摘要
 */
export class GameSession {
  private phase: GamePhase = 'IDLE';
  private size: CubeSize;
  private scrambleNotation = '';
  private scrambleLength = 0;
  private moves = 0;
  private assisted = false;
  private errors = 0;
  private readonly usedInputSources = new Set<InputSource>();
  private accumulatedMs = 0;
  private runningSinceMs: number | null = null;
  private lastSummary: SolveSummary | null = null;

  constructor(size: CubeSize = 3) {
    this.size = size;
  }

  public getPhase(): GamePhase {
    return this.phase;
  }

  public getSize(): CubeSize {
    return this.size;
  }

  /** 計時中（或暫停中）按 Reset 或切換尺寸需二次確認（SPEC §12 第 3 輪） */
  public needsConfirmationToReset(): boolean {
    return this.phase === 'SOLVING' || this.phase === 'PAUSED';
  }

  /** 開始打亂流程 */
  public startScramble(scrambleNotation: string, scrambleLength?: number): void {
    this.phase = 'SCRAMBLING';
    this.scrambleNotation = scrambleNotation;
    this.scrambleLength =
      scrambleLength ?? (scrambleNotation.trim() ? scrambleNotation.trim().split(/\s+/).length : 0);
    this.moves = 0;
    this.assisted = false;
    this.errors = 0;
    this.usedInputSources.clear();
    this.accumulatedMs = 0;
    this.runningSinceMs = null;
    this.lastSummary = null;
  }

  /** 標記本局曾使用 Undo / Redo（不增加 HTM 步數，成績標記 assisted 並累計 errors） */
  public markAssisted(): void {
    if (this.phase === 'READY' || this.phase === 'SOLVING' || this.phase === 'PAUSED') {
      this.assisted = true;
      this.errors += 1;
    }
  }

  /** 打亂完成（正常播完或手動跳過皆進入 READY 待命） */
  public finishScramble(): void {
    if (this.phase !== 'SCRAMBLING') return;
    this.phase = 'READY';
    this.moves = 0;
    this.accumulatedMs = 0;
    this.runningSinceMs = null;
  }

  /**
   * 玩家發起一筆有效轉動時呼叫（用於第一下有效轉動瞬間啟動計時與 HTM 計步）。
   * 回傳 true 表示此次轉動計入 HTM 步數。
   */
  public onPlayerMoveStarted(
    command: MoveCommand,
    nowMs: number,
    source: InputSource = 'keyboard',
  ): boolean {
    if (!isEffectiveFaceMove(command, this.size)) {
      return false;
    }

    if (this.phase === 'READY') {
      this.phase = 'SOLVING';
      this.accumulatedMs = 0;
      this.runningSinceMs = nowMs;
      this.moves = 1;
      this.usedInputSources.add(source);
      return true;
    }

    if (this.phase === 'SOLVING') {
      this.moves += 1;
      this.usedInputSources.add(source);
      return true;
    }

    return false;
  }

  private resolveInputModeTag(): InputModeTag {
    if (this.usedInputSources.size === 0) return 'keyboard';
    if (this.usedInputSources.size === 1) {
      return [...this.usedInputSources][0];
    }
    return 'mixed';
  }

  /** 建構目前局的摘要（亦可供中途放棄時輸出 solved=false 實驗紀錄） */
  public buildAbortedSummary(nowMs: number): SolveSummary | null {
    if (this.phase !== 'SOLVING' && this.phase !== 'PAUSED') return null;
    return {
      size: this.size,
      elapsedMs: this.computeElapsedMs(nowMs) ?? 0,
      moves: this.moves,
      scrambleLength: this.scrambleLength,
      scrambleNotation: this.scrambleNotation,
      assisted: this.assisted,
      errors: this.errors,
      inputMode: this.resolveInputModeTag(),
    };
  }

  /**
   * 轉動落地後檢查是否達成還原。
   * 僅在 SOLVING 狀態下判定通關，確保未打亂（IDLE）自由轉回不誤觸通關！
   */
  public onMoveSettled(isSolved: boolean, nowMs: number): SolveSummary | null {
    if (this.phase !== 'SOLVING' || !isSolved) {
      return null;
    }

    const totalMs = this.computeElapsedMs(nowMs) ?? 0;
    this.accumulatedMs = totalMs;
    this.runningSinceMs = null;
    this.phase = 'SOLVED';

    this.lastSummary = {
      size: this.size,
      elapsedMs: totalMs,
      moves: this.moves,
      scrambleLength: this.scrambleLength,
      scrambleNotation: this.scrambleNotation,
      assisted: this.assisted,
      errors: this.errors,
      inputMode: this.resolveInputModeTag(),
    };
    return this.lastSummary;
  }

  /** 暫停計時（僅 SOLVING 有效） */
  public pause(nowMs: number): boolean {
    if (this.phase !== 'SOLVING') return false;
    this.accumulatedMs = this.computeElapsedMs(nowMs) ?? this.accumulatedMs;
    this.runningSinceMs = null;
    this.phase = 'PAUSED';
    return true;
  }

  /** 繼續計時（僅 PAUSED 有效） */
  public resume(nowMs: number): boolean {
    if (this.phase !== 'PAUSED') return false;
    this.runningSinceMs = nowMs;
    this.phase = 'SOLVING';
    return true;
  }

  /** 重設回 IDLE（可同時切換尺寸） */
  public reset(nextSize?: CubeSize): void {
    if (nextSize !== undefined) {
      this.size = nextSize;
    }
    this.phase = 'IDLE';
    this.scrambleNotation = '';
    this.scrambleLength = 0;
    this.moves = 0;
    this.assisted = false;
    this.errors = 0;
    this.usedInputSources.clear();
    this.accumulatedMs = 0;
    this.runningSinceMs = null;
    this.lastSummary = null;
  }

  /** 計算當下應顯示之經過毫秒數（IDLE / SCRAMBLING 回傳 null） */
  public computeElapsedMs(nowMs: number): number | null {
    if (this.phase === 'IDLE' || this.phase === 'SCRAMBLING') {
      return null;
    }
    if (this.phase === 'READY') {
      return 0;
    }
    if (this.phase === 'SOLVING' && this.runningSinceMs !== null) {
      return this.accumulatedMs + Math.max(0, nowMs - this.runningSinceMs);
    }
    return this.accumulatedMs;
  }

  public getSnapshot(nowMs: number): GameSnapshot {
    return {
      phase: this.phase,
      size: this.size,
      elapsedMs: this.computeElapsedMs(nowMs),
      moves: this.moves,
      assisted: this.assisted,
      scrambleNotation: this.scrambleNotation,
      lastSummary: this.lastSummary,
    };
  }
}
