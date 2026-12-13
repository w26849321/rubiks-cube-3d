import {
  DEFAULT_FACE_COLORS,
  getContrastForeground,
  type FaceColorMap,
} from '../core/AppearanceConfig';
import type { CubeState } from '../core/CubeState';
import type { Face, FaceColor } from '../core/types';

const COLOR_LETTER: Record<FaceColor, string> = {
  white: 'U',
  yellow: 'D',
  green: 'F',
  blue: 'B',
  red: 'R',
  orange: 'L',
};

/** 六面在 4×3 展開網格上的座標位置 (col, row) */
const FACE_LAYOUT: ReadonlyArray<{ face: Face; col: number; row: number; title: string }> = [
  { face: 'U', col: 1, row: 0, title: 'U 上' },
  { face: 'L', col: 0, row: 1, title: 'L 左' },
  { face: 'F', col: 1, row: 1, title: 'F 前' },
  { face: 'R', col: 2, row: 1, title: 'R 右' },
  { face: 'B', col: 3, row: 1, title: 'B 後' },
  { face: 'D', col: 1, row: 2, title: 'D 底' },
];

const NET_VISIBLE_STORAGE_KEY = 'rubiks_cube_net_visible_v1';

export function loadSavedNetVisible(): boolean {
  try {
    return window.localStorage.getItem(NET_VISIBLE_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

export function saveNetVisible(visible: boolean): void {
  try {
    window.localStorage.setItem(NET_VISIBLE_STORAGE_KEY, visible ? '1' : '0');
  } catch {
    // 忽略儲存錯誤
  }
}

/**
 * 即時 2D 六面展開圖（解決「看不到底面／背面」痛點，參數化支援 3×3 / 4×4 / 5×5）
 */
export class NetView {
  private readonly root: HTMLElement;
  private readonly host: HTMLElement;
  private visible = false;
  private colorblind = false;
  private faceColors: FaceColorMap = { ...DEFAULT_FACE_COLORS };

  constructor(root: HTMLElement, host: HTMLElement) {
    this.root = root;
    this.host = host;
  }

  public setFaceColors(faceColors: FaceColorMap, state?: CubeState): void {
    this.faceColors = { ...faceColors };
    if (this.visible && state) {
      this.render(state);
    }
  }

  public isVisible(): boolean {
    return this.visible;
  }

  public setVisible(visible: boolean, state?: CubeState): void {
    this.visible = visible;
    this.root.classList.toggle('is-hidden', !visible);
    if (visible && state) {
      this.render(state);
    }
  }

  public setColorblind(enabled: boolean, state?: CubeState): void {
    this.colorblind = enabled;
    if (this.visible && state) {
      this.render(state);
    }
  }

  public render(state: CubeState): void {
    if (!this.visible) return;

    const n = state.size;
    const faceSize = 48;
    const faceGap = 6;
    const pad = 6;
    const cellGap = 1.6;
    const cell = (faceSize - cellGap * (n - 1)) / n;

    const width = pad * 2 + faceSize * 4 + faceGap * 3;
    const height = pad * 2 + faceSize * 3 + faceGap * 2;
    const parts: string[] = [];

    for (const item of FACE_LAYOUT) {
      const fx = pad + item.col * (faceSize + faceGap);
      const fy = pad + item.row * (faceSize + faceGap);
      const grid = state.getFaceGrid(item.face);

      // 特別為 D 底面加上琥珀橘虛線框，方便一眼辨識底面
      const frameStroke = item.face === 'D' ? '#fbbf24' : 'rgba(255,255,255,0.18)';
      const frameDash = item.face === 'D' ? '3 2' : 'none';
      parts.push(
        `<rect x="${fx - 2}" y="${fy - 2}" width="${faceSize + 4}" height="${faceSize + 4}" rx="4" fill="rgba(10,14,24,0.72)" stroke="${frameStroke}" stroke-width="1.2" stroke-dasharray="${frameDash}"/>`,
      );

      for (let r = 0; r < n; r++) {
        for (let c = 0; c < n; c++) {
          const x = fx + c * (cell + cellGap);
          const y = fy + r * (cell + cellGap);
          const color = grid[r][c];
          const hex = this.faceColors[color];
          parts.push(
            `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${cell.toFixed(1)}" height="${cell.toFixed(1)}" rx="2" fill="${hex}"/>`,
          );

          if (this.colorblind) {
            const label = COLOR_LETTER[color];
            const fg = getContrastForeground(hex);
            const fontSize = n === 5 ? 6.5 : n === 4 ? 7.5 : 9;
            parts.push(
              `<text x="${(x + cell / 2).toFixed(1)}" y="${(y + cell / 2 + 0.5).toFixed(1)}" fill="${fg}" font-size="${fontSize}" font-weight="800" text-anchor="middle" dominant-baseline="central" font-family="system-ui,sans-serif">${label}</text>`,
            );
          }
        }
      }

      // 面標籤（極小標於底面下方與側面角）
      if (item.face === 'D') {
        parts.push(
          `<text x="${fx + faceSize + 8}" y="${fy + faceSize / 2 + 1}" fill="#fbbf24" font-size="9.5" font-weight="700" dominant-baseline="central" font-family="system-ui,sans-serif">← D 底面</text>`,
        );
      }
    }

    this.host.innerHTML = `<svg viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" aria-label="2D 六面即時展開圖">${parts.join('')}</svg>`;
  }
}
