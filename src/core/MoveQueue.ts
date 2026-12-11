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
) => void;

export interface MoveQueueHooks {
  /** 可選動畫執行器；未提供時將以同步模式直接完成每步 */
  animate?: MoveAnimator;
  /** 每步完成 core 更新與動畫（格點吸附）後呼叫 */
  onMoveSettled?: (command: MoveCommand, state: CubeState) => void;
}

/**
 * 標準化轉動佇列（FIFO）：
 * - 確保快速連續輸入不吃鍵、不交錯
 * - 嚴格遵守「core 先原子更新 → scene 播放動畫 → 吸附回格點 → 執行下一步」流程
 * - 屬於純邏輯層，不依賴 Three.js 或 DOM
 */
export class MoveQueue {
  private readonly state: CubeState;
  private readonly hooks: MoveQueueHooks;
  private readonly pending: MoveCommand[] = [];
  private processing = false;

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
  public enqueue(command: MoveCommand): void {
    this.pending.push(command);
    this.processNext();
  }

  /** 依序推入多筆指令 */
  public enqueueMany(commands: readonly MoveCommand[]): void {
    for (const cmd of commands) {
      this.pending.push(cmd);
    }
    this.processNext();
  }

  /** 清空尚未開始播放的待執行指令（不中斷目前正在執行的這一步） */
  public clearPending(): void {
    this.pending.length = 0;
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
      const cmd = this.pending.shift()!;
      const affectedIds = this.getAffectedCubieIds(cmd);

      // 架構鐵則：core 先原子更新，確保 CubeState 始終為唯一真相來源
      this.state.applyMove(cmd);

      if (!this.hooks.animate) {
        this.hooks.onMoveSettled?.(cmd, this.state);
        continue;
      }

      let completedSync = false;
      let settled = false;
      let inSyncCall = true;

      const onComplete = (): void => {
        if (settled) return;
        settled = true;
        this.hooks.onMoveSettled?.(cmd, this.state);

        if (inSyncCall) {
          completedSync = true;
        } else {
          this.processing = false;
          this.processNext();
        }
      };

      this.hooks.animate(cmd, affectedIds, onComplete);
      inSyncCall = false;

      if (!completedSync) {
        // 動畫尚在非同步播放中，等待 onComplete 觸發後再出隊下一步
        return;
      }
    }

    this.processing = false;
  }
}
