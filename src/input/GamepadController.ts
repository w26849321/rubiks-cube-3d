import { parseMoveToken } from '../core/notation';
import type { CubeSize, Face, MoveCommand } from '../core/types';

export const STICK_DEADZONE = 0.15;
export const REPEAT_INITIAL_DELAY_MS = 350;
export const REPEAT_INTERVAL_MS = 140;

const TRIGGER_THRESHOLD = 0.35;

export type GamepadMode = 'game' | 'menu';
export type RumbleKind = 'snap' | 'solved' | 'error';

export type LogicalButton =
  | 'cross'
  | 'circle'
  | 'square'
  | 'triangle'
  | 'l1'
  | 'r1'
  | 'l2'
  | 'r2'
  | 'create'
  | 'options'
  | 'l3'
  | 'r3'
  | 'dpadUp'
  | 'dpadDown'
  | 'dpadLeft'
  | 'dpadRight'
  | 'touchpad';

export interface NormalizedGamepadState {
  buttons: Record<LogicalButton, boolean>;
  leftStickX: number;
  leftStickY: number;
  rightStickX: number;
  rightStickY: number;
  usedSonyRawRemap: boolean;
}

export interface GamepadLayerPreset {
  readonly depth: number;
  readonly wide: boolean;
  readonly label: string;
}

export interface GamepadStatusSnapshot {
  connected: boolean;
  name: string;
  mode: GamepadMode;
  layerLabel: string;
  usedSonyRawRemap: boolean;
}

/** 輕量 Gamepad 介面（便於 Vitest 單元測試模擬，不綁定瀏覽器全域型別） */
export interface GamepadLike {
  readonly id: string;
  readonly index: number;
  readonly connected: boolean;
  readonly mapping: string;
  readonly buttons: ReadonlyArray<{ readonly pressed: boolean; readonly value: number }>;
  readonly axes: readonly number[];
  readonly vibrationActuator?: {
    playEffect?: (
      type: string,
      params: {
        startDelay?: number;
        duration: number;
        weakMagnitude: number;
        strongMagnitude: number;
      },
    ) => Promise<unknown> | void;
  };
}

/** 搖桿死區處理（0.15）：靜止完全歸零無飄移，超過死區線性重映射至 [-1, 1] */
export function applyStickDeadzone(raw: number, deadzone = STICK_DEADZONE): number {
  if (!Number.isFinite(raw)) return 0;
  const abs = Math.abs(raw);
  if (abs < deadzone) return 0;
  const scaled = (abs - deadzone) / (1 - deadzone);
  return Math.min(1, scaled) * Math.sign(raw);
}

/** 判斷是否需套用 Sony DualSense 非 standard 原始重排表（SPEC §8：id 含 054c） */
export function needsSonyRawRemap(gamepad: Pick<GamepadLike, 'id' | 'mapping'>): boolean {
  return gamepad.mapping !== 'standard' && /054c/i.test(gamepad.id);
}

/** 解碼 DualSense 藍牙 Raw HID 的 axes[9] 方向鍵 hat-switch */
function decodeHatSwitch(hatValue: number | undefined): {
  up: boolean;
  down: boolean;
  left: boolean;
  right: boolean;
} {
  if (hatValue === undefined || hatValue > 1.15 || hatValue < -1.15) {
    return { up: false, down: false, left: false, right: false };
  }
  // 8 方向 hat 編碼：-1.0(上), -0.714(右上), -0.429(右), -0.143(右下), 0.143(下), 0.429(左下), 0.714(左), 1.0(左上)
  const dir = Math.round(((hatValue + 1) / 2) * 7);
  return {
    up: dir === 0 || dir === 1 || dir === 7,
    right: dir === 1 || dir === 2 || dir === 3,
    down: dir === 3 || dir === 4 || dir === 5,
    left: dir === 5 || dir === 6 || dir === 7,
  };
}

function isBtnDown(
  buttons: ReadonlyArray<{ readonly pressed: boolean; readonly value: number }>,
  index: number,
  analogThreshold?: number,
): boolean {
  const b = buttons[index];
  if (!b) return false;
  if (analogThreshold !== undefined) {
    return b.pressed || b.value >= analogThreshold;
  }
  return b.pressed || b.value >= 0.5;
}

/**
 * 將 W3C Standard 或 Sony 054c Raw 藍牙手把狀態統一正規化為標準 DualSense 邏輯按鈕。
 */
