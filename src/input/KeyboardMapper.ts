import {
  DEFAULT_CUSTOM_KEYBOARD_BINDINGS,
  type CustomKeyboardAction,
  type CustomKeyboardBindings,
} from '../core/KeyBindings';
import { parseMoveToken } from '../core/notation';
import type { CubeSize, Face, MoveCommand } from '../core/types';

/** 鍵盤操作模式：notation=記號模式、speed=csTimer 競速模式、custom=個人化自訂鍵位 */
export type KeyboardMode = 'notation' | 'speed' | 'custom';

/** 記號模式：物理鍵位對應六個基本面（使用 event.code 避免輸入法或大小寫鎖定干擾） */
const NOTATION_KEY_MAP: Record<string, Face> = {
  KeyU: 'U',
  KeyD: 'D',
  KeyL: 'L',
  KeyR: 'R',
  KeyF: 'F',
  KeyB: 'B',
};

/** csTimer 競速模式鍵位表（SPEC §8：F=U' J=U D=L K=R' I=R S=D L=D' H=F G=F' W=B O=B' E=L' A=y' ;=y） */
const SPEED_KEY_MAP: Record<string, string> = {
  KeyF: "U'",
  KeyJ: 'U',
  KeyD: 'L',
  KeyK: "R'",
  KeyI: 'R',
  KeyS: 'D',
  KeyL: "D'",
  KeyH: 'F',
  KeyG: "F'",
  KeyW: 'B',
  KeyO: "B'",
  KeyE: "L'",
  KeyA: "y'",
  Semicolon: 'y',
};

/** 依方塊尺寸計算合法可選層深度上限（3×3→2, 4×4→2, 5×5→3） */
export function getMaxLayerDepth(size: CubeSize): number {
  return Math.ceil(size / 2);
}

/** 將層深度夾限至目前尺寸合法範圍 */
export function clampLayerDepth(depth: number, size: CubeSize): number {
  return Math.max(1, Math.min(getMaxLayerDepth(size), Math.trunc(depth)));
}

export interface KeyMoveInput {
  code: string;
  shiftKey: boolean;
  altKey: boolean;
  mode: KeyboardMode;
  size: CubeSize;
  layerDepth: number;
  customBindings?: CustomKeyboardBindings;
}

const CUSTOM_MOVE_ACTIONS: readonly CustomKeyboardAction[] = [
  'U',
  "U'",
  'D',
  "D'",
  'L',
  "L'",
  'R',
  "R'",
  'F',
  "F'",
  'B',
  "B'",
  'y',
  "y'",
  'x2',
];

/**
 * 純函式鍵盤映射解析（便於單元測試與行為驗證）：
 * - 記號模式：U/D/L/R/F/B 依 layerDepth 轉動（1=外層、2=第2層、3=第3層），
 *   按住 Alt 轉為寬層（Rw / 3Rw），按住 Shift 為逆時針。
 * - 競速模式：對應 csTimer 14 鍵主鍵盤配置。
 * - 自訂模式：依使用者個人化鍵位表轉換。
 */
export function resolveKeyboardMove(input: KeyMoveInput): MoveCommand | null {
  const { code, shiftKey, altKey, mode, size } = input;

  if (mode === 'custom') {
    if (altKey) return null;
    const bindings = input.customBindings ?? DEFAULT_CUSTOM_KEYBOARD_BINDINGS;
    for (const action of CUSTOM_MOVE_ACTIONS) {
      if (bindings[action] === code) {
        return parseMoveToken(action, size);
      }
    }
    return null;
  }

  if (mode === 'speed') {
    if (altKey) return null;
    const token = SPEED_KEY_MAP[code];
    if (!token) return null;
    return parseMoveToken(token, size);
  }

  // 記號模式
  const face = NOTATION_KEY_MAP[code];
  if (!face) return null;

  const clampedDepth = clampLayerDepth(input.layerDepth, size);
  const ccw = shiftKey ? "'" : '';

  if (altKey) {
    // Alt + 面鍵 = 寬轉（至少外兩層 Rw；5×5 層深 3 時為 3Rw）
    const wideDepth = Math.min(size, Math.max(2, clampedDepth));
    const token = wideDepth === 2 ? `${face}w${ccw}` : `${wideDepth}${face}w${ccw}`;
    return parseMoveToken(token, size);
  }

  const token = clampedDepth === 1 ? `${face}${ccw}` : `${clampedDepth}${face}${ccw}`;
  return parseMoveToken(token, size);
}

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
  /** 可選輸入允許條件（例如滑鼠正在拖曳轉層、打亂或暫停時停用轉動鍵） */
  canAcceptMove?: () => boolean;
  /** 空白鍵回呼：觸發打亂或跳過打亂動畫（SPEC §6 & §12） */
  onScramble?: () => void;
  /** Esc 鍵回呼：計時暫停／繼續或關閉彈窗 */
  onEscape?: () => void;
  /** Ctrl+Z / Backspace 觸發 Undo */
  onUndo?: () => void;
  /** Ctrl+Y / Ctrl+Shift+Z 觸發 Redo */
  onRedo?: () => void;
  /** 快速翻看底面／頂面視角（預設 V 鍵，可自訂） */
  onToggleBottomView?: () => void;
  /** 層深度變更通知（數字鍵 1/2/3） */
  onLayerDepthChange?: (depth: number) => void;
  /** 初始鍵盤模式（預設記號模式） */
  initialMode?: KeyboardMode;
  /** 個人化自訂鍵位表 */
  customBindings?: CustomKeyboardBindings;
}

