import { describe, expect, it } from 'vitest';
import {
  COLOR_PALETTE_PRESETS,
  createDefaultAppearance,
  getContrastForeground,
  parseStoredAppearance,
} from './AppearanceConfig';

describe('AppearanceConfig 外觀設定與容錯解析', () => {
  it('損壞的 JSON 自動退回預設外觀且不崩潰', () => {
    expect(parseStoredAppearance('{bad')).toEqual(createDefaultAppearance());
    expect(parseStoredAppearance(null)).toEqual(createDefaultAppearance());
  });

  it('正確保留合法六面配色、Data URL 圖片與拼圖／重複模式', () => {
    const custom = createDefaultAppearance();
    custom.faceColors = { ...COLOR_PALETTE_PRESETS[1].colors };
    custom.faceImages = { white: 'data:image/jpeg;base64,abc123' };
    custom.stickerImageMode = 'repeat';
    custom.surfaceFinish = 'stickerless';
    custom.assemblyStyle = 'magnetic';
    custom.soundEnabled = false;
    custom.soundVolume = 0.4;
    custom.soundStyle = 'cyber';
    custom.bgCenter = '#112233';
    custom.bgImage = 'data:image/png;base64,xyz';

    const parsed = parseStoredAppearance(JSON.stringify(custom));
    expect(parsed.faceColors.white).toBe(COLOR_PALETTE_PRESETS[1].colors.white);
    expect(parsed.faceImages.white).toBe('data:image/jpeg;base64,abc123');
    expect(parsed.stickerImageMode).toBe('repeat');
    expect(parsed.surfaceFinish).toBe('stickerless');
    expect(parsed.assemblyStyle).toBe('magnetic');
    expect(parsed.soundEnabled).toBe(false);
    expect(parsed.soundVolume).toBe(0.4);
    expect(parsed.soundStyle).toBe('cyber');
    expect(parsed.bgCenter).toBe('#112233');
    expect(parsed.bgImage).toBe('data:image/png;base64,xyz');
  });

  it('自動依背景亮度挑選高對比文字色', () => {
    expect(getContrastForeground('#f5f7fa')).toBe('#111827');
    expect(getContrastForeground('#0051ba')).toBe('#ffffff');
  });
});
