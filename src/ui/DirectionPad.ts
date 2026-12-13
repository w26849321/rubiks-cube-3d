import type { IntuitiveDirectionId } from '../scene/CameraRelativeMapper';

const PAD_VISIBLE_STORAGE_KEY = 'rubiks_cube_dirpad_visible_v1';

export function loadSavedDirectionPadVisible(): boolean {
  try {
    return window.localStorage.getItem(PAD_VISIBLE_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

export function saveDirectionPadVisible(visible: boolean): void {
  try {
    window.localStorage.setItem(PAD_VISIBLE_STORAGE_KEY, visible ? '1' : '0');
  } catch {
    // 忽略儲存錯誤
  }
}

interface DirectionGroupSpec {
  readonly title: string;
  readonly rows: ReadonlyArray<{
    readonly label: string;
    readonly leftBtn: { readonly id: IntuitiveDirectionId; readonly text: string };
    readonly rightBtn: { readonly id: IntuitiveDirectionId; readonly text: string };
  }>;
}

/** 面向自己的 18 個直覺方向分組（橫層 6 + 直層 6 + 前後層 6） */
const DIRECTION_GROUPS: readonly DirectionGroupSpec[] = [
  {
    title: '橫層左右轉',
    rows: [
      {
        label: '上層',
        leftBtn: { id: 'top-left', text: '← 左' },
        rightBtn: { id: 'top-right', text: '右 →' },
      },
      {
        label: '中橫',
        leftBtn: { id: 'midH-left', text: '← 左' },
        rightBtn: { id: 'midH-right', text: '右 →' },
      },
      {
        label: '下層',
        leftBtn: { id: 'bot-left', text: '← 左' },
        rightBtn: { id: 'bot-right', text: '右 →' },
      },
    ],
  },
  {
    title: '直層上下推拉',
    rows: [
      {
        label: '左層',
        leftBtn: { id: 'left-up', text: '↑ 上推' },
        rightBtn: { id: 'left-down', text: '↓ 下拉' },
      },
      {
        label: '中直',
        leftBtn: { id: 'midV-up', text: '↑ 上推' },
        rightBtn: { id: 'midV-down', text: '↓ 下拉' },
      },
      {
        label: '右層',
        leftBtn: { id: 'right-up', text: '↑ 上推' },
        rightBtn: { id: 'right-down', text: '↓ 下拉' },
      },
    ],
  },
  {
    title: '前後順逆轉',
    rows: [
      {
        label: '前層',
        leftBtn: { id: 'front-ccw', text: '↺ 逆' },
        rightBtn: { id: 'front-cw', text: '↻ 順' },
      },
      {
        label: '中前',
        leftBtn: { id: 'midF-ccw', text: '↺ 逆' },
        rightBtn: { id: 'midF-cw', text: '↻ 順' },
      },
      {
        label: '後層',
        leftBtn: { id: 'back-ccw', text: '↺ 逆' },
        rightBtn: { id: 'back-cw', text: '↻ 順' },
      },
    ],
  },
];

/**
 * 面向自己的直覺 18 方向操控盤（v1.3）：
 * - 無需記憶英文記號或切換內外層深度，所有按鈕皆自動以「目前鏡頭正面」為準
 * - 按鈕點擊自動 blur()，確保不搶奪空白鍵焦點
 */
export class DirectionPad {
  private readonly root: HTMLElement;
  private readonly onDirection: (id: IntuitiveDirectionId) => void;
  private visible = false;

  constructor(root: HTMLElement, onDirection: (id: IntuitiveDirectionId) => void) {
    this.root = root;
    this.onDirection = onDirection;
    this.buildDom();
  }

  public isVisible(): boolean {
    return this.visible;
  }

  public setVisible(visible: boolean): void {
    this.visible = visible;
    this.root.classList.toggle('is-hidden', !visible);
  }

  private buildDom(): void {
    this.root.innerHTML = '';

    const header = document.createElement('div');
    header.className = 'dp-header';
    header.innerHTML = `
      <strong>18 方向直覺操控盤</strong>
      <span class="dp-sub">依眼前視角自動對齊</span>
    `;
    this.root.appendChild(header);

    for (const group of DIRECTION_GROUPS) {
      const section = document.createElement('div');
      section.className = 'dp-group';

      const title = document.createElement('div');
      title.className = 'dp-group-title';
      title.textContent = group.title;
      section.appendChild(title);

      for (const row of group.rows) {
        const rowEl = document.createElement('div');
        rowEl.className = 'dp-row';

        const label = document.createElement('span');
        label.className = 'dp-row-label';
        label.textContent = row.label;

        const btnA = document.createElement('button');
        btnA.type = 'button';
        btnA.className = 'dp-btn';
        btnA.textContent = row.leftBtn.text;
        btnA.addEventListener('click', () => {
          btnA.blur();
          this.onDirection(row.leftBtn.id);
        });

        const btnB = document.createElement('button');
        btnB.type = 'button';
        btnB.className = 'dp-btn';
        btnB.textContent = row.rightBtn.text;
        btnB.addEventListener('click', () => {
          btnB.blur();
          this.onDirection(row.rightBtn.id);
        });

        rowEl.append(label, btnA, btnB);
        section.appendChild(rowEl);
      }

      this.root.appendChild(section);
    }
  }
}
