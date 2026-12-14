import type { FaceColorMap } from '../core/AppearanceConfig';
import { getFaceCenterColor } from '../core/CubeCoach';
import type { CubeState } from '../core/CubeState';
import { formatElapsedMs, type GameSnapshot, type SolveSummary } from '../core/GameSession';
import type { CubeSize, FaceColor } from '../core/types';
import type { GamepadStatusSnapshot } from '../input/GamepadController';
import type { KeyboardMode } from '../input/KeyboardMapper';
import { normalToFaceInfo, type CameraCubeBasis } from '../scene/CameraRelativeMapper';

const FIRST_HINT_STORAGE_KEY = 'rubiks_cube_seen_drag_hint_v1';
const KB_MODE_STORAGE_KEY = 'rubiks_cube_kb_mode_v1';
const COLORBLIND_STORAGE_KEY = 'rubiks_cube_colorblind_v1';
const CELEBRATION_STORAGE_KEY = 'rubiks_cube_celebration_v1';

/** 安全讀取 localStorage，遇到損壞或停用時自動容錯不崩潰（SPEC §12 第 5 輪） */
function safeReadString(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function safeReadFlag(key: string): boolean {
  return safeReadString(key) === '1';
}

function safeWriteFlag(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // 忽略隱私模式或配額限制錯誤
  }
}

/** 讀取使用者上次儲存之鍵盤模式（損壞時安全退回記號模式） */
export function loadSavedKeyboardMode(): KeyboardMode {
  const raw = safeReadString(KB_MODE_STORAGE_KEY);
  if (raw === 'speed' || raw === 'custom') return raw;
  return 'notation';
}

export function saveKeyboardMode(mode: KeyboardMode): void {
  safeWriteFlag(KB_MODE_STORAGE_KEY, mode);
}

export function loadSavedColorblindMode(): boolean {
  return safeReadFlag(COLORBLIND_STORAGE_KEY);
}

export function saveColorblindMode(enabled: boolean): void {
  safeWriteFlag(COLORBLIND_STORAGE_KEY, enabled ? '1' : '0');
}

export function loadSavedCelebrationEnabled(): boolean {
  return safeReadString(CELEBRATION_STORAGE_KEY) !== '0';
}

export function saveCelebrationEnabled(enabled: boolean): void {
  safeWriteFlag(CELEBRATION_STORAGE_KEY, enabled ? '1' : '0');
}

/** 點擊後立即移除按鈕焦點，確保空白鍵永遠只觸發打亂／跳過（SPEC §12 第 3 輪） */
function blurOnClick(button: HTMLButtonElement, handler: () => void): void {
  button.addEventListener('click', () => {
    button.blur();
    handler();
  });
}

export interface SolvedStatsMeta {
  isNewBest: boolean;
  bestMs: number | null;
  ao5Ms: number | null;
}

export interface HudCallbacks {
  onSelectSize: (size: CubeSize) => void;
  onCycleSize: () => void;
  onScrambleClick: () => void;
  onFormulaClick: () => void;
  onToggleCoach: () => void;
  onToggleDirPad: () => void;
  onToggleNet: () => void;
  onStatsClick: () => void;
  onSettingsClick: () => void;
  onToggleColorblind: () => void;
  onToggleSound: () => void;
  onDownloadPoster: () => void;
  onWelcomeEnter: (action: 'play' | 'formula' | 'free') => void;
  onUndoClick: () => void;
  onRedoClick: () => void;
  onResetClick: () => void;
  onResumeClick: () => void;
  onToggleKeyboardMode: () => void;
  onToggleCameraRelative: () => void;
  onToggleBottomView: () => void;
  onFlipCubeUpsideDown: () => void;
  onResetCameraView: () => void;
}

/**
 * 畫面 HUD 與彈窗控制器（原生 DOM，零框架）：
 * - 頂部狀態列（尺寸切換 3/4/5、等寬計時、HTM 步數、打亂主 CTA、重設、說明）
 * - 打亂公式列與底部公式歷史列
 * - 首屏三入口（開始遊玩／學公式／操作說明）
 * - 首次一次性拖曳提示（localStorage 記憶）
 * - 還原完成彈窗、計時中二次確認彈窗、暫停遮罩、操作說明彈窗
 */
export class HudController {
  private readonly sizeButtons: HTMLButtonElement[];
  private readonly timerEl: HTMLElement;
  private readonly moveCountEl: HTMLElement;
  private readonly scrambleBtn: HTMLButtonElement;
  private readonly formulaBtn: HTMLButtonElement;
  private readonly coachBtn: HTMLButtonElement;
  private readonly dirPadBtn: HTMLButtonElement;
  private readonly netBtn: HTMLButtonElement;
  private readonly statsBtn: HTMLButtonElement;
  private readonly settingsBtn: HTMLButtonElement;
  private readonly colorblindBtn: HTMLButtonElement;
  private readonly soundBtn: HTMLButtonElement;
  private readonly undoBtn: HTMLButtonElement;
  private readonly redoBtn: HTMLButtonElement;
  private readonly resetBtn: HTMLButtonElement;
  private readonly helpBtn: HTMLButtonElement;
  private readonly viewBottomBtn: HTMLButtonElement;
  private readonly flipCubeBtn: HTMLButtonElement;
  private readonly viewResetBtn: HTMLButtonElement;
  private readonly kbModeBtn: HTMLButtonElement;
  private readonly camRelBtn: HTMLButtonElement;
  private readonly facingBadgeEl: HTMLElement;
  private readonly layerDepthBadgeEl: HTMLElement;
  private readonly gamepadStatusEl: HTMLElement;
  private readonly toastBannerEl: HTMLElement;
  private readonly assemblySkipHintEl: HTMLElement;
  private readonly scrambleBar: HTMLElement;
  private readonly scrambleTextEl: HTMLElement;
  private readonly historyListEl: HTMLElement;
  private readonly historyCountEl: HTMLElement;
  private readonly solvedBadgeEl: HTMLElement;
  private readonly firstDragHintEl: HTMLElement;

