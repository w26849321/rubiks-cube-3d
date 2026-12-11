import { formatElapsedMs, type GameSnapshot, type SolveSummary } from '../core/GameSession';
import type { CubeSize, MoveCommand } from '../core/types';

const FIRST_HINT_STORAGE_KEY = 'rubiks_cube_seen_drag_hint_v1';

/** 安全讀取 localStorage，遇到損壞或停用時自動容錯不崩潰（SPEC §12 第 5 輪） */
function safeReadFlag(key: string): boolean {
  try {
    return window.localStorage.getItem(key) === '1';
  } catch {
    return false;
  }
}

function safeWriteFlag(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // 忽略隱私模式或配額限制錯誤
  }
}

/** 點擊後立即移除按鈕焦點，確保空白鍵永遠只觸發打亂／跳過（SPEC §12 第 3 輪） */
function blurOnClick(button: HTMLButtonElement, handler: () => void): void {
  button.addEventListener('click', () => {
    button.blur();
    handler();
  });
}

export interface HudCallbacks {
  onSelectSize: (size: CubeSize) => void;
  onScrambleClick: () => void;
  onResetClick: () => void;
  onResumeClick: () => void;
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
  private readonly resetBtn: HTMLButtonElement;
  private readonly helpBtn: HTMLButtonElement;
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
  private readonly solvedSizeEl: HTMLElement;
  private readonly solvedTimeEl: HTMLElement;
  private readonly solvedMovesEl: HTMLElement;
  private readonly solvedScrambleEl: HTMLElement;
  private readonly solvedAgainBtn: HTMLButtonElement;
  private readonly solvedCloseBtn: HTMLButtonElement;

  private readonly confirmModal: HTMLElement;
  private readonly confirmTitleEl: HTMLElement;
  private readonly confirmDescEl: HTMLElement;
  private readonly confirmOkBtn: HTMLButtonElement;
  private readonly confirmCancelBtn: HTMLButtonElement;

  private readonly pauseOverlay: HTMLElement;
  private readonly pauseResumeBtn: HTMLButtonElement;

  private readonly helpModal: HTMLElement;
  private readonly helpCloseBtn: HTMLButtonElement;

  private readonly history: string[] = [];
  private confirmAction: (() => void) | null = null;
  private hasSeenDragHint: boolean;

