import { describe, expect, it } from 'vitest';
import {
  DEFAULT_CUSTOM_GAMEPAD_BINDINGS,
  DEFAULT_CUSTOM_KEYBOARD_BINDINGS,
  buildFormulaButtonSteps,
  formatGamepadButtonForMove,
  formatKeyCodeLabel,
  formatKeyboardKeyForMove,
  getLayerSwitchInstruction,
  getMoveLayerRequirement,
  parseStoredGamepadBindings,
  parseStoredKeyboardBindings,
  rebindGamepadAction,
  rebindKeyboardAction,
} from './KeyBindings';

describe('KeyBindings 個人化鍵盤與手把改鍵', () => {
  it('重綁鍵盤按鍵若與其他動作衝突時自動互換，不產生雙重觸發', () => {
    // 預設 R=Numpad4, U=Numpad5；將 R 改為 Numpad5 後，U 應自動互換為 Numpad4
    const updated = rebindKeyboardAction(DEFAULT_CUSTOM_KEYBOARD_BINDINGS, 'R', 'Numpad5');
    expect(updated.R).toBe('Numpad5');
    expect(updated.U).toBe('Numpad4');
    expect(formatKeyCodeLabel('KeyJ')).toBe('J');
    expect(formatKeyCodeLabel('Numpad1')).toBe('Num 1');
    expect(formatKeyCodeLabel('Space')).toBe('空白鍵');
  });

  it('重綁手把按鍵自動互換且防衝突', () => {
    // 預設 faceU=triangle, faceR=circle
    const updated = rebindGamepadAction(DEFAULT_CUSTOM_GAMEPAD_BINDINGS, 'faceU', 'circle');
    expect(updated.faceU).toBe('circle');
    expect(updated.faceR).toBe('triangle');
  });

  it('localStorage 損壞資料安全退回預設鍵位表', () => {
    expect(parseStoredKeyboardBindings('{bad')).toEqual(DEFAULT_CUSTOM_KEYBOARD_BINDINGS);
    expect(parseStoredGamepadBindings('null')).toEqual(DEFAULT_CUSTOM_GAMEPAD_BINDINGS);
  });

  it('將 WCA 動作精準轉換為手把按鍵與三種鍵盤模式的操作按鍵提示', () => {
    // DualSense 預設按鍵
    expect(formatGamepadButtonForMove('U')).toBe('△');
    expect(formatGamepadButtonForMove("R'")).toBe('L2+○');
    expect(formatGamepadButtonForMove('F2')).toBe('R2+R1');
    expect(formatGamepadButtonForMove('y')).toBe('十字鍵→');
    expect(formatGamepadButtonForMove('x2')).toBe('R2+十字鍵↑');

    // 自訂手把按鍵同步生效
    const customGp = rebindGamepadAction(DEFAULT_CUSTOM_GAMEPAD_BINDINGS, 'faceU', 'circle');
    expect(formatGamepadButtonForMove("U'", customGp)).toBe('L2+○');

    // 鍵盤三模式與手把上下翻轉
    expect(formatGamepadButtonForMove('x')).toBe('L2+十字鍵↑');
    expect(formatGamepadButtonForMove("x'")).toBe('L2+十字鍵↓');
    expect(formatGamepadButtonForMove('x2')).toBe('R2+十字鍵↑');
    expect(formatKeyboardKeyForMove('R', 'notation')).toBe('R');
    expect(formatKeyboardKeyForMove("U'", 'notation')).toBe('Shift+U');
    expect(formatKeyboardKeyForMove('F2', 'notation')).toBe('F ×2');
    expect(formatKeyboardKeyForMove('U', 'speed')).toBe('J');
    expect(formatKeyboardKeyForMove("U'", 'speed')).toBe('F');
    expect(formatKeyboardKeyForMove('R2', 'speed')).toBe('I ×2');
    expect(formatKeyboardKeyForMove('x', 'custom', DEFAULT_CUSTOM_KEYBOARD_BINDINGS)).toBe('W');
    expect(formatKeyboardKeyForMove("x'", 'custom', DEFAULT_CUSTOM_KEYBOARD_BINDINGS)).toBe('S');
    expect(formatKeyboardKeyForMove('x2', 'custom', DEFAULT_CUSTOM_KEYBOARD_BINDINGS)).toBe('E');
    expect(formatKeyboardKeyForMove("R'", 'custom', DEFAULT_CUSTOM_KEYBOARD_BINDINGS)).toBe('Num 1');
    expect(formatKeyboardKeyForMove("U'", 'custom', DEFAULT_CUSTOM_KEYBOARD_BINDINGS)).toBe('Num 2');
    expect(formatKeyboardKeyForMove("F'", 'custom', DEFAULT_CUSTOM_KEYBOARD_BINDINGS)).toBe('Num 3');
  });

  it('層深不符與公式中途切換層深（如 H-perm M2↔U、4×4 2R2↔U2↔Uw2）皆自動寫出精準切換步驟', () => {
    // 1. 手把目前誤停在 3×3 中層(depth=2)，但下一步是外層 R2 → 必須提示先按 十字鍵↓ 切回外層
    const r2Req = getMoveLayerRequirement('R2', 3);
    const swFromMid = getLayerSwitchInstruction(r2Req, 3, 'gamepad', {
      gamepadDepth: 2,
      gamepadWide: false,
      keyboardMode: 'notation',
      keyboardDepth: 1,
    });
    expect(swFromMid?.shortTag).toBe('十字鍵↓→外層');

    // 2. 3×3 H-perm 前三步 M2 U M2（從外層開始）→ 自動插入「十字鍵↑→中層」與「十字鍵↓→外層」
    const hSteps = buildFormulaButtonSteps(
      ['M2', 'U', 'M2'],
      3,
      'gamepad',
      { gamepadDepth: 1, gamepadWide: false, keyboardMode: 'notation', keyboardDepth: 1 },
      DEFAULT_CUSTOM_GAMEPAD_BINDINGS,
      DEFAULT_CUSTOM_KEYBOARD_BINDINGS,
    );
    expect(hSteps).toEqual([
      { kind: 'switch', text: '十字鍵↑→中層' },
      { kind: 'move', text: 'R2+□' },
      { kind: 'switch', text: '十字鍵↓→外層' },
      { kind: 'move', text: '△' },
      { kind: 'switch', text: '十字鍵↑→中層' },
      { kind: 'move', text: 'R2+□' },
    ]);

    // 3. 4×4 PLL Parity (2R2 U2 2R2 Uw2 2R2 2U2) 每一次內層↔外層↔寬層切換皆明確列出
    const p4Steps = buildFormulaButtonSteps(
      ['2R2', 'U2', '2R2', 'Uw2', '2R2', '2U2'],
      4,
      'gamepad',
      { gamepadDepth: 1, gamepadWide: false, keyboardMode: 'notation', keyboardDepth: 1 },
      DEFAULT_CUSTOM_GAMEPAD_BINDINGS,
      DEFAULT_CUSTOM_KEYBOARD_BINDINGS,
    );
    expect(p4Steps.filter((s) => s.kind === 'switch').map((s) => s.text)).toEqual([
      '十字鍵↑→內層',
      '十字鍵↓→外層',
      '十字鍵↑→內層',
      '十字鍵↑→寬層',
      '十字鍵↓→內層',
    ]);
  });
});
