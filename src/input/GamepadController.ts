import {
  DEFAULT_CUSTOM_GAMEPAD_BINDINGS,
  getLayerPresetsForSize,
  type CustomGamepadBindings,
  type GamepadButtonId,
  type OptionalGamepadButtonId,
} from '../core/KeyBindings';
import { parseMoveToken } from '../core/notation';
import type { CubeSize, Face, MoveCommand } from '../core/types';

export const STICK_DEADZONE = 0.15;
export const REPEAT_INITIAL_DELAY_MS = 350;
export const REPEAT_INTERVAL_MS = 140;

const TRIGGER_THRESHOLD = 0.2;

export type GamepadMode = 'game' | 'menu';
export type RumbleKind = 'snap' | 'solved' | 'error';
export type RumbleResult = 'sent' | 'unsupported' | 'disconnected';

export type LogicalButton = GamepadButtonId;

/** 手把藍牙／有線即時檢測診斷快照（供設定面板即時顯示連線狀態與按鍵亮燈） */
export interface GamepadDiagnosticSnapshot {
  connected: boolean;
  rawId: string;
  mapping: string;
  usedSonyRawRemap: boolean;
  hasVibration: boolean;
  pressedButtons: LogicalButton[];
  rawPressedIndices: number[];
  leftStick: [number, number];
  rightStick: [number, number];
}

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
  /** 舊版／部分瀏覽器（如 Firefox）之備援震動介面 */
  readonly hapticActuators?: ReadonlyArray<{
    pulse?: (value: number, duration: number) => Promise<unknown> | void;
  }>;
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
 * rawTriggerAxesArmed 用於記錄藍牙 Raw HID 是否偵測到 -1..+1 類比板機軸（axes[3]=L2, axes[4]=R2），
 * 避免部分 Windows 藍牙驅動下 buttons[6]/[7] 未觸發導致 L2/R2 失靈，同時不誤觸 0 歸中軸。
 */
