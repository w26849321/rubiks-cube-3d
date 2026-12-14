import {
  BACKGROUND_PRESETS,
  COLOR_PALETTE_PRESETS,
  FACE_COLOR_LABELS,
  createDefaultAppearance,
  parseStoredAppearance,
  type AppearanceConfig,
  type AssemblyStyle,
  type CubeSurfaceFinish,
  type SoundStyle,
  type StickerImageMode,
} from '../core/AppearanceConfig';
import {
  DEFAULT_CUSTOM_GAMEPAD_BINDINGS,
  DEFAULT_CUSTOM_KEYBOARD_BINDINGS,
  GAMEPAD_ACTION_LABELS,
  GAMEPAD_BUTTON_LABELS,
  KEYBOARD_ACTION_LABELS,
  formatGamepadBtnLabel,
  formatKeyCodeLabel,
  parseStoredGamepadBindings,
  parseStoredKeyboardBindings,
  rebindGamepadAction,
  rebindKeyboardAction,
  type CustomGamepadAction,
  type CustomGamepadBindings,
  type CustomKeyboardAction,
  type CustomKeyboardBindings,
  type GamepadButtonId,
} from '../core/KeyBindings';
import {
  DEFAULT_NUMERIC_NOTATION_MAP,
  formatDisplaySequence,
  parseStoredNumericMap,
  type BasicMoveKey,
  type NotationDisplayMode,
  type NumericNotationMap,
} from '../core/notationDisplay';
import type { FaceColor } from '../core/types';
import type {
  GamepadDiagnosticSnapshot,
  RumbleResult,
} from '../input/GamepadController';
import type { KeyboardMode } from '../input/KeyboardMapper';

const KB_BINDINGS_KEY = 'rubiks_cube_custom_kb_v1';
const GP_BINDINGS_KEY = 'rubiks_cube_custom_gp_v1';
const NOTATION_MODE_KEY = 'rubiks_cube_notation_display_v1';
const NUMERIC_MAP_KEY = 'rubiks_cube_numeric_map_v2';
const APPEARANCE_KEY = 'rubiks_cube_appearance_v1';
const CAMERA_RELATIVE_KB_KEY = 'rubiks_cube_cam_rel_kb_v1';

export type SettingsTab =
  | 'appearance'
  | 'gamepad-diag'
  | 'keyboard'
  | 'gamepad-bind'
  | 'notation';

export function loadStoredAppearance(): AppearanceConfig {
  try {
    return parseStoredAppearance(window.localStorage.getItem(APPEARANCE_KEY));
  } catch {
    return createDefaultAppearance();
  }
}

export function saveStoredAppearance(config: AppearanceConfig): boolean {
  try {
    window.localStorage.setItem(APPEARANCE_KEY, JSON.stringify(config));
    return true;
  } catch {
    return false;
  }
}

export function loadCameraRelativeKeyboard(): boolean {
  try {
    // v1.4 起預設開啟「面向自己（最大投影面積為正面）」，除非使用者明確關閉
    return window.localStorage.getItem(CAMERA_RELATIVE_KB_KEY) !== '0';
  } catch {
    return true;
  }
}

export function saveCameraRelativeKeyboard(enabled: boolean): void {
  try {
    window.localStorage.setItem(CAMERA_RELATIVE_KB_KEY, enabled ? '1' : '0');
  } catch {
    // 忽略儲存錯誤
  }
}

/** 將上傳圖片於前端離線壓縮為輕量 JPEG Data URL，避免超過 localStorage 容量限制 */
function compressUploadedImage(file: File, maxDim: number, quality = 0.82): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('讀取圖片失敗'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('圖片格式無法解析'));
      img.onload = () => {
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('無法建立畫布處理圖片'));
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

export function loadCustomKeyboardBindings(): CustomKeyboardBindings {
  try {
    return parseStoredKeyboardBindings(window.localStorage.getItem(KB_BINDINGS_KEY));
  } catch {
    return { ...DEFAULT_CUSTOM_KEYBOARD_BINDINGS };
  }
}

export function saveCustomKeyboardBindings(b: CustomKeyboardBindings): void {
  try {
    window.localStorage.setItem(KB_BINDINGS_KEY, JSON.stringify(b));
  } catch {
    // 忽略儲存錯誤
  }
}

export function loadCustomGamepadBindings(): CustomGamepadBindings {
  try {
    return parseStoredGamepadBindings(window.localStorage.getItem(GP_BINDINGS_KEY));
  } catch {
    return { ...DEFAULT_CUSTOM_GAMEPAD_BINDINGS };
  }
}

export function saveCustomGamepadBindings(b: CustomGamepadBindings): void {
  try {
    window.localStorage.setItem(GP_BINDINGS_KEY, JSON.stringify(b));
  } catch {
    // 忽略儲存錯誤
  }
}

export function loadNotationDisplayMode(): NotationDisplayMode {
  try {
    const raw = window.localStorage.getItem(NOTATION_MODE_KEY);
    if (raw === 'chinese' || raw === 'numeric') return raw;
    return 'wca';
  } catch {
    return 'wca';
  }
}

export function saveNotationDisplayMode(mode: NotationDisplayMode): void {
  try {
    window.localStorage.setItem(NOTATION_MODE_KEY, mode);
  } catch {
    // 忽略儲存錯誤
  }
}

export function loadNumericNotationMap(): NumericNotationMap {
  try {
    return parseStoredNumericMap(window.localStorage.getItem(NUMERIC_MAP_KEY));
  } catch {
    return { ...DEFAULT_NUMERIC_NOTATION_MAP };
  }
}

export function saveNumericNotationMap(map: NumericNotationMap): void {
  try {
    window.localStorage.setItem(NUMERIC_MAP_KEY, JSON.stringify(map));
  } catch {
    // 忽略儲存錯誤
  }
}

