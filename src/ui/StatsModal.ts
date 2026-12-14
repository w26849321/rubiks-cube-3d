import { formatElapsedMs } from '../core/GameSession';
import {
  computeSizeSummary,
  exportTrialsToCsv,
  parseStoredTrials,
  type InputModeTag,
  type TrialRecord,
} from '../core/StatsStore';
import type { CubeSize } from '../core/types';
import { prefersReducedMotion } from './CelebrationEffect';

const TRIALS_STORAGE_KEY = 'rubiks_cube_trials_v1';

const INPUT_MODE_LABELS: Record<InputModeTag, string> = {
  mouse: '滑鼠',
  keyboard: '鍵盤',
  gamepad: '手把',
  mixed: '混合',
};

/** 安全載入本機實驗與成績紀錄，資料損壞時自動重置不崩潰（SPEC §12 第 5 輪） */
export function loadStoredTrials(): TrialRecord[] {
  try {
    const raw = window.localStorage.getItem(TRIALS_STORAGE_KEY);
    const { records, corrupted } = parseStoredTrials(raw);
    if (corrupted) {
      window.localStorage.setItem(TRIALS_STORAGE_KEY, JSON.stringify(records));
    }
    return records;
  } catch {
    return [];
  }
}

export function saveStoredTrials(records: readonly TrialRecord[]): void {
  try {
    window.localStorage.setItem(TRIALS_STORAGE_KEY, JSON.stringify(records));
  } catch {
    // 忽略隱私模式或配額錯誤
  }
}

