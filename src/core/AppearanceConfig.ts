import type { FaceColor } from './types';

export type FaceColorMap = Record<FaceColor, string>;
export type FaceImageMap = Partial<Record<FaceColor, string>>;
export type StickerImageMode = 'puzzle' | 'repeat';
export type CubeSurfaceFinish = 'glossy' | 'frosted' | 'stickerless';
export type AssemblyStyle = 'ribbon' | 'magnetic' | 'off';
export type SoundStyle = 'magnetic' | 'soft' | 'cyber';

export interface AppearanceConfig {
  /** 六面自訂配色（HEX 字串，例如 "#f5f7fa"） */
  faceColors: FaceColorMap;
  /** 各面自訂貼紙圖片（Data URL，未設定則顯示純色） */
  faceImages: FaceImageMap;
  /** 表面圖片貼圖模式：puzzle=整面自動切 N×N 拼圖、repeat=每格重複圖案 */
  stickerImageMode: StickerImageMode;
  /** 方塊材質質感：glossy=經典亮面、frosted=霧面磨砂、stickerless=無貼紙磁力 */
  surfaceFinish: CubeSurfaceFinish;
  /** 開局與切換階數組裝動畫：ribbon=條狀飛舞合體、magnetic=逐塊磁吸飛入、off=關閉 */
  assemblyStyle: AssemblyStyle;
  /** 音效總開關 */
  soundEnabled: boolean;
  /** 音效主音量（0～1） */
  soundVolume: number;
  /** 音效風格：magnetic=真實磁力、soft=靜音柔拍、cyber=賽博電子音 */
  soundStyle: SoundStyle;
  /** 背景中心漸層色 */
  bgCenter: string;
  /** 背景邊緣漸層色 */
  bgEdge: string;
  /** 背景自訂圖片（Data URL；若為空則使用雙色徑向漸層） */
  bgImage: string | null;
}

export interface ColorPalettePreset {
  readonly id: string;
  readonly name: string;
  readonly colors: FaceColorMap;
}

export interface BackgroundPreset {
  readonly id: string;
  readonly name: string;
  readonly bgCenter: string;
  readonly bgEdge: string;
}

/** 預設西方標準配色 */
export const DEFAULT_FACE_COLORS: FaceColorMap = {
  white: '#f5f7fa',
  yellow: '#ffd500',
  green: '#009b48',
  blue: '#0051ba',
  red: '#c41e3a',
  orange: '#ff5800',
};

/** 內建 4 套質感方塊配色主題 */
export const COLOR_PALETTE_PRESETS: readonly ColorPalettePreset[] = [
  {
    id: 'classic',
    name: '經典標準',
    colors: { ...DEFAULT_FACE_COLORS },
  },
  {
    id: 'pastel',
    name: '馬卡龍粉彩',
    colors: {
      white: '#faf7f2',
      yellow: '#fde68a',
      green: '#6ee7b7',
      blue: '#93c5fd',
      red: '#fda4af',
      orange: '#fdba74',
    },
  },
  {
    id: 'neon',
    name: '賽博霓虹',
    colors: {
      white: '#ffffff',
      yellow: '#facc15',
      green: '#22c55e',
      blue: '#38bdf8',
      red: '#f43f5e',
      orange: '#fb923c',
    },
  },
  {
    id: 'morandi',
    name: '莫蘭迪質感',
    colors: {
      white: '#eceae4',
      yellow: '#d9c27e',
      green: '#7fa18b',
      blue: '#6e8ba6',
      red: '#b86b6b',
      orange: '#c98a63',
    },
  },
];

/** 內建 4 套深色質感背景漸層 */
export const BACKGROUND_PRESETS: readonly BackgroundPreset[] = [
  { id: 'deep-slate', name: '深藍灰（預設）', bgCenter: '#243247', bgEdge: '#0c111b' },
  { id: 'nebula', name: '星夜紫霧', bgCenter: '#2d2346', bgEdge: '#0d0b1a' },
  { id: 'aurora', name: '極光深綠', bgCenter: '#173638', bgEdge: '#081214' },
  { id: 'warm-stone', name: '暖岩極簡', bgCenter: '#332f2c', bgEdge: '#12100f' },
];