export function normalizeDualSenseState(
  gamepad: GamepadLike,
  rawTriggerAxesArmed?: { l2: boolean; r2: boolean },
): NormalizedGamepadState {
  const b = gamepad.buttons;
  const axes = gamepad.axes;
  const rawRemap = needsSonyRawRemap(gamepad);

  let buttons: Record<LogicalButton, boolean>;

  if (rawRemap) {
    // Sony DualSense Raw HID（藍牙非 standard）：0=□ 1=✕ 2=○ 3=△ 13=觸控板；方向鍵多在 axes[9]
    // 類比板機軸常在 axes[3](L2) 與 axes[4](R2)，靜止為 -1.0、壓下趨近 +1.0
    const l2AxisDown =
      Boolean(rawTriggerAxesArmed?.l2) && axes[3] !== undefined && axes[3] > -0.45;
    const r2AxisDown =
      Boolean(rawTriggerAxesArmed?.r2) && axes[4] !== undefined && axes[4] > -0.45;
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
      l2: isBtnDown(b, 6, TRIGGER_THRESHOLD) || l2AxisDown,
      r2: isBtnDown(b, 7, TRIGGER_THRESHOLD) || r2AxisDown,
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

/** 依方塊尺寸產生手把方向鍵上／下可切換之層深度／寬層清單（與 KeyBindings 共用單一真相） */
export function getGamepadLayerPresets(size: CubeSize): readonly GamepadLayerPreset[] {
  return getLayerPresetsForSize(size);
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
  onRedo?: () => void;
  onOrbit: (deltaAzimuth: number, deltaPolar: number) => void;
  onZoom: (deltaDistance: number) => void;
  onResetCamera: () => void;
  onFlipBottomView?: () => void;
  onToggleCoach?: () => void;
  onToggleNet?: () => void;
  onToggleMenu: () => void;
  onMenuNavigate: (direction: 'prev' | 'next') => void;
  onMenuConfirm: () => void;
  onMenuBack: () => void;
  onStatusChange?: (status: GamepadStatusSnapshot) => void;
  onDisconnected?: (name: string) => void;
  customBindings?: CustomGamepadBindings;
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
  private customBindings: CustomGamepadBindings;
  private buttonCaptureCallback: ((btn: LogicalButton) => void) | null = null;
  private rawTriggerAxesArmed = { l2: false, r2: false };
  private attached = false;

  constructor(options: GamepadControllerOptions) {
    this.options = options;
    this.customBindings = options.customBindings
      ? { ...options.customBindings }
      : { ...DEFAULT_CUSTOM_GAMEPAD_BINDINGS };
  }

  public setCustomBindings(bindings: CustomGamepadBindings): void {
    this.customBindings = { ...bindings };
  }

  /** 取得目前手把選定的層深與寬層設定（供公式提醒比對是否需要切換層深） */
  public getCurrentLayerPreset(): GamepadLayerPreset {
    const presets = getGamepadLayerPresets(this.options.getSize());
    return presets[this.layerPresetIndex] ?? presets[0];
  }

  /** 一鍵切換手把層深／寬層（例如玩家點提示卡片上的「切回外層」） */
  public setLayerPreset(depth: number, wide: boolean): void {
    const presets = getGamepadLayerPresets(this.options.getSize());
    const idx = presets.findIndex((p) => p.depth === depth && p.wide === wide);
    if (idx >= 0 && idx !== this.layerPresetIndex) {
      this.layerPresetIndex = idx;
      this.emitStatus();
    }
  }

  /** 設定面板錄製手把新按鍵時，攔截下一次剛按下的邏輯按鍵 */
  public setButtonCapture(callback: ((btn: LogicalButton) => void) | null): void {
    this.buttonCaptureCallback = callback;
  }

  /** 取得即時藍牙／有線手把連線與按鍵亮燈診斷快照 */
  private updateRawTriggerArming(gp: GamepadLike): void {
    if (!needsSonyRawRemap(gp)) return;
    if (gp.axes[3] !== undefined && gp.axes[3] < -0.5) {
      this.rawTriggerAxesArmed.l2 = true;
    }
    if (gp.axes[4] !== undefined && gp.axes[4] < -0.5) {
      this.rawTriggerAxesArmed.r2 = true;
    }
  }

  public getDiagnosticSnapshot(): GamepadDiagnosticSnapshot {
    const gp = this.getActiveGamepad();
    if (!gp || !gp.connected) {
      return {
        connected: false,
        rawId: '',
        mapping: '',
        usedSonyRawRemap: false,
        hasVibration: false,
        pressedButtons: [],
        rawPressedIndices: [],
        leftStick: [0, 0],
        rightStick: [0, 0],
      };
    }

    this.updateRawTriggerArming(gp);
    const norm = normalizeDualSenseState(gp, this.rawTriggerAxesArmed);
    const pressedButtons = (Object.keys(norm.buttons) as LogicalButton[]).filter(
      (k) => norm.buttons[k],
    );
    const rawPressedIndices: number[] = [];
    gp.buttons.forEach((btn, idx) => {
      if (btn.pressed || btn.value >= 0.35) rawPressedIndices.push(idx);
    });

    return {
      connected: true,
      rawId: gp.id,
      mapping: gp.mapping || 'raw (non-standard)',
      usedSonyRawRemap: norm.usedSonyRawRemap,
      hasVibration: Boolean(
        gp.vibrationActuator?.playEffect || gp.hapticActuators?.[0]?.pulse,
      ),
      pressedButtons,
      rawPressedIndices,
      leftStick: [norm.leftStickX, norm.leftStickY],
      rightStick: [norm.rightStickX, norm.rightStickY],
    };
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
   * - 同時支援標準 vibrationActuator.playEffect('dual-rumble') 與備援 hapticActuators[0].pulse
   * - 回傳 'sent' / 'unsupported' / 'disconnected' 供檢測面板明確顯示原因
   */
  public vibrate(kind: RumbleKind): RumbleResult {
    const gp = this.getActiveGamepad();
    if (!gp || !gp.connected) return 'disconnected';

    const params =
      kind === 'solved'
        ? { startDelay: 0, duration: 180, weakMagnitude: 0.78, strongMagnitude: 0.65 }
        : kind === 'error'
          ? { startDelay: 0, duration: 45, weakMagnitude: 0.45, strongMagnitude: 0.35 }
          : { startDelay: 0, duration: 35, weakMagnitude: 0.22, strongMagnitude: 0.08 };

    if (gp.vibrationActuator?.playEffect) {
      try {
        const result = gp.vibrationActuator.playEffect('dual-rumble', params);
        if (result && typeof (result as Promise<unknown>).catch === 'function') {
          (result as Promise<unknown>).catch(() => {});
        }
        return 'sent';
      } catch {
        // 繼續嘗試備援介面
      }
    }

    const legacyPulse = gp.hapticActuators?.[0]?.pulse;
    if (legacyPulse) {
      try {
        const res = legacyPulse(params.weakMagnitude, params.duration);
        if (res && typeof (res as Promise<unknown>).catch === 'function') {
          (res as Promise<unknown>).catch(() => {});
        }
        return 'sent';
      } catch {
        return 'unsupported';
      }
    }

    return 'unsupported';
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

    this.updateRawTriggerArming(gp);
    const state = normalizeDualSenseState(gp, this.rawTriggerAxesArmed);
    if (state.usedSonyRawRemap !== this.usedSonyRawRemap) {
      this.usedSonyRawRemap = state.usedSonyRawRemap;
      this.emitStatus();
    }

    // 若正在設定視窗錄製自訂手把按鍵，攔截下一個剛按下的按鈕並回傳給設定視窗
    if (this.buttonCaptureCallback) {
      for (const btn of Object.keys(state.buttons) as LogicalButton[]) {
        if (this.isRisingEdge(btn, state.buttons[btn])) {
          const cb = this.buttonCaptureCallback;
          this.buttonCaptureCallback = null;
          this.savePreviousButtons(state.buttons);
          cb(btn);
          return;
        }
      }
      this.savePreviousButtons(state.buttons);
      return;
    }

    const currentMode: GamepadMode = this.options.isMenuActive() ? 'menu' : 'game';
    if (currentMode !== this.lastMode) {
      this.lastMode = currentMode;
      this.repeatTrackers.clear();
      this.emitStatus();
    }

    // Options（或自訂選單／暫停鍵）：任何模式下皆切換選單／暫停
    const menuBtn: LogicalButton = (this.customBindings.toggleMenu || 'options') as LogicalButton;
    if (this.isRisingEdge(menuBtn, state.buttons[menuBtn])) {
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

    const cb = this.customBindings;
    const isBoundPressed = (btn: OptionalGamepadButtonId): boolean =>
      Boolean(btn && b[btn]);
    const isBoundRising = (btn: OptionalGamepadButtonId): boolean =>
      Boolean(btn && this.isRisingEdge(btn, b[btn]));

    if (isBoundRising(cb.resetCamera)) {
      this.options.onResetCamera();
    }

    if (isBoundRising(cb.flipBottom)) {
      this.options.onFlipBottomView?.();
    }

    // 2. 系統功能鍵（皆可於設定面板自由改鍵）
    if (isBoundRising(cb.scramble)) {
      this.options.onScramble();
    }

    if (isBoundRising(cb.undo)) {
      this.options.onUndo();
    }

    if (isBoundRising(cb.redo)) {
      this.options.onRedo?.();
    }

    if (isBoundRising(cb.toggleCoach)) {
      this.options.onToggleCoach?.();
    }

    if (isBoundRising(cb.toggleNet)) {
      this.options.onToggleNet?.();
    }

    const size = this.options.getSize();
    const presets = getGamepadLayerPresets(size);
    const ccwHeld = isBoundPressed(cb.modCcw);
    const doubleHeld = isBoundPressed(cb.modDouble);

    // 3. 方向鍵上／下：未按修飾鍵時切換層深；按住 L2 = 整顆上下翻轉 (x / x')；按住 R2 = 上下翻面 (x2)！
    if (ccwHeld || doubleHeld) {
      if (this.options.canAcceptMove()) {
        if (this.shouldFireRepeatable('dpadUp', b.dpadUp, nowMs, false)) {
          this.options.onMove(parseMoveToken(doubleHeld ? 'x2' : 'x', size));
        } else if (this.shouldFireRepeatable('dpadDown', b.dpadDown, nowMs, false)) {
          this.options.onMove(parseMoveToken(doubleHeld ? 'x2' : "x'", size));
        }
      }
    } else if (this.isRisingEdge('dpadUp', b.dpadUp)) {
      this.layerPresetIndex = (this.layerPresetIndex + 1) % presets.length;
      this.emitStatus();
    } else if (this.isRisingEdge('dpadDown', b.dpadDown)) {
      this.layerPresetIndex = (this.layerPresetIndex - 1 + presets.length) % presets.length;
      this.emitStatus();
    }

    if (!this.options.canAcceptMove()) {
      return;
    }

    // 3.5 自訂獨立單鍵上下翻轉（若使用者於設定面板綁定單鍵）
    if (cb.flipUp && this.shouldFireRepeatable(cb.flipUp, b[cb.flipUp], nowMs, false)) {
      this.options.onMove(parseMoveToken('x', size));
    }
    if (cb.flipDown && this.shouldFireRepeatable(cb.flipDown, b[cb.flipDown], nowMs, false)) {
      this.options.onMove(parseMoveToken("x'", size));
    }
    if (cb.flipX2 && this.shouldFireRepeatable(cb.flipX2, b[cb.flipX2], nowMs, false)) {
      this.options.onMove(parseMoveToken('x2', size));
    }

    // 4. 方向鍵左／右：整顆 y' / y 旋轉（支援受佇列管制連發）
    if (this.shouldFireRepeatable('dpadLeft', b.dpadLeft, nowMs, false)) {
      this.options.onMove(parseMoveToken("y'", size));
    } else if (this.shouldFireRepeatable('dpadRight', b.dpadRight, nowMs, false)) {
      this.options.onMove(parseMoveToken('y', size));
    }

    // 5. 六個面轉鍵（依自訂綁定表對應 U/D/L/R/F/B，搭配逆時針與 180° 修飾鍵）
    const activePreset = presets[this.layerPresetIndex] ?? presets[0];
    const customFaceMap: ReadonlyArray<readonly [OptionalGamepadButtonId, Face]> = [
      [cb.faceU, 'U'],
      [cb.faceD, 'D'],
      [cb.faceL, 'L'],
      [cb.faceR, 'R'],
      [cb.faceF, 'F'],
      [cb.faceB, 'B'],
    ];
    for (const [btnKey, face] of customFaceMap) {
      if (btnKey && this.shouldFireRepeatable(btnKey, b[btnKey], nowMs, false)) {
        const cmd = buildGamepadFaceMove(face, size, activePreset, ccwHeld, doubleHeld);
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