  // 首屏與各類彈窗
  private readonly welcomeOverlay: HTMLElement;
  private readonly welcomePlayBtn: HTMLButtonElement;
  private readonly welcomeFormulaBtn: HTMLButtonElement;
  private readonly welcomeHelpBtn: HTMLButtonElement;
  private readonly welcomeFreeBtn: HTMLButtonElement;
  private readonly welcomeNoticeEl: HTMLElement;

  private readonly solvedModal: HTMLElement;
  private readonly solvedNewBestEl: HTMLElement;
  private readonly solvedAssistedEl: HTMLElement;
  private readonly solvedSizeEl: HTMLElement;
  private readonly solvedTimeEl: HTMLElement;
  private readonly solvedMovesEl: HTMLElement;
  private readonly solvedScrambleEl: HTMLElement;
  private readonly solvedMetaStatsEl: HTMLElement;
  private readonly solvedAgainBtn: HTMLButtonElement;
  private readonly solvedPosterBtn: HTMLButtonElement;
  private readonly solvedOpenStatsBtn: HTMLButtonElement;
  private readonly solvedCloseBtn: HTMLButtonElement;

  private readonly confirmModal: HTMLElement;
  private readonly confirmTitleEl: HTMLElement;
  private readonly confirmDescEl: HTMLElement;
  private readonly confirmOkBtn: HTMLButtonElement;
  private readonly confirmCancelBtn: HTMLButtonElement;

  private readonly pauseOverlay: HTMLElement;
  private readonly pauseResumeBtn: HTMLButtonElement;

  private readonly gamepadMenuModal: HTMLElement;
  private readonly gpMenuResumeBtn: HTMLButtonElement;
  private readonly gpMenuScrambleBtn: HTMLButtonElement;
  private readonly gpMenuSizeBtn: HTMLButtonElement;
  private readonly gpMenuFormulaBtn: HTMLButtonElement;
  private readonly gpMenuStatsBtn: HTMLButtonElement;
  private readonly gpMenuSettingsBtn: HTMLButtonElement;
  private readonly gpMenuHelpBtn: HTMLButtonElement;
  private readonly gpMenuResetBtn: HTMLButtonElement;

  private readonly settingsModalBackdrop: HTMLElement;
  private readonly statsModalBackdrop: HTMLElement;
  private readonly helpModal: HTMLElement;
  private readonly helpCloseBtn: HTMLButtonElement;

  private confirmAction: (() => void) | null = null;
  private hasSeenDragHint: boolean;
  private toastTimer: number | null = null;
  private depthFlashTimer: number | null = null;
  private lastLayerDepthText = '';
  private menuFocusIndex = 0;
  private notationFormatter: (sequence: string) => string = (seq) => seq;
  private lastScrambleRaw = '';
  private lastSolvedScrambleRaw = '';
  private netPanelOpen = false;
  private dirPadPanelOpen = false;
  private activeLeftDockTab: 'net' | 'dirpad' = 'net';
  private leftDockEl: HTMLElement | null = null;
  private leftDockTabsEl: HTMLElement | null = null;
  private leftTabNetBtn: HTMLButtonElement | null = null;
  private leftTabDirPadBtn: HTMLButtonElement | null = null;
  private netCardEl: HTMLElement | null = null;
  private dirPadCardEl: HTMLElement | null = null;