/**
 * 鍵盤輸入控制器（支援記號／csTimer 競速／個人化自訂三模式、Alt 寬轉、1/2/3 層深度、Undo/Redo、Space/Esc/V）
 */
export class KeyboardMapper {
  private readonly getSize: () => CubeSize;
  private readonly onMove: (command: MoveCommand) => void;
  private readonly canAcceptMove?: () => boolean;
  private readonly onScramble?: () => void;
  private readonly onEscape?: () => void;
  private readonly onUndo?: () => void;
  private readonly onRedo?: () => void;
  private readonly onToggleBottomView?: () => void;
  private readonly onLayerDepthChange?: (depth: number) => void;

  private mode: KeyboardMode;
  private customBindings: CustomKeyboardBindings;
  private layerDepth = 1;
  private suspended = false;
  private attached = false;

  constructor(options: KeyboardMapperOptions) {
    this.getSize = options.getSize;
    this.onMove = options.onMove;
    this.canAcceptMove = options.canAcceptMove;
    this.onScramble = options.onScramble;
    this.onEscape = options.onEscape;
    this.onUndo = options.onUndo;
    this.onRedo = options.onRedo;
    this.onToggleBottomView = options.onToggleBottomView;
    this.onLayerDepthChange = options.onLayerDepthChange;
    this.mode = options.initialMode ?? 'notation';
    this.customBindings = options.customBindings
      ? { ...options.customBindings }
      : { ...DEFAULT_CUSTOM_KEYBOARD_BINDINGS };
  }

  public getMode(): KeyboardMode {
    return this.mode;
  }

  public setMode(mode: KeyboardMode): void {
    this.mode = mode;
  }

  public setCustomBindings(bindings: CustomKeyboardBindings): void {
    this.customBindings = { ...bindings };
  }

  /** 正在設定視窗錄製新按鍵時暫停主遊戲鍵盤監聽 */
  public setSuspended(suspended: boolean): void {
    this.suspended = suspended;
  }

  public getLayerDepth(): number {
    return clampLayerDepth(this.layerDepth, this.getSize());
  }

  public setLayerDepth(depth: number): number {
    const next = clampLayerDepth(depth, this.getSize());
    this.layerDepth = next;
    this.onLayerDepthChange?.(next);
    return next;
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
    if (this.suspended || event.repeat) return;
    if (isEditableTarget(event.target)) return;

    const hasCtrlOrMeta = event.ctrlKey || event.metaKey;

    // 1. Escape：關閉彈窗或暫停／繼續計時
    if (event.code === 'Escape' && !hasCtrlOrMeta && !event.altKey) {
      if (this.onEscape) {
        event.preventDefault();
        this.onEscape();
      }
      return;
    }

    // 2. Undo / Redo：Ctrl+Z、Backspace（或自訂 undo 鍵）、Ctrl+Y、Ctrl+Shift+Z
    if (hasCtrlOrMeta && !event.altKey) {
      if (event.code === 'KeyZ') {
        event.preventDefault();
        if (this.canAcceptMove && !this.canAcceptMove()) return;
        if (event.shiftKey) {
          this.onRedo?.();
        } else {
          this.onUndo?.();
        }
        return;
      }
      if (event.code === 'KeyY' && !event.shiftKey) {
        event.preventDefault();
        if (this.canAcceptMove && !this.canAcceptMove()) return;
        this.onRedo?.();
        return;
      }
      return;
    }

    const undoCode = this.mode === 'custom' ? this.customBindings.undo : 'Backspace';
    if (event.code === undoCode && !event.altKey && !event.shiftKey) {
      if (this.canAcceptMove && !this.canAcceptMove()) return;
      event.preventDefault();
      this.onUndo?.();
      return;
    }

    // 3. Space（或自訂 scramble 鍵）：打亂或跳過打亂動畫
    const scrambleCode = this.mode === 'custom' ? this.customBindings.scramble : 'Space';
    if (event.code === scrambleCode && !event.altKey) {
      if (this.onScramble) {
        event.preventDefault();
        this.onScramble();
      }
      return;
    }

    // 4. 快速看底面視角（預設 V 鍵，自訂模式跟隨個人化鍵位）
    const bottomViewCode =
      this.mode === 'custom' ? this.customBindings.toggleBottomView : 'KeyV';
    if (event.code === bottomViewCode && !event.altKey && !event.shiftKey) {
      if (this.canAcceptMove && !this.canAcceptMove()) return;
      if (this.onToggleBottomView) {
        event.preventDefault();
        this.onToggleBottomView();
      }
      return;
    }

    // 5. 數字鍵 1 / 2 / 3 選擇層深度（SPEC §12 第 3 輪）
    if (!event.altKey && !event.shiftKey) {
      const digitDepth =
        event.code === 'Digit1' || event.code === 'Numpad1'
          ? 1
          : event.code === 'Digit2' || event.code === 'Numpad2'
            ? 2
            : event.code === 'Digit3' || event.code === 'Numpad3'
              ? 3
              : null;
      if (digitDepth !== null) {
        event.preventDefault();
        this.setLayerDepth(digitDepth);
        return;
      }
    }

    // 6. 轉動按鍵（依目前模式解析）
    if (this.canAcceptMove && !this.canAcceptMove()) return;

    const command = resolveKeyboardMove({
      code: event.code,
      shiftKey: event.shiftKey,
      altKey: event.altKey,
      mode: this.mode,
      size: this.getSize(),
      layerDepth: this.layerDepth,
      customBindings: this.customBindings,
    });

    if (!command) return;

    event.preventDefault();
    this.onMove(command);
  };
}
