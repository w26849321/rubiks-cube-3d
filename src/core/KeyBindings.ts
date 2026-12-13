import type { CubeSize } from './types';

/** 可個人化綁定的鍵盤動作識別碼（含六面轉動、上下左右整顆翻轉、外/中/寬層切換與全部常用功能） */
export type CustomKeyboardAction =
  | 'U'
  | "U'"
  | 'D'
  | "D'"
  | 'L'
  | "L'"
  | 'R'
  | "R'"
  | 'F'
  | "F'"
  | 'B'
  | "B'"
  | 'x'
  | "x'"
  | 'x2'
  | 'y'
  | "y'"
  | 'cycleLayer'
  | 'scramble'
  | 'pause'
  | 'undo'
  | 'redo'
  | 'resetCube'
  | 'toggleBottomView'
  | 'resetCamera'
  | 'toggleCoach'
  | 'toggleNet'
  | 'toggleDirPad';

/** 可個人化綁定的手把動作識別碼（空字串代表未綁定單鍵，可改用組合鍵） */
export type CustomGamepadAction =
  | 'faceU'
  | 'faceD'
  | 'faceL'
  | 'faceR'
  | 'faceF'
  | 'faceB'
  | 'modCcw'
  | 'modDouble'
  | 'flipUp'
  | 'flipDown'
  | 'flipX2'
  | 'scramble'
  | 'toggleMenu'
  | 'undo'
  | 'redo'
  | 'flipBottom'
  | 'resetCamera'
  | 'toggleCoach'
  | 'toggleNet';

/** DualSense 邏輯按鍵名稱（純字串型別，避免 core 反向依賴 input） */
export type GamepadButtonId =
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

export type OptionalGamepadButtonId = GamepadButtonId | '';

export type CustomKeyboardBindings = Record<CustomKeyboardAction, string>;
export type CustomGamepadBindings = Record<CustomGamepadAction, OptionalGamepadButtonId>;

/** 自訂鍵盤預設鍵位（右側 Num 1–8 對齊代號圖；左側 WASD 上下左右翻轉、Q 切外/中/寬層、E 翻面及完整功能鍵） */
export const DEFAULT_CUSTOM_KEYBOARD_BINDINGS: CustomKeyboardBindings = {
  "R'": 'Numpad1',
  "U'": 'Numpad2',
  "F'": 'Numpad3',
  R: 'Numpad4',
  U: 'Numpad5',
  F: 'Numpad6',
  L: 'Numpad7',
  "L'": 'Numpad8',
  D: 'KeyI',
  "D'": 'KeyK',
  B: 'KeyX',
  "B'": 'KeyO',
  x: 'KeyW',
  "x'": 'KeyS',
  x2: 'KeyE',
  y: 'KeyA',
  "y'": 'KeyD',
  cycleLayer: 'KeyQ',
  scramble: 'Space',
  pause: 'KeyP',
  undo: 'KeyZ',
  redo: 'KeyY',
  resetCube: 'KeyR',
  toggleBottomView: 'KeyV',
  resetCamera: 'KeyC',
  toggleCoach: 'KeyH',
  toggleNet: 'KeyN',
  toggleDirPad: 'KeyM',
};

/** 預設 PS5 DualSense 手把鍵位（未綁定單鍵之上下翻轉預設可用 L2+十字鍵↑/↓ 與 R2+十字鍵↑ 觸發） */
export const DEFAULT_CUSTOM_GAMEPAD_BINDINGS: CustomGamepadBindings = {
  faceU: 'triangle',
  faceD: 'cross',
  faceL: 'square',
  faceR: 'circle',
  faceF: 'r1',
  faceB: 'l1',
  modCcw: 'l2',
  modDouble: 'r2',
  flipUp: '',
  flipDown: '',
  flipX2: '',
  scramble: 'create',
  toggleMenu: 'options',
  undo: 'touchpad',
  redo: '',
  flipBottom: 'r3',
  resetCamera: 'l3',
  toggleCoach: '',
  toggleNet: '',
};

