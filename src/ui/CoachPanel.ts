import type { CoachGuideSnapshot } from '../core/CoachGuideTracker';
import type { CoachStyle } from '../core/CubeCoach';
import type { CubeState } from '../core/CubeState';
import type { Formula } from '../core/formulas';
import {
  buildFormulaButtonSteps,
  formatGamepadButtonForMove,
  formatKeyboardKeyForMove,
  getLayerSwitchInstruction,
  getMoveLayerRequirement,
  type CustomGamepadBindings,
  type CustomKeyboardBindings,
  type LiveLayerState,
} from '../core/KeyBindings';
import {
  formatDisplaySequence,
  formatDisplayToken,
  type NotationDisplayMode,
  type NumericNotationMap,
} from '../core/notationDisplay';
import type { KeyboardMode } from '../input/KeyboardMapper';
import {
  worldMoveToCameraBasis,
  type CameraCubeBasis,
} from '../scene/CameraRelativeMapper';
import { appendControlLabelWithIcons } from './gamepadIcons';

const COACH_VISIBLE_STORAGE_KEY = 'rubiks_cube_coach_visible_v1';
const COACH_CONTROL_PREF_KEY = 'rubiks_cube_coach_control_pref_v1';
const COACH_STYLE_STORAGE_KEY = 'rubiks_cube_coach_style_v1';

export type ControlHintPreference = 'auto' | 'gamepad' | 'keyboard';

/** 讀取引導流派偏好（預設中階 4LLL，可切換初階 LBL 或高階 CFOP） */
export function loadSavedCoachStyle(): CoachStyle {
  try {
    const raw = window.localStorage.getItem(COACH_STYLE_STORAGE_KEY);
    if (raw === 'beginner' || raw === 'intermediate' || raw === 'advanced') return raw;
  } catch {
    // 忽略
  }
  return 'intermediate';
}

export function saveCoachStyle(style: CoachStyle): void {
  try {
    window.localStorage.setItem(COACH_STYLE_STORAGE_KEY, style);
  } catch {
    // 忽略
  }
}

/** 讀取即時公式提醒面板顯示偏好（桌面預設開啟；窄螢幕手機預設收合以免遮擋方塊） */
export function loadSavedCoachVisible(): boolean {
  try {
    const saved = window.localStorage.getItem(COACH_VISIBLE_STORAGE_KEY);
    if (saved === '0') return false;
    if (saved === '1') return true;
    return window.innerWidth > 768;
  } catch {
    return true;
  }
}

export function saveCoachVisible(visible: boolean): void {
  try {
    window.localStorage.setItem(COACH_VISIBLE_STORAGE_KEY, visible ? '1' : '0');
  } catch {
    // 忽略隱私模式或配額限制
  }
}

function loadControlHintPref(): ControlHintPreference {
  try {
    const raw = window.localStorage.getItem(COACH_CONTROL_PREF_KEY);
    if (raw === 'gamepad' || raw === 'keyboard') return raw;
  } catch {
    // 忽略
  }
  return 'auto';
}

function saveControlHintPref(pref: ControlHintPreference): void {
  try {
    window.localStorage.setItem(COACH_CONTROL_PREF_KEY, pref);
  } catch {
    // 忽略
  }
}

export interface ControlHintContext {
  gamepadConnected: boolean;
  gamepadBindings: CustomGamepadBindings;
  gamepadDepth: number;
  gamepadWide: boolean;
  keyboardMode: KeyboardMode;
  keyboardDepth: number;
  keyboardWide: boolean;
  keyboardCycleKeyLabel: string;
  keyboardBindings: CustomKeyboardBindings;
  onSyncLayerForMove?: (depth: number, wide: boolean) => void;
}

export interface CoachPanelCallbacks {
  getCoachStyle: () => CoachStyle;
  onCoachStyleChange: (style: CoachStyle) => void;
  getNotationDisplayMode: () => NotationDisplayMode;
  getNumericNotationMap: () => NumericNotationMap;
  getCameraRelativeContext: () => { enabled: boolean; basis: CameraCubeBasis };
  getControlHintContext: () => ControlHintContext;
  onNotationDisplayModeChange: (mode: NotationDisplayMode) => void;
  onOpenFormulaInTrainer: (formula: Formula) => void;
  onUndoMistake: () => void;
  onReplanGuide: () => void;
  onClose: () => void;
}