const BASIC_MOVE_DESCRIPTIONS: ReadonlyArray<{ key: BasicMoveKey; label: string }> = [
  { key: 'R', label: 'R（右順 ↑）' },
  { key: "R'", label: "R'（右逆 ↓）" },
  { key: 'U', label: 'U（上順 ←）' },
  { key: "U'", label: "U'（上逆 →）" },
  { key: 'F', label: 'F（前順 ↻）' },
  { key: "F'", label: "F'（前逆 ↺）" },
  { key: 'L', label: 'L（左順 ↓）' },
  { key: "L'", label: "L'（左逆 ↑）" },
  { key: 'D', label: 'D（下順 →）' },
  { key: "D'", label: "D'（下逆 ←）" },
  { key: 'B', label: 'B（後順 ↺）' },
  { key: "B'", label: "B'（後逆 ↻）" },
];

const ALL_DIAG_BUTTONS: readonly GamepadButtonId[] = [
  'triangle',
  'circle',
  'cross',
  'square',
  'l1',
  'r1',
  'l2',
  'r2',
  'dpadUp',
  'dpadDown',
  'dpadLeft',
  'dpadRight',
  'create',
  'options',
  'touchpad',
  'l3',
  'r3',
];

export interface SettingsModalCallbacks {
  getAppearance: () => AppearanceConfig;
  onAppearanceChange: (next: AppearanceConfig) => void;
  onPreviewAssembly: () => void;
  onPreviewSound: () => void;
  getCameraRelativeKeyboard: () => boolean;
  onCameraRelativeKeyboardChange: (enabled: boolean) => void;
  getKeyboardMode: () => KeyboardMode;
  onKeyboardModeChange: (mode: KeyboardMode) => void;
  getKeyboardBindings: () => CustomKeyboardBindings;
  onKeyboardBindingsChange: (bindings: CustomKeyboardBindings) => void;
  setKeyboardSuspended: (suspended: boolean) => void;
  getGamepadBindings: () => CustomGamepadBindings;
  onGamepadBindingsChange: (bindings: CustomGamepadBindings) => void;
  setGamepadCapture: (cb: ((btn: GamepadButtonId) => void) | null) => void;
  getGamepadDiagnostics: () => GamepadDiagnosticSnapshot;
  onTestRumble: () => RumbleResult;
  getNotationDisplayMode: () => NotationDisplayMode;
  onNotationDisplayModeChange: (mode: NotationDisplayMode) => void;
  getNumericNotationMap: () => NumericNotationMap;
  onNumericNotationMapChange: (map: NumericNotationMap) => void;
  onClose: () => void;
}

/**
 * 個人化設定與藍牙手把連線檢測視窗（v1.2 迭代 10B + 10C）：
 * - 手把藍牙／有線即時連線狀態與按鍵亮燈檢測器
 * - 鍵盤個人化改鍵（支援記號／競速／自訂三模式）
 * - 手把個人化改鍵（按任意按鈕即時重綁）
 * - 公式記號顯示模式（WCA 英文／中文白話／可自訂數字口訣）
 */
export class SettingsModal {
  private readonly backdrop: HTMLElement;
  private readonly callbacks: SettingsModalCallbacks;

  private activeTab: SettingsTab = 'gamepad-diag';
  private capturingKbAction: CustomKeyboardAction | null = null;
  private capturingGpAction: CustomGamepadAction | null = null;
  private diagContainer: HTMLElement | null = null;
  private rumbleFeedbackText: string | null = null;

  constructor(backdrop: HTMLElement, callbacks: SettingsModalCallbacks) {
    this.backdrop = backdrop;
    this.callbacks = callbacks;

    this.backdrop.addEventListener('click', (e) => {
      if (e.target === this.backdrop) {
        this.close();
      }
    });
  }

  public isOpen(): boolean {
    return !this.backdrop.classList.contains('is-hidden');
  }

  public open(tab: SettingsTab = 'gamepad-diag'): void {
    this.activeTab = tab;
    this.cancelCaptures();
    this.backdrop.classList.remove('is-hidden');
    this.render();
  }

  public close(): void {
    this.cancelCaptures();
    this.diagContainer = null;
    this.backdrop.classList.add('is-hidden');
    this.callbacks.onClose();
  }

  /** 每幀於開啟「手把藍牙檢測」頁籤時即時更新按鍵亮燈與搖桿數值 */
  public updateLiveDiagnostics(): void {
    if (!this.isOpen() || this.activeTab !== 'gamepad-diag' || !this.diagContainer) {
      return;
    }
    this.renderDiagnosticsContent(this.diagContainer);
  }

  private cancelCaptures(): void {
    if (this.capturingKbAction !== null) {
      this.capturingKbAction = null;
      window.removeEventListener('keydown', this.handleCaptureKeyDown, true);
      this.callbacks.setKeyboardSuspended(false);
    }
    if (this.capturingGpAction !== null) {
      this.capturingGpAction = null;
      this.callbacks.setGamepadCapture(null);
    }
  }

  private readonly handleCaptureKeyDown = (event: KeyboardEvent): void => {
    if (!this.capturingKbAction) return;
    event.preventDefault();
    event.stopPropagation();

    const action = this.capturingKbAction;
    if (event.code === 'Escape') {
      this.cancelCaptures();
      this.render();
      return;
    }

    const nextCode = event.code === 'Delete' ? '' : event.code;
    const updated = rebindKeyboardAction(
      this.callbacks.getKeyboardBindings(),
      action,
      nextCode,
    );
    this.cancelCaptures();
    this.callbacks.onKeyboardBindingsChange(updated);
    // 改鍵後自動切換至「自訂鍵位」模式讓玩家改完馬上生效
    if (this.callbacks.getKeyboardMode() !== 'custom') {
      this.callbacks.onKeyboardModeChange('custom');
    }
    this.render();
  };