  constructor(callbacks: HudCallbacks) {
    this.sizeButtons = Array.from(
      document.querySelectorAll<HTMLButtonElement>('[data-cube-size]'),
    );
    this.timerEl = this.requireEl('timer-display');
    this.moveCountEl = this.requireEl('hud-moves');
    this.scrambleBtn = this.requireEl<HTMLButtonElement>('btn-scramble');
    this.formulaBtn = this.requireEl<HTMLButtonElement>('btn-formula');
    this.coachBtn = this.requireEl<HTMLButtonElement>('btn-coach');
    this.dirPadBtn = this.requireEl<HTMLButtonElement>('btn-dirpad');
    this.netBtn = this.requireEl<HTMLButtonElement>('btn-net');
    this.statsBtn = this.requireEl<HTMLButtonElement>('btn-stats');
    this.settingsBtn = this.requireEl<HTMLButtonElement>('btn-settings');
    this.colorblindBtn = this.requireEl<HTMLButtonElement>('btn-colorblind');
    this.soundBtn = this.requireEl<HTMLButtonElement>('btn-sound');
    this.undoBtn = this.requireEl<HTMLButtonElement>('btn-undo');
    this.redoBtn = this.requireEl<HTMLButtonElement>('btn-redo');
    this.resetBtn = this.requireEl<HTMLButtonElement>('btn-reset');
    this.helpBtn = this.requireEl<HTMLButtonElement>('btn-help');
    this.viewBottomBtn = this.requireEl<HTMLButtonElement>('btn-view-bottom');
    this.flipCubeBtn = this.requireEl<HTMLButtonElement>('btn-flip-cube');
    this.viewResetBtn = this.requireEl<HTMLButtonElement>('btn-view-reset');
    this.kbModeBtn = this.requireEl<HTMLButtonElement>('btn-kb-mode');
    this.camRelBtn = this.requireEl<HTMLButtonElement>('btn-cam-rel');
    this.facingBadgeEl = this.requireEl('facing-badge');
    this.layerDepthBadgeEl = this.requireEl('layer-depth-badge');
    this.gamepadStatusEl = this.requireEl('gamepad-status');
    this.toastBannerEl = this.requireEl('toast-banner');
    this.assemblySkipHintEl = this.requireEl('assembly-skip-hint');
    this.scrambleBar = this.requireEl('scramble-bar');
    this.scrambleTextEl = this.requireEl('scramble-text');
    this.historyListEl = this.requireEl('history-list');
    this.historyCountEl = this.requireEl('move-count');
    this.solvedBadgeEl = this.requireEl('solved-badge');
    this.firstDragHintEl = this.requireEl('first-drag-hint');

    this.welcomeOverlay = this.requireEl('welcome-overlay');
    this.welcomePlayBtn = this.requireEl<HTMLButtonElement>('welcome-play');
    this.welcomeFormulaBtn = this.requireEl<HTMLButtonElement>('welcome-formula');
    this.welcomeHelpBtn = this.requireEl<HTMLButtonElement>('welcome-help');
    this.welcomeFreeBtn = this.requireEl<HTMLButtonElement>('welcome-free');
    this.welcomeNoticeEl = this.requireEl('welcome-notice');

    this.solvedModal = this.requireEl('solved-modal');
    this.solvedNewBestEl = this.requireEl('solved-new-best');
    this.solvedAssistedEl = this.requireEl('solved-assisted');
    this.solvedSizeEl = this.requireEl('solved-size');
    this.solvedTimeEl = this.requireEl('solved-time');
    this.solvedMovesEl = this.requireEl('solved-moves');
    this.solvedScrambleEl = this.requireEl('solved-scramble');
    this.solvedMetaStatsEl = this.requireEl('solved-meta-stats');
    this.solvedAgainBtn = this.requireEl<HTMLButtonElement>('solved-again');
    this.solvedPosterBtn = this.requireEl<HTMLButtonElement>('solved-poster');
    this.solvedOpenStatsBtn = this.requireEl<HTMLButtonElement>('solved-open-stats');
    this.solvedCloseBtn = this.requireEl<HTMLButtonElement>('solved-close');

    this.confirmModal = this.requireEl('confirm-modal');
    this.confirmTitleEl = this.requireEl('confirm-title');
    this.confirmDescEl = this.requireEl('confirm-desc');
    this.confirmOkBtn = this.requireEl<HTMLButtonElement>('confirm-ok');
    this.confirmCancelBtn = this.requireEl<HTMLButtonElement>('confirm-cancel');

    this.pauseOverlay = this.requireEl('pause-overlay');
    this.pauseResumeBtn = this.requireEl<HTMLButtonElement>('pause-resume');

    this.gamepadMenuModal = this.requireEl('gamepad-menu-modal');
    this.gpMenuResumeBtn = this.requireEl<HTMLButtonElement>('gp-menu-resume');
    this.gpMenuScrambleBtn = this.requireEl<HTMLButtonElement>('gp-menu-scramble');
    this.gpMenuSizeBtn = this.requireEl<HTMLButtonElement>('gp-menu-size');
    this.gpMenuFormulaBtn = this.requireEl<HTMLButtonElement>('gp-menu-formula');
    this.gpMenuStatsBtn = this.requireEl<HTMLButtonElement>('gp-menu-stats');
    this.gpMenuSettingsBtn = this.requireEl<HTMLButtonElement>('gp-menu-settings');
    this.gpMenuHelpBtn = this.requireEl<HTMLButtonElement>('gp-menu-help');
    this.gpMenuResetBtn = this.requireEl<HTMLButtonElement>('gp-menu-reset');

    this.settingsModalBackdrop = this.requireEl('settings-modal');
    this.statsModalBackdrop = this.requireEl('stats-modal');
    this.helpModal = this.requireEl('help-modal');
    this.helpCloseBtn = this.requireEl<HTMLButtonElement>('help-close');

    this.hasSeenDragHint = safeReadFlag(FIRST_HINT_STORAGE_KEY);
    if (this.hasSeenDragHint) {
      this.firstDragHintEl.classList.add('is-hidden');
    }

    this.bindEvents(callbacks);
    this.syncHistory([], true, false, false);
  }

  private requireEl<T extends HTMLElement = HTMLElement>(id: string): T {
    const el = document.getElementById(id);
    if (!el) throw new Error(`找不到必要的介面元素 #${id}`);
    return el as T;
  }

