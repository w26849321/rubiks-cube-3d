import {
  FORMULAS,
  getFormulasByLevel,
  type Formula,
  type FormulaLevel,
} from '../core/formulas';
import type {
  FollowMistake,
  FormulaTrainer,
  PlaybackSpeed,
  TeachingMode,
} from '../core/FormulaTrainer';
import {
  formatGamepadButtonForMove,
  formatKeyboardKeyForMove,
  getLayerSwitchInstruction,
  getMoveLayerRequirement,
} from '../core/KeyBindings';
import {
  formatDisplaySequence,
  formatDisplayToken,
  type NotationDisplayMode,
  type NumericNotationMap,
} from '../core/notationDisplay';
import type { FaceColor } from '../core/types';
import { computeTopFaceDiagram } from '../core/validate';
import type { ControlHintContext } from './CoachPanel';
import { renderControlLabelHtml } from './gamepadIcons';

const COMPLETED_STORAGE_KEY = 'rubiks_cube_completed_formulas_v1';

const DIAGRAM_COLOR_HEX: Record<FaceColor, string> = {
  white: '#f5f7fa',
  yellow: '#ffd500',
  green: '#009b48',
  blue: '#0051ba',
  red: '#c41e3a',
  orange: '#ff5800',
};

/** 安全載入已完成公式清單，localStorage 損壞時自動重置為空陣列不崩潰 */
export function loadCompletedFormulaIds(): string[] {
  try {
    const raw = window.localStorage.getItem(COMPLETED_STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      window.localStorage.removeItem(COMPLETED_STORAGE_KEY);
      return [];
    }
    return parsed.filter((item): item is string => typeof item === 'string');
  } catch {
    try {
      window.localStorage.removeItem(COMPLETED_STORAGE_KEY);
    } catch {
      // 忽略停用儲存錯誤
    }
    return [];
  }
}

export function saveCompletedFormulaIds(ids: readonly string[]): void {
  try {
    window.localStorage.setItem(COMPLETED_STORAGE_KEY, JSON.stringify(ids));
  } catch {
    // 忽略隱私模式或配額限制
  }
}

/** 依 CubeState 計算的真實 setup 盤面動態產生 N×N（3/4/5）2D 頂面俯視辨認 SVG */
function renderTopFaceSvg(formula: Formula): string {
  const data = computeTopFaceDiagram(formula);
  const n = formula.size;
  const gridSpan = 78;
  const gap = n === 5 ? 1.8 : n === 4 ? 2.2 : 3;
  const cell = (gridSpan - gap * (n - 1)) / n;
  const strip = 6;
  const pad = 10;
  const gridOrigin = pad + strip + 4;
  const totalSize = gridOrigin * 2 + gridSpan;

  const rects: string[] = [];

  // 頂面 N×N 貼紙
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      const x = gridOrigin + c * (cell + gap);
      const y = gridOrigin + r * (cell + gap);
      const fill = DIAGRAM_COLOR_HEX[data.topGrid[r][c]];
      rects.push(
        `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${cell.toFixed(1)}" height="${cell.toFixed(1)}" rx="3" fill="${fill}" stroke="#0c111b" stroke-width="1.2"/>`,
      );
    }
  }

  // 四側頂層邊條（後 B、前 F、左 L、右 R）
  const bottomY = gridOrigin + gridSpan + 4;
  const rightX = gridOrigin + gridSpan + 4;
  for (let i = 0; i < n; i++) {
    const xCol = gridOrigin + i * (cell + gap);
    const yRow = gridOrigin + i * (cell + gap);

    rects.push(
      `<rect x="${xCol.toFixed(1)}" y="${pad}" width="${cell.toFixed(1)}" height="${strip}" rx="2" fill="${DIAGRAM_COLOR_HEX[data.backRow[i]]}"/>`,
    );
    rects.push(
      `<rect x="${xCol.toFixed(1)}" y="${bottomY.toFixed(1)}" width="${cell.toFixed(1)}" height="${strip}" rx="2" fill="${DIAGRAM_COLOR_HEX[data.frontRow[i]]}"/>`,
    );
    rects.push(
      `<rect x="${pad}" y="${yRow.toFixed(1)}" width="${strip}" height="${cell.toFixed(1)}" rx="2" fill="${DIAGRAM_COLOR_HEX[data.leftCol[i]]}"/>`,
    );
    rects.push(
      `<rect x="${rightX.toFixed(1)}" y="${yRow.toFixed(1)}" width="${strip}" height="${cell.toFixed(1)}" rx="2" fill="${DIAGRAM_COLOR_HEX[data.rightCol[i]]}"/>`,
    );
  }

  return `<svg viewBox="0 0 ${totalSize} ${totalSize}" width="92" height="92" aria-label="2D 頂面辨認示意圖">${rects.join('')}</svg>`;
}

