import { parseMoveToken } from '../core/notation';
import type { CubeSize, Face, MoveCommand } from '../core/types';

/** 鍵盤物理鍵位對應至六個基本面（使用 event.code 避免輸入法或大小寫鎖定干擾） */
const NOTATION_KEY_MAP: Record<string, Face> = {
  KeyU: 'U',
  KeyD: 'D',
  KeyL: 'L',
  KeyR: 'R',
  KeyF: 'F',
  KeyB: 'B',
};

/** 判斷目前焦點是否落在文字輸入元件內（SPEC §12 焦點管理） */
function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return (
    tag === 'INPUT' ||
    tag === 'TEXTAREA' ||
    tag === 'SELECT' ||
    target.isContentEditable
  );
}

export interface KeyboardMapperOptions {
  /** 取得目前魔術方塊尺寸（參數化支援 3/4/5） */
  getSize: () => CubeSize;
  /** 轉化完成後派發標準化 MoveCommand */
  onMove: (command: MoveCommand) => void;
  /** 可選輸入允許條件（例如滑鼠正在拖曳轉層、打亂或暫停時停用面轉鍵） */
  canAcceptMove?: () => boolean;
  /** 空白鍵回呼：觸發打亂或跳過打亂動畫（SPEC §6 & §12） */
  onScramble?: () => void;
  /** Esc 鍵回呼：計時暫停／繼續或關閉彈窗 */
  onEscape?: () => void;
}

/**
 * 鍵盤記號模式輸入對應（階段 3 + 階段 5 系統鍵）：
 * - U / D / L / R / F / B：順時針 90°；Shift + 面鍵：逆時針 90°
 * - Space：打亂／跳過打亂動畫（永不誤觸聚焦按鈕）
 * - Escape：暫停／繼續或關閉彈窗
 */
export class KeyboardMapper {
  private readonly getSize: () => CubeSize;
  private readonly onMove: (command: MoveCommand) => void;
  private readonly canAcceptMove?: () => boolean;
  private readonly onScramble?: () => void;
  private readonly onEscape?: () => void;
  private attached = false;

  constructor(options: KeyboardMapperOptions) {
    this.getSize = options.getSize;
    this.onMove = options.onMove;
    this.canAcceptMove = options.canAcceptMove;
    this.onScramble = options.onScramble;
    this.onEscape = options.onEscape;
  }

  public attach(): void {
    if (this.attached) return;
    window.addEventListener('keydown', this.handleKeyDown);
    this.attached = true;
  }

  public detach(): void {
    if (!this.attached) return;
    window.removeEventListener('keydown', this.handleKeyDown);
    this.attached = false;
  }

  private readonly handleKeyDown = (event: KeyboardEvent): void => {
    // 略過系統長按連發、瀏覽器快捷鍵（Ctrl/Alt/Meta）以及文字輸入框焦點
    if (event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
    if (isEditableTarget(event.target)) return;

    if (event.code === 'Escape') {
      if (this.onEscape) {
        event.preventDefault();
        this.onEscape();
      }
      return;
    }

    if (event.code === 'Space') {
      if (this.onScramble) {
        event.preventDefault();
        this.onScramble();
      }
      return;
    }

    if (this.canAcceptMove && !this.canAcceptMove()) return;

    const face = NOTATION_KEY_MAP[event.code];
    if (!face) return;

    event.preventDefault();
    const token = event.shiftKey ? `${face}'` : face;
    const command = parseMoveToken(token, this.getSize());
    this.onMove(command);
  };
}