  private bindEvents(callbacks: HudCallbacks): void {
    for (const btn of this.sizeButtons) {
      blurOnClick(btn, () => {
        const raw = Number.parseInt(btn.dataset.cubeSize ?? '3', 10);
        if (raw === 3 || raw === 4 || raw === 5) {
          callbacks.onSelectSize(raw);
        }
      });
    }

    blurOnClick(this.scrambleBtn, () => {
      this.closeWelcome();
      this.closeSolvedModal();
      callbacks.onScrambleClick();
    });

    blurOnClick(this.formulaBtn, () => {
      this.closeWelcome();
      this.closeSolvedModal();
      callbacks.onFormulaClick();
    });

    blurOnClick(this.coachBtn, () => callbacks.onToggleCoach());
    blurOnClick(this.dirPadBtn, () => callbacks.onToggleDirPad());
    blurOnClick(this.netBtn, () => callbacks.onToggleNet());

    blurOnClick(this.statsBtn, () => {
      this.closeWelcome();
      this.closeSolvedModal();
      callbacks.onStatsClick();
    });

    blurOnClick(this.settingsBtn, () => {
      this.closeWelcome();
      this.closeSolvedModal();
      callbacks.onSettingsClick();
    });

    blurOnClick(this.colorblindBtn, () => callbacks.onToggleColorblind());
    blurOnClick(this.soundBtn, () => callbacks.onToggleSound());
    blurOnClick(this.viewBottomBtn, () => callbacks.onToggleBottomView());
    blurOnClick(this.flipCubeBtn, () => callbacks.onFlipCubeUpsideDown());
    blurOnClick(this.viewResetBtn, () => callbacks.onResetCameraView());

    blurOnClick(this.undoBtn, () => callbacks.onUndoClick());
    blurOnClick(this.redoBtn, () => callbacks.onRedoClick());

    blurOnClick(this.resetBtn, () => {
      this.closeSolvedModal();
      callbacks.onResetClick();
    });

    blurOnClick(this.helpBtn, () => this.openHelpModal());
    blurOnClick(this.kbModeBtn, () => callbacks.onToggleKeyboardMode());
    blurOnClick(this.camRelBtn, () => callbacks.onToggleCameraRelative());

    // 窄螢幕（手機版）底部抽屜（Bottom Sheet）選單開關
    const mobileMenuBtn = document.getElementById('btn-mobile-menu') as HTMLButtonElement | null;
    const mobileSheetCloseBtn = document.getElementById(
      'btn-mobile-sheet-close',
    ) as HTMLButtonElement | null;
    const mobileBackdrop = document.getElementById('mobile-sheet-backdrop');
    const topBarEl = document.querySelector<HTMLElement>('.top-bar');
    const topActionsEl = document.getElementById('top-actions-bar');
    if (mobileMenuBtn && topBarEl) {
      const setMobileMenuOpen = (open: boolean): void => {
        topBarEl.classList.toggle('is-mobile-menu-open', open);
        document.body.classList.toggle('is-mobile-sheet-open', open);
        mobileBackdrop?.classList.toggle('is-hidden', !open);
        mobileMenuBtn.setAttribute('aria-expanded', String(open));
        mobileMenuBtn.textContent = open ? '收合 ▴' : '選單 ▾';
      };
      blurOnClick(mobileMenuBtn, () => {
        setMobileMenuOpen(!topBarEl.classList.contains('is-mobile-menu-open'));
      });
      if (mobileSheetCloseBtn) {
        blurOnClick(mobileSheetCloseBtn, () => setMobileMenuOpen(false));
      }
      mobileBackdrop?.addEventListener('click', () => setMobileMenuOpen(false));
      if (topActionsEl) {
        topActionsEl.addEventListener('click', (e) => {
          const btn = (e.target as HTMLElement | null)?.closest('button');
          if (
            btn &&
            btn !== mobileMenuBtn &&
            btn !== mobileSheetCloseBtn &&
            topBarEl.classList.contains('is-mobile-menu-open')
          ) {
            setMobileMenuOpen(false);
          }
        });
      }
    }

    // 左側雙面板：桌面版自動緊湊同時顯示；手機版以頁籤單卡切換避免爆版
    this.leftDockEl = document.getElementById('left-dock');
    this.leftDockTabsEl = document.getElementById('left-dock-tabs');
    this.leftTabNetBtn = document.getElementById('left-tab-net') as HTMLButtonElement | null;
    this.leftTabDirPadBtn = document.getElementById('left-tab-dirpad') as HTMLButtonElement | null;
    this.netCardEl = document.getElementById('net-card');
    this.dirPadCardEl = document.getElementById('direction-pad');
    if (this.leftTabNetBtn) {
      blurOnClick(this.leftTabNetBtn, () => {
        this.activeLeftDockTab = 'net';
        this.refreshLeftDockTabs();
      });
    }
    if (this.leftTabDirPadBtn) {
      blurOnClick(this.leftTabDirPadBtn, () => {
        this.activeLeftDockTab = 'dirpad';
        this.refreshLeftDockTabs();
      });
    }

    // 活體封面三入口：改由主流程一鏡到底運鏡＋組裝動畫銜接
    blurOnClick(this.welcomePlayBtn, () => {
      callbacks.onWelcomeEnter('play');
    });

    blurOnClick(this.welcomeFormulaBtn, () => {
      this.welcomeNoticeEl.classList.add('is-hidden');
      callbacks.onWelcomeEnter('formula');
    });

    blurOnClick(this.welcomeHelpBtn, () => {
      this.openHelpModal();
    });

    blurOnClick(this.welcomeFreeBtn, () => {
      callbacks.onWelcomeEnter('free');
    });

    // 完成彈窗
    blurOnClick(this.solvedAgainBtn, () => {
      this.closeSolvedModal();
      callbacks.onScrambleClick();
    });
    blurOnClick(this.solvedPosterBtn, () => {
      callbacks.onDownloadPoster();
    });
    blurOnClick(this.solvedOpenStatsBtn, () => {
      this.closeSolvedModal();
      callbacks.onStatsClick();
    });
    blurOnClick(this.solvedCloseBtn, () => this.closeSolvedModal());

    // 二次確認彈窗
    blurOnClick(this.confirmOkBtn, () => {
      const action = this.confirmAction;
      this.closeConfirmModal();
      action?.();
    });
    blurOnClick(this.confirmCancelBtn, () => this.closeConfirmModal());

    // 暫停遮罩
    blurOnClick(this.pauseResumeBtn, () => callbacks.onResumeClick());

    // 手把快捷選單
    blurOnClick(this.gpMenuResumeBtn, () => this.closeGamepadMenu());
    blurOnClick(this.gpMenuScrambleBtn, () => {
      this.closeGamepadMenu();
      callbacks.onScrambleClick();
    });
    blurOnClick(this.gpMenuSizeBtn, () => {
      this.closeGamepadMenu();
      callbacks.onCycleSize();
    });
    blurOnClick(this.gpMenuFormulaBtn, () => {
      this.closeGamepadMenu();
      callbacks.onFormulaClick();
    });
    blurOnClick(this.gpMenuStatsBtn, () => {
      this.closeGamepadMenu();
      callbacks.onStatsClick();
    });
    blurOnClick(this.gpMenuSettingsBtn, () => {
      this.closeGamepadMenu();
      callbacks.onSettingsClick();
    });
    blurOnClick(this.gpMenuHelpBtn, () => {
      this.closeGamepadMenu();
      this.openHelpModal();
    });
    blurOnClick(this.gpMenuResetBtn, () => {
      this.closeGamepadMenu();
      callbacks.onResetClick();
    });
    this.gamepadMenuModal.addEventListener('click', (e) => {
      if (e.target === this.gamepadMenuModal) this.closeGamepadMenu();
    });

    // 操作說明彈窗
    blurOnClick(this.helpCloseBtn, () => this.closeHelpModal());
    this.helpModal.addEventListener('click', (e) => {
      if (e.target === this.helpModal) this.closeHelpModal();
    });
  }

