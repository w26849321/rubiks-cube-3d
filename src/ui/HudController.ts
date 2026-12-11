import type { MoveCommand } from '../core/types';

export interface HudElements {
  historyList: HTMLElement;
  moveCount: HTMLElement;
  solvedBadge: HTMLElement;
}

/**
 * 畫面 HUD 控制器（階段 3：顯示目前公式歷史、步數與還原狀態）
 */
export class HudController {
  private readonly elements: HudElements;
  private readonly history: string[] = [];

  constructor(elements: HudElements) {
    this.elements = elements;
    this.render(true);
  }

  /** 記錄已完成的轉動並更新公式歷史列與還原狀態 */
  public recordMove(command: MoveCommand, isSolved: boolean): void {
    this.history.push(command.notation);
    this.render(isSolved);
  }

  public clearHistory(isSolved: boolean): void {
    this.history.length = 0;
    this.render(isSolved);
  }

  private render(isSolved: boolean): void {
    const { historyList, moveCount, solvedBadge } = this.elements;

    moveCount.textContent = `${this.history.length} 步`;

    solvedBadge.textContent = isSolved ? '已還原' : '轉動中';
    solvedBadge.classList.toggle('is-solved', isSolved);

    historyList.replaceChildren();
    if (this.history.length === 0) {
      const empty = document.createElement('span');
      empty.className = 'history-empty';
      empty.textContent = '按鍵盤 U / D / L / R / F / B 開始轉動（Shift 逆時針）';
      historyList.appendChild(empty);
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
    historyList.appendChild(fragment);

    // 自動捲動到最新一步
    historyList.scrollLeft = historyList.scrollWidth;
  }
}
