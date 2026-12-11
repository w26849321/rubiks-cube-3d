import { CubeState, layerIndexFromCoord } from './CubeState';
import type { Axis, MoveCommand } from './types';

const AXIS_INDEX: Record<Axis, 0 | 1 | 2> = {
  x: 0,
  y: 1,
  z: 2,
};

/** 視覺層動畫執行器：播完單步動畫後呼叫 onComplete 通知佇列繼續 */
export type MoveAnimator = (
  command: MoveCommand,
  affectedCubieIds: readonly number[],
  onComplete: () => void,
  durationMs?: number,
) => void;

export interface EnqueueOptions {
  /** 指定此批指令的動畫時長（毫秒）；未提供時交由視覺層使用預設時長 */
  durationMs?: number;
}

interface QueuedEntry {
  command: MoveCommand;
  durationMs?: number;
}

export interface MoveQueueHooks {
  /** 可選動畫執行器；未提供時將以同步模式直接完成每步 */
  animate?: MoveAnimator;
  /** 強制跳過進行中動畫時呼叫（例如跳過打亂動畫） */
  onAbortActiveAnimation?: () => void;
  /** 每步完成 core 更新與動畫後呼叫；flushing=true 表示正在批次跳過中 */
  onMoveSettled?: (command: MoveCommand, state: CubeState, flushing: boolean) => void;
  /** 整個佇列完全清空回到閒置時觸發（適合單次重繪或切換狀態機） */
  onQueueDrained?: (state: CubeState) => void;
}

/**
 * 標準化轉動佇列（FIFO）：
 * - 確保快速連續輸入不吃鍵、不交錯
 * - 嚴格遵守「core 先原子更新 → scene 播放動畫 → 吸附回格點 → 執行下一步」流程
 * - 支援 flushRemaining() 瞬間完成剩餘打亂動畫
 * - 屬於純邏輯層，不依賴 Three.js 或 DOM
 */
export class MoveQueue {
  private readonly state: CubeState;
  private readonly hooks: MoveQueueHooks;
  private readonly pending: QueuedEntry[] = [];
  private processing = false;
  private activeEntry: {
    command: MoveCommand;
    markSettled: () => boolean;
  } | null = null;

  constructor(state: CubeState, hooks: MoveQueueHooks = {}) {
    this.state = state;
    this.hooks = hooks;
  }

  /** 是否正在執行轉動（含動畫播放中） */
  public get isBusy(): boolean {
    return this.processing;
  }

  /** 尚未出隊等待播放的指令數量 */
  public get pendingCount(): number {
    return this.pending.length;
  }

  /** 推入單一標準化指令；若佇列閒置則立即啟動 */
  public enqueue(command: MoveCommand, options?: EnqueueOptions): void {
    this.pending.push({ command, durationMs: options?.durationMs });
    this.processNext();
  }

  /** 依序推入多筆指令 */
  public enqueueMany(commands: readonly MoveCommand[], options?: EnqueueOptions): void {
    for (const command of commands) {
      this.pending.push({ command, durationMs: options?.durationMs });
    }
    this.processNext();
  }

  /** 清空尚未開始播放的待執行指令，並可選擇中止進行中動畫（供 Reset 使用） */
  public clearAll(): void {
    this.pending.length = 0;
    if (this.activeEntry) {
      this.activeEntry.markSettled();
      this.activeEntry = null;
      this.hooks.onAbortActiveAnimation?.();
    }
    this.processing = false;
  }

  /** 清空尚未開始播放的待執行指令（不中斷目前正在執行的這一步） */
  public clearPending(): void {
    this.pending.length = 0;
  }

  /**
   * 立即跳過剩餘動畫（SPEC §12：再按一次打亂鍵瞬間完成）：
   * 結束目前進行中的動畫、同步套用所有尚未出隊的指令至 CubeState，最後單次觸發 onQueueDrained。
   */
  public flushRemaining(): void {
    if (!this.processing && this.pending.length === 0) return;

    if (this.activeEntry) {
      const current = this.activeEntry;
      this.activeEntry = null;
      if (current.markSettled()) {
        this.hooks.onAbortActiveAnimation?.();
        this.hooks.onMoveSettled?.(current.command, this.state, true);
      }
    }

    while (this.pending.length > 0) {
      const entry = this.pending.shift()!;
      this.state.applyMove(entry.command);
      this.hooks.onMoveSettled?.(entry.command, this.state, true);
    }

    this.processing = false;
    this.hooks.onQueueDrained?.(this.state);
  }

  /** 依目前 CubeState 找出屬於該轉動層的 cubie ID 清單 */
  private getAffectedCubieIds(command: MoveCommand): number[] {
    const axisIdx = AXIS_INDEX[command.axis];
    const layerSet = new Set<number>(command.layers);
    const ids: number[] = [];

    for (const cubie of this.state.getCubies()) {
      const layerIdx = layerIndexFromCoord(cubie.position[axisIdx], this.state.size);
      if (layerSet.has(layerIdx)) {
        ids.push(cubie.id);
      }
    }
    return ids;
  }

  private processNext(): void {
    if (this.processing) return;
    this.processing = true;

    while (this.pending.length > 0) {
      const entry = this.pending.shift()!;
      const cmd = entry.command;
      const affectedIds = this.getAffectedCubieIds(cmd);

      // 架構鐵則：core 先原子更新，確保 CubeState 始終為唯一真相來源
      this.state.applyMove(cmd);

      if (!this.hooks.animate) {
        this.hooks.onMoveSettled?.(cmd, this.state, false);
        continue;
      }

      let completedSync = false;
      let settled = false;
      let inSyncCall = true;

      const markSettled = (): boolean => {
        if (settled) return false;
        settled = true;
        return true;
      };

      this.activeEntry = { command: cmd, markSettled };

      const onComplete = (): void => {
        if (!markSettled()) return;
        this.activeEntry = null;
        this.hooks.onMoveSettled?.(cmd, this.state, false);

        if (inSyncCall) {
          completedSync = true;
        } else {
          this.processing = false;
          this.processNext();
        }
      };

      this.hooks.animate(cmd, affectedIds, onComplete, entry.durationMs);
      inSyncCall = false;

      if (!completedSync) {
        // 動畫尚在非同步播放中，等待 onComplete 觸發後再出隊下一步
        return;
      }
    }

    this.processing = false;
    this.hooks.onQueueDrained?.(this.state);
  }
}