  /** 是否有會阻擋遊戲輸入的彈窗開啟中 */
  public isBlockingModalOpen(): boolean {
    return (
      !this.welcomeOverlay.classList.contains('is-hidden') ||
      !this.confirmModal.classList.contains('is-hidden') ||
      !this.helpModal.classList.contains('is-hidden') ||
      !this.solvedModal.classList.contains('is-hidden') ||
      !this.gamepadMenuModal.classList.contains('is-hidden') ||
      !this.statsModalBackdrop.classList.contains('is-hidden') ||
      !this.settingsModalBackdrop.classList.contains('is-hidden')
    );
  }

  /** 供手把判斷目前是否應進入選單導航模式（含暫停遮罩與所有彈窗） */
  public isMenuNavigationActive(): boolean {
    return (
      this.isBlockingModalOpen() ||
      !this.pauseOverlay.classList.contains('is-hidden')
    );
  }

  /** 取得目前最上層開啟中的彈窗／遮罩（依優先順序） */
  private getTopActiveMenuModal(): HTMLElement | null {
    const ordered = [
      this.confirmModal,
      this.helpModal,
      this.settingsModalBackdrop,
      this.statsModalBackdrop,
      this.gamepadMenuModal,
      this.pauseOverlay,
      this.solvedModal,
      this.welcomeOverlay,
    ];
    for (const modal of ordered) {
      if (!modal.classList.contains('is-hidden')) return modal;
    }
    return null;
  }

  private clearGamepadFocusHighlights(): void {
    document.querySelectorAll('.is-gamepad-focus').forEach((el) => {
      el.classList.remove('is-gamepad-focus');
    });
  }

  /** 手把選單模式：十字鍵在最上層彈窗按鈕間移動焦點（SPEC §12 第 3 輪） */
  public navigateActiveMenu(direction: 'prev' | 'next'): void {
    const modal = this.getTopActiveMenuModal();
    if (!modal) return;
    const buttons = Array.from(
      modal.querySelectorAll<HTMLButtonElement>('button:not(:disabled)'),
    ).filter((btn) => !btn.classList.contains('is-hidden'));
    if (buttons.length === 0) return;

    const currentHighlighted = buttons.findIndex((b) =>
      b.classList.contains('is-gamepad-focus'),
    );
    if (currentHighlighted === -1) {
      this.menuFocusIndex = direction === 'next' ? 0 : buttons.length - 1;
    } else {
      this.menuFocusIndex =
        direction === 'next'
          ? (currentHighlighted + 1) % buttons.length
          : (currentHighlighted - 1 + buttons.length) % buttons.length;
    }

    this.clearGamepadFocusHighlights();
    buttons[this.menuFocusIndex].classList.add('is-gamepad-focus');
  }

  /** 手把選單模式：✕ 確認觸發目前高亮按鈕 */
  public confirmActiveMenu(): void {
    const modal = this.getTopActiveMenuModal();
    if (!modal) return;
    const buttons = Array.from(
      modal.querySelectorAll<HTMLButtonElement>('button:not(:disabled)'),
    ).filter((btn) => !btn.classList.contains('is-hidden'));
    if (buttons.length === 0) return;

    const target =
      buttons.find((b) => b.classList.contains('is-gamepad-focus')) ?? buttons[0];
    this.clearGamepadFocusHighlights();
    target.click();
  }

  public openGamepadMenu(): void {
    this.gamepadMenuModal.classList.remove('is-hidden');
    this.menuFocusIndex = 0;
    this.navigateActiveMenu('next');
  }

  public closeGamepadMenu(): void {
    this.gamepadMenuModal.classList.add('is-hidden');
    this.clearGamepadFocusHighlights();
  }

  /** 顯示輕量 Toast 通知（例如手把斷線提示，3.2 秒後自動淡出、不阻擋遊戲） */
  public showToast(message: string, durationMs = 3200): void {
    this.toastBannerEl.textContent = message;
    this.toastBannerEl.classList.remove('is-hidden');
    if (this.toastTimer !== null) {
      window.clearTimeout(this.toastTimer);
    }
    this.toastTimer = window.setTimeout(() => {
      this.toastTimer = null;
      this.toastBannerEl.classList.add('is-hidden');
    }, durationMs);
  }

  /** 同步手把連線狀態、模式與層深（未連接時隱藏，hot-plug 才顯示） */
  public syncGamepadStatus(status: GamepadStatusSnapshot): void {
    if (!status.connected) {
      this.gamepadStatusEl.classList.add('is-hidden');
      this.clearGamepadFocusHighlights();
      return;
    }

    this.gamepadStatusEl.classList.remove('is-hidden');
    this.gamepadStatusEl.classList.toggle('is-menu', status.mode === 'menu');
    const modeLabel = status.mode === 'menu' ? '選單模式' : '遊戲模式';
    const rawHint = status.usedSonyRawRemap ? '·BT' : '';
    this.gamepadStatusEl.textContent = `${status.name}${rawHint}｜${modeLabel}｜層深 ${status.layerLabel}`;
  }

  /** 按 Esc 或手把 ○ 時依優先順序關閉彈窗；若無彈窗回傳 false 交給暫停邏輯處理 */
  public closeTopModalOnEscape(): boolean {
    if (!this.confirmModal.classList.contains('is-hidden')) {
      this.closeConfirmModal();
      this.clearGamepadFocusHighlights();
      return true;
    }
    if (!this.helpModal.classList.contains('is-hidden')) {
      this.closeHelpModal();
      this.clearGamepadFocusHighlights();
      return true;
    }
    if (!this.settingsModalBackdrop.classList.contains('is-hidden')) {
      this.settingsModalBackdrop.classList.add('is-hidden');
      this.clearGamepadFocusHighlights();
      return true;
    }
    if (!this.statsModalBackdrop.classList.contains('is-hidden')) {
      this.statsModalBackdrop.classList.add('is-hidden');
      this.clearGamepadFocusHighlights();
      return true;
    }
    if (!this.gamepadMenuModal.classList.contains('is-hidden')) {
      this.closeGamepadMenu();
      return true;
    }
    if (!this.solvedModal.classList.contains('is-hidden')) {
      this.closeSolvedModal();
      this.clearGamepadFocusHighlights();
      return true;
    }
    if (!this.welcomeOverlay.classList.contains('is-hidden')) {
      this.closeWelcome();
      this.clearGamepadFocusHighlights();
      return true;
    }
    return false;
  }