  constructor(callbacks: HudCallbacks) {
    this.sizeButtons = Array.from(
      document.querySelectorAll<HTMLButtonElement>('[data-cube-size]'),
    );
    this.timerEl = this.requireEl('timer-display');
    this.moveCountEl = this.requireEl('hud-moves');
    this.scrambleBtn = this.requireEl<HTMLButtonElement>('btn-scramble');
    this.resetBtn = this.requireEl<HTMLButtonElement>('btn-reset');
    this.helpBtn = this.requireEl<HTMLButtonElement>('btn-help');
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
    this.solvedSizeEl = this.requireEl('solved-size');
    this.solvedTimeEl = this.requireEl('solved-time');
    this.solvedMovesEl = this.requireEl('solved-moves');
    this.solvedScrambleEl = this.requireEl('solved-scramble');
    this.solvedAgainBtn = this.requireEl<HTMLButtonElement>('solved-again');
    this.solvedCloseBtn = this.requireEl<HTMLButtonElement>('solved-close');

    this.confirmModal = this.requireEl('confirm-modal');
    this.confirmTitleEl = this.requireEl('confirm-title');
    this.confirmDescEl = this.requireEl('confirm-desc');
    this.confirmOkBtn = this.requireEl<HTMLButtonElement>('confirm-ok');
    this.confirmCancelBtn = this.requireEl<HTMLButtonElement>('confirm-cancel');

    this.pauseOverlay = this.requireEl('pause-overlay');
    this.pauseResumeBtn = this.requireEl<HTMLButtonElement>('pause-resume');

    this.helpModal = this.requireEl('help-modal');
    this.helpCloseBtn = this.requireEl<HTMLButtonElement>('help-close');

    this.hasSeenDragHint = safeReadFlag(FIRST_HINT_STORAGE_KEY);
    if (this.hasSeenDragHint) {
      this.firstDragHintEl.classList.add('is-hidden');
    }

    this.bindEvents(callbacks);
    this.renderHistory(true);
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

    blurOnClick(this.resetBtn, () => {
      this.closeSolvedModal();
      callbacks.onResetClick();
    });

    blurOnClick(this.helpBtn, () => this.openHelpModal());

    // 首屏三入口
    blurOnClick(this.welcomePlayBtn, () => {
      this.closeWelcome();
      callbacks.onScrambleClick();
    });

    blurOnClick(this.welcomeFormulaBtn, () => {
      this.welcomeNoticeEl.textContent =
        '公式教學系統（L1 層先法 → L2 4LLL 與跟隨模式）將於階段 7 啟用，目前可先點「開始遊玩」體驗 3×3 / 4×4 / 5×5！';
      this.welcomeNoticeEl.classList.remove('is-hidden');
    });

    blurOnClick(this.welcomeHelpBtn, () => {
      this.openHelpModal();
    });

    blurOnClick(this.welcomeFreeBtn, () => {
      this.closeWelcome();
    });

    // 完成彈窗
    blurOnClick(this.solvedAgainBtn, () => {
      this.closeSolvedModal();
      callbacks.onScrambleClick();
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

    // 操作說明彈窗
    blurOnClick(this.helpCloseBtn, () => this.closeHelpModal());
    this.helpModal.addEventListener('click', (e) => {
      if (e.target === this.helpModal) this.closeHelpModal();
    });
  }

  /** 是否有會阻擋遊戲輸入的彈窗開啟中（不含首屏以外的一般 HUD） */
  public isBlockingModalOpen(): boolean {
    return (
      !this.welcomeOverlay.classList.contains('is-hidden') ||
      !this.confirmModal.classList.contains('is-hidden') ||
      !this.helpModal.classList.contains('is-hidden') ||
      !this.solvedModal.classList.contains('is-hidden')
    );
  }

  /** 按 Esc 時依優先順序關閉彈窗；若無彈窗回傳 false 交給暫停邏輯處理 */
  public closeTopModalOnEscape(): boolean {
    if (!this.helpModal.classList.contains('is-hidden')) {
      this.closeHelpModal();
      return true;
    }
    if (!this.confirmModal.classList.contains('is-hidden')) {
      this.closeConfirmModal();
      return true;
    }
    if (!this.solvedModal.classList.contains('is-hidden')) {
      this.closeSolvedModal();
      return true;
    }
    if (!this.welcomeOverlay.classList.contains('is-hidden')) {
      this.closeWelcome();
      return true;
    }
    return false;
  }

  public closeWelcome(): void {
    this.welcomeOverlay.classList.add('is-hidden');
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

  /** 顯示還原完成祝賀視窗 */
  public showSolvedModal(summary: SolveSummary): void {
    this.solvedSizeEl.textContent = `${summary.size}×${summary.size}`;
    this.solvedTimeEl.textContent = formatElapsedMs(summary.elapsedMs);
    this.solvedMovesEl.textContent = `${summary.moves} 步 (HTM)`;
    this.solvedScrambleEl.textContent = summary.scrambleNotation || '—';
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
    this.moveCountEl.textContent = `${snapshot.moves}`;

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

    // 打亂公式列
    if (snapshot.scrambleNotation) {
      this.scrambleTextEl.textContent = snapshot.scrambleNotation;
      this.scrambleBar.classList.remove('is-hidden');
    } else {
      this.scrambleBar.classList.add('is-hidden');
    }

    // 暫停遮罩
    this.pauseOverlay.classList.toggle('is-hidden', snapshot.phase !== 'PAUSED');
  }

  /** 記錄玩家執行的轉動至底部公式歷史列 */
  public recordMove(command: MoveCommand, isSolved: boolean): void {
    this.history.push(command.notation);
    this.renderHistory(isSolved);
  }

  public clearHistory(isSolved: boolean): void {
    this.history.length = 0;
    this.renderHistory(isSolved);
  }

  public updateSolvedBadge(isSolved: boolean): void {
    this.solvedBadgeEl.textContent = isSolved ? '已還原' : '轉動中';
    this.solvedBadgeEl.classList.toggle('is-solved', isSolved);
  }

  private renderHistory(isSolved: boolean): void {
    this.historyCountEl.textContent = `${this.history.length} 步`;
    this.updateSolvedBadge(isSolved);

    this.historyListEl.replaceChildren();
    if (this.history.length === 0) {
      const empty = document.createElement('span');
      empty.className = 'history-empty';
      empty.textContent = '按空白鍵打亂開局，或直接拖曳貼紙／按 U D L R F B 自由試轉';
      this.historyListEl.appendChild(empty);
      return;
    }

    const fragment = document.createDocumentFragment();
    const lastIdx = this.history.length - 1;
    this.history.forEach((notation, idx) => {
      const chip = document.createElement('span');
      chip.className = idx === lastIdx ? 'history-token is-latest' : 'history-token';
      chip.textContent = notation;
      fragment.appendChild(chip);
    });
    this.historyListEl.appendChild(fragment);
    this.historyListEl.scrollLeft = this.historyListEl.scrollWidth;
  }
}
