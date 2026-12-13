import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_CUSTOM_KEYBOARD_BINDINGS } from '../core/KeyBindings';
import { KeyboardMapper, clampLayerDepth, resolveKeyboardMove } from './KeyboardMapper';

describe('KeyboardMapper 雙模式與層深度解析', () => {
  it('記號模式：基本面、Shift 逆時針、Alt 寬轉與層深度 1/2/3 正確', () => {
    // 3×3 基本面與逆時針
    expect(
      resolveKeyboardMove({
        code: 'KeyR',
        shiftKey: false,
        altKey: false,
        mode: 'notation',
        size: 3,
        layerDepth: 1,
      })?.notation,
    ).toBe('R');

    expect(
      resolveKeyboardMove({
        code: 'KeyU',
        shiftKey: true,
        altKey: false,
        mode: 'notation',
        size: 3,
        layerDepth: 1,
      })?.notation,
    ).toBe("U'");

    // 4×4 Alt+R 寬轉 Rw 與 Alt+Shift+R -> Rw'
    const rw4 = resolveKeyboardMove({
      code: 'KeyR',
      shiftKey: false,
      altKey: true,
      mode: 'notation',
      size: 4,
      layerDepth: 1,
    });
    expect(rw4?.notation).toBe('Rw');
    expect(rw4?.layers).toEqual([2, 3]);

    expect(
      resolveKeyboardMove({
        code: 'KeyR',
        shiftKey: true,
        altKey: true,
        mode: 'notation',
        size: 4,
        layerDepth: 1,
      })?.notation,
    ).toBe("Rw'");

    // 5×5 層深度 2 -> 2R、層深度 3 -> 3R、層深度 3 + Alt -> 3Rw
    const inner2R = resolveKeyboardMove({
      code: 'KeyR',
      shiftKey: false,
      altKey: false,
      mode: 'notation',
      size: 5,
      layerDepth: 2,
    });
    expect(inner2R?.notation).toBe('2R');
    expect(inner2R?.layers).toEqual([3]);

    const inner3R = resolveKeyboardMove({
      code: 'KeyR',
      shiftKey: false,
      altKey: false,
      mode: 'notation',
      size: 5,
      layerDepth: 3,
    });
    expect(inner3R?.notation).toBe('3R');
    expect(inner3R?.layers).toEqual([2]);

    const wide3Rw = resolveKeyboardMove({
      code: 'KeyR',
      shiftKey: false,
      altKey: true,
      mode: 'notation',
      size: 5,
      layerDepth: 3,
    });
    expect(wide3Rw?.notation).toBe('3Rw');
    expect(wide3Rw?.layers).toEqual([2, 3, 4]);

    // 尺寸夾限檢查：3×3 / 4×4 上限為 2，5×5 上限為 3
    expect(clampLayerDepth(3, 3)).toBe(2);
    expect(clampLayerDepth(3, 4)).toBe(2);
    expect(clampLayerDepth(3, 5)).toBe(3);
  });

  it('競速模式（csTimer 式）：全部 14 鍵對應完全符合 SPEC §8', () => {
    const expectedMap: Array<[string, string]> = [
      ['KeyF', "U'"],
      ['KeyJ', 'U'],
      ['KeyD', 'L'],
      ['KeyK', "R'"],
      ['KeyI', 'R'],
      ['KeyS', 'D'],
      ['KeyL', "D'"],
      ['KeyH', 'F'],
      ['KeyG', "F'"],
      ['KeyW', 'B'],
      ['KeyO', "B'"],
      ['KeyE', "L'"],
      ['KeyA', "y'"],
      ['Semicolon', 'y'],
    ];

    for (const [code, expectedNotation] of expectedMap) {
      const cmd = resolveKeyboardMove({
        code,
        shiftKey: false,
        altKey: false,
        mode: 'speed',
        size: 3,
        layerDepth: 1,
      });
      expect(cmd?.notation).toBe(expectedNotation);
    }
  });

  it('自訂鍵盤模式：Num 1 / Num 2 / Num 3（R\' / U\' / F\'）不被層深 1/2/3 攔截，全部 1–8 小鍵盤皆正確觸發', () => {
    const fired: string[] = [];
    const onLayerDepthChange = vi.fn();

    // 在 Node 測試環境模擬 window.addEventListener
    let keydownHandler: ((e: KeyboardEvent) => void) | null = null;
    const origWindow = globalThis.window;
    Object.defineProperty(globalThis, 'window', {
      configurable: true,
      value: {
        addEventListener: (ev: string, fn: (e: KeyboardEvent) => void) => {
          if (ev === 'keydown') keydownHandler = fn;
        },
        removeEventListener: vi.fn(),
      },
    });

    try {
      const mapper = new KeyboardMapper({
        getSize: () => 3,
        onMove: (cmd) => fired.push(cmd.notation),
        onLayerDepthChange,
        initialMode: 'custom',
        customBindings: DEFAULT_CUSTOM_KEYBOARD_BINDINGS,
      });
      mapper.attach();

      const dispatch = (code: string) => {
        keydownHandler?.({
          code,
          shiftKey: false,
          altKey: false,
          ctrlKey: false,
          metaKey: false,
          repeat: false,
          target: null,
          preventDefault: vi.fn(),
        } as unknown as KeyboardEvent);
      };

      for (const code of [
        'Numpad1',
        'Numpad2',
        'Numpad3',
        'Numpad4',
        'Numpad5',
        'Numpad6',
        'Numpad7',
        'Numpad8',
      ]) {
        dispatch(code);
      }

      expect(fired).toEqual(["R'", "U'", "F'", 'R', 'U', 'F', 'L', "L'"]);
      expect(onLayerDepthChange).not.toHaveBeenCalled();

      // 測試自訂層深切換鍵 Q（外層 → 中層 → 寬層）與上下翻轉 W/S/E！
      fired.length = 0;
      dispatch('KeyW'); // x 上翻
      dispatch('KeyS'); // x' 下翻
      dispatch('KeyE'); // x2 翻面
      dispatch('KeyQ'); // 切至中層 (depth=2, wide=false)
      dispatch('Numpad4'); // 2R (3×3 中層)
      dispatch('KeyQ'); // 切至寬層 (depth=2, wide=true)
      dispatch('Numpad4'); // Rw
      dispatch('KeyQ'); // 切回外層
      expect(fired).toEqual(['x', "x'", 'x2', '2R', 'Rw']);
      expect(onLayerDepthChange).toHaveBeenCalledTimes(3);
    } finally {
      Object.defineProperty(globalThis, 'window', { configurable: true, value: origWindow });
    }
  });

  it('Esc（含僅帶 key 的事件）與記號模式 P 鍵皆能正確觸發暫停／關閉回呼', () => {
    const onEscape = vi.fn();
    const onPause = vi.fn();

    let keydownHandler: ((e: KeyboardEvent) => void) | null = null;
    const origWindow = globalThis.window;
    Object.defineProperty(globalThis, 'window', {
      configurable: true,
      value: {
        addEventListener: (ev: string, fn: (e: KeyboardEvent) => void) => {
          if (ev === 'keydown') keydownHandler = fn;
        },
        removeEventListener: vi.fn(),
      },
    });

    try {
      const mapper = new KeyboardMapper({
        getSize: () => 3,
        onMove: vi.fn(),
        onEscape,
        onPause,
        initialMode: 'notation',
      });
      mapper.attach();

      const fire = (code: string, key = '') => {
        keydownHandler?.({
          code,
          key,
          shiftKey: false,
          altKey: false,
          ctrlKey: false,
          metaKey: false,
          repeat: false,
          target: null,
          preventDefault: vi.fn(),
        } as unknown as KeyboardEvent);
      };

      fire('Escape', 'Escape');
      fire('', 'Escape');
      fire('KeyP', 'p');

      expect(onEscape).toHaveBeenCalledTimes(2);
      expect(onPause).toHaveBeenCalledTimes(1);
    } finally {
      Object.defineProperty(globalThis, 'window', { configurable: true, value: origWindow });
    }
  });
});