  public closeWelcome(): void {
    this.welcomeOverlay.classList.add('is-leaving');
    window.setTimeout(() => {
      this.welcomeOverlay.classList.add('is-hidden');
      this.welcomeOverlay.classList.remove('is-leaving');
    }, 320);
  }

  /** 立即隱藏封面（無淡出延遲，供 Esc 等快速操作使用） */
  public closeWelcomeImmediate(): void {
    this.welcomeOverlay.classList.add('is-hidden');
    this.welcomeOverlay.classList.remove('is-leaving');
  }

  /** 切換活體封面模式（隱藏周邊 HUD 讓右側 3D 方塊乾淨展示） */
  public setCoverMode(inCover: boolean): void {
    document.body.classList.toggle('is-cover-mode', inCover);
  }

  /** 組裝動畫完成時依序滑入淡顯各 HUD 區塊（每塊間隔 60ms） */
  public playHudStaggerEntrance(): void {
    document.body.classList.remove('is-cover-mode');
    document.body.classList.add('is-hud-entering');
    window.setTimeout(() => {
      document.body.classList.remove('is-hud-entering');
    }, 650);
  }

  /** 顯示／隱藏開局組裝動畫的跳過提示條 */
  public setAssemblySkipVisible(visible: boolean): void {
    this.assemblySkipHintEl.classList.toggle('is-hidden', !visible);
  }

  /** 還原瞬間計時器轉翠綠並微放大彈跳 */
  public triggerTimerSolvedPop(): void {
    this.timerEl.classList.remove('is-solved-pop');
    void this.timerEl.offsetWidth;
    this.timerEl.classList.add('is-solved-pop');
  }

  /** 同步頂部音效開關圖示與狀態 */
  public syncSoundButton(enabled: boolean): void {
    this.soundBtn.classList.toggle('is-active-mode', enabled);
    this.soundBtn.setAttribute('aria-pressed', String(enabled));
    this.soundBtn.title = enabled ? '磁力音效：已開啟（點擊靜音）' : '磁力音效：已靜音（點擊開啟）';
    this.soundBtn.querySelector('.sound-ico-on')?.classList.toggle('is-hidden', !enabled);
    this.soundBtn.querySelector('.sound-ico-off')?.classList.toggle('is-hidden', enabled);
    const labelEl = this.soundBtn.querySelector('.btn-icon-label');
    if (labelEl) {
      labelEl.textContent = enabled ? '音效：開' : '音效：關';
    }
  }

  public openHelpModal(): void {
    this.helpModal.classList.remove('is-hidden');
  }

  public closeHelpModal(): void {
    this.helpModal.classList.add('is-hidden');
  }

  /** 顯示計時中 Reset / 換尺寸二次確認彈窗（SPEC §12 第 3 輪） */
  public openConfirmModal(title: string, description: string, onConfirm: () => void): void {
    this.confirmTitleEl.textContent = title;
    this.confirmDescEl.textContent = description;
    this.confirmAction = onConfirm;
    this.confirmModal.classList.remove('is-hidden');
  }

  public closeConfirmModal(): void {
    this.confirmAction = null;
    this.confirmModal.classList.add('is-hidden');
  }

  /** 更新色盲友善模式、2D 展開圖與 18 方向操控盤按鈕狀態（保留內嵌 SVG 圖示） */
  public syncColorblindButton(enabled: boolean): void {
    this.colorblindBtn.classList.toggle('is-active-mode', enabled);
    this.colorblindBtn.setAttribute('aria-pressed', String(enabled));
    this.colorblindBtn.title = enabled
      ? '色盲友善標記：已開啟（點擊關閉）'
      : '色盲友善標記（貼紙加上 U/D/F/B/R/L 字母與幾何圖騰）';
    const labelEl = this.colorblindBtn.querySelector('.btn-icon-label');
    if (labelEl) {
      labelEl.textContent = enabled ? '色盲：開' : '色盲標記';
    }
  }

  public syncNetButton(visible: boolean): void {
    this.netBtn.classList.toggle('is-active-mode', visible);
    this.netBtn.setAttribute('aria-pressed', String(visible));
    if (visible && !this.netPanelOpen) {
      this.activeLeftDockTab = 'net';
    }
    this.netPanelOpen = visible;
    this.refreshLeftDockTabs();
  }

  public syncDirPadButton(visible: boolean): void {
    this.dirPadBtn.classList.toggle('is-active-mode', visible);
    this.dirPadBtn.setAttribute('aria-pressed', String(visible));
    if (visible && !this.dirPadPanelOpen) {
      this.activeLeftDockTab = 'dirpad';
    }
    this.dirPadPanelOpen = visible;
    this.refreshLeftDockTabs();
  }

  private refreshLeftDockTabs(): void {
    const bothOpen = this.netPanelOpen && this.dirPadPanelOpen;
    this.leftDockEl?.classList.toggle('has-both-panels', bothOpen);
    this.leftDockTabsEl?.classList.toggle('is-hidden', !bothOpen);
    if (bothOpen) {
      const showNet = this.activeLeftDockTab === 'net';
      this.leftTabNetBtn?.classList.toggle('is-active', showNet);
      this.leftTabNetBtn?.setAttribute('aria-selected', String(showNet));
      this.leftTabDirPadBtn?.classList.toggle('is-active', !showNet);
      this.leftTabDirPadBtn?.setAttribute('aria-selected', String(!showNet));
      this.netCardEl?.classList.toggle('is-dock-tab-hidden', !showNet);
      this.dirPadCardEl?.classList.toggle('is-dock-tab-hidden', showNet);
    } else {
      this.netCardEl?.classList.remove('is-dock-tab-hidden');
      this.dirPadCardEl?.classList.remove('is-dock-tab-hidden');
    }
  }

