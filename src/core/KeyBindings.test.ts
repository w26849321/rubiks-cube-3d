import { describe, expect, it } from 'vitest';
import {
  DEFAULT_CUSTOM_GAMEPAD_BINDINGS,
  DEFAULT_CUSTOM_KEYBOARD_BINDINGS,
  formatKeyCodeLabel,
  parseStoredGamepadBindings,
  parseStoredKeyboardBindings,
  rebindGamepadAction,
  rebindKeyboardAction,
} from './KeyBindings';

describe('KeyBindings 個人化鍵盤與手把改鍵', () => {
  it('重綁鍵盤按鍵若與其他動作衝突時自動互換，不產生雙重觸發', () => {
    // 預設 R=KeyI, U=KeyJ；將 R 改為 KeyJ 後，U 應自動互換為 KeyI
    const updated = rebindKeyboardAction(DEFAULT_CUSTOM_KEYBOARD_BINDINGS, 'R', 'KeyJ');
    expect(updated.R).toBe('KeyJ');
    expect(updated.U).toBe('KeyI');
    expect(formatKeyCodeLabel('KeyJ')).toBe('J');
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
});