/**
 * 自由遊玩即時公式提醒面板（全流程 1～7 階段鎖定式亮燈引導）：
 * - 鎖定當前多步引導序列，已完成步驟打勾、當前步驟亮燈脈動提示，全部按完才進入下一步
 * - 180° 步驟支援「按住 R2+面鍵」或「連按 2 次 90°」，不再重複卡住
 * - 即時監測層深與跨層切換，並以等大 PS5 SVG 圖示或鍵盤按鍵標示每一步按法
 */
export class CoachPanel {
  private readonly root: HTMLElement;
  private readonly callbacks: CoachPanelCallbacks;
  private visible = true;
  private settingsExpanded = false;
  private lastSnapshot: CoachGuideSnapshot | null = null;
  private lastState: CubeState | null = null;
  private lastIsScrambling = false;
  private controlPref: ControlHintPreference = loadControlHintPref();

  constructor(root: HTMLElement, callbacks: CoachPanelCallbacks) {
    this.root = root;
    this.callbacks = callbacks;
  }

  public isVisible(): boolean {
    return this.visible;
  }

  public setVisible(
    visible: boolean,
    snapshot?: CoachGuideSnapshot,
    state?: CubeState,
    isScrambling?: boolean,
  ): void {
    this.visible = visible;
    this.root.classList.toggle('is-hidden', !visible);
    document.body.classList.toggle('is-mobile-coach-open', visible);
    if (snapshot) this.lastSnapshot = snapshot;
    if (state) this.lastState = state;
    if (isScrambling !== undefined) this.lastIsScrambling = isScrambling;
    if (visible && this.lastSnapshot && this.lastState) {
      this.render(this.lastSnapshot, this.lastState, this.lastIsScrambling);
    }
  }

  private resolveControlDevice(ctx: ControlHintContext): 'gamepad' | 'keyboard' {
    if (this.controlPref === 'gamepad') return 'gamepad';
    if (this.controlPref === 'keyboard') return 'keyboard';
    return ctx.gamepadConnected ? 'gamepad' : 'keyboard';
  }

  private toLiveLayer(ctx: ControlHintContext): LiveLayerState {
    return {
      gamepadDepth: ctx.gamepadDepth,
      gamepadWide: ctx.gamepadWide,
      keyboardMode: ctx.keyboardMode,
      keyboardDepth: ctx.keyboardDepth,
      keyboardWide: ctx.keyboardWide,
      keyboardCycleKeyLabel: ctx.keyboardCycleKeyLabel,
    };
  }

