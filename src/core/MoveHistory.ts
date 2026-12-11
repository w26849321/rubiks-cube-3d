import { invertMove } from './notation';
import type { CubeSize, MoveCommand } from './types';

export type MoveSource = 'scramble' | 'player';

export interface HistoryEntry {
  readonly command: MoveCommand;
  readonly source: MoveSource;
}

export interface UndoResult {
  readonly original: HistoryEntry;
  readonly inverseCommand: MoveCommand;
}

/**
 * 純邏輯 Undo / Redo 堆疊管理器（不依賴 Three.js 或 DOM）：
 * - 支援將打亂序列納入可復原堆疊，使「打亂後 Undo 逐步退回可還原」成立
 * - 任何新操作一律清空 Redo 堆疊
 * - 空堆疊呼叫 popUndo / popRedo 安全回傳 null，絕不報錯
 */
export class MoveHistory {
  private readonly undoStack: HistoryEntry[] = [];
  private readonly redoStack: HistoryEntry[] = [];

  public get canUndo(): boolean {
    return this.undoStack.length > 0;
  }

  public get canRedo(): boolean {
    return this.redoStack.length > 0;
  }

  public get undoCount(): number {
    return this.undoStack.length;
  }

  public get redoCount(): number {
    return this.redoStack.length;
  }

  /** 記錄單筆玩家新操作，並清空 Redo 堆疊 */
  public pushPlayerMove(command: MoveCommand): void {
    this.undoStack.push({ command, source: 'player' });
    this.redoStack.length = 0;
  }

  /** 批次寫入打亂步驟（可於打亂後逐步 Undo 退回還原），同時清空 Redo */
  public pushScrambleMoves(commands: readonly MoveCommand[]): void {
    for (const command of commands) {
      this.undoStack.push({ command, source: 'scramble' });
    }
    this.redoStack.length = 0;
  }

  /** 彈出最近一步並產出精確反向指令；若堆疊為空則回傳 null */
  public popUndo(size: CubeSize): UndoResult | null {
    const entry = this.undoStack.pop();
    if (!entry) return null;

    this.redoStack.push(entry);
    return {
      original: entry,
      inverseCommand: invertMove(entry.command, size),
    };
  }

  /** 彈出最近被復原的一步以重做；若 Redo 堆疊為空則回傳 null */
  public popRedo(): HistoryEntry | null {
    const entry = this.redoStack.pop();
    if (!entry) return null;

    this.undoStack.push(entry);
    return entry;
  }

  /** 取得目前仍在有效歷史中的玩家操作記號清單（供底部公式歷史列顯示） */
  public getPlayerNotations(): string[] {
    const result: string[] = [];
    for (const entry of this.undoStack) {
      if (entry.source === 'player') {
        result.push(entry.command.notation);
      }
    }
    return result;
  }

  /** 清空 Undo 與 Redo 堆疊 */
  public clear(): void {
    this.undoStack.length = 0;
    this.redoStack.length = 0;
  }
}