  public render(): void {
    if (!this.isOpen()) return;
    this.diagContainer = null;

    const card = document.createElement('div');
    card.className = 'modal-card settings-card glass-panel';

    // 標題列
    const header = document.createElement('div');
    header.className = 'stats-header';
    header.innerHTML = `
      <div>
        <span class="modal-kicker">SETTINGS & PERSONALIZATION</span>
        <h2 class="modal-title stats-title">個人化設定與手把檢測</h2>
      </div>
    `;
    const closeTop = this.makeBtn('關閉', 'btn-ghost', () => this.close());
    header.appendChild(closeTop);
    card.appendChild(header);

    // 5 個分頁籤
    const tabBar = document.createElement('div');
    tabBar.className = 'settings-tabs settings-tabs-5';
    const tabDefs: ReadonlyArray<{ id: SettingsTab; label: string }> = [
      { id: 'appearance', label: '外觀與圖片' },
      { id: 'gamepad-diag', label: '手把藍牙檢測' },
      { id: 'keyboard', label: '自訂鍵盤' },
      { id: 'gamepad-bind', label: '自訂手把' },
      { id: 'notation', label: '記號與數字' },
    ];
    for (const tab of tabDefs) {
      const btn = this.makeBtn(
        tab.label,
        tab.id === this.activeTab ? 'fp-tab is-active' : 'fp-tab',
        () => {
          this.cancelCaptures();
          this.activeTab = tab.id;
          this.render();
        },
      );
      tabBar.appendChild(btn);
    }
    card.appendChild(tabBar);

    // 分頁內容
    const body = document.createElement('div');
    body.className = 'settings-body';

    if (this.activeTab === 'appearance') {
      this.renderAppearanceTab(body);
    } else if (this.activeTab === 'gamepad-diag') {
      this.diagContainer = body;
      this.renderDiagnosticsContent(body);
    } else if (this.activeTab === 'keyboard') {
      this.renderKeyboardTab(body);
    } else if (this.activeTab === 'gamepad-bind') {
      this.renderGamepadBindTab(body);
    } else {
      this.renderNotationTab(body);
    }

    card.appendChild(body);
    this.backdrop.replaceChildren(card);
  }

