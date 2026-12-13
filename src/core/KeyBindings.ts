/** 可個人化綁定的鍵盤動作識別碼 */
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
  | 'y'
  | "y'"
  | 'x2'
  | 'scramble'
  | 'undo'
  | 'toggleBottomView';

/** 可個人化綁定的手把動作識別碼 */
export type CustomGamepadAction =
  | 'faceU'
  | 'faceD'
  | 'faceL'
  | 'faceR'
  | 'faceF'
  | 'faceB'
  | 'modCcw'
  | 'modDouble'
  | 'scramble'
  | 'undo'
  | 'flipBottom'
  | 'resetCamera';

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

export type CustomKeyboardBindings = Record<CustomKeyboardAction, string>;
export type CustomGamepadBindings = Record<CustomGamepadAction, GamepadButtonId>;

/** 自訂鍵盤預設鍵位（基於 csTimer 順手配置，另含 V 看底面、X 上下翻面） */
export const DEFAULT_CUSTOM_KEYBOARD_BINDINGS: CustomKeyboardBindings = {
  U: 'KeyJ',
  "U'": 'KeyF',
  D: 'KeyS',
  "D'": 'KeyL',
  L: 'KeyD',
  "L'": 'KeyE',
  R: 'KeyI',
  "R'": 'KeyK',
  F: 'KeyH',
  "F'": 'KeyG',
  B: 'KeyW',
  "B'": 'KeyO',
  y: 'Semicolon',
  "y'": 'KeyA',
  x2: 'KeyX',
  scramble: 'Space',
  undo: 'Backspace',
  toggleBottomView: 'KeyV',
};

/** 預設 PS5 DualSense 手把鍵位（對齊 SPEC §8，R3 預設快速看底面） */
export const DEFAULT_CUSTOM_GAMEPAD_BINDINGS: CustomGamepadBindings = {
  faceU: 'triangle',
  faceD: 'cross',
  faceL: 'square',
  faceR: 'circle',
  faceF: 'r1',
  faceB: 'l1',
  modCcw: 'l2',
  modDouble: 'r2',
  scramble: 'create',
  undo: 'touchpad',
  flipBottom: 'r3',
  resetCamera: 'l3',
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
  y: 'y（整顆左轉）',
  "y'": "y'（整顆右轉）",
  x2: 'x2（上下翻面）',
  scramble: '打亂／跳過',
  undo: '復原（Undo）',
  toggleBottomView: '快速看底面',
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
  scramble: '打亂／跳過',
  undo: '復原（Undo）',
  flipBottom: '快速看底面',
  resetCamera: '重置預設視角',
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
  for (const key of Object.keys(next) as CustomKeyboardAction[]) {
    if (key !== action && next[key] === newCode) {
      next[key] = oldCode;
    }
  }
  next[action] = newCode;
  return next;
}

/** 更新單一手把動作按鍵；若其他動作原本佔用同按鈕則自動互換，避免衝突 */
export function rebindGamepadAction(
  current: CustomGamepadBindings,
  action: CustomGamepadAction,
  newButton: GamepadButtonId,
): CustomGamepadBindings {
  const next: CustomGamepadBindings = { ...current };
  const oldButton = current[action];
  for (const key of Object.keys(next) as CustomGamepadAction[]) {
    if (key !== action && next[key] === newButton) {
      next[key] = oldButton;
    }
  }
  next[action] = newButton;
  return next;
}

/** 安全反序列化鍵盤自訂綁定（資料損壞時退回預設值） */
export function parseStoredKeyboardBindings(raw: string | null): CustomKeyboardBindings {
  if (!raw) return { ...DEFAULT_CUSTOM_KEYBOARD_BINDINGS };
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object') {
      return { ...DEFAULT_CUSTOM_KEYBOARD_BINDINGS };
    }
    const merged: CustomKeyboardBindings = { ...DEFAULT_CUSTOM_KEYBOARD_BINDINGS };
    for (const key of Object.keys(merged) as CustomKeyboardAction[]) {
      if (typeof parsed[key] === 'string' && parsed[key].length > 0) {
        merged[key] = parsed[key];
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
      if (typeof parsed[key] === 'string' && VALID_GAMEPAD_BUTTONS.has(parsed[key])) {
        merged[key] = parsed[key] as GamepadButtonId;
      }
    }
    return merged;
  } catch {
    return { ...DEFAULT_CUSTOM_GAMEPAD_BINDINGS };
  }
}