  public render(
    snapshot?: CoachGuideSnapshot,
    state?: CubeState,
    isScrambling?: boolean,
  ): void {
    if (snapshot) this.lastSnapshot = snapshot;
    if (state) this.lastState = state;
    if (isScrambling !== undefined) this.lastIsScrambling = isScrambling;
    if (!this.visible || !this.lastSnapshot || !this.lastState) return;

    const snap = this.lastSnapshot;
    const advice = snap.advice;
    const size = this.lastState.size;
    const displayMode = this.callbacks.getNotationDisplayMode();
    const numericMap = this.callbacks.getNumericNotationMap();
    const camCtx = this.callbacks.getCameraRelativeContext();
    const ctrlCtx = this.callbacks.getControlHintContext();
    const activeDevice = this.resolveControlDevice(ctrlCtx);
    const deviceIcon = activeDevice === 'gamepad' ? '🎮' : '⌨';
    const liveLayer = this.toLiveLayer(ctrlCtx);

    this.root.innerHTML = '';

    // 標題列：名稱 + 階段徽章 + 關閉按鈕
    const header = document.createElement('div');
    header.className = 'coach-header';

    const titleWrap = document.createElement('div');
    titleWrap.className = 'coach-header-left';
    const heading = document.createElement('strong');
    heading.textContent = '即時公式提醒';
    const badge = document.createElement('span');
    badge.className = this.lastIsScrambling
      ? 'coach-badge is-scrambling'
      : advice.stageId === 'SOLVED'
        ? 'coach-badge is-solved'
        : 'coach-badge';
    badge.textContent = this.lastIsScrambling ? '打亂中' : advice.stepBadge;
    titleWrap.append(heading, badge);

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'coach-close-btn';
    closeBtn.title = '隱藏即時公式提醒';
    closeBtn.setAttribute('aria-label', '隱藏即時公式提醒');
    closeBtn.textContent = '✕';
    closeBtn.addEventListener('click', () => {
      closeBtn.blur();
      this.callbacks.onClose();
    });

    header.append(titleWrap, closeBtn);
    this.root.appendChild(header);

    // 打亂進行中：暫停顯示舊階段（避免打亂時誤顯示「已完成 100%」），待打亂結束後自動重算
    if (this.lastIsScrambling) {
      const scrambleWrap = document.createElement('div');
      scrambleWrap.className = 'coach-progress-wrap';

      const scrambleTitle = document.createElement('div');
      scrambleTitle.className = 'coach-stage-title';
      scrambleTitle.textContent = '打亂中，完成後自動分析…';

      const scrambleSub = document.createElement('div');
      scrambleSub.className = 'coach-stage-sub';
      scrambleSub.textContent = '正在執行隨機打亂序列，稍候即時顯示下一步指引';

      const scrambleTrack = document.createElement('div');
      scrambleTrack.className = 'coach-bar-track';
      const scrambleFill = document.createElement('div');
      scrambleFill.className = 'coach-bar-fill is-scrambling';
      scrambleTrack.appendChild(scrambleFill);

      scrambleWrap.append(scrambleTitle, scrambleSub, scrambleTrack);
      this.root.appendChild(scrambleWrap);

      const tip = document.createElement('p');
      tip.className = 'coach-tip';
      tip.textContent = '按空白鍵或再點一次「打亂」可立即跳過打亂動畫，直接進入計時還原。';
      this.root.appendChild(tip);
      return;
    }

    // 進度條與階段摘要
    const progressWrap = document.createElement('div');
    progressWrap.className = 'coach-progress-wrap';

    const progressMeta = document.createElement('div');
    progressMeta.className = 'coach-stage-title';
    progressMeta.textContent = advice.title;

    const progressSub = document.createElement('div');
    progressSub.className = 'coach-stage-sub tabular-nums';
    progressSub.textContent = `${advice.progressText}（${advice.progressPercent}%）`;

    const barTrack = document.createElement('div');
    barTrack.className = 'coach-bar-track';
    const barFill = document.createElement('div');
    barFill.className =
      advice.stageId === 'SOLVED' ? 'coach-bar-fill is-solved' : 'coach-bar-fill';
    barFill.style.width = `${Math.max(4, Math.min(100, advice.progressPercent))}%`;
    barTrack.appendChild(barFill);

    progressWrap.append(progressMeta, progressSub, barTrack);
    this.root.appendChild(progressWrap);

    // 計算鎖定序列中每一步在「目前視角」下的實際記號
    const effectiveTokens = snap.steps.map((cmd) =>
      camCtx.enabled ? worldMoveToCameraBasis(cmd, camCtx.basis, size).notation : cmd.notation,
    );
    const currentStepTok =
      effectiveTokens[snap.stepIndex] ??
      advice.recommendedFormulas[0]?.moves.trim().split(/\s+/)[0] ??
      null;

    // 檢查玩家目前層深是否與「目前亮燈這一步」衝突（避免停在中層／寬層導致轉錯）
    if (currentStepTok) {
      const req = getMoveLayerRequirement(currentStepTok, size);
      const sw = getLayerSwitchInstruction(req, size, activeDevice, liveLayer);
      if (sw) {
        const warnBox = document.createElement('div');
        warnBox.className = 'coach-layer-warn';

        const warnText = document.createElement('span');
        warnText.textContent = `⚠️ ${sw.fullMessage}`;
        warnBox.appendChild(warnText);

        if (ctrlCtx.onSyncLayerForMove) {
          const fixBtn = document.createElement('button');
          fixBtn.type = 'button';
          fixBtn.className = 'coach-layer-fix-btn';
          fixBtn.textContent = `切到${req.shortLabel}`;
          fixBtn.addEventListener('click', () => {
            fixBtn.blur();
            ctrlCtx.onSyncLayerForMove?.(req.depth, req.wide);
          });
          warnBox.appendChild(fixBtn);
        }

        this.root.appendChild(warnBox);
      }
    }

    // 卡關病因診斷框
    if (advice.diagnosis) {
      const diagBox = document.createElement('div');
      diagBox.className = 'coach-diagnosis';
      diagBox.textContent = advice.diagnosis;
      this.root.appendChild(diagBox);
    }

    // 鎖定式多步亮燈引導區（全部步驟按完才會進入下一步）
    if (effectiveTokens.length > 0) {
      const nextBox = document.createElement('div');
      nextBox.className = 'coach-next-box';

      const nextHeader = document.createElement('div');
      nextHeader.className = 'coach-next-header';

      const nextLabel = document.createElement('span');
      nextLabel.className = 'coach-next-label tabular-nums';
      const titlePrefix = advice.activeFormulaName ? `${advice.activeFormulaName} · ` : '';
      nextLabel.textContent = `${titlePrefix}第 ${Math.min(snap.stepIndex + 1, effectiveTokens.length)}/${effectiveTokens.length} 步（${deviceIcon}）`;

      const replanBtn = document.createElement('button');
      replanBtn.type = 'button';
      replanBtn.className = 'coach-replan-btn';
      replanBtn.title = '依目前盤面重新規劃步驟';
      replanBtn.textContent = '↻ 重算';
      replanBtn.addEventListener('click', () => {
        replanBtn.blur();
        this.callbacks.onReplanGuide();
      });

      nextHeader.append(nextLabel, replanBtn);
      nextBox.appendChild(nextHeader);

      // 步驟晶片列表：已完成打勾、當前步亮燈脈動、待按步排隊預覽
      const chipRow = document.createElement('div');
      chipRow.className = 'coach-step-chips';

      let simLive: LiveLayerState = { ...liveLayer };
      effectiveTokens.forEach((tok, idx) => {
        const isDone = idx < snap.stepIndex;
        const isCurrent = idx === snap.stepIndex;

        const req = getMoveLayerRequirement(tok, size);
        // 僅對「當前步及之後的步驟」計算是否需插入層深切換徽章
        let sw: ReturnType<typeof getLayerSwitchInstruction> = null;
        if (!isDone) {
          sw = getLayerSwitchInstruction(req, size, activeDevice, simLive);
          if (sw) {
            if (idx > 0) {
              const arrow = document.createElement('span');
              arrow.className = 'coach-step-arrow';
              arrow.textContent = '→';
              chipRow.appendChild(arrow);
            }
            const swChip = document.createElement('span');
            swChip.className = isCurrent
              ? 'coach-switch-chip is-current'
              : 'coach-switch-chip';
            swChip.textContent = sw.shortTag;
            swChip.title = sw.fullMessage;
            chipRow.appendChild(swChip);

            if (activeDevice === 'gamepad') {
              simLive = { ...simLive, gamepadDepth: req.depth, gamepadWide: req.wide };
            } else if (simLive.keyboardMode === 'notation') {
              simLive = { ...simLive, keyboardDepth: req.depth };
            }
          }
        }

        if (idx > 0 || sw) {
          const arrow = document.createElement('span');
          arrow.className = isDone ? 'coach-step-arrow is-done' : 'coach-step-arrow';
          arrow.textContent = '→';
          chipRow.appendChild(arrow);
        }

        const stepItems = buildFormulaButtonSteps(
          [tok],
          size,
          activeDevice,
          simLive,
          ctrlCtx.gamepadBindings,
          ctrlCtx.keyboardBindings,
        );
        const moveBtnText =
          stepItems.find((s) => s.kind === 'move')?.text ??
          (activeDevice === 'gamepad'
            ? formatGamepadButtonForMove(tok, ctrlCtx.gamepadBindings)
            : formatKeyboardKeyForMove(tok, ctrlCtx.keyboardMode, ctrlCtx.keyboardBindings));

        const chip = document.createElement('div');
        chip.className = [
          'coach-step-chip',
          isDone ? 'is-done' : '',
          isCurrent ? 'is-current' : '',
        ]
          .filter(Boolean)
          .join(' ');
        chip.title = `WCA：${tok}（需要：${req.label}）｜鍵盤：${formatKeyboardKeyForMove(tok, ctrlCtx.keyboardMode, ctrlCtx.keyboardBindings)}｜手把：${formatGamepadButtonForMove(tok, ctrlCtx.gamepadBindings)}`;

        const moveEl = document.createElement('span');
        moveEl.className = 'coach-step-move';
        moveEl.textContent = isDone
          ? `✓ ${formatDisplayToken(tok, displayMode, numericMap)}`
          : formatDisplayToken(tok, displayMode, numericMap);

        const keyEl = document.createElement('kbd');
        keyEl.className =
          activeDevice === 'gamepad' ? 'coach-step-key is-gp' : 'coach-step-key';
        appendControlLabelWithIcons(keyEl, moveBtnText);

        chip.append(moveEl, keyEl);
        chipRow.appendChild(chip);
      });

      nextBox.appendChild(chipRow);

      // 當前步為 180° 時的友善提示（按住 R2+面鍵 或 連按兩次面鍵 皆可完成！）
      const curCmd = snap.steps[snap.stepIndex];
      if (snap.mistake) {
        const errRow = document.createElement('div');
        errRow.className = 'coach-mistake-bar';
        const errText = document.createElement('span');
        const expLocal =
          currentStepTok ?? snap.mistake.expectedNotation;
        errText.textContent = `轉錯了！請先復原，本步應轉 ${formatDisplayToken(expLocal, displayMode, numericMap)}`;

        const errActions = document.createElement('div');
        errActions.className = 'coach-mistake-actions';

        const undoBtn = document.createElement('button');
        undoBtn.type = 'button';
        undoBtn.className = 'coach-layer-fix-btn';
        undoBtn.textContent = '↩ 復原這步';
        undoBtn.addEventListener('click', () => {
          undoBtn.blur();
          this.callbacks.onUndoMistake();
        });

        const resetPlanBtn = document.createElement('button');
        resetPlanBtn.type = 'button';
        resetPlanBtn.className = 'coach-replan-btn';
        resetPlanBtn.textContent = '重新規劃';
        resetPlanBtn.addEventListener('click', () => {
          resetPlanBtn.blur();
          this.callbacks.onReplanGuide();
        });

        errActions.append(undoBtn, resetPlanBtn);
        errRow.append(errText, errActions);
        nextBox.appendChild(errRow);
      } else if (curCmd && curCmd.turns === 2) {
        const halfNote = document.createElement('div');
        halfNote.className = snap.halfTurnPending
          ? 'coach-half-note is-active'
          : 'coach-half-note';
        const singleTok = currentStepTok ? currentStepTok.replace(/2'?$/, '') : '';
        const singleBtn = singleTok
          ? activeDevice === 'gamepad'
            ? formatGamepadButtonForMove(singleTok, ctrlCtx.gamepadBindings)
            : formatKeyboardKeyForMove(singleTok, ctrlCtx.keyboardMode, ctrlCtx.keyboardBindings)
          : '';
        if (snap.halfTurnPending) {
          halfNote.appendChild(document.createTextNode('已完成 90°（1/2）— 再按一次 '));
          appendControlLabelWithIcons(halfNote, singleBtn || '同方向');
          halfNote.appendChild(document.createTextNode(' 即可完成！'));
        } else {
          halfNote.appendChild(document.createTextNode('提示：180° 也可直接連按兩次 '));
          appendControlLabelWithIcons(halfNote, singleBtn || '同面鍵');
          halfNote.appendChild(document.createTextNode(' 完成'));
        }
        nextBox.appendChild(halfNote);
      }

      this.root.appendChild(nextBox);
    }

    // 白話指引
    const tip = document.createElement('p');
    tip.className = 'coach-tip';
    tip.textContent = advice.tip;
    this.root.appendChild(tip);

    // 推薦公式清單（同步附上含層深切換之完整按法步驟）
    if (advice.recommendedFormulas.length > 0) {
      const list = document.createElement('div');
      list.className = 'coach-formula-list';

      for (const formula of advice.recommendedFormulas) {
        const card = document.createElement('div');
        card.className = 'coach-formula-card';

        const topRow = document.createElement('div');
        topRow.className = 'coach-formula-top';

        const nameEl = document.createElement('span');
        nameEl.className = 'coach-formula-name';
        nameEl.textContent = formula.name;

        const openBtn = document.createElement('button');
        openBtn.type = 'button';
        openBtn.className = 'coach-learn-btn';
        openBtn.textContent = '看教學';
        openBtn.title = `開啟「${formula.name}」的 3D 動畫示範與跟隨練習`;
        openBtn.addEventListener('click', () => {
          openBtn.blur();
          this.callbacks.onOpenFormulaInTrainer(formula);
        });

        topRow.append(nameEl, openBtn);

        const seqEl = document.createElement('code');
        seqEl.className = 'coach-formula-seq tabular-nums';
        seqEl.textContent = formatDisplaySequence(formula.moves, displayMode, numericMap);
        if (displayMode !== 'wca') {
          seqEl.title = `WCA 記號：${formula.moves}`;
        }

        const tokens = formula.moves.trim().split(/\s+/).filter(Boolean);
        const btnSteps = buildFormulaButtonSteps(
          tokens,
          formula.size,
          activeDevice,
          liveLayer,
          ctrlCtx.gamepadBindings,
          ctrlCtx.keyboardBindings,
        );

        const btnGuide = document.createElement('div');
        btnGuide.className = 'coach-btn-guide';
        const guideTag = document.createElement('span');
        guideTag.className = 'coach-btn-guide-tag';
        guideTag.textContent = `${deviceIcon} 按法`;

        const guideSeq = document.createElement('span');
        guideSeq.className =
          activeDevice === 'gamepad' ? 'coach-btn-guide-seq is-gp' : 'coach-btn-guide-seq';

        btnSteps.forEach((step, idx) => {
          if (idx > 0) {
            guideSeq.appendChild(document.createTextNode(' → '));
          }
          if (step.kind === 'switch') {
            const swBadge = document.createElement('span');
            swBadge.className = 'coach-inline-switch';
            swBadge.textContent = step.text;
            guideSeq.appendChild(swBadge);
          } else {
            appendControlLabelWithIcons(guideSeq, step.text);
          }
        });

        btnGuide.append(guideTag, guideSeq);
        card.append(topRow, seqEl, btnGuide);
        list.appendChild(card);
      }

      this.root.appendChild(list);
    }

    // 底部快切設定區：預設收折成一行精簡摘要（流派 · 記號 · 按鍵 ⚙），點開才展開三排按鈕
    const footer = document.createElement('div');
    footer.className = 'coach-footer';

    const activeStyle = this.callbacks.getCoachStyle();
    const styleNameMap: Record<CoachStyle, string> = {
      beginner: '初階 LBL',
      intermediate: '中階 4LLL',
      advanced: '高階 CFOP',
    };
    const notationNameMap: Record<NotationDisplayMode, string> = {
      wca: '英文',
      chinese: '中文',
      numeric: '數字',
    };
    const ctrlNameMap: Record<ControlHintPreference, string> = {
      auto: ctrlCtx.gamepadConnected ? '自動(手把)' : '自動(鍵盤)',
      gamepad: '手把',
      keyboard: '鍵盤',
    };

    const summaryBtn = document.createElement('button');
    summaryBtn.type = 'button';
    summaryBtn.className = this.settingsExpanded
      ? 'coach-settings-summary is-open'
      : 'coach-settings-summary';
    summaryBtn.setAttribute('aria-expanded', String(this.settingsExpanded));
    summaryBtn.title = '展開／收合引導流派、記號與按鍵提示偏好';
    summaryBtn.innerHTML =
      `<span>${styleNameMap[activeStyle]} · ${notationNameMap[displayMode]} · ${ctrlNameMap[this.controlPref]}</span>` +
      `<span class="coach-settings-gear">${this.settingsExpanded ? '收合 ▴' : '⚙ 設定'}</span>`;
    summaryBtn.addEventListener('click', () => {
      summaryBtn.blur();
      this.settingsExpanded = !this.settingsExpanded;
      this.render();
    });
    footer.appendChild(summaryBtn);

    if (this.settingsExpanded) {
      const drawer = document.createElement('div');
      drawer.className = 'coach-settings-drawer';

      const styleRow = document.createElement('div');
      styleRow.className = 'coach-notation-bar';
      const styleLabel = document.createElement('span');
      styleLabel.className = 'coach-notation-label';
      styleLabel.textContent = '流派';
      styleRow.appendChild(styleLabel);

      const styleOpts: ReadonlyArray<{ id: CoachStyle; label: string; title: string }> = [
        { id: 'beginner', label: '初階', title: '極簡 LBL：頂層只用極少公式（拐角＋小魚＋Aa＋Ua）' },
        { id: 'intermediate', label: '中階', title: '4LLL 兩段頂層（7 OCLL + 2-look PLL）' },
        { id: 'advanced', label: '高階', title: 'CFOP 競速：自動偵測 F2L＋1-look OLL＋完整 21 條 PLL' },
      ];
      for (const s of styleOpts) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className =
          s.id === activeStyle ? 'coach-mode-btn is-active' : 'coach-mode-btn';
        btn.textContent = s.label;
        btn.title = s.title;
        btn.addEventListener('click', () => {
          btn.blur();
          this.callbacks.onCoachStyleChange(s.id);
        });
        styleRow.appendChild(btn);
      }

      const notationRow = document.createElement('div');
      notationRow.className = 'coach-notation-bar';
      const label = document.createElement('span');
      label.className = 'coach-notation-label';
      label.textContent = '記號';
      notationRow.appendChild(label);

      const modes: ReadonlyArray<{ id: NotationDisplayMode; label: string }> = [
        { id: 'wca', label: '英文' },
        { id: 'chinese', label: '中文' },
        { id: 'numeric', label: '數字' },
      ];
      for (const m of modes) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className =
          m.id === displayMode ? 'coach-mode-btn is-active' : 'coach-mode-btn';
        btn.textContent = m.label;
        btn.addEventListener('click', () => {
          btn.blur();
          this.callbacks.onNotationDisplayModeChange(m.id);
        });
        notationRow.appendChild(btn);
      }

      const ctrlRow = document.createElement('div');
      ctrlRow.className = 'coach-notation-bar';
      const ctrlLabel = document.createElement('span');
      ctrlLabel.className = 'coach-notation-label';
      ctrlLabel.textContent = '按鍵';
      ctrlRow.appendChild(ctrlLabel);

      const ctrlOpts: ReadonlyArray<{ id: ControlHintPreference; label: string }> = [
        { id: 'auto', label: ctrlCtx.gamepadConnected ? '自動(🎮)' : '自動(⌨)' },
        { id: 'gamepad', label: '🎮手把' },
        { id: 'keyboard', label: '⌨鍵盤' },
      ];
      for (const opt of ctrlOpts) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className =
          opt.id === this.controlPref ? 'coach-mode-btn is-active' : 'coach-mode-btn';
        btn.textContent = opt.label;
        btn.addEventListener('click', () => {
          btn.blur();
          this.controlPref = opt.id;
          saveControlHintPref(opt.id);
          this.render();
        });
        ctrlRow.appendChild(btn);
      }

      drawer.append(styleRow, notationRow, ctrlRow);
      footer.appendChild(drawer);
    }
    this.root.appendChild(footer);
  }
}
