import { CubeState } from './CubeState';
import { formatMoves, parseMoveToken } from './notation';
import type { Axis, CubeSize, MoveCommand } from './types';

/** 各尺寸預設標準打亂步數（SPEC §6：3×3=20、4×4=40、5×5=60） */
export const DEFAULT_SCRAMBLE_LENGTH: Record<CubeSize, number> = {
  3: 20,
  4: 40,
  5: 60,
};

const MODIFIERS = ['', "'", '2'] as const;

/** 依尺寸取得 WCA 風格合法打亂基礎面集合 */
function getCandidateBases(size: CubeSize): readonly string[] {
  if (size === 3) {
    return ['U', 'D', 'L', 'R', 'F', 'B'];
  }
  if (size === 4) {
    // 4×4 標準打亂集：六外層＋三組不重複寬層
    return ['U', 'D', 'L', 'R', 'F', 'B', 'Uw', 'Rw', 'Fw'];
  }
  // 5×5 標準打亂集：六外層＋六寬層
  return ['U', 'D', 'L', 'R', 'F', 'B', 'Uw', 'Dw', 'Lw', 'Rw', 'Fw', 'Bw'];
}

function layersKey(layers: readonly number[]): string {
  return [...layers].sort((a, b) => a - b).join(',');
}

export interface ScrambleOptions {
  /** 指定打亂步數（預設 20 / 40 / 60） */
  length?: number;
  /** 可注入亂數產生器（回傳 [0, 1)），供測試固定重現 */
  rng?: () => number;
}

export interface ScrambleResult {
  commands: MoveCommand[];
  notation: string;
}

/**
 * 產生合法且去冗餘的魔術方塊打亂序列（SPEC §4 & §6）：
 * - 僅由合法轉動構成（確保滿足群論合法性不變量）
 * - 嚴格過濾連續同面（如 R → R'）與同軸冗餘（如 R → L → R'）
 * - 透過維護「目前連續同軸已使用過的層集合」，同時覆蓋 3×3 / 4×4 / 5×5
 */
export function generateScramble(
  size: CubeSize,
  options: ScrambleOptions = {},
): ScrambleResult {
  const length = options.length ?? DEFAULT_SCRAMBLE_LENGTH[size];
  const rng = options.rng ?? Math.random;

  if (length <= 0) {
    return { commands: [], notation: '' };
  }

  // 預先解析所有基礎面樣板，取得其軸向與層集合
  const baseTemplates = getCandidateBases(size).map((base) => {
    const sample = parseMoveToken(base, size);
    return {
      base,
      axis: sample.axis,
      layerKey: layersKey(sample.layers),
    };
  });

  // 確保極短步數或巧合下不會產生「打亂完卻已還原」的狀態
  for (let attempt = 0; attempt < 5; attempt++) {
    const commands: MoveCommand[] = [];
    let currentAxis: Axis | null = null;
    const usedLayersOnAxis = new Set<string>();

    for (let step = 0; step < length; step++) {
      // 過濾掉與目前連續同軸上已出現過相同層集合的候選（同時阻擋 R R' 與 R L R'）
      const available = baseTemplates.filter((tpl) => {
        if (tpl.axis !== currentAxis) return true;
        return !usedLayersOnAxis.has(tpl.layerKey);
      });

      const chosen = available[Math.floor(rng() * available.length)];
      const mod = MODIFIERS[Math.floor(rng() * MODIFIERS.length)];
      const cmd = parseMoveToken(`${chosen.base}${mod}`, size);
      commands.push(cmd);

      if (chosen.axis !== currentAxis) {
        currentAxis = chosen.axis;
        usedLayersOnAxis.clear();
      }
      usedLayersOnAxis.add(chosen.layerKey);
    }

    const probe = new CubeState(size);
    probe.applyMoves(commands);
    if (!probe.isSolved() || length < 2) {
      return {
        commands,
        notation: formatMoves(commands, size),
      };
    }
  }

  // 極端退路（理論上不會觸發）
  const fallback = [parseMoveToken('R', size)];
  return { commands: fallback, notation: formatMoves(fallback, size) };
}