export interface FormulaPanelCallbacks {
  onClose: () => void;
  onSelectFormula: (formula: Formula) => void;
  onModeChange: (mode: TeachingMode) => void;
  onSetupReset: () => void;
  onTogglePlay: () => void;
  onStepPrev: () => void;
  onStepNext: () => void;
  onReplay: () => void;
  onSpeedChange: (speed: PlaybackSpeed) => void;
  onUndoMistake: () => void;
  getNotationDisplayMode: () => NotationDisplayMode;
  getNumericNotationMap: () => NumericNotationMap;
  getControlHintContext: () => ControlHintContext;
  onNotationDisplayModeChange: (mode: NotationDisplayMode) => void;
  onOpenNumericSettings: () => void;
}

/**
 * 左側毛玻璃公式教學抽屜面板（SPEC §7 & §12 第 2 輪）：
 * - 學習路徑地圖（L1→L2 分級分頁、完成打勾、建議下一條）
 * - 情境辨認區（2D 動態 SVG＋辨認要點）
 * - 教學播放器（播放/暫停/單步前後/重播、預設 0.5x/1x/1.5x、步驟條高亮）
 * - 跟隨練習模式（即時對錯提示、一鍵復原錯步、重來本條）
 */
export class FormulaPanel {
  private readonly root: HTMLElement;
  private readonly trainer: FormulaTrainer;
  private readonly callbacks: FormulaPanelCallbacks;

  private activeLevel: FormulaLevel = 'L1';
  private l3SubFilter: 'all' | 'F2L' | 'OLL' | 'PLL' = 'all';
  private isOpen = false;
  private followMessage: string | null = null;
  private followJustCompleted = false;

  constructor(
    root: HTMLElement,
    trainer: FormulaTrainer,
    callbacks: FormulaPanelCallbacks,
  ) {
    this.root = root;
    this.trainer = trainer;
    this.callbacks = callbacks;
  }

  public getIsOpen(): boolean {
    return this.isOpen;
  }

  public open(): void {
    this.isOpen = true;
    this.root.classList.remove('is-hidden');
    this.render();
  }

  public close(): void {
    this.isOpen = false;
    this.root.classList.add('is-hidden');
  }

  public setActiveLevel(level: FormulaLevel): void {
    this.activeLevel = level;
  }

  public setFollowFeedback(message: string | null, justCompleted = false): void {
    this.followMessage = message;
    this.followJustCompleted = justCompleted;
    this.render();
  }

  public clearFollowFeedback(): void {
    this.followMessage = null;
    this.followJustCompleted = false;
  }

