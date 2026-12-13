import {
  DEFAULT_CUSTOM_KEYBOARD_BINDINGS,
  getLayerPresetsForSize,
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
  layerWide?: boolean;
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
  'x',
  "x'",
  'x2',
  'y',
  "y'",
];

/**
 * 純函式鍵盤映射解析（便於單元測試與行為驗證）：
 * - 記號模式：U/D/L/R/F/B 依 layerDepth 轉動（1=外層、2=第2層、3=第3層），
 *   按住 Alt 或切換寬層轉為寬層（Rw / 3Rw），按住 Shift 為逆時針。
 * - 競速模式：對應 csTimer 14 鍵主鍵盤配置。
 * - 自訂模式：依使用者個人化鍵位表轉換，並支援自訂「切換層深鍵」切換外／中／內／寬層！
 */
export function resolveKeyboardMove(input: KeyMoveInput): MoveCommand | null {
  const { code, shiftKey, altKey, mode, size } = input;

  if (mode === 'custom') {
    if (altKey) return null;
    const bindings = input.customBindings ?? DEFAULT_CUSTOM_KEYBOARD_BINDINGS;
    for (const action of CUSTOM_MOVE_ACTIONS) {
      if (bindings[action] && bindings[action] === code) {
        if (action.startsWith('x') || action.startsWith('y')) {
          return parseMoveToken(action, size);
        }
        const face = action[0] as Face;
        const ccw = action.endsWith("'") ? "'" : '';
        const clampedDepth = clampLayerDepth(input.layerDepth, size);
        if (input.layerWide) {
          const wideDepth = Math.min(size, Math.max(2, clampedDepth));
          const token = wideDepth <= 2 ? `${face}w${ccw}` : `${wideDepth}${face}w${ccw}`;
          return parseMoveToken(token, size);
        }
        const token = clampedDepth === 1 ? `${face}${ccw}` : `${clampedDepth}${face}${ccw}`;
        return parseMoveToken(token, size);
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
  if (!target || typeof HTMLElement === 'undefined' || !(target instanceof HTMLElement)) {
    return false;
  }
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
  /** 自訂鍵盤功能鍵回呼：暫停、重設方塊、重置視角、開關提醒／展開圖／操控盤 */
  onPause?: () => void;
  onResetCube?: () => void;
  onResetCamera?: () => void;
  onToggleCoach?: () => void;
  onToggleNet?: () => void;
  onToggleDirPad?: () => void;
  /** 層深度／寬層變更通知（數字鍵 1/2/3 或自訂層深切換鍵） */
  onLayerDepthChange?: (depth: number, wide?: boolean) => void;
  /** 初始鍵盤模式（預設記號模式） */
  initialMode?: KeyboardMode;
  /** 個人化自訂鍵位表 */
  customBindings?: CustomKeyboardBindings;
}

/**
 * 鍵盤輸入控制器（支援記號／csTimer 競速／個人化自訂三模式、外/中/寬層切換、上下左右翻轉與完整功能快捷鍵）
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
  private readonly onPause?: () => void;
  private readonly onResetCube?: () => void;
  private readonly onResetCamera?: () => void;
  private readonly onToggleCoach?: () => void;
  private readonly onToggleNet?: () => void;
  private readonly onToggleDirPad?: () => void;
  private readonly onLayerDepthChange?: (depth: number, wide?: boolean) => void;

  private mode: KeyboardMode;
  private customBindings: CustomKeyboardBindings;
  private layerDepth = 1;
  private layerWide = false;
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
    this.onPause = options.onPause;
    this.onResetCube = options.onResetCube;
    this.onResetCamera = options.onResetCamera;
    this.onToggleCoach = options.onToggleCoach;
    this.onToggleNet = options.onToggleNet;
    this.onToggleDirPad = options.onToggleDirPad;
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

  public getLayerWide(): boolean {
    return this.layerWide;
  }

  public setLayerDepth(depth: number, wide = false): number {
    const next = clampLayerDepth(depth, this.getSize());
    this.layerDepth = next;
    this.layerWide = wide && next >= 2;
    this.onLayerDepthChange?.(next, this.layerWide);
    return next;
  }

  /** 依目前尺寸循環切換層深／寬層（外層 → 中層/內層 → 寬層 …） */
  public cycleLayerPreset(): void {
    const presets = getLayerPresetsForSize(this.getSize());
    const curIdx = presets.findIndex(
      (p) => p.depth === this.getLayerDepth() && p.wide === this.layerWide,
    );
    const nextPreset = presets[(curIdx + 1) % presets.length] ?? presets[0];
    this.layerDepth = nextPreset.depth;
    this.layerWide = nextPreset.wide;
    this.onLayerDepthChange?.(this.layerDepth, this.layerWide);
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

    // 1. Escape：關閉彈窗或暫停／繼續計時（同時相容僅帶 event.key 的瀏覽器／虛擬鍵盤事件）
    if ((event.code === 'Escape' || event.key === 'Escape') && !hasCtrlOrMeta && !event.altKey) {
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
    if (undoCode && event.code === undoCode && !event.altKey && !event.shiftKey) {
      if (this.canAcceptMove && !this.canAcceptMove()) return;
      event.preventDefault();
      this.onUndo?.();
      return;
    }

    // 3. Space（或自訂 scramble 鍵）：打亂或跳過打亂動畫
    const scrambleCode = this.mode === 'custom' ? this.customBindings.scramble : 'Space';
    if (scrambleCode && event.code === scrambleCode && !event.altKey) {
      if (this.onScramble) {
        event.preventDefault();
        this.onScramble();
      }
      return;
    }

    // 4. 快速看底面視角（預設 V 鍵，自訂模式跟隨個人化鍵位）
    const bottomViewCode =
      this.mode === 'custom' ? this.customBindings.toggleBottomView : 'KeyV';
    if (bottomViewCode && event.code === bottomViewCode && !event.altKey && !event.shiftKey) {
      if (this.canAcceptMove && !this.canAcceptMove()) return;
      if (this.onToggleBottomView) {
        event.preventDefault();
        this.onToggleBottomView();
      }
      return;
    }

    // 4.5 自訂模式專屬功能快捷鍵（切換外/中/寬層、暫停、重做、重設、重置視角、開關提醒／展開圖／操控盤）
    if (this.mode === 'custom' && !event.altKey && !event.shiftKey) {
      const cb = this.customBindings;
      if (cb.cycleLayer && event.code === cb.cycleLayer) {
        event.preventDefault();
        this.cycleLayerPreset();
        return;
      }
      if (cb.pause && event.code === cb.pause) {
        event.preventDefault();
        this.onPause?.();
        return;
      }
      if (cb.redo && event.code === cb.redo) {
        if (this.canAcceptMove && !this.canAcceptMove()) return;
        event.preventDefault();
        this.onRedo?.();
        return;
      }
      if (cb.resetCube && event.code === cb.resetCube) {
        event.preventDefault();
        this.onResetCube?.();
        return;
      }
      if (cb.resetCamera && event.code === cb.resetCamera) {
        event.preventDefault();
        this.onResetCamera?.();
        return;
      }
      if (cb.toggleCoach && event.code === cb.toggleCoach) {
        event.preventDefault();
        this.onToggleCoach?.();
        return;
      }
      if (cb.toggleNet && event.code === cb.toggleNet) {
        event.preventDefault();
        this.onToggleNet?.();
        return;
      }
      if (cb.toggleDirPad && event.code === cb.toggleDirPad) {
        event.preventDefault();
        this.onToggleDirPad?.();
        return;
      }
    }

    // 5. 記號／競速模式亦支援 P 鍵暫停計時，且數字鍵 1/2/3 僅於記號模式切換層深度
    if (this.mode !== 'custom' && !event.altKey && !event.shiftKey && event.code === 'KeyP') {
      event.preventDefault();
      this.onPause?.();
      return;
    }

    if (this.mode === 'notation' && !event.altKey && !event.shiftKey) {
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
        this.setLayerDepth(digitDepth, false);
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
      layerWide: this.layerWide,
      customBindings: this.customBindings,
    });

    if (!command) return;

    event.preventDefault();
    this.onMove(command);
  };
}
