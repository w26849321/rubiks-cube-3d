import { describe, expect, it, vi } from 'vitest';
import {
  GamepadController,
  REPEAT_INITIAL_DELAY_MS,
  REPEAT_INTERVAL_MS,
  STICK_DEADZONE,
  applyStickDeadzone,
  buildGamepadFaceMove,
  getGamepadLayerPresets,
  normalizeDualSenseState,
  type GamepadLike,
} from './GamepadController';

function makeMockGamepad(overrides: Partial<GamepadLike> = {}): GamepadLike {
  const buttons = Array.from({ length: 18 }, () => ({ pressed: false, value: 0 }));
  const axes = [0, 0, 0, 0];
  return {
    id: 'Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)',
    index: 0,
    connected: true,
    mapping: 'standard',
    buttons,
    axes,
    ...overrides,
  };
}

function pressButtons(gp: GamepadLike, indices: number[]): GamepadLike {
  const buttons = gp.buttons.map((_btn, idx) =>
    indices.includes(idx) ? { pressed: true, value: 1 } : { pressed: false, value: 0 },
  );
  return { ...gp, buttons };
}

describe('GamepadController PS5 DualSense 手把核心邏輯', () => {
  it('搖桿死區 0.15 濾除微幅飄移並線性重映射', () => {
    expect(applyStickDeadzone(0)).toBe(0);
    expect(applyStickDeadzone(0.14)).toBe(0);
    expect(applyStickDeadzone(-0.149)).toBe(0);
    expect(applyStickDeadzone(STICK_DEADZONE)).toBeCloseTo(0, 5);
    expect(applyStickDeadzone(1)).toBe(1);
    expect(applyStickDeadzone(-1)).toBe(-1);
    expect(applyStickDeadzone(0.575)).toBeCloseTo(0.5, 2);
  });

  it('Sony 054c 非 standard 藍牙手把自動套用原始按鈕與 hat-switch 重排', () => {
    const rawButtons = Array.from({ length: 14 }, () => ({ pressed: false, value: 0 }));
    rawButtons[0] = { pressed: true, value: 1 }; // Raw 0 = □
    rawButtons[1] = { pressed: true, value: 1 }; // Raw 1 = ✕
    rawButtons[13] = { pressed: true, value: 1 }; // Raw 13 = Touchpad

    // axes[9] = -1.0 代表 D-pad 上
    const rawAxes = [0, 0, 0, 0, 0, 0, 0, 0, 0, -1.0];

    const state = normalizeDualSenseState({
      id: '054c-0ce6-DualSense Wireless Controller',
      index: 0,
      connected: true,
      mapping: '',
      buttons: rawButtons,
      axes: rawAxes,
    });

    expect(state.usedSonyRawRemap).toBe(true);
    expect(state.buttons.square).toBe(true);
    expect(state.buttons.cross).toBe(true);
    expect(state.buttons.circle).toBe(false);
    expect(state.buttons.touchpad).toBe(true);
    expect(state.buttons.dpadUp).toBe(true);
    expect(state.buttons.dpadDown).toBe(false);

    // 藍牙 Raw HID 若僅透過 axes[3]/axes[4] (-1..+1) 回報 L2/R2，亦能正確觸發 R2 180°
    const rawAxesRest = [0, 0, 0, -1, -1, 0, 0, 0, 0, 1.3];
    const rawAxesR2Pressed = [0, 0, 0, -1, 0.8, 0, 0, 0, 0, 1.3];
    const idleState = normalizeDualSenseState(
      {
        id: '054c-0ce6-DualSense Wireless Controller',
        index: 0,
        connected: true,
        mapping: '',
        buttons: Array.from({ length: 14 }, () => ({ pressed: false, value: 0 })),
        axes: rawAxesRest,
      },
      { l2: true, r2: true },
    );
    expect(idleState.buttons.r2).toBe(false);
    const r2State = normalizeDualSenseState(
      {
        id: '054c-0ce6-DualSense Wireless Controller',
        index: 0,
        connected: true,
        mapping: '',
        buttons: Array.from({ length: 14 }, () => ({ pressed: false, value: 0 })),
        axes: rawAxesR2Pressed,
      },
      { l2: true, r2: true },
    );
    expect(r2State.buttons.r2).toBe(true);
    expect(r2State.buttons.l2).toBe(false);
  });

  it('面轉鍵搭配 L2（逆時針）、R2（180°）與 4×4/5×5 寬層／內層皆產出正確 MoveCommand', () => {
    const presets4 = getGamepadLayerPresets(4);
    expect(buildGamepadFaceMove('U', 3, presets4[0], false, false).notation).toBe('U');
    expect(buildGamepadFaceMove('R', 3, presets4[0], true, false).notation).toBe("R'");
    expect(buildGamepadFaceMove('F', 3, presets4[0], false, true).notation).toBe('F2');

    // 4×4 內層與寬層
    expect(buildGamepadFaceMove('R', 4, presets4[1], false, false).notation).toBe('2R');
    expect(buildGamepadFaceMove('R', 4, presets4[2], true, false).notation).toBe("Rw'");

    // 5×5 3 寬層
    const presets5 = getGamepadLayerPresets(5);
    expect(buildGamepadFaceMove('R', 5, presets5[4], false, true).notation).toBe('3Rw2');
  });

  it('驗證 edge detection、350ms/140ms 連發節奏與受 MoveQueue 管制', () => {
    const moves: string[] = [];
    let queueHasRoom = true;

    const controller = new GamepadController({
      getSize: () => 3,
      canAcceptMove: () => true,
      canAcceptRepeat: () => queueHasRoom,
      isMenuActive: () => false,
      onMove: (cmd) => moves.push(cmd.notation),
      onScramble: vi.fn(),
      onUndo: vi.fn(),
      onOrbit: vi.fn(),
      onZoom: vi.fn(),
      onResetCamera: vi.fn(),
      onToggleMenu: vi.fn(),
      onMenuNavigate: vi.fn(),
      onMenuConfirm: vi.fn(),
      onMenuBack: vi.fn(),
    });

    const baseGp = makeMockGamepad();
    // 按住 ○ (index 1 = R)
    const holdR = pressButtons(baseGp, [1]);

    // t=0：首次按下（rising edge）立即觸發第 1 次
    controller.poll(0, holdR);
    expect(moves).toEqual(['R']);

    // t=200ms：未達 350ms 初始延遲，不連發
    controller.poll(200, holdR);
    expect(moves).toEqual(['R']);

    // t=350ms：達初始延遲，觸發第 2 次
    controller.poll(REPEAT_INITIAL_DELAY_MS, holdR);
    expect(moves).toEqual(['R', 'R']);

    // t=420ms：距上次僅 70ms < 140ms，不觸發
    controller.poll(REPEAT_INITIAL_DELAY_MS + 70, holdR);
    expect(moves).toEqual(['R', 'R']);

    // t=490ms：達 140ms 間隔但佇列滿載（queueHasRoom=false），受管制不連發
    queueHasRoom = false;
    controller.poll(REPEAT_INITIAL_DELAY_MS + REPEAT_INTERVAL_MS, holdR);
    expect(moves).toEqual(['R', 'R']);

    // t=520ms：佇列釋出空間，觸發第 3 次
    queueHasRoom = true;
    controller.poll(REPEAT_INITIAL_DELAY_MS + REPEAT_INTERVAL_MS + 30, holdR);
    expect(moves).toEqual(['R', 'R', 'R']);

    // 驗證 L2+十字鍵↑/↓ 上下翻轉（x / x'）與 R2+十字鍵↑ 翻面（x2）
    moves.length = 0;
    controller.poll(600, baseGp); // 全部放開
    controller.poll(620, pressButtons(baseGp, [6, 12])); // L2 + DpadUp = x
    controller.poll(640, baseGp);
    controller.poll(660, pressButtons(baseGp, [6, 13])); // L2 + DpadDown = x'
    controller.poll(680, baseGp);
    controller.poll(700, pressButtons(baseGp, [7, 12])); // R2 + DpadUp = x2
    expect(moves).toEqual(['x', "x'", 'x2']);
  });

  it('選單模式下十字鍵導航、✕ 確認、○ 返回，不誤觸方塊轉層', () => {
    const onMove = vi.fn();
    const onMenuNavigate = vi.fn();
    const onMenuConfirm = vi.fn();
    const onMenuBack = vi.fn();

    const controller = new GamepadController({
      getSize: () => 3,
      canAcceptMove: () => true,
      canAcceptRepeat: () => true,
      isMenuActive: () => true,
      onMove,
      onScramble: vi.fn(),
      onUndo: vi.fn(),
      onOrbit: vi.fn(),
      onZoom: vi.fn(),
      onResetCamera: vi.fn(),
      onToggleMenu: vi.fn(),
      onMenuNavigate,
      onMenuConfirm,
      onMenuBack,
    });

    const idle = makeMockGamepad();
    controller.poll(0, idle);
    controller.poll(20, pressButtons(idle, [13])); // D-pad Down
    controller.poll(40, idle);
    controller.poll(60, pressButtons(idle, [0])); // ✕ Confirm
    controller.poll(80, idle);
    controller.poll(100, pressButtons(idle, [1])); // ○ Back

    expect(onMove).not.toHaveBeenCalled();
    expect(onMenuNavigate).toHaveBeenCalledWith('next');
    expect(onMenuConfirm).toHaveBeenCalledTimes(1);
    expect(onMenuBack).toHaveBeenCalledTimes(1);
  });
});
