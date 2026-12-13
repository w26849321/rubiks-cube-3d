/** 記號顯示模式：wca=國際英文、chinese=中文白話方向、numeric=可自訂數字口訣 */
export type NotationDisplayMode = 'wca' | 'chinese' | 'numeric';

export type BasicMoveKey =
  | 'R'
  | "R'"
  | 'U'
  | "U'"
  | 'F'
  | "F'"
  | 'L'
  | "L'"
  | 'D'
  | "D'"
  | 'B'
  | "B'";

export type NumericNotationMap = Record<BasicMoveKey, string>;

/**
 * 預設數字口訣對照表（對齊常見 1–8 數字代號圖：1=R'、2=U'、3=F'、4=R、5=U、6=F、7=L、8=L'，
 * 與預設數字小鍵盤 Num 1–8 完全一對一對應，並可於設定中自由修改）
 */
export const DEFAULT_NUMERIC_NOTATION_MAP: NumericNotationMap = {
  "R'": '1',
  "U'": '2',
  "F'": '3',
  R: '4',
  U: '5',
  F: '6',
  L: '7',
  "L'": '8',
  D: '9',
  "D'": '10',
  B: '11',
  "B'": '12',
};

const CHINESE_FACE_NAME: Record<string, string> = {
  R: '右',
  L: '左',
  U: '上',
  D: '下',
  F: '前',
  B: '後',
};

const CHINESE_DIR_ARROW: Record<string, { cw: string; ccw: string }> = {
  R: { cw: '順↑', ccw: '逆↓' },
  L: { cw: '順↓', ccw: '逆↑' },
  U: { cw: '順←', ccw: '逆→' },
  D: { cw: '順→', ccw: '逆←' },
  F: { cw: '順↻', ccw: '逆↺' },
  B: { cw: '順↺', ccw: '逆↻' },
};

const CHINESE_SPECIAL: Record<string, string> = {
  M: '中直↓',
  "M'": '中直↑',
  M2: '中直180',
  E: '中橫→',
  "E'": '中橫←',
  E2: '中橫180',
  S: '中前↻',
  "S'": '中前↺',
  S2: '中前180',
  x: '整顆上翻',
  "x'": '整顆下翻',
  x2: '上下翻面',
  y: '整顆左轉',
  "y'": '整顆右轉',
  y2: '水平180',
  z: '整顆順翻',
  "z'": '整顆逆翻',
  z2: '正面180',
};

/** 將單一 WCA 記號轉為中文白話方向（初學零門檻） */
function formatTokenChinese(token: string): string {
  if (CHINESE_SPECIAL[token]) return CHINESE_SPECIAL[token];

  // 小寫寬層簡寫 r/u/f/l/d/b
  const lowerMatch = /^([udlrfb])(2'?|')?$/.exec(token);
  if (lowerMatch) {
    const face = lowerMatch[1].toUpperCase();
    const mod = lowerMatch[2] ?? '';
    const arrow = CHINESE_DIR_ARROW[face];
    const dir = mod.startsWith('2') ? '180' : mod === "'" ? arrow.ccw : arrow.cw;
    return `${CHINESE_FACE_NAME[face]}雙${dir}`;
  }

  const faceMatch = /^(\d*)([UDLRFB])(w?)(2'?|')?$/.exec(token);
  if (faceMatch) {
    const depthStr = faceMatch[1];
    const face = faceMatch[2];
    const isWide = faceMatch[3] === 'w';
    const mod = faceMatch[4] ?? '';
    const name = CHINESE_FACE_NAME[face];
    const arrow = CHINESE_DIR_ARROW[face];
    const dir = mod.startsWith('2') ? '180' : mod === "'" ? arrow.ccw : arrow.cw;

    if (isWide) {
      const layerLabel = depthStr === '3' ? '三層' : '雙層';
      return `${name}${layerLabel}${dir}`;
    }
    if (depthStr && depthStr !== '1') {
      return `${name}內${depthStr}${dir}`;
    }
    return `${name}${dir}`;
  }

  return token;
}

/** 將單一 WCA 記號轉為使用者個人化數字口訣 */
function formatTokenNumeric(token: string, map: NumericNotationMap): string {
  if (token in map) {
    return map[token as BasicMoveKey];
  }

  // 180° 基本面（如 R2 → "1×2"）
  const doubleBasic = /^([UDLRFB])2'?$/.exec(token);
  if (doubleBasic) {
    const base = doubleBasic[1] as BasicMoveKey;
    return `${map[base]}×2`;
  }

  // 寬層／內層加上前綴標記，避免與單層混淆
  const lowerWide = /^([udlrfb])(2'?|')?$/.exec(token);
  if (lowerWide) {
    const face = lowerWide[1].toUpperCase();
    const mod = lowerWide[2] ?? '';
    if (mod.startsWith('2')) return `寬${map[face as BasicMoveKey]}×2`;
    const key = (mod === "'" ? `${face}'` : face) as BasicMoveKey;
    return `寬${map[key]}`;
  }

  const complexFace = /^(\d*)([UDLRFB])(w?)(2'?|')?$/.exec(token);
  if (complexFace) {
    const depthStr = complexFace[1];
    const face = complexFace[2];
    const isWide = complexFace[3] === 'w';
    const mod = complexFace[4] ?? '';
    const prefix = isWide
      ? depthStr === '3'
        ? '3寬'
        : '寬'
      : depthStr && depthStr !== '1'
        ? `內${depthStr}-`
        : '';

    if (mod.startsWith('2')) {
      return `${prefix}${map[face as BasicMoveKey]}×2`;
    }
    const key = (mod === "'" ? `${face}'` : face) as BasicMoveKey;
    return `${prefix}${map[key]}`;
  }

  // 中層與整顆旋轉退回清楚中文標籤
  return CHINESE_SPECIAL[token] ?? token;
}

/** 依選定顯示模式轉換單一記號（純函式，不更動底層 WCA 指令） */
export function formatDisplayToken(
  wcaToken: string,
  mode: NotationDisplayMode,
  numericMap: NumericNotationMap = DEFAULT_NUMERIC_NOTATION_MAP,
): string {
  const token = wcaToken.trim();
  if (!token || mode === 'wca') return token;
  if (mode === 'chinese') return formatTokenChinese(token);
  return formatTokenNumeric(token, numericMap);
}

/** 依選定顯示模式轉換整串公式文字 */
export function formatDisplaySequence(
  wcaMoves: string,
  mode: NotationDisplayMode,
  numericMap: NumericNotationMap = DEFAULT_NUMERIC_NOTATION_MAP,
): string {
  const trimmed = wcaMoves.trim();
  if (!trimmed || mode === 'wca') return trimmed;
  return trimmed
    .split(/\s+/)
    .map((tok) => formatDisplayToken(tok, mode, numericMap))
    .join(' ');
}

/** 安全解析 localStorage 數字口訣對照表 */
export function parseStoredNumericMap(raw: string | null): NumericNotationMap {
  if (!raw) return { ...DEFAULT_NUMERIC_NOTATION_MAP };
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object') {
      return { ...DEFAULT_NUMERIC_NOTATION_MAP };
    }
    const merged: NumericNotationMap = { ...DEFAULT_NUMERIC_NOTATION_MAP };
    for (const key of Object.keys(merged) as BasicMoveKey[]) {
      const val = parsed[key];
      if (typeof val === 'string' && val.trim().length > 0) {
        merged[key] = val.trim().slice(0, 6);
      }
    }
    return merged;
  } catch {
    return { ...DEFAULT_NUMERIC_NOTATION_MAP };
  }
}