export const FACE_COLOR_LABELS: Record<FaceColor, string> = {
  white: 'U 上面（原白）',
  yellow: 'D 底面（原黃）',
  green: 'F 前面（原綠）',
  blue: 'B 背面（原藍）',
  red: 'R 右面（原紅）',
  orange: 'L 左面（原橙）',
};

export function createDefaultAppearance(): AppearanceConfig {
  return {
    faceColors: { ...DEFAULT_FACE_COLORS },
    faceImages: {},
    stickerImageMode: 'puzzle',
    surfaceFinish: 'glossy',
    assemblyStyle: 'ribbon',
    soundEnabled: true,
    soundVolume: 0.75,
    soundStyle: 'magnetic',
    bgCenter: '#243247',
    bgEdge: '#0c111b',
    bgImage: null,
  };
}

function isHexColor(v: unknown): v is string {
  return typeof v === 'string' && /^#[0-9a-fA-F]{6}$/.test(v);
}

/** 安全反序列化外觀設定（遇損壞 JSON 自動退回預設不崩潰） */
export function parseStoredAppearance(raw: string | null): AppearanceConfig {
  const def = createDefaultAppearance();
  if (!raw) return def;
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object') return def;

    const faceColors: FaceColorMap = { ...def.faceColors };
    if (parsed.faceColors && typeof parsed.faceColors === 'object') {
      const fc = parsed.faceColors as Record<string, unknown>;
      for (const key of Object.keys(faceColors) as FaceColor[]) {
        if (isHexColor(fc[key])) faceColors[key] = fc[key];
      }
    }

    const faceImages: FaceImageMap = {};
    if (parsed.faceImages && typeof parsed.faceImages === 'object') {
      const fi = parsed.faceImages as Record<string, unknown>;
      for (const key of Object.keys(faceColors) as FaceColor[]) {
        if (typeof fi[key] === 'string' && fi[key].startsWith('data:image/')) {
          faceImages[key] = fi[key];
        }
      }
    }

    const stickerImageMode: StickerImageMode =
      parsed.stickerImageMode === 'repeat' ? 'repeat' : 'puzzle';

    const surfaceFinish: CubeSurfaceFinish =
      parsed.surfaceFinish === 'frosted' || parsed.surfaceFinish === 'stickerless'
        ? parsed.surfaceFinish
        : 'glossy';

    const assemblyStyle: AssemblyStyle =
      parsed.assemblyStyle === 'magnetic' || parsed.assemblyStyle === 'off'
        ? parsed.assemblyStyle
        : 'ribbon';

    const soundEnabled =
      typeof parsed.soundEnabled === 'boolean' ? parsed.soundEnabled : def.soundEnabled;

    const soundVolume =
      typeof parsed.soundVolume === 'number' && Number.isFinite(parsed.soundVolume)
        ? Math.min(1, Math.max(0, parsed.soundVolume))
        : def.soundVolume;

    const soundStyle: SoundStyle =
      parsed.soundStyle === 'soft' || parsed.soundStyle === 'cyber'
        ? parsed.soundStyle
        : 'magnetic';

    return {
      faceColors,
      faceImages,
      stickerImageMode,
      surfaceFinish,
      assemblyStyle,
      soundEnabled,
      soundVolume,
      soundStyle,
      bgCenter: isHexColor(parsed.bgCenter) ? parsed.bgCenter : def.bgCenter,
      bgEdge: isHexColor(parsed.bgEdge) ? parsed.bgEdge : def.bgEdge,
      bgImage:
        typeof parsed.bgImage === 'string' && parsed.bgImage.startsWith('data:image/')
          ? parsed.bgImage
          : null,
    };
  } catch {
    return def;
  }
}

/** 將 #RRGGBB 字串轉為 24-bit 數值色碼（供 Three.js 材質使用） */
export function hexToNumber(hex: string): number {
  return Number.parseInt(hex.replace('#', ''), 16);
}

/** 依背景亮度自動計算高對比文字顏色（用於色盲字母與方位指示器文字） */
export function getContrastForeground(hex: string): string {
  const num = hexToNumber(hex);
  const r = (num >> 16) & 255;
  const g = (num >> 8) & 255;
  const b = num & 255;
  const luminance = 0.299 * r + 0.587 * g + 0.114 * b;
  return luminance > 152 ? '#111827' : '#ffffff';
}