  public render(): void {
    if (!this.isOpen) return;

    const currentFormula = this.trainer.getFormula();
    const recommended = this.trainer.getRecommendedNext(FORMULAS);
    const completedCount = this.trainer.getCompletedIds().length;
    const rawLevelFormulas = getFormulasByLevel(this.activeLevel);
    const levelFormulas =
      this.activeLevel === 'L3' && this.l3SubFilter !== 'all'
        ? rawLevelFormulas.filter((f) => f.category.includes(this.l3SubFilter))
        : rawLevelFormulas;

    this.root.innerHTML = '';

    // 1. 標題列與進度
    const header = document.createElement('div');
    header.className = 'fp-header';
    header.innerHTML = `
      <div class="fp-header-title">
        <h2>公式學習路徑</h2>
        <span class="fp-progress tabular-nums">已完成 ${completedCount} / ${FORMULAS.length}</span>
      </div>
      <button type="button" class="btn-ghost fp-close-btn" data-fp-action="close">離開教學</button>
    `;
    this.root.appendChild(header);

    // 2. 四級分級頁籤（L1 初階 / L2 中階 / L3 高階 / L4 超高階）
    const tabs = document.createElement('div');
    tabs.className = 'fp-tabs fp-tabs-4';
    const levelLabels: Record<FormulaLevel, string> = {
      L1: '初階',
      L2: '中階',
      L3: '高階',
      L4: '超高',
    };
    for (const level of ['L1', 'L2', 'L3', 'L4'] as const) {
      const list = getFormulasByLevel(level);
      const done = list.filter((f) => this.trainer.isCompleted(f.id)).length;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = level === this.activeLevel ? 'fp-tab is-active' : 'fp-tab';
      btn.textContent = `${levelLabels[level]} ${done}/${list.length}`;
      btn.title = `${level}（共 ${list.length} 條）`;
      btn.addEventListener('click', () => {
        btn.blur();
        this.activeLevel = level;
        const targetList =
          level === 'L3' && this.l3SubFilter !== 'all'
            ? list.filter((f) => f.category.includes(this.l3SubFilter))
            : list;
        const firstInTab = targetList[0] ?? list[0];
        // 切換流派分頁時同步更新上方詳情卡與 3D 擺盤至該分頁第一筆，避免停留在上一分頁公式
        if (firstInTab && this.trainer.getFormula()?.level !== level) {
          this.clearFollowFeedback();
          this.callbacks.onSelectFormula(firstInTab);
        } else {
          this.render();
        }
      });
      tabs.appendChild(btn);
    }
    this.root.appendChild(tabs);

    // 2.5 記號顯示模式快切列（WCA 英文 / 中文白話 / 自訂數字口訣）
    const displayMode = this.callbacks.getNotationDisplayMode();
    const numericMap = this.callbacks.getNumericNotationMap();
    const notationRow = document.createElement('div');
    notationRow.className = 'fp-notation-row';
    const nDefs: ReadonlyArray<{ id: NotationDisplayMode; label: string }> = [
      { id: 'wca', label: '英文' },
      { id: 'chinese', label: '中文方向' },
      { id: 'numeric', label: '數字口訣' },
    ];
    for (const def of nDefs) {
      notationRow.appendChild(
        this.makeBtn(
          def.label,
          def.id === displayMode ? 'fp-speed-btn is-active' : 'fp-speed-btn',
          () => this.callbacks.onNotationDisplayModeChange(def.id),
        ),
      );
    }
    notationRow.appendChild(
      this.makeBtn('自訂數字', 'fp-speed-btn fp-edit-num-btn', () =>
        this.callbacks.onOpenNumericSettings(),
      ),
    );
    this.root.appendChild(notationRow);

    // 3. 選定公式之互動教學與播放器區
    if (currentFormula) {
      this.root.appendChild(this.buildDetailCard(currentFormula, recommended));
    }

    // 3.5 L3 高階公式專屬分類篩選（全部 119 / F2L 41 / OLL 57 / PLL 21）
    if (this.activeLevel === 'L3') {
      const filterRow = document.createElement('div');
      filterRow.className = 'fp-notation-row';
      const filterDefs: ReadonlyArray<{ id: 'all' | 'F2L' | 'OLL' | 'PLL'; label: string }> = [
        { id: 'all', label: `全部 ${rawLevelFormulas.length}` },
        { id: 'F2L', label: 'F2L 41' },
        { id: 'OLL', label: 'OLL 57' },
        { id: 'PLL', label: 'PLL 21' },
      ];
      for (const def of filterDefs) {
        filterRow.appendChild(
          this.makeBtn(
            def.label,
            def.id === this.l3SubFilter ? 'fp-speed-btn is-active' : 'fp-speed-btn',
            () => {
              this.l3SubFilter = def.id;
              const nextFiltered =
                def.id === 'all'
                  ? rawLevelFormulas
                  : rawLevelFormulas.filter((f) => f.category.includes(def.id));
              const cur = this.trainer.getFormula();
              if (nextFiltered.length > 0 && (!cur || !nextFiltered.some((f) => f.id === cur.id))) {
                this.clearFollowFeedback();
                this.callbacks.onSelectFormula(nextFiltered[0]);
              } else {
                this.render();
              }
            },
          ),
        );
      }
      this.root.appendChild(filterRow);
    }

    // 4. 學習路徑公式清單
    const listWrap = document.createElement('div');
    listWrap.className = 'fp-list';
    levelFormulas.forEach((formula, idx) => {
      const done = this.trainer.isCompleted(formula.id);
      const isSelected = currentFormula?.id === formula.id;
      const isRecommended = recommended?.id === formula.id;

      const item = document.createElement('button');
      item.type = 'button';
      item.className = [
        'fp-item',
        isSelected ? 'is-selected' : '',
        done ? 'is-done' : '',
      ]
        .filter(Boolean)
        .join(' ');

      const displayMoves = formatDisplaySequence(formula.moves, displayMode, numericMap);
      const sizeTag = formula.size > 3 ? `<span class="fp-size-tag">${formula.size}×${formula.size}</span>` : '';
      item.innerHTML = `
        <span class="fp-check" aria-hidden="true">${done ? '✓' : idx + 1}</span>
        <span class="fp-item-body">
          <span class="fp-item-top">
            <strong>${formula.name}</strong>
            ${sizeTag}
            ${isRecommended ? '<span class="fp-next-tag">建議下一條</span>' : ''}
          </span>
          <span class="fp-item-meta">${formula.category} · <code class="tabular-nums">${displayMoves}</code></span>
        </span>
      `;
      item.addEventListener('click', () => {
        item.blur();
        this.clearFollowFeedback();
        this.callbacks.onSelectFormula(formula);
      });
      listWrap.appendChild(item);
    });
    this.root.appendChild(listWrap);

    // 綁定離開按鈕
    const closeBtn = header.querySelector<HTMLButtonElement>('[data-fp-action="close"]');
    if (closeBtn) {
      closeBtn.addEventListener('click', () => {
        closeBtn.blur();
        this.callbacks.onClose();
      });
    }
  }

