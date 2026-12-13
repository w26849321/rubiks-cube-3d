import {
  DEFAULT_CUSTOM_GAMEPAD_BINDINGS,
  DEFAULT_CUSTOM_KEYBOARD_BINDINGS,
  GAMEPAD_ACTION_LABELS,
  GAMEPAD_BUTTON_LABELS,
  KEYBOARD_ACTION_LABELS,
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
import type { GamepadDiagnosticSnapshot } from '../input/GamepadController';
import type { KeyboardMode } from '../input/KeyboardMapper';

const KB_BINDINGS_KEY = 'rubiks_cube_custom_kb_v1';
const GP_BINDINGS_KEY = 'rubiks_cube_custom_gp_v1';
const NOTATION_MODE_KEY = 'rubiks_cube_notation_display_v1';
const NUMERIC_MAP_KEY = 'rubiks_cube_numeric_map_v1';

export type SettingsTab = 'gamepad-diag' | 'keyboard' | 'gamepad-bind' | 'notation';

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
  getKeyboardMode: () => KeyboardMode;
  onKeyboardModeChange: (mode: KeyboardMode) => void;
  getKeyboardBindings: () => CustomKeyboardBindings;
  onKeyboardBindingsChange: (bindings: CustomKeyboardBindings) => void;
  setKeyboardSuspended: (suspended: boolean) => void;
  getGamepadBindings: () => CustomGamepadBindings;
  onGamepadBindingsChange: (bindings: CustomGamepadBindings) => void;
  setGamepadCapture: (cb: ((btn: GamepadButtonId) => void) | null) => void;
  getGamepadDiagnostics: () => GamepadDiagnosticSnapshot;
  onTestRumble: () => void;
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

    const updated = rebindKeyboardAction(
      this.callbacks.getKeyboardBindings(),
      action,
      event.code,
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

    // 4 個分頁籤
    const tabBar = document.createElement('div');
    tabBar.className = 'settings-tabs';
    const tabDefs: ReadonlyArray<{ id: SettingsTab; label: string }> = [
      { id: 'gamepad-diag', label: '手把藍牙檢測' },
      { id: 'keyboard', label: '自訂鍵盤' },
      { id: 'gamepad-bind', label: '自訂手把' },
      { id: 'notation', label: '記號與數字口訣' },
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

    if (this.activeTab === 'gamepad-diag') {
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
          this.callbacks.onTestRumble();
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

    const tip = document.createElement('p');
    tip.className = 'settings-hint';
    tip.textContent =
      '點擊任一動作右側按鍵即可重新錄製（按 Esc 取消；若與其他動作衝突會自動互換，並立即套用「個人化自訂鍵位」）。';
    container.appendChild(tip);

    const grid = document.createElement('div');
    grid.className = 'bind-grid';
    for (const action of Object.keys(KEYBOARD_ACTION_LABELS) as CustomKeyboardAction[]) {
      const row = document.createElement('div');
      row.className = 'bind-row';

      const label = document.createElement('span');
      label.className = 'bind-label';
      label.textContent = KEYBOARD_ACTION_LABELS[action];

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

      row.append(label, btn);
      grid.appendChild(row);
    }
    container.appendChild(grid);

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

    const tip = document.createElement('p');
    tip.className = 'settings-hint';
    tip.textContent =
      '點擊任一動作右側按鈕後，直接按下 PS5 手把上你想指定的按鍵即可完成重綁（衝突會自動互換）。';
    container.appendChild(tip);

    const grid = document.createElement('div');
    grid.className = 'bind-grid';
    for (const action of Object.keys(GAMEPAD_ACTION_LABELS) as CustomGamepadAction[]) {
      const row = document.createElement('div');
      row.className = 'bind-row';

      const label = document.createElement('span');
      label.className = 'bind-label';
      label.textContent = GAMEPAD_ACTION_LABELS[action];

      const isCapturing = this.capturingGpAction === action;
      const btn = this.makeBtn(
        isCapturing ? '請按手把鍵…' : GAMEPAD_BUTTON_LABELS[bindings[action]],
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

      row.append(label, btn);
      grid.appendChild(row);
    }
    container.appendChild(grid);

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