  public syncCoachButton(visible: boolean): void {
    this.coachBtn.classList.toggle('is-active-mode', visible);
    this.coachBtn.setAttribute('aria-pressed', String(visible));
  }

  /** 設定全站記號轉換函式（WCA / 中文方向 / 自訂數字），並即時刷新打亂列與完成彈窗文字 */
  public setNotationFormatter(formatter: (sequence: string) => string): void {
    this.notationFormatter = formatter;
    if (this.lastScrambleRaw) {
      const formatted = this.notationFormatter(this.lastScrambleRaw);
      this.scrambleTextEl.textContent = formatted;
      this.scrambleTextEl.title =
        formatted !== this.lastScrambleRaw ? `WCA：${this.lastScrambleRaw}` : '';
    }
    if (this.lastSolvedScrambleRaw) {
      const formatted = this.notationFormatter(this.lastSolvedScrambleRaw);
      this.solvedScrambleEl.textContent = formatted;
      this.solvedScrambleEl.title =
        formatted !== this.lastSolvedScrambleRaw ? `WCA：${this.lastSolvedScrambleRaw}` : '';
    }
  }

  /** 同步「面向自己（視角跟隨）」開關與即時眼前正面／上面／右面色點（奇數階讀取實際中心色） */
  public syncCameraRelative(
    enabled: boolean,
    basis: CameraCubeBasis,
    faceColors: FaceColorMap,
    state?: CubeState,
  ): void {
    this.camRelBtn.classList.toggle('is-speed', enabled);
    this.camRelBtn.textContent = enabled ? '面向自己：開' : '面向自己：關';
    this.facingBadgeEl.classList.toggle('is-hidden', !enabled);

    const colorZh: Record<FaceColor, string> = {
      white: '白',
      yellow: '黃',
      green: '綠',
      blue: '藍',
      red: '紅',
      orange: '橙',
    };
    const resolveInfo = (v: CameraCubeBasis['viewFront']) => {
      const base = normalToFaceInfo(v);
      const liveColor = state ? getFaceCenterColor(state, base.face) : null;
      const colorKey = liveColor ?? base.colorKey;
      return { colorKey, zhName: colorZh[colorKey] };
    };

    const f = resolveInfo(basis.viewFront);
    const u = resolveInfo(basis.viewUp);
    const r = resolveInfo(basis.viewRight);
    this.facingBadgeEl.innerHTML =
      `<span>正面 <i class="facing-dot" style="background:${faceColors[f.colorKey]}"></i>${f.zhName}</span>` +
      `<span>上 <i class="facing-dot" style="background:${faceColors[u.colorKey]}"></i>${u.zhName}</span>` +
      `<span>右 <i class="facing-dot" style="background:${faceColors[r.colorKey]}"></i>${r.zhName}</span>`;
  }

  public syncBottomViewButton(isBottom: boolean): void {
    this.viewBottomBtn.classList.toggle('is-active', isBottom);
    this.viewBottomBtn.textContent = isBottom ? '↕ 看頂面' : '↕ 看底面';
  }

  /** 顯示還原完成祝賀視窗（含最佳紀錄與 ao5 摘要） */
  public showSolvedModal(summary: SolveSummary, statsMeta?: SolvedStatsMeta): void {
    this.solvedNewBestEl.classList.toggle('is-hidden', !(statsMeta?.isNewBest ?? false));
    this.solvedAssistedEl.classList.toggle('is-hidden', !summary.assisted);
    this.solvedSizeEl.textContent = `${summary.size}×${summary.size}`;
    this.solvedTimeEl.textContent = formatElapsedMs(summary.elapsedMs);
    this.solvedMovesEl.textContent = `${summary.moves} 步 (HTM)`;
    this.lastSolvedScrambleRaw = summary.scrambleNotation || '';
    const formattedSolvedScramble = this.lastSolvedScrambleRaw
      ? this.notationFormatter(this.lastSolvedScrambleRaw)
      : '—';
    this.solvedScrambleEl.textContent = formattedSolvedScramble;
    this.solvedScrambleEl.title =
      this.lastSolvedScrambleRaw && formattedSolvedScramble !== this.lastSolvedScrambleRaw
        ? `WCA：${this.lastSolvedScrambleRaw}`
        : '';

    if (statsMeta) {
      this.solvedMetaStatsEl.textContent = `目前 ${summary.size}×${summary.size} 最佳：${formatElapsedMs(statsMeta.bestMs)}　｜　ao5：${formatElapsedMs(statsMeta.ao5Ms)}`;
      this.solvedMetaStatsEl.classList.remove('is-hidden');
    } else {
      this.solvedMetaStatsEl.classList.add('is-hidden');
    }
    this.solvedModal.classList.remove('is-hidden');
  }

  public closeSolvedModal(): void {
    this.solvedModal.classList.add('is-hidden');
  }

  /** 玩家首次成功轉層後永久隱藏一次性拖曳提示（SPEC §12 第 1 輪） */
  public markFirstInteractionDone(): void {
    if (this.hasSeenDragHint) return;
    this.hasSeenDragHint = true;
    this.firstDragHintEl.classList.add('is-hidden');
    safeWriteFlag(FIRST_HINT_STORAGE_KEY, '1');
  }

  /** 每幀僅更新計時器數字（避免 60fps 重複更動其他 DOM 節點） */
  public updateTimer(elapsedMs: number | null): void {
    this.timerEl.textContent = formatElapsedMs(elapsedMs);
  }