  private buildDetailCard(formula: Formula, recommended: Formula | null): HTMLElement {
    const card = document.createElement('div');
    card.className = 'fp-detail';

    const mode = this.trainer.getMode();
    const steps = this.trainer.getSteps();
    const stepIndex = this.trainer.getStepIndex();
    const speed = this.trainer.getSpeed();
    const playing = this.trainer.isPlaying();
    const mistake: FollowMistake | null = this.trainer.getMistake();
    const expectedNext = this.trainer.getExpectedNextMove();

    // 辨認區（2D SVG + 文字要點）
    const topBlock = document.createElement('div');
    topBlock.className = 'fp-recognition';
    topBlock.innerHTML = `
      <div class="fp-svg-box">${renderTopFaceSvg(formula)}</div>
      <div class="fp-rec-text">
        <div class="fp-rec-title">${formula.name}</div>
        <p class="fp-rec-desc">${formula.description}</p>
        <p class="fp-rec-tip"><strong>辨認：</strong>${formula.recognition}</p>
      </div>
    `;
    card.appendChild(topBlock);

    // 模式切換（示範播放 vs 跟隨練習）
    const modeRow = document.createElement('div');
    modeRow.className = 'fp-mode-row';
    const demoBtn = document.createElement('button');
    demoBtn.type = 'button';
    demoBtn.className = mode === 'demo' ? 'fp-mode-btn is-active' : 'fp-mode-btn';
    demoBtn.textContent = '示範播放';
    demoBtn.addEventListener('click', () => {
      demoBtn.blur();
      this.clearFollowFeedback();
      this.callbacks.onModeChange('demo');
    });

    const followBtn = document.createElement('button');
    followBtn.type = 'button';
    followBtn.className = mode === 'follow' ? 'fp-mode-btn is-active' : 'fp-mode-btn';
    followBtn.textContent = '跟隨練習';
    followBtn.addEventListener('click', () => {
      followBtn.blur();
      this.clearFollowFeedback();
      this.callbacks.onModeChange('follow');
    });

    const setupBtn = document.createElement('button');
    setupBtn.type = 'button';
    setupBtn.className = 'fp-mode-btn';
    setupBtn.textContent = '重擺情境';
    setupBtn.addEventListener('click', () => {
      setupBtn.blur();
      this.clearFollowFeedback();
      this.callbacks.onSetupReset();
    });

    modeRow.append(demoBtn, followBtn, setupBtn);
    card.appendChild(modeRow);

    const displayMode = this.callbacks.getNotationDisplayMode();
    const numericMap = this.callbacks.getNumericNotationMap();
    const ctrlCtx = this.callbacks.getControlHintContext();
    const fmt = (tok: string): string => formatDisplayToken(tok, displayMode, numericMap);
    const fmtBtn = (tok: string): string =>
      ctrlCtx.gamepadConnected
        ? `🎮 ${formatGamepadButtonForMove(tok, ctrlCtx.gamepadBindings)}`
        : `⌨ ${formatKeyboardKeyForMove(tok, ctrlCtx.keyboardMode, ctrlCtx.keyboardBindings)}`;

    // 步驟條高亮
    const stepStrip = document.createElement('div');
    stepStrip.className = 'fp-steps';
    steps.forEach((step, idx) => {
      const chip = document.createElement('span');
      const cls =
        idx < stepIndex
          ? 'fp-step is-passed'
          : idx === stepIndex
            ? 'fp-step is-current'
            : 'fp-step';
      chip.className = cls;
      chip.textContent = fmt(step.notation);
      chip.title = `WCA：${step.notation}｜操作：${fmtBtn(step.notation)}`;
      stepStrip.appendChild(chip);
    });
    card.appendChild(stepStrip);

    // 控制區（依模式分支）
    if (mode === 'demo') {
      const controls = document.createElement('div');
      controls.className = 'fp-controls';

      const prevBtn = this.makeBtn('◀ 上步', 'btn-ghost fp-ctrl-btn', () =>
        this.callbacks.onStepPrev(),
      );
      prevBtn.disabled = stepIndex <= 0;

      const playBtn = this.makeBtn(
        playing ? '❚❚ 暫停' : stepIndex >= steps.length ? '↻ 重播' : '▶ 播放',
        'btn-accent fp-ctrl-btn',
        () => {
          if (stepIndex >= steps.length) {
            this.callbacks.onReplay();
          } else {
            this.callbacks.onTogglePlay();
          }
        },
      );

      const nextBtn = this.makeBtn('下步 ▶', 'btn-ghost fp-ctrl-btn', () =>
        this.callbacks.onStepNext(),
      );
      nextBtn.disabled = stepIndex >= steps.length;

      controls.append(prevBtn, playBtn, nextBtn);
      card.appendChild(controls);

      // 調速列（預設 0.5x / 1x / 1.5x）
      const speedRow = document.createElement('div');
      speedRow.className = 'fp-speed-row';
      const label = document.createElement('span');
      label.className = 'fp-speed-label';
      label.textContent = '播放速度';
      speedRow.appendChild(label);

      for (const s of [0.5, 1, 1.5] as PlaybackSpeed[]) {
        const b = this.makeBtn(
          `${s}x`,
          s === speed ? 'fp-speed-btn is-active' : 'fp-speed-btn',
          () => this.callbacks.onSpeedChange(s),
        );
        speedRow.appendChild(b);
      }
      card.appendChild(speedRow);
    } else {
      // 跟隨模式狀態區
      const followBox = document.createElement('div');
      followBox.className = 'fp-follow-box';

      if (mistake) {
        followBox.classList.add('is-error');
        const msg = document.createElement('p');
        msg.className = 'fp-follow-msg';
        msg.textContent = `應為 ${fmt(mistake.expectedNotation)}，你轉了 ${fmt(mistake.actualNotation)}`;
        followBox.appendChild(msg);

        const actions = document.createElement('div');
        actions.className = 'fp-follow-actions';
        actions.append(
          this.makeBtn('一鍵復原該步', 'btn-accent fp-ctrl-btn', () => {
            this.clearFollowFeedback();
            this.callbacks.onUndoMistake();
          }),
          this.makeBtn('重來本條', 'btn-ghost fp-ctrl-btn', () => {
            this.clearFollowFeedback();
            this.callbacks.onSetupReset();
          }),
        );
        followBox.appendChild(actions);
      } else if (this.followJustCompleted || stepIndex >= steps.length) {
        followBox.classList.add('is-success');
        const msg = document.createElement('p');
        msg.className = 'fp-follow-msg';
        msg.textContent = '完成！已為本條公式打勾紀錄。';
        followBox.appendChild(msg);

        const actions = document.createElement('div');
        actions.className = 'fp-follow-actions';
        actions.append(
          this.makeBtn('再練一次', 'btn-ghost fp-ctrl-btn', () => {
            this.clearFollowFeedback();
            this.callbacks.onSetupReset();
          }),
        );
        if (recommended && recommended.id !== formula.id) {
          actions.append(
            this.makeBtn(`下一條：${recommended.name}`, 'btn-accent fp-ctrl-btn', () => {
              this.clearFollowFeedback();
              this.activeLevel = recommended.level;
              this.callbacks.onSelectFormula(recommended);
            }),
          );
        }
        followBox.appendChild(actions);
      } else {
        const msg = document.createElement('p');
        msg.className = 'fp-follow-msg';
        if (this.followMessage) {
          msg.textContent = this.followMessage;
        } else if (expectedNext) {
          const activeDevice = ctrlCtx.gamepadConnected ? 'gamepad' : 'keyboard';
          const req = getMoveLayerRequirement(expectedNext.notation, formula.size);
          const sw = getLayerSwitchInstruction(req, formula.size, activeDevice, {
            gamepadDepth: ctrlCtx.gamepadDepth,
            gamepadWide: ctrlCtx.gamepadWide,
            keyboardMode: ctrlCtx.keyboardMode,
            keyboardDepth: ctrlCtx.keyboardDepth,
            keyboardWide: ctrlCtx.keyboardWide,
            keyboardCycleKeyLabel: ctrlCtx.keyboardCycleKeyLabel,
          });
          const layerNotice = sw
            ? `<span class="fp-layer-warn">⚠️ ${sw.fullMessage}</span>`
            : '';
          msg.innerHTML = `${layerNotice}請執行：<strong>${fmt(expectedNext.notation)}</strong> <kbd class="fp-key-pill">${renderControlLabelHtml(fmtBtn(expectedNext.notation))}</kbd>（整顆 y 旋轉不判錯）`;
        }
        followBox.appendChild(msg);
      }

      card.appendChild(followBox);
    }

    return card;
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