  private renderAppearanceTab(container: HTMLElement): void {
    const cfg = this.callbacks.getAppearance();
    const update = (patch: Partial<AppearanceConfig>): void => {
      const next: AppearanceConfig = {
        ...this.callbacks.getAppearance(),
        ...patch,
      };
      this.callbacks.onAppearanceChange(next);
      this.render();
    };

    // 1. 方塊配色主題
    const sec1 = document.createElement('div');
    sec1.className = 'appear-section';
    sec1.innerHTML = '<h3 class="appear-heading">方塊配色主題與六面調色盤</h3>';

    const presetRow = document.createElement('div');
    presetRow.className = 'appear-preset-row';
    for (const preset of COLOR_PALETTE_PRESETS) {
      presetRow.appendChild(
        this.makeBtn(preset.name, 'btn-ghost fp-ctrl-btn', () => {
          update({ faceColors: { ...preset.colors } });
        }),
      );
    }
    sec1.appendChild(presetRow);

    // 方塊表面材質切換（經典亮面 / 霧面磨砂 / 無貼紙磁力）
    const finishRow = document.createElement('div');
    finishRow.className = 'appear-img-bar';
    const finishLabel = document.createElement('span');
    finishLabel.className = 'metric-label';
    finishLabel.textContent = '表面材質';
    finishRow.appendChild(finishLabel);
    const finishDefs: ReadonlyArray<{ id: CubeSurfaceFinish; label: string }> = [
      { id: 'glossy', label: '經典亮面' },
      { id: 'frosted', label: '霧面磨砂' },
      { id: 'stickerless', label: '無貼紙磁力' },
    ];
    for (const fin of finishDefs) {
      finishRow.appendChild(
        this.makeBtn(
          fin.label,
          cfg.surfaceFinish === fin.id ? 'fp-mode-btn is-active' : 'fp-mode-btn',
          () => update({ surfaceFinish: fin.id }),
        ),
      );
    }
    sec1.appendChild(finishRow);

    // 六面調色盤 + 單面圖片上傳
    const colorGrid = document.createElement('div');
    colorGrid.className = 'bind-grid';
    for (const faceColor of Object.keys(FACE_COLOR_LABELS) as FaceColor[]) {
      const row = document.createElement('div');
      row.className = 'bind-row';

      const label = document.createElement('span');
      label.className = 'bind-label';
      label.textContent = FACE_COLOR_LABELS[faceColor];

      const controls = document.createElement('div');
      controls.className = 'appear-face-controls';

      const picker = document.createElement('input');
      picker.type = 'color';
      picker.className = 'color-swatch-input';
      picker.value = cfg.faceColors[faceColor];
      picker.title = `更換 ${FACE_COLOR_LABELS[faceColor]} 顏色`;
      picker.addEventListener('input', () => {
        const cur = this.callbacks.getAppearance();
        this.callbacks.onAppearanceChange({
          ...cur,
          faceColors: { ...cur.faceColors, [faceColor]: picker.value },
        });
      });

      const hasImg = Boolean(cfg.faceImages[faceColor]);
      const imgBtn = this.makeBtn(
        hasImg ? '換圖' : '貼圖',
        hasImg ? 'btn-accent fp-ctrl-btn' : 'btn-ghost fp-ctrl-btn',
        () => {
          this.pickImageFile(512, (dataUrl) => {
            const cur = this.callbacks.getAppearance();
            update({ faceImages: { ...cur.faceImages, [faceColor]: dataUrl } });
          });
        },
      );

      controls.append(picker, imgBtn);
      if (hasImg) {
        controls.appendChild(
          this.makeBtn('×', 'btn-ghost fp-ctrl-btn', () => {
            const cur = this.callbacks.getAppearance();
            const nextImages = { ...cur.faceImages };
            delete nextImages[faceColor];
            update({ faceImages: nextImages });
          }),
        );
      }

      row.append(label, controls);
      colorGrid.appendChild(row);
    }
    sec1.appendChild(colorGrid);

    // 貼圖模式（整面拼圖 vs 單格重複）與全部六面批次操作
    const imgModeRow = document.createElement('div');
    imgModeRow.className = 'appear-img-bar';
    const modes: ReadonlyArray<{ id: StickerImageMode; label: string }> = [
      { id: 'puzzle', label: '圖片模式：整面拼圖 (N×N 切片)' },
      { id: 'repeat', label: '圖片模式：每格重複' },
    ];
    for (const m of modes) {
      imgModeRow.appendChild(
        this.makeBtn(
          m.label,
          cfg.stickerImageMode === m.id ? 'fp-mode-btn is-active' : 'fp-mode-btn',
          () => update({ stickerImageMode: m.id }),
        ),
      );
    }
    imgModeRow.appendChild(
      this.makeBtn('一鍵套用同圖至六面', 'btn-ghost fp-ctrl-btn', () => {
        this.pickImageFile(512, (dataUrl) => {
          update({
            faceImages: {
              white: dataUrl,
              yellow: dataUrl,
              green: dataUrl,
              blue: dataUrl,
              red: dataUrl,
              orange: dataUrl,
            },
          });
        });
      }),
    );
    imgModeRow.appendChild(
      this.makeBtn('清除全部貼圖', 'btn-ghost fp-ctrl-btn', () => {
        update({ faceImages: {} });
      }),
    );
    sec1.appendChild(imgModeRow);
    container.appendChild(sec1);

    // 2. 背景漸層與背景圖片客製化
    const sec2 = document.createElement('div');
    sec2.className = 'appear-section';
    sec2.innerHTML = '<h3 class="appear-heading">背景色彩與自訂背景圖片</h3>';

    const bgPresetRow = document.createElement('div');
    bgPresetRow.className = 'appear-preset-row';
    for (const bg of BACKGROUND_PRESETS) {
      bgPresetRow.appendChild(
        this.makeBtn(bg.name, 'btn-ghost fp-ctrl-btn', () => {
          update({ bgCenter: bg.bgCenter, bgEdge: bg.bgEdge, bgImage: null });
        }),
      );
    }
    sec2.appendChild(bgPresetRow);

    const bgCustomRow = document.createElement('div');
    bgCustomRow.className = 'appear-bg-controls';

    const centerWrap = document.createElement('label');
    centerWrap.className = 'appear-color-label';
    centerWrap.textContent = '漸層中心 ';
    const centerPicker = document.createElement('input');
    centerPicker.type = 'color';
    centerPicker.className = 'color-swatch-input';
    centerPicker.value = cfg.bgCenter;
    centerPicker.addEventListener('input', () => {
      const cur = this.callbacks.getAppearance();
      this.callbacks.onAppearanceChange({
        ...cur,
        bgCenter: centerPicker.value,
        bgImage: null,
      });
    });
    centerWrap.appendChild(centerPicker);

    const edgeWrap = document.createElement('label');
    edgeWrap.className = 'appear-color-label';
    edgeWrap.textContent = '漸層邊緣 ';
    const edgePicker = document.createElement('input');
    edgePicker.type = 'color';
    edgePicker.className = 'color-swatch-input';
    edgePicker.value = cfg.bgEdge;
    edgePicker.addEventListener('input', () => {
      const cur = this.callbacks.getAppearance();
      this.callbacks.onAppearanceChange({
        ...cur,
        bgEdge: edgePicker.value,
        bgImage: null,
      });
    });
    edgeWrap.appendChild(edgePicker);

    const uploadBgBtn = this.makeBtn(
      cfg.bgImage ? '更換背景圖片' : '上傳背景圖片',
      cfg.bgImage ? 'btn-accent fp-ctrl-btn' : 'btn-ghost fp-ctrl-btn',
      () => {
        this.pickImageFile(1280, (dataUrl) => {
          update({ bgImage: dataUrl });
        });
      },
    );

    const clearBgBtn = this.makeBtn('移除背景圖', 'btn-ghost fp-ctrl-btn', () => {
      update({ bgImage: null });
    });
    clearBgBtn.disabled = !cfg.bgImage;

    const resetAllBtn = this.makeBtn('全部還原預設外觀', 'btn-ghost fp-ctrl-btn', () => {
      this.callbacks.onAppearanceChange(createDefaultAppearance());
      this.render();
    });

    bgCustomRow.append(centerWrap, edgeWrap, uploadBgBtn, clearBgBtn, resetAllBtn);
    sec2.appendChild(bgCustomRow);
    container.appendChild(sec2);

    // 區塊 3：開局組裝特效與 Web Audio 磁力音效設定
    const sec3 = document.createElement('div');
    sec3.className = 'appear-section';
    sec3.innerHTML = '<h3 class="appear-heading">開局組裝動畫與磁力音效</h3>';

    const asmRow = document.createElement('div');
    asmRow.className = 'appear-img-bar';
    const asmLabel = document.createElement('span');
    asmLabel.className = 'metric-label';
    asmLabel.textContent = '開局組裝特效';
    asmRow.appendChild(asmLabel);

    const asmOpts: ReadonlyArray<{ id: AssemblyStyle; label: string }> = [
      { id: 'ribbon', label: '條狀飛舞合體（預設）' },
      { id: 'magnetic', label: '逐塊磁吸飛入' },
      { id: 'off', label: '關閉' },
    ];
    for (const opt of asmOpts) {
      asmRow.appendChild(
        this.makeBtn(
          opt.label,
          cfg.assemblyStyle === opt.id ? 'fp-mode-btn is-active' : 'fp-mode-btn',
          () => update({ assemblyStyle: opt.id }),
        ),
      );
    }
    asmRow.appendChild(
      this.makeBtn('立即預覽', 'btn-ghost fp-ctrl-btn', () => {
        this.close();
        this.callbacks.onPreviewAssembly();
      }),
    );
    sec3.appendChild(asmRow);

    const sndRow = document.createElement('div');
    sndRow.className = 'appear-img-bar';
    const sndLabel = document.createElement('span');
    sndLabel.className = 'metric-label';
    sndLabel.textContent = '音效風格';
    sndRow.appendChild(sndLabel);

    sndRow.appendChild(
      this.makeBtn(
        cfg.soundEnabled ? '音效：開啟' : '音效：靜音',
        cfg.soundEnabled ? 'fp-mode-btn is-active' : 'fp-mode-btn',
        () => update({ soundEnabled: !cfg.soundEnabled }),
      ),
    );

    const soundStyles: ReadonlyArray<{ id: SoundStyle; label: string }> = [
      { id: 'magnetic', label: '真實磁力' },
      { id: 'soft', label: '靜音柔拍' },
      { id: 'cyber', label: '賽博電子音' },
    ];
    for (const st of soundStyles) {
      sndRow.appendChild(
        this.makeBtn(
          st.label,
          cfg.soundStyle === st.id ? 'fp-mode-btn is-active' : 'fp-mode-btn',
          () => {
            update({ soundStyle: st.id, soundEnabled: true });
            this.callbacks.onPreviewSound();
          },
        ),
      );
    }
    sec3.appendChild(sndRow);

    const volRow = document.createElement('div');
    volRow.className = 'appear-img-bar';
    const volLabel = document.createElement('span');
    volLabel.className = 'metric-label';
    volLabel.textContent = `主音量 (${Math.round(cfg.soundVolume * 100)}%)`;
    const volRange = document.createElement('input');
    volRange.type = 'range';
    volRange.min = '0';
    volRange.max = '100';
    volRange.value = String(Math.round(cfg.soundVolume * 100));
    volRange.className = 'vol-slider';
    volRange.addEventListener('input', () => {
      const nextVol = Number(volRange.value) / 100;
      volLabel.textContent = `主音量 (${Math.round(nextVol * 100)}%)`;
      this.callbacks.onAppearanceChange({
        ...this.callbacks.getAppearance(),
        soundVolume: nextVol,
      });
    });
    const testSndBtn = this.makeBtn('試聽音效', 'btn-ghost fp-ctrl-btn', () => {
      this.callbacks.onPreviewSound();
    });
    volRow.append(volLabel, volRange, testSndBtn);
    sec3.appendChild(volRow);

    container.appendChild(sec3);
  }