export const KEYBOARD_ACTION_LABELS: Record<CustomKeyboardAction, string> = {
  U: 'U（上順 ←）',
  "U'": "U'（上逆 →）",
  D: 'D（下順 →）',
  "D'": "D'（下逆 ←）",
  L: 'L（左順 ↓）',
  "L'": "L'（左逆 ↑）",
  R: 'R（右順 ↑）',
  "R'": "R'（右逆 ↓）",
  F: 'F（前順 ↻）',
  "F'": "F'（前逆 ↺）",
  B: 'B（後順 ↺）',
  "B'": "B'（後逆 ↻）",
  x: 'x（整顆上翻 90°）',
  "x'": "x'（整顆下翻 90°）",
  x2: 'x2（上下翻面 180°）',
  y: 'y（整顆左轉 90°）',
  "y'": "y'（整顆右轉 90°）",
  cycleLayer: '切換層深（外／中／寬層）',
  scramble: '打亂／跳過',
  pause: '暫停／繼續計時',
  undo: '復原（Undo）',
  redo: '重做（Redo）',
  resetCube: '重設方塊',
  toggleBottomView: '快速看底面',
  resetCamera: '重置正面視角',
  toggleCoach: '開關即時公式提醒',
  toggleNet: '開關 2D 展開圖',
  toggleDirPad: '開關 18 方向操控盤',
};

export const GAMEPAD_ACTION_LABELS: Record<CustomGamepadAction, string> = {
  faceU: 'U 面（上）',
  faceD: 'D 面（下）',
  faceL: 'L 面（左）',
  faceR: 'R 面（右）',
  faceF: 'F 面（前）',
  faceB: 'B 面（後）',
  modCcw: '逆時針修飾鍵',
  modDouble: '180° 修飾鍵',
  flipUp: '整顆上翻 x（預設 L2+十字鍵↑）',
  flipDown: '整顆下翻 x\'（預設 L2+十字鍵↓）',
  flipX2: '上下翻面 x2（預設 R2+十字鍵↑）',
  scramble: '打亂／跳過',
  toggleMenu: '開啟選單／暫停',
  undo: '復原（Undo）',
  redo: '重做（Redo）',
  flipBottom: '快速看底面',
  resetCamera: '重置正面視角',
  toggleCoach: '開關即時公式提醒',
  toggleNet: '開關 2D 展開圖',
};

export const GAMEPAD_BUTTON_LABELS: Record<GamepadButtonId, string> = {
  triangle: '△',
  cross: '✕',
  square: '□',
  circle: '○',
  l1: 'L1',
  r1: 'R1',
  l2: 'L2',
  r2: 'R2',
  create: 'Create',
  options: 'Options',
  l3: 'L3',
  r3: 'R3',
  dpadUp: '十字鍵 ↑',
  dpadDown: '十字鍵 ↓',
  dpadLeft: '十字鍵 ←',
  dpadRight: '十字鍵 →',
  touchpad: '觸控板',
};

export function formatGamepadBtnLabel(btn: OptionalGamepadButtonId, fallback = '未綁定'): string {
  return btn ? GAMEPAD_BUTTON_LABELS[btn] : fallback;
}

/** 將瀏覽器 KeyboardEvent.code 格式化為人類易讀名稱 */
export function formatKeyCodeLabel(code: string): string {
  if (!code) return '未綁定';
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  if (code.startsWith('Numpad')) return `Num ${code.slice(6)}`;
  const map: Record<string, string> = {
    Space: '空白鍵',
    Backspace: 'Backspace',
    Semicolon: ';',
    Comma: ',',
    Period: '.',
    Slash: '/',
    Quote: "'",
    BracketLeft: '[',
    BracketRight: ']',
    ArrowUp: '↑',
    ArrowDown: '↓',
    ArrowLeft: '←',
    ArrowRight: '→',
    Enter: 'Enter',
    Tab: 'Tab',
  };
  return map[code] ?? code;
}