export function normalizeDualSenseState(gamepad: GamepadLike): NormalizedGamepadState {
  const b = gamepad.buttons;
  const axes = gamepad.axes;
  const rawRemap = needsSonyRawRemap(gamepad);

  let buttons: Record<LogicalButton, boolean>;

  if (rawRemap) {
    // Sony DualSense Raw HID（藍牙非 standard）：0=□ 1=✕ 2=○ 3=△ 13=觸控板；方向鍵多在 axes[9]
    const hat =
      b.length <= 14 ? decodeHatSwitch(axes[9]) : {
        up: isBtnDown(b, 14),
        down: isBtnDown(b, 15),
        left: isBtnDown(b, 16),
        right: isBtnDown(b, 17),
      };

    buttons = {
      square: isBtnDown(b, 0),
      cross: isBtnDown(b, 1),
      circle: isBtnDown(b, 2),
      triangle: isBtnDown(b, 3),
      l1: isBtnDown(b, 4),
      r1: isBtnDown(b, 5),
      l2: isBtnDown(b, 6, TRIGGER_THRESHOLD),
      r2: isBtnDown(b, 7, TRIGGER_THRESHOLD),
      create: isBtnDown(b, 8),
      options: isBtnDown(b, 9),
      l3: isBtnDown(b, 10),
      r3: isBtnDown(b, 11),
      touchpad: isBtnDown(b, 13),
      dpadUp: hat.up,
      dpadDown: hat.down,
      dpadLeft: hat.left,
      dpadRight: hat.right,
    };
  } else {
    // W3C Standard Gamepad Mapping
    buttons = {
      cross: isBtnDown(b, 0),
      circle: isBtnDown(b, 1),
      square: isBtnDown(b, 2),
      triangle: isBtnDown(b, 3),
      l1: isBtnDown(b, 4),
      r1: isBtnDown(b, 5),
      l2: isBtnDown(b, 6, TRIGGER_THRESHOLD),
      r2: isBtnDown(b, 7, TRIGGER_THRESHOLD),
      create: isBtnDown(b, 8),
      options: isBtnDown(b, 9),
      l3: isBtnDown(b, 10),
      r3: isBtnDown(b, 11),
      dpadUp: isBtnDown(b, 12),
      dpadDown: isBtnDown(b, 13),
      dpadLeft: isBtnDown(b, 14),
      dpadRight: isBtnDown(b, 15),
      touchpad: isBtnDown(b, 17),
    };
  }

  // Raw DualSense 右搖桿常位於 axes[2], axes[5]；standard 位於 axes[2], axes[3]
  const rightYRaw = rawRemap && axes.length >= 6 ? axes[5] : axes[3] ?? 0;

  return {
    buttons,
    leftStickX: applyStickDeadzone(axes[0] ?? 0),
    leftStickY: applyStickDeadzone(axes[1] ?? 0),
    rightStickX: applyStickDeadzone(axes[2] ?? 0),
    rightStickY: applyStickDeadzone(rightYRaw),
    usedSonyRawRemap: rawRemap,
  };
}

/** 依方塊尺寸產生手把方向鍵上／下可切換之層深度／寬層清單 */
export function getGamepadLayerPresets(size: CubeSize): readonly GamepadLayerPreset[] {
  if (size === 3) {
    return [
      { depth: 1, wide: false, label: '1（外層）' },
      { depth: 2, wide: false, label: '2（中層）' },
      { depth: 2, wide: true, label: '寬層 (Rw)' },
    ];
  }
  if (size === 4) {
    return [
      { depth: 1, wide: false, label: '1（外層）' },
      { depth: 2, wide: false, label: '2（內層）' },
      { depth: 2, wide: true, label: '寬層 (Rw)' },
    ];
  }
  return [
    { depth: 1, wide: false, label: '1（外層）' },
    { depth: 2, wide: false, label: '2（內層）' },
    { depth: 2, wide: true, label: '寬層 (Rw)' },
    { depth: 3, wide: false, label: '3（中層）' },
    { depth: 3, wide: true, label: '3寬層 (3Rw)' },
  ];
}

/** 將手把面鍵＋L2(逆時針)＋R2(180°)＋目前層深設定轉成標準 MoveCommand */
export function buildGamepadFaceMove(
  face: Face,
  size: CubeSize,
  preset: GamepadLayerPreset,
  ccw: boolean,
  doubleTurn: boolean,
): MoveCommand {
  const suffix = doubleTurn ? '2' : ccw ? "'" : '';
  let token: string;

  if (preset.wide) {
    token =
      preset.depth <= 2 ? `${face}w${suffix}` : `${preset.depth}${face}w${suffix}`;
  } else if (preset.depth === 1) {
    token = `${face}${suffix}`;
  } else {
    token = `${preset.depth}${face}${suffix}`;
  }

  return parseMoveToken(token, size);
}