  /** 同步狀態變更時的計時、步數、尺寸高亮、打亂列與暫停遮罩 */
  public syncSession(snapshot: GameSnapshot): void {
    this.timerEl.textContent = formatElapsedMs(snapshot.elapsedMs);
    this.timerEl.dataset.phase = snapshot.phase;
    this.moveCountEl.textContent = snapshot.phase === 'IDLE' ? '—' : `${snapshot.moves}`;
    this.moveCountEl.title =
      snapshot.phase === 'IDLE' ? '按「打亂」開局後開始計算 HTM 步數' : '';

    // 尺寸切換按鈕高亮
    for (const btn of this.sizeButtons) {
      const btnSize = Number.parseInt(btn.dataset.cubeSize ?? '3', 10);
      const active = btnSize === snapshot.size;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
    }

    // 打亂中提示玩家再按一次即可跳過
    if (snapshot.phase === 'SCRAMBLING') {
      this.scrambleBtn.textContent = '跳過打亂';
    } else {
      this.scrambleBtn.textContent = '打亂';
    }

    // 打亂公式列（依使用者記號模式即時轉換為 WCA / 中文 / 數字）
    this.lastScrambleRaw = snapshot.scrambleNotation || '';
    if (this.lastScrambleRaw) {
      const formatted = this.notationFormatter(this.lastScrambleRaw);
      this.scrambleTextEl.textContent = formatted;
      this.scrambleTextEl.title =
        formatted !== this.lastScrambleRaw ? `WCA：${this.lastScrambleRaw}` : '';
      this.scrambleBar.classList.remove('is-hidden');
    } else {
      this.scrambleBar.classList.add('is-hidden');
    }

    // 暫停遮罩
    this.pauseOverlay.classList.toggle('is-hidden', snapshot.phase !== 'PAUSED');
  }

  /** 切換教學模式時更新頂部按鈕狀態並隔離自由模式按鈕（保留內嵌 SVG 圖示） */
  public setTeachingModeActive(active: boolean): void {
    document.body.classList.toggle('is-teaching-mode', active);
    this.formulaBtn.classList.toggle('is-active-mode', active);
    const labelEl = this.formulaBtn.querySelector('.btn-label');
    if (labelEl) {
      labelEl.textContent = active ? '回自由遊玩' : '學公式';
    } else {
      this.formulaBtn.textContent = active ? '回自由遊玩' : '學公式';
    }
    this.scrambleBtn.disabled = active;
    this.resetBtn.disabled = active;
    for (const btn of this.sizeButtons) {
      btn.disabled = active;
    }
    if (active) {
      this.undoBtn.disabled = true;
      this.redoBtn.disabled = true;
    }
  }

  /** 同步鍵盤模式與層深度／寬層指示（記號與自訂模式皆顯示） */
  public syncKeyboardStatus(
    mode: KeyboardMode,
    layerDepth: number,
    size: CubeSize,
    layerWide = false,
  ): void {
    const isNotation = mode === 'notation';
    const showLayerBadge = mode === 'notation' || mode === 'custom';
    this.kbModeBtn.textContent =
      mode === 'custom'
        ? '鍵盤：自訂'
        : mode === 'speed'
          ? '鍵盤：競速 (csTimer)'
          : '鍵盤：記號';
    this.kbModeBtn.classList.toggle('is-speed', !isNotation);

    this.layerDepthBadgeEl.classList.toggle('is-hidden', !showLayerBadge);
    let nextText: string;
    if (layerWide) {
      nextText = layerDepth >= 3 ? '層深：3寬層 (3Rw)' : '層深：寬層 (Rw)';
    } else {
      const label =
        layerDepth === 1
          ? '外層'
          : size === 3 || (size === 5 && layerDepth === 3)
            ? '中層'
            : '內層';
      nextText = `層深：${layerDepth}（${label}）`;
    }
    const changed = this.lastLayerDepthText !== '' && this.lastLayerDepthText !== nextText;
    this.lastLayerDepthText = nextText;
    this.layerDepthBadgeEl.textContent = nextText;

    if (changed && showLayerBadge) {
      this.layerDepthBadgeEl.classList.add('is-flash');
      if (this.depthFlashTimer !== null) window.clearTimeout(this.depthFlashTimer);
      this.depthFlashTimer = window.setTimeout(() => {
        this.depthFlashTimer = null;
        this.layerDepthBadgeEl.classList.remove('is-flash');
      }, 420);
    }
  }

  /** 同步底部公式歷史列與 Undo/Redo 按鈕可用狀態 */
  public syncHistory(
    playerNotations: readonly string[],
    isSolved: boolean,
    canUndo: boolean,
    canRedo: boolean,
  ): void {
    this.undoBtn.disabled = !canUndo;
    this.redoBtn.disabled = !canRedo;
    this.historyCountEl.textContent = `${playerNotations.length} 步`;
    this.updateSolvedBadge(isSolved);

    this.historyListEl.replaceChildren();
    if (playerNotations.length === 0) {
      const empty = document.createElement('span');
      empty.className = 'history-empty';
      const isNarrow = window.innerWidth <= 768;
      if (isNarrow) {
        empty.textContent = canUndo
          ? '滑動貼紙還原，或點選單復原'
          : '點「打亂」或滑動貼紙試轉';
      } else {
        empty.textContent = canUndo
          ? '開始還原，或按 Ctrl+Z / Backspace 退回'
          : '按空白鍵打亂開局，或拖曳貼紙自由試轉';
      }
      this.historyListEl.appendChild(empty);
      return;
    }

    const fragment = document.createDocumentFragment();
    const lastIdx = playerNotations.length - 1;
    playerNotations.forEach((notation, idx) => {
      const chip = document.createElement('span');
      chip.className = idx === lastIdx ? 'history-token is-latest' : 'history-token';
      chip.textContent = notation;
      fragment.appendChild(chip);
    });
    this.historyListEl.appendChild(fragment);
    this.historyListEl.scrollLeft = this.historyListEl.scrollWidth;
  }

  public updateSolvedBadge(isSolved: boolean): void {
    this.solvedBadgeEl.textContent = isSolved ? '已還原' : '轉動中';
    this.solvedBadgeEl.classList.toggle('is-solved', isSolved);
  }
}