  private pickImageFile(maxDim: number, onReady: (dataUrl: string) => void): void {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/*';
    input.addEventListener('change', () => {
      const file = input.files?.[0];
      if (!file) return;
      compressUploadedImage(file, maxDim)
        .then(onReady)
        .catch(() => {
          // 忽略格式不支援或讀取失敗
        });
    });
    input.click();
  }

  private renderDiagnosticsContent(container: HTMLElement): void {
    const diag = this.callbacks.getGamepadDiagnostics();
    const pressedSet = new Set(diag.pressedButtons);

    const statusBadge = diag.connected
      ? '<span class="diag-pill is-online">● 已偵測連線</span>'
      : '<span class="diag-pill is-offline">○ 尚未偵測到手把</span>';

    const mappingDesc = !diag.connected
      ? '—'
      : diag.usedSonyRawRemap
        ? `${diag.mapping}（已自動套用 Sony 054c 藍牙原始重排）`
        : `${diag.mapping}（標準 W3C 映射）`;

    const buttonCells = ALL_DIAG_BUTTONS.map((btn) => {
      const active = pressedSet.has(btn) ? ' is-pressed' : '';
      return `<span class="diag-btn-chip${active}">${GAMEPAD_BUTTON_LABELS[btn]}</span>`;
    }).join('');

    const existing = container.querySelector('[data-diag-root]');
    if (!existing) {
      container.innerHTML = `
        <div data-diag-root class="diag-wrap">
          <div class="diag-status-row">
            <div data-diag-badge>${statusBadge}</div>
            <button type="button" class="btn-accent fp-ctrl-btn" data-diag-rumble>測試震動</button>
          </div>
          <p class="diag-rumble-feedback ${this.rumbleFeedbackText ? '' : 'is-hidden'}" data-diag-rumble-msg>${this.rumbleFeedbackText ?? ''}</p>
          <div class="diag-info-box">
            <div><strong>裝置名稱：</strong><span data-diag-id>${diag.rawId || '無（請連線後按任意手把按鍵喚醒瀏覽器）'}</span></div>
            <div><strong>映射模式：</strong><span data-diag-map>${mappingDesc}</span></div>
            <div><strong>震動支援：</strong><span data-diag-vib>${diag.connected ? (diag.hasVibration ? '支援 dual-rumble' : '瀏覽器／藍牙驅動未提供震動介面') : '—'}</span></div>
            <div><strong>原始按下編號：</strong><code data-diag-raw class="tabular-nums">${diag.rawPressedIndices.length > 0 ? diag.rawPressedIndices.join(', ') : '無'}</code></div>
          </div>
          <div class="diag-sticks tabular-nums">
            <div class="diag-stick-box">
              <span class="metric-label">左搖桿（轉視角）</span>
              <strong data-diag-ls>X: ${diag.leftStick[0].toFixed(2)}　Y: ${diag.leftStick[1].toFixed(2)}</strong>
            </div>
            <div class="diag-stick-box">
              <span class="metric-label">右搖桿（縮放）</span>
              <strong data-diag-rs>X: ${diag.rightStick[0].toFixed(2)}　Y: ${diag.rightStick[1].toFixed(2)}</strong>
            </div>
          </div>
          <div class="diag-btn-grid" data-diag-grid>${buttonCells}</div>
          <p class="diag-tip">
            <strong>藍牙連線小提醒：</strong>在 Windows 藍牙配對完成 DualSense 後，請先點擊本網頁空白處，再<strong>按一下手把任意按鍵（如 ✕ 或 ○）</strong>喚醒瀏覽器 Gamepad API。若藍牙模式鍵位與預設不同，可直接切換到「自訂手把」頁籤重新指定！
          </p>
        </div>
      `;
      const rumbleBtn = container.querySelector<HTMLButtonElement>('[data-diag-rumble]');
      if (rumbleBtn) {
        rumbleBtn.disabled = !diag.connected;
        rumbleBtn.addEventListener('click', () => {
          rumbleBtn.blur();
          const res = this.callbacks.onTestRumble();
          if (res === 'unsupported') {
            this.rumbleFeedbackText =
              '目前藍牙模式下瀏覽器未提供震動介面（Windows 藍牙直連 DualSense 受瀏覽器 Gamepad API 協定限制；改用 USB 有線連接或透過 Steam / DS4Windows 即可正常啟用震動）。';
          } else if (res === 'sent') {
            this.rumbleFeedbackText =
              '已送出 dual-rumble 震動指令！若藍牙模式仍無震感，屬於 Windows DualSense 藍牙 HID 協定限制，改接 USB 傳輸線即可正常震動。';
          } else {
            this.rumbleFeedbackText = '尚未偵測到手把連線，請先按任意手把鍵喚醒。';
          }
          const msgEl = container.querySelector('[data-diag-rumble-msg]');
          if (msgEl) {
            msgEl.textContent = this.rumbleFeedbackText;
            msgEl.classList.remove('is-hidden');
          }
        });
      }
      return;
    }

    // 即時原地更新文字與亮燈，避免每幀重建整個 DOM 影響按鈕點擊
    const badgeEl = container.querySelector('[data-diag-badge]');
    if (badgeEl) badgeEl.innerHTML = statusBadge;
    const idEl = container.querySelector('[data-diag-id]');
    if (idEl) {
      idEl.textContent = diag.rawId || '無（請連線後按任意手把按鍵喚醒瀏覽器）';
    }
    const mapEl = container.querySelector('[data-diag-map]');
    if (mapEl) mapEl.textContent = mappingDesc;
    const vibEl = container.querySelector('[data-diag-vib]');
    if (vibEl) {
      vibEl.textContent = diag.connected
        ? diag.hasVibration
          ? '支援 dual-rumble'
          : '瀏覽器／藍牙驅動未提供震動介面'
        : '—';
    }
    const rawEl = container.querySelector('[data-diag-raw]');
    if (rawEl) {
      rawEl.textContent =
        diag.rawPressedIndices.length > 0 ? diag.rawPressedIndices.join(', ') : '無';
    }
    const lsEl = container.querySelector('[data-diag-ls]');
    if (lsEl) {
      lsEl.textContent = `X: ${diag.leftStick[0].toFixed(2)}　Y: ${diag.leftStick[1].toFixed(2)}`;
    }
    const rsEl = container.querySelector('[data-diag-rs]');
    if (rsEl) {
      rsEl.textContent = `X: ${diag.rightStick[0].toFixed(2)}　Y: ${diag.rightStick[1].toFixed(2)}`;
    }
    const gridEl = container.querySelector('[data-diag-grid]');
    if (gridEl) gridEl.innerHTML = buttonCells;
    const rumbleBtn = container.querySelector<HTMLButtonElement>('[data-diag-rumble]');
    if (rumbleBtn) rumbleBtn.disabled = !diag.connected;
  }

  private renderKeyboardTab(container: HTMLElement): void {
    const mode = this.callbacks.getKeyboardMode();
    const bindings = this.callbacks.getKeyboardBindings();

    const modeRow = document.createElement('div');
    modeRow.className = 'settings-mode-row';
    const modeDefs: ReadonlyArray<{ id: KeyboardMode; label: string }> = [
      { id: 'notation', label: '記號模式 (U D L R F B)' },
      { id: 'speed', label: 'csTimer 競速預設' },
      { id: 'custom', label: '個人化自訂鍵位' },
    ];
    for (const m of modeDefs) {
      modeRow.appendChild(
        this.makeBtn(
          m.label,
          m.id === mode ? 'fp-mode-btn is-active' : 'fp-mode-btn',
          () => {
            this.callbacks.onKeyboardModeChange(m.id);
            this.render();
          },
        ),
      );
    }
    container.appendChild(modeRow);

    const camRelRow = document.createElement('div');
    camRelRow.className = 'bind-row';
    const camRelLabel = document.createElement('span');
    camRelLabel.className = 'bind-label';
    camRelLabel.textContent =
      '面向自己自動對齊（手把與鍵盤皆以畫面中最大面積那一面為正面）';
    const camRelOn = this.callbacks.getCameraRelativeKeyboard();
    const camRelBtn = this.makeBtn(
      camRelOn ? '已開啟' : '已關閉',
      camRelOn ? 'btn-accent fp-ctrl-btn' : 'btn-ghost fp-ctrl-btn',
      () => {
        this.callbacks.onCameraRelativeKeyboardChange(!camRelOn);
        this.render();
      },
    );
    camRelRow.append(camRelLabel, camRelBtn);
    container.appendChild(camRelRow);

    const tip = document.createElement('p');
    tip.className = 'settings-hint';
    tip.textContent =
      '點擊任一動作右側按鍵即可重新錄製（按 Esc 取消、按 Delete 或點 × 解除綁定；衝突會自動互換，並立即套用「個人化自訂鍵位」）。';
    container.appendChild(tip);

    const kbSections: ReadonlyArray<{
      title: string;
      actions: ReadonlyArray<CustomKeyboardAction>;
      clearable: boolean;
    }> = [
      {
        title: '面轉、上下左右翻轉與層深切換',
        actions: [
          'U', "U'", 'D', "D'", 'L', "L'", 'R', "R'", 'F', "F'", 'B', "B'",
          'x', "x'", 'x2', 'y', "y'", 'cycleLayer',
        ],
        clearable: false,
      },
      {
        title: '功能快捷鍵',
        actions: [
          'scramble',
          'pause',
          'undo',
          'redo',
          'resetCube',
          'toggleBottomView',
          'resetCamera',
          'toggleCoach',
          'toggleNet',
          'toggleDirPad',
        ],
        clearable: true,
      },
    ];

    for (const sec of kbSections) {
      const heading = document.createElement('h4');
      heading.className = 'bind-section-title';
      heading.textContent = sec.title;
      container.appendChild(heading);

      const grid = document.createElement('div');
      grid.className = 'bind-grid';
      for (const action of sec.actions) {
        const row = document.createElement('div');
        row.className = 'bind-row';

        const label = document.createElement('span');
        label.className = 'bind-label';
        label.textContent = KEYBOARD_ACTION_LABELS[action];

        const controls = document.createElement('div');
        controls.className = 'bind-actions';

        const isCapturing = this.capturingKbAction === action;
        const btn = this.makeBtn(
          isCapturing ? '請按新按鍵…' : formatKeyCodeLabel(bindings[action]),
          isCapturing ? 'btn-accent bind-key-btn' : 'btn-ghost bind-key-btn tabular-nums',
          () => {
            this.cancelCaptures();
            this.capturingKbAction = action;
            this.callbacks.setKeyboardSuspended(true);
            window.addEventListener('keydown', this.handleCaptureKeyDown, true);
            this.render();
          },
        );
        controls.appendChild(btn);

        if (sec.clearable && bindings[action]) {
          const clearBtn = this.makeBtn('×', 'btn-ghost bind-clear-btn', () => {
            this.cancelCaptures();
            const updated = rebindKeyboardAction(
              this.callbacks.getKeyboardBindings(),
              action,
              '',
            );
            this.callbacks.onKeyboardBindingsChange(updated);
            this.render();
          });
          clearBtn.title = '解除此快捷鍵綁定';
          controls.appendChild(clearBtn);
        }

        row.append(label, controls);
        grid.appendChild(row);
      }
      container.appendChild(grid);
    }

    const footer = document.createElement('div');
    footer.className = 'settings-subfooter';
    footer.appendChild(
      this.makeBtn('還原預設自訂鍵位', 'btn-ghost', () => {
        this.cancelCaptures();
        this.callbacks.onKeyboardBindingsChange({ ...DEFAULT_CUSTOM_KEYBOARD_BINDINGS });
        this.render();
      }),
    );
    container.appendChild(footer);
  }

  private renderGamepadBindTab(container: HTMLElement): void {
    const bindings = this.callbacks.getGamepadBindings();

    const camRelRow = document.createElement('div');
    camRelRow.className = 'bind-row';
    const camRelLabel = document.createElement('span');
    camRelLabel.className = 'bind-label';
    camRelLabel.textContent =
      '面向自己自動對齊（手把與鍵盤皆以畫面中最大面積那一面為正面）';
    const camRelOn = this.callbacks.getCameraRelativeKeyboard();
    const camRelBtn = this.makeBtn(
      camRelOn ? '已開啟' : '已關閉',
      camRelOn ? 'btn-accent fp-ctrl-btn' : 'btn-ghost fp-ctrl-btn',
      () => {
        this.callbacks.onCameraRelativeKeyboardChange(!camRelOn);
        this.render();
      },
    );
    camRelRow.append(camRelLabel, camRelBtn);
    container.appendChild(camRelRow);

    const tip = document.createElement('p');
    tip.className = 'settings-hint';
    tip.textContent =
      '點擊任一動作右側按鈕後，直接按下 PS5 手把按鍵即可重綁（衝突會自動互換）。內建組合鍵：十字鍵 ↑/↓ 切換外／中／寬層、←/→ 左右轉；L2+十字鍵 ↑/↓ 整顆上／下翻 (x / x\')；R2+十字鍵 ↑/↓ 上下翻面 180° (x2)。下方也可將上下翻轉或各項功能額外綁成單鍵。';
    container.appendChild(tip);

    const optionalGpActions = new Set<CustomGamepadAction>([
      'flipUp',
      'flipDown',
      'flipX2',
      'scramble',
      'toggleMenu',
      'undo',
      'redo',
      'flipBottom',
      'resetCamera',
      'toggleCoach',
      'toggleNet',
    ]);

    const gpSections: ReadonlyArray<{
      title: string;
      actions: ReadonlyArray<CustomGamepadAction>;
    }> = [
      {
        title: '面轉、修飾與上下翻轉',
        actions: [
          'faceU',
          'faceD',
          'faceL',
          'faceR',
          'faceF',
          'faceB',
          'modCcw',
          'modDouble',
          'flipUp',
          'flipDown',
          'flipX2',
        ],
      },
      {
        title: '功能快捷按鍵',
        actions: [
          'scramble',
          'toggleMenu',
          'undo',
          'redo',
          'flipBottom',
          'resetCamera',
          'toggleCoach',
          'toggleNet',
        ],
      },
    ];

    for (const sec of gpSections) {
      const heading = document.createElement('h4');
      heading.className = 'bind-section-title';
      heading.textContent = sec.title;
      container.appendChild(heading);

      const grid = document.createElement('div');
      grid.className = 'bind-grid';
      for (const action of sec.actions) {
        const row = document.createElement('div');
        row.className = 'bind-row';

        const label = document.createElement('span');
        label.className = 'bind-label';
        label.textContent = GAMEPAD_ACTION_LABELS[action];

        const controls = document.createElement('div');
        controls.className = 'bind-actions';

        const isCapturing = this.capturingGpAction === action;
        const btn = this.makeBtn(
          isCapturing ? '請按手把鍵…' : formatGamepadBtnLabel(bindings[action]),
          isCapturing ? 'btn-accent bind-key-btn' : 'btn-ghost bind-key-btn',
          () => {
            this.cancelCaptures();
            this.capturingGpAction = action;
            this.callbacks.setGamepadCapture((pressedBtn) => {
              this.capturingGpAction = null;
              const updated = rebindGamepadAction(
                this.callbacks.getGamepadBindings(),
                action,
                pressedBtn,
              );
              this.callbacks.onGamepadBindingsChange(updated);
              this.render();
            });
            this.render();
          },
        );
        controls.appendChild(btn);

        if (optionalGpActions.has(action) && bindings[action]) {
          const clearBtn = this.makeBtn('×', 'btn-ghost bind-clear-btn', () => {
            this.cancelCaptures();
            const updated = rebindGamepadAction(
              this.callbacks.getGamepadBindings(),
              action,
              '',
            );
            this.callbacks.onGamepadBindingsChange(updated);
            this.render();
          });
          clearBtn.title = '解除此手把鍵綁定';
          controls.appendChild(clearBtn);
        }

        row.append(label, controls);
        grid.appendChild(row);
      }
      container.appendChild(grid);
    }

    const footer = document.createElement('div');
    footer.className = 'settings-subfooter';
    footer.appendChild(
      this.makeBtn('還原預設手把配置', 'btn-ghost', () => {
        this.cancelCaptures();
        this.callbacks.onGamepadBindingsChange({ ...DEFAULT_CUSTOM_GAMEPAD_BINDINGS });
        this.render();
      }),
    );
    container.appendChild(footer);
  }

  private renderNotationTab(container: HTMLElement): void {
    const displayMode = this.callbacks.getNotationDisplayMode();
    const numericMap = this.callbacks.getNumericNotationMap();

    const modeRow = document.createElement('div');
    modeRow.className = 'settings-mode-row';
    const modeDefs: ReadonlyArray<{ id: NotationDisplayMode; label: string }> = [
      { id: 'wca', label: "WCA 英文 (R U R' U')" },
      { id: 'chinese', label: '中文白話 (右順↑ 上順←)' },
      { id: 'numeric', label: '數字口訣（自訂編號）' },
    ];
    for (const m of modeDefs) {
      modeRow.appendChild(
        this.makeBtn(
          m.label,
          m.id === displayMode ? 'fp-mode-btn is-active' : 'fp-mode-btn',
          () => {
            this.callbacks.onNotationDisplayModeChange(m.id);
            this.render();
          },
        ),
      );
    }
    container.appendChild(modeRow);

    // 即時預覽條
    const preview = document.createElement('div');
    preview.className = 'notation-preview';
    preview.innerHTML = `
      <span class="metric-label">右手公式預覽（R U R' U'）</span>
      <strong class="accent-text">${formatDisplaySequence("R U R' U'", displayMode, numericMap)}</strong>
    `;
    container.appendChild(preview);

    const camRelRow = document.createElement('div');
    camRelRow.className = 'bind-row';
    const camRelLabel = document.createElement('span');
    camRelLabel.className = 'bind-label';
    camRelLabel.textContent =
      '面向自己自動對齊（手把與鍵盤皆以畫面中最大面積那一面為正面）';
    const camRelOn = this.callbacks.getCameraRelativeKeyboard();
    const camRelBtn = this.makeBtn(
      camRelOn ? '已開啟' : '已關閉',
      camRelOn ? 'btn-accent fp-ctrl-btn' : 'btn-ghost fp-ctrl-btn',
      () => {
        this.callbacks.onCameraRelativeKeyboardChange(!camRelOn);
        this.render();
      },
    );
    camRelRow.append(camRelLabel, camRelBtn);
    container.appendChild(camRelRow);

    const tip = document.createElement('p');
    tip.className = 'settings-hint';
    tip.textContent =
      '各地流傳的魔術方塊「數字口訣」版本不一，你可以在下方直接把 1～12 改成你習慣記憶的號碼，全站公式教學與歷史列會即時同步顯示！';
    container.appendChild(tip);

    const grid = document.createElement('div');
    grid.className = 'bind-grid';
    for (const item of BASIC_MOVE_DESCRIPTIONS) {
      const row = document.createElement('div');
      row.className = 'bind-row';

      const label = document.createElement('span');
      label.className = 'bind-label';
      label.textContent = item.label;

      const input = document.createElement('input');
      input.type = 'text';
      input.maxLength = 6;
      input.className = 'num-map-input tabular-nums';
      input.value = numericMap[item.key];
      input.addEventListener('input', () => {
        const val = input.value.trim();
        if (!val) return;
        const nextMap: NumericNotationMap = {
          ...this.callbacks.getNumericNotationMap(),
          [item.key]: val,
        };
        this.callbacks.onNumericNotationMapChange(nextMap);
        const strong = preview.querySelector('strong');
        if (strong) {
          strong.textContent = formatDisplaySequence(
            "R U R' U'",
            this.callbacks.getNotationDisplayMode(),
            nextMap,
          );
        }
      });

      row.append(label, input);
      grid.appendChild(row);
    }
    container.appendChild(grid);

    const footer = document.createElement('div');
    footer.className = 'settings-subfooter';
    footer.appendChild(
      this.makeBtn('還原預設 1–12 編號', 'btn-ghost', () => {
        this.callbacks.onNumericNotationMapChange({ ...DEFAULT_NUMERIC_NOTATION_MAP });
        this.render();
      }),
    );
    container.appendChild(footer);
  }

  private makeBtn(text: string, className: string, onClick: () => void): HTMLButtonElement {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = className;
    btn.textContent = text;
    btn.addEventListener('click', () => {
      btn.blur();
      onClick();
    });
    return btn;
  }
}