/** 手把面轉按鍵對照表（SPEC §8：△=U ✕=D □=L ○=R R1=F L1=B） */
const FACE_BUTTON_MAP: ReadonlyArray<readonly [LogicalButton, Face]> = [
  ['triangle', 'U'],
  ['cross', 'D'],
  ['square', 'L'],
  ['circle', 'R'],
  ['r1', 'F'],
  ['l1', 'B'],
];

interface RepeatTracker {
  holdStartMs: number;
  lastFireMs: number;
}

export interface GamepadControllerOptions {
  getSize: () => CubeSize;
  /** 是否允許執行面轉與整顆旋轉（例如未開啟阻擋彈窗且非打亂中） */
  canAcceptMove: () => boolean;
  /** MoveQueue 是否尚有餘裕接收連發指令（避免按住無限堆積） */
  canAcceptRepeat: () => boolean;
  /** 外部告知目前是否處於彈窗／選單環境（自動切入選單導航模式） */
  isMenuActive: () => boolean;
  onMove: (command: MoveCommand) => void;
  onScramble: () => void;
  onUndo: () => void;
  onOrbit: (deltaAzimuth: number, deltaPolar: number) => void;
  onZoom: (deltaDistance: number) => void;
  onResetCamera: () => void;
  onToggleMenu: () => void;
  onMenuNavigate: (direction: 'prev' | 'next') => void;
  onMenuConfirm: () => void;
  onMenuBack: () => void;
  onStatusChange?: (status: GamepadStatusSnapshot) => void;
  onDisconnected?: (name: string) => void;
}

/**
 * PS5 DualSense 手把控制器（SPEC §8 & §12）：
 * - gamepadconnected / gamepaddisconnected 熱插拔＋每幀輪詢
 * - 搖桿死區 0.15 防飄移、按鈕邊緣觸發、350ms/140ms 受佇列管制連發
 * - 遊戲模式／選單模式自動分流與三級 dual-rumble 震動回饋
 */
export class GamepadController {
  private readonly options: GamepadControllerOptions;
  private activeIndex: number | null = null;
  private activeName = '';
  private usedSonyRawRemap = false;
  private layerPresetIndex = 0;
  private lastMode: GamepadMode = 'game';
  private lastPollMs: number | null = null;
  private prevButtons: Partial<Record<LogicalButton, boolean>> = {};
  private repeatTrackers = new Map<LogicalButton, RepeatTracker>();
  private attached = false;

  constructor(options: GamepadControllerOptions) {
    this.options = options;
  }

  public attach(): void {
    if (this.attached) return;
    window.addEventListener('gamepadconnected', this.handleConnected);
    window.addEventListener('gamepaddisconnected', this.handleDisconnected);
    this.attached = true;
  }

  public detach(): void {
    if (!this.attached) return;
    window.removeEventListener('gamepadconnected', this.handleConnected);
    window.removeEventListener('gamepaddisconnected', this.handleDisconnected);
    this.attached = false;
  }

  public isConnected(): boolean {
    return this.activeIndex !== null;
  }

  /** 切換尺寸後重新夾限層深度預設並同步 HUD 顯示 */
  public syncForSize(): void {
    const presets = getGamepadLayerPresets(this.options.getSize());
    if (this.layerPresetIndex >= presets.length) {
      this.layerPresetIndex = 0;
    }
    this.emitStatus();
  }

  public getStatusSnapshot(): GamepadStatusSnapshot {
    const presets = getGamepadLayerPresets(this.options.getSize());
    const preset = presets[this.layerPresetIndex] ?? presets[0];
    return {
      connected: this.activeIndex !== null,
      name: this.activeName,
      mode: this.lastMode,
      layerLabel: preset.label,
      usedSonyRawRemap: this.usedSonyRawRemap,
    };
  }

  /**
   * 分級震動回饋（SPEC §8，完整 try/catch 包覆不因瀏覽器／藍牙驅動不支援而報錯）：
   * - snap：吸附完成 35ms 弱震
   * - solved：還原完成 180ms 明震
   * - error：誤操作 45ms 極短震
   */
  public vibrate(kind: RumbleKind): void {
    const gp = this.getActiveGamepad();
    if (!gp || !gp.vibrationActuator?.playEffect) return;

    const params =
      kind === 'solved'
        ? { startDelay: 0, duration: 180, weakMagnitude: 0.78, strongMagnitude: 0.65 }
        : kind === 'error'
          ? { startDelay: 0, duration: 45, weakMagnitude: 0.45, strongMagnitude: 0.35 }
          : { startDelay: 0, duration: 35, weakMagnitude: 0.22, strongMagnitude: 0.08 };

    try {
      const result = gp.vibrationActuator.playEffect('dual-rumble', params);
      if (result && typeof (result as Promise<unknown>).catch === 'function') {
        (result as Promise<unknown>).catch(() => {});
      }
    } catch {
      // 忽略不支援震動的瀏覽器或手把驅動錯誤
    }
  }