/** 更新單一鍵盤動作鍵位；若其他動作原本佔用同按鍵則自動互換，避免鍵位衝突 */
export function rebindKeyboardAction(
  current: CustomKeyboardBindings,
  action: CustomKeyboardAction,
  newCode: string,
): CustomKeyboardBindings {
  const next: CustomKeyboardBindings = { ...current };
  const oldCode = current[action];
  if (newCode) {
    for (const key of Object.keys(next) as CustomKeyboardAction[]) {
      if (key !== action && next[key] === newCode) {
        next[key] = oldCode;
      }
    }
  }
  next[action] = newCode;
  return next;
}

/** 更新單一手把動作按鍵；若其他動作原本佔用同按鈕則自動互換，傳入空字串可解除綁定 */
export function rebindGamepadAction(
  current: CustomGamepadBindings,
  action: CustomGamepadAction,
  newButton: OptionalGamepadButtonId,
): CustomGamepadBindings {
  const next: CustomGamepadBindings = { ...current };
  const oldButton = current[action];
  if (newButton) {
    for (const key of Object.keys(next) as CustomGamepadAction[]) {
      if (key !== action && next[key] === newButton) {
        next[key] = oldButton;
      }
    }
  }
  next[action] = newButton;
  return next;
}

/** 安全反序列化鍵盤自訂綁定（資料損壞時退回預設值，新動作自動補上不衝突預設鍵） */
export function parseStoredKeyboardBindings(raw: string | null): CustomKeyboardBindings {
  if (!raw) return { ...DEFAULT_CUSTOM_KEYBOARD_BINDINGS };
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object') {
      return { ...DEFAULT_CUSTOM_KEYBOARD_BINDINGS };
    }
    const merged: CustomKeyboardBindings = { ...DEFAULT_CUSTOM_KEYBOARD_BINDINGS };
    const usedByStored = new Set<string>();
    for (const key of Object.keys(merged) as CustomKeyboardAction[]) {
      if (typeof parsed[key] === 'string') {
        merged[key] = parsed[key];
        if (parsed[key]) usedByStored.add(parsed[key]);
      }
    }
    // 若舊儲存資料的某按鍵恰好佔用了新增動作的預設鍵，避免雙重綁定衝突（將新動作清為未綁定讓玩家自選）
    for (const key of Object.keys(merged) as CustomKeyboardAction[]) {
      if (!(key in parsed) && merged[key] && usedByStored.has(merged[key])) {
        merged[key] = '';
      }
    }
    return merged;
  } catch {
    return { ...DEFAULT_CUSTOM_KEYBOARD_BINDINGS };
  }
}

const VALID_GAMEPAD_BUTTONS = new Set<string>(Object.keys(GAMEPAD_BUTTON_LABELS));

/** 安全反序列化手把自訂綁定（資料損壞時退回預設值） */
export function parseStoredGamepadBindings(raw: string | null): CustomGamepadBindings {
  if (!raw) return { ...DEFAULT_CUSTOM_GAMEPAD_BINDINGS };
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object') {
      return { ...DEFAULT_CUSTOM_GAMEPAD_BINDINGS };
    }
    const merged: CustomGamepadBindings = { ...DEFAULT_CUSTOM_GAMEPAD_BINDINGS };
    for (const key of Object.keys(merged) as CustomGamepadAction[]) {
      const val = parsed[key];
      if (val === '') {
        merged[key] = '';
      } else if (typeof val === 'string' && VALID_GAMEPAD_BUTTONS.has(val)) {
        merged[key] = val as GamepadButtonId;
      }
    }
    return merged;
  } catch {
    return { ...DEFAULT_CUSTOM_GAMEPAD_BINDINGS };
  }
}

const FACE_TO_GP_ACTION: Record<'U' | 'D' | 'L' | 'R' | 'F' | 'B', CustomGamepadAction> = {
  U: 'faceU',
  D: 'faceD',
  L: 'faceL',
  R: 'faceR',
  F: 'faceF',
  B: 'faceB',
};