/** 觸發瀏覽器下載 CSV 檔案 */
export function downloadTrialsCsv(records: readonly TrialRecord[]): void {
  const csv = exportTrialsToCsv(records);
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const stamp = new Date().toISOString().slice(0, 10);
  a.href = url;
  a.download = `rubiks-cube-trials-${stamp}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export interface StatsModalCallbacks {
  getRecords: () => readonly TrialRecord[];
  getCelebrationEnabled: () => boolean;
  onToggleCelebration: () => void;
  onRequestClearAll: () => void;
  onClose: () => void;
}

/**
 * 成績統計與實驗數據 CSV 匯出彈窗（SPEC §6 & §9）
 */
export class StatsModal {
  private readonly backdrop: HTMLElement;
  private readonly callbacks: StatsModalCallbacks;
  private viewSize: CubeSize = 3;

  constructor(backdrop: HTMLElement, callbacks: StatsModalCallbacks) {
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

  public open(size: CubeSize): void {
    this.viewSize = size;
    this.backdrop.classList.remove('is-hidden');
    this.render();
  }

  public close(): void {
    this.backdrop.classList.add('is-hidden');
    this.callbacks.onClose();
  }

  public render(): void {
    if (!this.isOpen()) return;

    const allRecords = this.callbacks.getRecords();
    const summary = computeSizeSummary(allRecords, this.viewSize);
    const sizeRecords = allRecords
      .filter((r) => r.size === this.viewSize)
      .slice(-20)
      .reverse();

    const reducedSys = prefersReducedMotion();
    const celebrationOn = this.callbacks.getCelebrationEnabled() && !reducedSys;

    const card = document.createElement('div');
    card.className = 'modal-card stats-card glass-panel';

    // 標題與尺寸分頁
    const header = document.createElement('div');
    header.className = 'stats-header';
    header.innerHTML = `
      <div>
        <span class="modal-kicker">STATISTICS & CSV</span>
        <h2 class="modal-title stats-title">成績統計與實驗數據</h2>
      </div>
      <div class="size-switcher" role="group" aria-label="檢視尺寸成績">
        ${([3, 4, 5] as CubeSize[])
          .map(
            (s) =>
              `<button type="button" class="size-btn tabular-nums ${s === this.viewSize ? 'is-active' : ''}" data-stats-size="${s}">${s}×${s}</button>`,
          )
          .join('')}
      </div>
    `;
    card.appendChild(header);

    // 核心統計卡（Best / ao5 / ao12 / TPS）
    const grid = document.createElement('div');
    grid.className = 'stats-summary-grid';
    grid.innerHTML = `
      <div class="stats-box">
        <span class="metric-label">最佳成績 (Best)</span>
        <strong class="tabular-nums accent-text">${formatElapsedMs(summary.bestMs)}</strong>
      </div>
      <div class="stats-box">
        <span class="metric-label">ao5（去頭去尾）</span>
        <strong class="tabular-nums">${formatElapsedMs(summary.ao5Ms)}</strong>
      </div>
      <div class="stats-box">
        <span class="metric-label">ao12（去頭去尾）</span>
        <strong class="tabular-nums">${formatElapsedMs(summary.ao12Ms)}</strong>
      </div>
      <div class="stats-box">
        <span class="metric-label">平均 TPS / 局數</span>
        <strong class="tabular-nums">${summary.averageTps !== null ? summary.averageTps.toFixed(2) : '--'} · ${summary.totalSolved} 局</strong>
      </div>
    `;
    card.appendChild(grid);

    // 最近紀錄清單
    const listWrap = document.createElement('div');
    listWrap.className = 'stats-table-wrap';
    if (sizeRecords.length === 0) {
      listWrap.innerHTML = `<p class="stats-empty">尚無 ${this.viewSize}×${this.viewSize} 的計時紀錄。按空白鍵打亂完成一局後，成績將自動記錄於此。</p>`;
    } else {
      const rows = sizeRecords
        .map((r) => {
          const status = !r.solved
            ? '<span class="stats-tag is-dnf">未完成</span>'
            : r.assisted
              ? '<span class="stats-tag is-assisted">輔助</span>'
              : '<span class="stats-tag is-ok">還原</span>';
          const inputLabel = INPUT_MODE_LABELS[r.input_mode] ?? r.input_mode;
          return `
            <tr>
              <td class="tabular-nums">#${r.trial_id}</td>
              <td class="tabular-nums"><strong>${formatElapsedMs(r.elapsed_ms)}</strong></td>
              <td class="tabular-nums">${r.moves} 步</td>
              <td class="tabular-nums">${r.tps.toFixed(2)}</td>
              <td class="tabular-nums">${r.errors}</td>
              <td>${inputLabel}</td>
              <td>${status}</td>
            </tr>
          `;
        })
        .join('');

      listWrap.innerHTML = `
        <table class="stats-table">
          <thead>
            <tr>
              <th>#</th>
              <th>時間</th>
              <th>步數</th>
              <th>TPS</th>
              <th>誤/復原</th>
              <th>輸入</th>
              <th>狀態</th>
            </tr>
          </thead>
          <tbody>${rows}</tbody>
        </table>
      `;
    }
    card.appendChild(listWrap);

    // 底部操作列（匯出 CSV、慶祝動畫開關、清空、關閉）
    const footer = document.createElement('div');
    footer.className = 'stats-footer';

    const exportBtn = this.makeBtn(
      `匯出實驗 CSV（共 ${allRecords.length} 筆）`,
      'btn-accent',
      () => downloadTrialsCsv(allRecords),
    );
    exportBtn.disabled = allRecords.length === 0;

    const motionBtn = this.makeBtn(
      reducedSys
        ? '慶祝動畫：系統減少動態中'
        : celebrationOn
          ? '慶祝動畫：開啟'
          : '慶祝動畫：關閉',
      'btn-ghost',
      () => {
        this.callbacks.onToggleCelebration();
        this.render();
      },
    );
    motionBtn.disabled = reducedSys;

    const clearBtn = this.makeBtn('清空紀錄', 'btn-danger', () =>
      this.callbacks.onRequestClearAll(),
    );
    clearBtn.disabled = allRecords.length === 0;

    const closeBtn = this.makeBtn('關閉', 'btn-ghost', () => this.close());

    footer.append(exportBtn, motionBtn, clearBtn, closeBtn);
    card.appendChild(footer);

    // 綁定尺寸分頁
    card.querySelectorAll<HTMLButtonElement>('[data-stats-size]').forEach((btn) => {
      btn.addEventListener('click', () => {
        btn.blur();
        const s = Number.parseInt(btn.dataset.statsSize ?? '3', 10);
        if (s === 3 || s === 4 || s === 5) {
          this.viewSize = s;
          this.render();
        }
      });
    });

    this.backdrop.replaceChildren(card);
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