  /** 每幀由主渲染迴圈呼叫，輪詢手把狀態並轉譯為標準指令或視角／選單操作 */
  public poll(nowMs: number, injectedGamepad?: GamepadLike | null): void {
    const gp = injectedGamepad !== undefined ? injectedGamepad : this.getActiveGamepad();

    if (!gp || !gp.connected) {
      if (this.activeIndex !== null) {
        const lostName = this.activeName;
        this.clearConnectionState();
        this.options.onDisconnected?.(lostName);
        this.emitStatus();
      }
      this.lastPollMs = nowMs;
      return;
    }

    // 若尚未綁定（例如頁面開啟前就已插入手把），自動完成熱偵測綁定
    if (this.activeIndex === null) {
      this.activeIndex = gp.index;
      this.activeName = this.formatGamepadName(gp.id);
      this.usedSonyRawRemap = needsSonyRawRemap(gp);
      this.emitStatus();
    }

    const dtSec =
      this.lastPollMs === null ? 1 / 60 : Math.min(0.05, Math.max(0, (nowMs - this.lastPollMs) / 1000));
    this.lastPollMs = nowMs;

    const state = normalizeDualSenseState(gp);
    if (state.usedSonyRawRemap !== this.usedSonyRawRemap) {
      this.usedSonyRawRemap = state.usedSonyRawRemap;
      this.emitStatus();
    }

    const currentMode: GamepadMode = this.options.isMenuActive() ? 'menu' : 'game';
    if (currentMode !== this.lastMode) {
      this.lastMode = currentMode;
      this.repeatTrackers.clear();
      this.emitStatus();
    }

    // Options：任何模式下皆切換選單／暫停
    if (this.isRisingEdge('options', state.buttons.options)) {
      this.options.onToggleMenu();
      this.savePreviousButtons(state.buttons);
      return;
    }

    if (currentMode === 'menu') {
      this.processMenuMode(state, nowMs);
    } else {
      this.processGameMode(state, nowMs, dtSec);
    }

    this.savePreviousButtons(state.buttons);
  }

  private processMenuMode(state: NormalizedGamepadState, nowMs: number): void {
    const b = state.buttons;
    if (
      this.shouldFireRepeatable('dpadUp', b.dpadUp, nowMs, true) ||
      this.shouldFireRepeatable('dpadLeft', b.dpadLeft, nowMs, true)
    ) {
      this.options.onMenuNavigate('prev');
    } else if (
      this.shouldFireRepeatable('dpadDown', b.dpadDown, nowMs, true) ||
      this.shouldFireRepeatable('dpadRight', b.dpadRight, nowMs, true)
    ) {
      this.options.onMenuNavigate('next');
    }

    if (this.isRisingEdge('cross', b.cross)) {
      this.options.onMenuConfirm();
    } else if (this.isRisingEdge('circle', b.circle)) {
      this.options.onMenuBack();
    }
  }