const SPEED_MOVE_TO_KEY: Record<string, string> = {
  U: 'J',
  "U'": 'F',
  D: 'S',
  "D'": 'L',
  L: 'D',
  "L'": 'E',
  R: 'I',
  "R'": 'K',
  F: 'H',
  "F'": 'G',
  B: 'W',
  "B'": 'O',
  y: ';',
  "y'": 'A',
};

/**
 * 將單一 WCA 轉動記號（已依視角換算者）轉換為目前 PS5 DualSense 手把操作按鍵提示。
 */
export function formatGamepadButtonForMove(
  wcaToken: string,
  bindings: CustomGamepadBindings = DEFAULT_CUSTOM_GAMEPAD_BINDINGS,
): string {
  const token = wcaToken.trim();
  if (!token) return '';

  const ccwLabel = formatGamepadBtnLabel(bindings.modCcw, 'L2');
  const dblLabel = formatGamepadBtnLabel(bindings.modDouble, 'R2');

  // 整顆方塊旋轉（支援單鍵綁定與 L2/R2+十字鍵↑/↓ 組合鍵）
  if (token === 'y') return '十字鍵→';
  if (token === "y'") return '十字鍵←';
  if (token === 'y2') return '十字鍵→ ×2';
  if (token === 'x') return bindings.flipUp ? GAMEPAD_BUTTON_LABELS[bindings.flipUp] : `${ccwLabel}+十字鍵↑`;
  if (token === "x'") return bindings.flipDown ? GAMEPAD_BUTTON_LABELS[bindings.flipDown] : `${ccwLabel}+十字鍵↓`;
  if (token === 'x2') return bindings.flipX2 ? GAMEPAD_BUTTON_LABELS[bindings.flipX2] : `${dblLabel}+十字鍵↑`;
  if (/^z['2]?$/.test(token)) return '左搖桿轉視角';

  const withMod = (faceBtn: string, mod: string): string => {
    if (mod === "'") return `${ccwLabel}+${faceBtn}`;
    if (mod === '2') return `${dblLabel}+${faceBtn}`;
    return faceBtn;
  };

  const sliceMatch = /^([MES])(['2]?)$/.exec(token);
  if (sliceMatch) {
    const faceMap: Record<'M' | 'E' | 'S', 'L' | 'D' | 'F'> = { M: 'L', E: 'D', S: 'F' };
    const face = faceMap[sliceMatch[1] as 'M' | 'E' | 'S'];
    const faceBtn = formatGamepadBtnLabel(bindings[FACE_TO_GP_ACTION[face]], face);
    return `切中層+${withMod(faceBtn, sliceMatch[2])}`;
  }

  const faceMatch = /^([23]?)([UDLRFB])(w?)(['2]?)$/.exec(token);
  if (faceMatch) {
    const [, depthStr, faceChar, wideStr, mod] = faceMatch;
    const face = faceChar as 'U' | 'D' | 'L' | 'R' | 'F' | 'B';
    const faceBtn = formatGamepadBtnLabel(bindings[FACE_TO_GP_ACTION[face]], face);
    const core = withMod(faceBtn, mod);
    if (wideStr === 'w') return `切寬層+${core}`;
    if (depthStr) return `切第${depthStr}層+${core}`;
    return core;
  }

  return token;
}

/**
 * 將單一 WCA 轉動記號轉換為目前鍵盤模式（記號／csTimer 競速／個人化自訂）的操作按鍵提示。
 */
export function formatKeyboardKeyForMove(
  wcaToken: string,
  mode: 'notation' | 'speed' | 'custom',
  bindings: CustomKeyboardBindings = DEFAULT_CUSTOM_KEYBOARD_BINDINGS,
): string {
  const token = wcaToken.trim();
  if (!token) return '';

  if (mode === 'custom') {
    const direct = bindings[token as CustomKeyboardAction];
    if (direct) return formatKeyCodeLabel(direct);
    if (token.endsWith('2')) {
      const base = token.slice(0, -1) as CustomKeyboardAction;
      if (bindings[base]) return `${formatKeyCodeLabel(bindings[base])} ×2`;
    }
    // 自訂模式下中層／寬層／內層：以對應外層鍵配合切換層深鍵執行
    const sliceMatch = /^([MES])(['2]?)$/.exec(token);
    if (sliceMatch) {
      const faceMap: Record<'M' | 'E' | 'S', 'L' | 'D' | 'F'> = { M: 'L', E: 'D', S: 'F' };
      const baseFace = faceMap[sliceMatch[1] as 'M' | 'E' | 'S'];
      const mod = sliceMatch[2];
      const actionKey = (mod === "'" ? `${baseFace}'` : baseFace) as CustomKeyboardAction;
      const keyLabel = formatKeyCodeLabel(bindings[actionKey]);
      return mod === '2' ? `${keyLabel} ×2` : keyLabel;
    }
    const faceMatch = /^([23]?)([UDLRFB])(w?)(['2]?)$/.exec(token);
    if (faceMatch) {
      const [, , faceChar, , mod] = faceMatch;
      const actionKey = (mod === "'" ? `${faceChar}'` : faceChar) as CustomKeyboardAction;
      if (bindings[actionKey]) {
        const keyLabel = formatKeyCodeLabel(bindings[actionKey]);
        return mod === '2' ? `${keyLabel} ×2` : keyLabel;
      }
    }
  }

  if (token === 'x2') return '點右下 ⇅翻面';
  if (/^[xz]['2]?$/.test(token)) return '拖背景轉視角';

  if (mode === 'speed') {
    if (SPEED_MOVE_TO_KEY[token]) return SPEED_MOVE_TO_KEY[token];
    if (token.endsWith('2')) {
      const base = token.slice(0, -1);
      if (SPEED_MOVE_TO_KEY[base]) return `${SPEED_MOVE_TO_KEY[base]} ×2`;
    }
  }

  if (token === 'y' || token === "y'" || token === 'y2') {
    return '拖背景轉視角';
  }

  const sliceMatch = /^([MES])(['2]?)$/.exec(token);
  if (sliceMatch) {
    const faceMap: Record<'M' | 'E' | 'S', string> = { M: 'L', E: 'D', S: 'F' };
    const k = faceMap[sliceMatch[1] as 'M' | 'E' | 'S'];
    const mod = sliceMatch[2];
    if (mod === "'") return `2→Shift+${k}`;
    if (mod === '2') return `2→${k}×2`;
    return `2→${k}`;
  }

  const faceMatch = /^([23]?)([UDLRFB])(w?)(['2]?)$/.exec(token);
  if (faceMatch) {
    const [, depthStr, faceChar, wideStr, mod] = faceMatch;
    const altPrefix = wideStr === 'w' ? 'Alt+' : '';
    const depthPrefix = depthStr ? `${depthStr}→` : '';
    if (mod === "'") return `${depthPrefix}Shift+${altPrefix}${faceChar}`;
    if (mod === '2') return `${depthPrefix}${altPrefix}${faceChar} ×2`;
    return `${depthPrefix}${altPrefix}${faceChar}`;
  }

  return token;
}

/** 統一的層深度／寬層選項定義（鍵盤與手把共用單一真相） */
export interface LayerPresetSpec {
  readonly depth: number;
  readonly wide: boolean;
  readonly label: string;
  readonly shortLabel: string;
}

export function getLayerPresetsForSize(size: CubeSize): readonly LayerPresetSpec[] {
  if (size === 3) {
    return [
      { depth: 1, wide: false, label: '1（外層）', shortLabel: '外層' },
      { depth: 2, wide: false, label: '2（中層）', shortLabel: '中層' },
      { depth: 2, wide: true, label: '寬層 (Rw)', shortLabel: '寬層' },
    ];
  }
  if (size === 4) {
    return [
      { depth: 1, wide: false, label: '1（外層）', shortLabel: '外層' },
      { depth: 2, wide: false, label: '2（內層）', shortLabel: '內層' },
      { depth: 2, wide: true, label: '寬層 (Rw)', shortLabel: '寬層' },
    ];
  }
  return [
    { depth: 1, wide: false, label: '1（外層）', shortLabel: '外層' },
    { depth: 2, wide: false, label: '2（內層）', shortLabel: '第2層' },
    { depth: 2, wide: true, label: '寬層 (Rw)', shortLabel: '2寬層' },
    { depth: 3, wide: false, label: '3（中層）', shortLabel: '中層' },
    { depth: 3, wide: true, label: '3寬層 (3Rw)', shortLabel: '3寬層' },
  ];
}

export interface MoveLayerRequirement {
  /** false 表示整顆旋轉（x/y/z），不受層深度設定影響 */
  readonly needsLayerCheck: boolean;
  readonly depth: number;
  readonly wide: boolean;
  readonly label: string;
  readonly shortLabel: string;
}

/** 判斷單一 WCA 轉動記號在指定尺寸下需要哪一個層深／寬層設定 */
export function getMoveLayerRequirement(
  wcaToken: string,
  size: CubeSize,
): MoveLayerRequirement {
  const token = wcaToken.trim();
  const presets = getLayerPresetsForSize(size);
  const findPreset = (depth: number, wide: boolean): LayerPresetSpec =>
    presets.find((p) => p.depth === depth && p.wide === wide) ?? presets[0];

  if (/^[xyz](2'?|')?$/.test(token)) {
    return { needsLayerCheck: false, depth: 1, wide: false, label: '整顆', shortLabel: '整顆' };
  }

  if (/^[MES](2'?|')?$/.test(token)) {
    const midDepth = Math.ceil(size / 2);
    const p = findPreset(midDepth, false);
    return { needsLayerCheck: true, depth: p.depth, wide: false, label: p.label, shortLabel: p.shortLabel };
  }

  if (/^[udlrfb](2'?|')?$/.test(token)) {
    const p = findPreset(2, true);
    return { needsLayerCheck: true, depth: p.depth, wide: true, label: p.label, shortLabel: p.shortLabel };
  }

  const faceMatch = /^([23]?)([UDLRFB])(w?)(2'?|')?$/.exec(token);
  if (faceMatch) {
    const [, depthStr, , wideStr] = faceMatch;
    const isWide = wideStr === 'w';
    const depth = depthStr ? Number.parseInt(depthStr, 10) : isWide ? 2 : 1;
    const p = findPreset(depth, isWide);
    return { needsLayerCheck: true, depth: p.depth, wide: p.wide, label: p.label, shortLabel: p.shortLabel };
  }

  const outer = presets[0];
  return { needsLayerCheck: true, depth: 1, wide: false, label: outer.label, shortLabel: outer.shortLabel };
}

export interface LiveLayerState {
  readonly gamepadDepth: number;
  readonly gamepadWide: boolean;
  readonly keyboardMode: 'notation' | 'speed' | 'custom';
  readonly keyboardDepth: number;
  readonly keyboardWide?: boolean;
  readonly keyboardCycleKeyLabel?: string;
}

/**
 * 比對「目前裝置層深」與「目標動作所需層深」，若不一致回傳精準切換指示；
 * 若已在正確層深則回傳 null。
 */
export function getLayerSwitchInstruction(
  required: MoveLayerRequirement,
  size: CubeSize,
  device: 'gamepad' | 'keyboard',
  live: LiveLayerState,
): { shortTag: string; fullMessage: string } | null {
  if (!required.needsLayerCheck) return null;

  const presets = getLayerPresetsForSize(size);

  if (device === 'gamepad') {
    const curIdx = Math.max(
      0,
      presets.findIndex((p) => p.depth === live.gamepadDepth && p.wide === live.gamepadWide),
    );
    const targetIdx = presets.findIndex(
      (p) => p.depth === required.depth && p.wide === required.wide,
    );
    if (targetIdx < 0 || curIdx === targetIdx) return null;

    const len = presets.length;
    const upSteps = (targetIdx - curIdx + len) % len;
    const downSteps = (curIdx - targetIdx + len) % len;
    const keyText =
      upSteps <= downSteps
        ? upSteps === 1
          ? '十字鍵↑'
          : `十字鍵↑ ×${upSteps}`
        : downSteps === 1
          ? '十字鍵↓'
          : `十字鍵↓ ×${downSteps}`;

    return {
      shortTag: `${keyText}→${required.shortLabel}`,
      fullMessage: `目前手把在「${presets[curIdx].label}」，請先按 ${keyText} 切到「${required.label}」再轉！`,
    };
  }

  // 鍵盤：自訂模式支援「切換層深鍵 (預設 Q)」循環外／中／寬層
  if (live.keyboardMode === 'custom') {
    const kbWide = Boolean(live.keyboardWide);
    const curIdx = Math.max(
      0,
      presets.findIndex((p) => p.depth === live.keyboardDepth && p.wide === kbWide),
    );
    const targetIdx = presets.findIndex(
      (p) => p.depth === required.depth && p.wide === required.wide,
    );
    if (targetIdx < 0 || curIdx === targetIdx) return null;

    const steps = (targetIdx - curIdx + presets.length) % presets.length;
    const keyName = live.keyboardCycleKeyLabel || 'Q';
    const pressText = steps === 1 ? `按 ${keyName}` : `按 ${keyName} ×${steps}`;
    return {
      shortTag: `${pressText}→${required.shortLabel}`,
      fullMessage: `目前鍵盤在「${presets[curIdx].label}」，請先${pressText} 切到「${required.label}」再轉！`,
    };
  }

  // 鍵盤：記號模式
  if (live.keyboardMode === 'notation') {
    const kbWide = Boolean(live.keyboardWide);
    if (required.wide) {
      if (kbWide && live.keyboardDepth === required.depth) return null;
      if (required.depth === 2 && live.keyboardDepth > 2) {
        return {
          shortTag: '按2→寬層',
          fullMessage: `目前鍵盤在「層深 ${live.keyboardDepth}」，請先按數字鍵 2 再搭配 Alt 轉「${required.label}」！`,
        };
      }
      if (required.depth >= 3 && live.keyboardDepth !== required.depth) {
        return {
          shortTag: `按${required.depth}→${required.shortLabel}`,
          fullMessage: `請先按數字鍵 ${required.depth}，再按住 Alt 轉「${required.label}」！`,
        };
      }
      return null;
    }

    if (!kbWide && live.keyboardDepth === required.depth) return null;
    const curLabel = kbWide
      ? '寬層 (Rw)'
      : live.keyboardDepth === 1
        ? '1（外層）'
        : size === 3 || (size === 5 && live.keyboardDepth === 3)
          ? `${live.keyboardDepth}（中層）`
          : `${live.keyboardDepth}（內層）`;
    return {
      shortTag: `按${required.depth}→${required.shortLabel}`,
      fullMessage: `目前鍵盤在「${curLabel}」，請先按數字鍵 ${required.depth} 切到「${required.label}」再轉！`,
    };
  }

  // 競速模式
  if (required.depth === 1 && !required.wide) return null;
  return {
    shortTag: `需${required.shortLabel}`,
    fullMessage: `此步需要「${required.label}」，競速鍵盤僅支援外層，請改用滑鼠拖曳、操控盤或切至自訂／記號模式！`,
  };
}

export interface ButtonStepItem {
  readonly kind: 'switch' | 'move';
  readonly text: string;
}

function formatCoreButtonOnly(
  wcaToken: string,
  device: 'gamepad' | 'keyboard',
  gpBindings: CustomGamepadBindings,
  kbMode: 'notation' | 'speed' | 'custom',
  kbBindings: CustomKeyboardBindings,
): string {
  const token = wcaToken.trim();
  if (device === 'gamepad') {
    const ccwLabel = formatGamepadBtnLabel(gpBindings.modCcw, 'L2');
    const dblLabel = formatGamepadBtnLabel(gpBindings.modDouble, 'R2');
    const withMod = (faceBtn: string, mod: string): string =>
      mod === "'" ? `${ccwLabel}+${faceBtn}` : mod === '2' ? `${dblLabel}+${faceBtn}` : faceBtn;

    const sliceMatch = /^([MES])(['2]?)$/.exec(token);
    if (sliceMatch) {
      const faceMap: Record<'M' | 'E' | 'S', 'L' | 'D' | 'F'> = { M: 'L', E: 'D', S: 'F' };
      const face = faceMap[sliceMatch[1] as 'M' | 'E' | 'S'];
      return withMod(formatGamepadBtnLabel(gpBindings[FACE_TO_GP_ACTION[face]], face), sliceMatch[2]);
    }
    const faceMatch = /^([23]?)([UDLRFB])(w?)(['2]?)$/.exec(token);
    if (faceMatch) {
      const face = faceMatch[2] as 'U' | 'D' | 'L' | 'R' | 'F' | 'B';
      return withMod(formatGamepadBtnLabel(gpBindings[FACE_TO_GP_ACTION[face]], face), faceMatch[4]);
    }
    return formatGamepadButtonForMove(token, gpBindings);
  }

  if (kbMode === 'notation') {
    const sliceMatch = /^([MES])(['2]?)$/.exec(token);
    if (sliceMatch) {
      const faceMap: Record<'M' | 'E' | 'S', string> = { M: 'L', E: 'D', S: 'F' };
      const k = faceMap[sliceMatch[1] as 'M' | 'E' | 'S'];
      return sliceMatch[2] === "'" ? `Shift+${k}` : sliceMatch[2] === '2' ? `${k} ×2` : k;
    }
    const faceMatch = /^([23]?)([UDLRFB])(w?)(['2]?)$/.exec(token);
    if (faceMatch) {
      const [, , faceChar, wideStr, mod] = faceMatch;
      const altPrefix = wideStr === 'w' ? 'Alt+' : '';
      return mod === "'"
        ? `Shift+${altPrefix}${faceChar}`
        : mod === '2'
          ? `${altPrefix}${faceChar} ×2`
          : `${altPrefix}${faceChar}`;
    }
  }
  return formatKeyboardKeyForMove(token, kbMode, kbBindings);
}

/**
 * 將整串 WCA 動作序列轉成「含層深切換步驟」的逐步按法清單。
 */
export function buildFormulaButtonSteps(
  wcaTokens: readonly string[],
  size: CubeSize,
  device: 'gamepad' | 'keyboard',
  live: LiveLayerState,
  gpBindings: CustomGamepadBindings,
  kbBindings: CustomKeyboardBindings,
): ButtonStepItem[] {
  const items: ButtonStepItem[] = [];
  let simLive: LiveLayerState = { ...live };

  for (const tok of wcaTokens) {
    const req = getMoveLayerRequirement(tok, size);
    const sw = getLayerSwitchInstruction(req, size, device, simLive);
    if (sw) {
      items.push({ kind: 'switch', text: sw.shortTag });
      if (device === 'gamepad') {
        simLive = { ...simLive, gamepadDepth: req.depth, gamepadWide: req.wide };
      } else if (simLive.keyboardMode === 'notation' || simLive.keyboardMode === 'custom') {
        simLive = { ...simLive, keyboardDepth: req.depth, keyboardWide: req.wide };
      }
    }
    items.push({
      kind: 'move',
      text: formatCoreButtonOnly(tok, device, gpBindings, live.keyboardMode, kbBindings),
    });
  }

  return items;
}