  private processGameMode(
    state: NormalizedGamepadState,
    nowMs: number,
    dtSec: number,
  ): void {
    const b = state.buttons;

    // 1. 搖桿相機控制：左搖桿轉視角、右搖桿 Y 縮放、L3 重置視角
    if (state.leftStickX !== 0 || state.leftStickY !== 0) {
      const orbitSpeed = 2.4;
      this.options.onOrbit(
        state.leftStickX * orbitSpeed * dtSec,
        state.leftStickY * orbitSpeed * dtSec,
      );
    }

    if (state.rightStickY !== 0) {
      const zoomSpeed = 5.0;
      this.options.onZoom(state.rightStickY * zoomSpeed * dtSec);
    }

    if (this.isRisingEdge('l3', b.l3)) {
      this.options.onResetCamera();
    }

    // 2. 系統功能鍵：Create 打亂、Touchpad 按下 Undo
    if (this.isRisingEdge('create', b.create)) {
      this.options.onScramble();
    }

    if (this.isRisingEdge('touchpad', b.touchpad)) {
      this.options.onUndo();
    }

    // 3. 方向鍵上／下：切換層深度／寬層
    const size = this.options.getSize();
    const presets = getGamepadLayerPresets(size);
    if (this.isRisingEdge('dpadUp', b.dpadUp)) {
      this.layerPresetIndex = (this.layerPresetIndex + 1) % presets.length;
      this.emitStatus();
    } else if (this.isRisingEdge('dpadDown', b.dpadDown)) {
      this.layerPresetIndex = (this.layerPresetIndex - 1 + presets.length) % presets.length;
      this.emitStatus();
    }

    if (!this.options.canAcceptMove()) {
      return;
    }

    // 4. 方向鍵左／右：整顆 y' / y 旋轉（支援受佇列管制連發）
    if (this.shouldFireRepeatable('dpadLeft', b.dpadLeft, nowMs, false)) {
      this.options.onMove(parseMoveToken("y'", size));
    } else if (this.shouldFireRepeatable('dpadRight', b.dpadRight, nowMs, false)) {
      this.options.onMove(parseMoveToken('y', size));
    }

    // 5. 六個面轉鍵（△=U ✕=D □=L ○=R R1=F L1=B；L2=逆時針、R2=180°）
    const activePreset = presets[this.layerPresetIndex] ?? presets[0];
    for (const [btnKey, face] of FACE_BUTTON_MAP) {
      if (this.shouldFireRepeatable(btnKey, b[btnKey], nowMs, false)) {
        const cmd = buildGamepadFaceMove(face, size, activePreset, b.l2, b.r2);
        this.options.onMove(cmd);
      }
    }
  }

  private isRisingEdge(btn: LogicalButton, pressed: boolean): boolean {
    return pressed && !this.prevButtons[btn];
  }

  /**
   * 邊緣觸發＋連發節奏控制器（初始延遲 350ms、之後每 140ms、且受 MoveQueue 緩衝上限管制）
   */
  private shouldFireRepeatable(
    btn: LogicalButton,
    pressed: boolean,
    nowMs: number,
    isMenuNav: boolean,
  ): boolean {
    if (!pressed) {
      this.repeatTrackers.delete(btn);
      return false;
    }

    if (!this.prevButtons[btn]) {
      this.repeatTrackers.set(btn, { holdStartMs: nowMs, lastFireMs: nowMs });
      return true;
    }

    const tracker = this.repeatTrackers.get(btn);
    if (!tracker) {
      this.repeatTrackers.set(btn, { holdStartMs: nowMs, lastFireMs: nowMs });
      return false;
    }

    const heldMs = nowMs - tracker.holdStartMs;
    const sinceLastMs = nowMs - tracker.lastFireMs;
    if (heldMs >= REPEAT_INITIAL_DELAY_MS && sinceLastMs >= REPEAT_INTERVAL_MS) {
      if (!isMenuNav && !this.options.canAcceptRepeat()) {
        return false;
      }
      tracker.lastFireMs = nowMs;
      return true;
    }

    return false;
  }

  private savePreviousButtons(buttons: Record<LogicalButton, boolean>): void {
    this.prevButtons = { ...buttons };
  }

  private getActiveGamepad(): GamepadLike | null {
    if (typeof navigator === 'undefined' || typeof navigator.getGamepads !== 'function') {
      return null;
    }
    const list = navigator.getGamepads();
    if (!list) return null;

    if (this.activeIndex !== null) {
      const current = list[this.activeIndex] as GamepadLike | null;
      if (current && current.connected) return current;
    }

    for (const gp of list) {
      if (gp && gp.connected) {
        return gp as GamepadLike;
      }
    }
    return null;
  }

  private formatGamepadName(rawId: string): string {
    if (/dualsense|054c/i.test(rawId)) return 'DualSense';
    return '手把';
  }

  private clearConnectionState(): void {
    this.activeIndex = null;
    this.activeName = '';
    this.usedSonyRawRemap = false;
    this.prevButtons = {};
    this.repeatTrackers.clear();
  }

  private emitStatus(): void {
    this.options.onStatusChange?.(this.getStatusSnapshot());
  }

  private readonly handleConnected = (event: GamepadEvent): void => {
    const gp = event.gamepad;
    this.activeIndex = gp.index;
    this.activeName = this.formatGamepadName(gp.id);
    this.usedSonyRawRemap = needsSonyRawRemap(gp);
    this.prevButtons = {};
    this.repeatTrackers.clear();
    this.emitStatus();
  };

  private readonly handleDisconnected = (event: GamepadEvent): void => {
    if (this.activeIndex !== null && event.gamepad.index !== this.activeIndex) return;
    const lostName = this.activeName || this.formatGamepadName(event.gamepad.id);
    this.clearConnectionState();
    this.options.onDisconnected?.(lostName);
    this.emitStatus();
  };
}
