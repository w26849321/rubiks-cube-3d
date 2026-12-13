import { CubeState, multiplyMatrixVec } from './CubeState';
import type { Formula } from './formulas';
import { invertMoves, parseNotation } from './notation';
import type { FaceColor, MoveCommand, Vec3Int } from './types';

export interface FormulaValidationResult {
  readonly formulaId: string;
  readonly valid: boolean;
  /** 重複執行該公式回到精準初始狀態所需次數（群階數） */
  readonly order: number;
  readonly errors: readonly string[];
}

export interface TopFaceDiagramData {
  /** 3×3 頂面貼紙顏色（列 0=後排 B 到列 2=前排 F；行 0=左 L 到行 2=右 R） */
  readonly topGrid: FaceColor[][];
  /** 四側頂條顏色（從左到右或從後到前，皆對齊 2D 俯視展開位置） */
  readonly backRow: FaceColor[];
  readonly frontRow: FaceColor[];
  readonly leftCol: FaceColor[];
  readonly rightCol: FaceColor[];
}

function vecEquals(a: Vec3Int, b: Vec3Int): boolean {
  return a[0] === b[0] && a[1] === b[1] && a[2] === b[2];
}

/**
 * 檢查 cubie 在一般純色魔術方塊意義下是否與另一狀態完全一致（位置相同且每張貼紙世界法向量相同）。
 * 註：純色中心塊僅有 1 張貼紙，原地繞自身法向量自轉（supercube 差異）不改變魔術方塊狀態。
 */
function cubieMatchesStickers(
  a: { readonly position: Vec3Int; readonly rotation: readonly [Vec3Int, Vec3Int, Vec3Int]; readonly stickers: readonly { readonly localNormal: Vec3Int; readonly color: FaceColor }[] },
  b: { readonly position: Vec3Int; readonly rotation: readonly [Vec3Int, Vec3Int, Vec3Int]; readonly stickers: readonly { readonly localNormal: Vec3Int; readonly color: FaceColor }[] },
): boolean {
  if (!vecEquals(a.position, b.position)) return false;
  for (let i = 0; i < a.stickers.length; i++) {
    const na = multiplyMatrixVec(a.rotation as [Vec3Int, Vec3Int, Vec3Int], a.stickers[i].localNormal);
    const nb = multiplyMatrixVec(b.rotation as [Vec3Int, Vec3Int, Vec3Int], b.stickers[i].localNormal);
    if (!vecEquals(na, nb)) return false;
  }
  return true;
}

/** 取得公式執行前（setup）與執行後相較於還原盤面有移動或翻轉的目標 cubie IDs */
export function getFormulaTargetCubieIds(formula: Formula): number[] {
  const initial = new CubeState(formula.size);
  const setupCube = initial.clone();
  const moves = parseNotation(formula.moves, formula.size);
  setupCube.applyMoves(invertMoves(moves, formula.size));

  const initCubies = initial.getCubies();
  const setupCubies = setupCube.getCubies();
  const changed: number[] = [];

  for (let i = 0; i < initCubies.length; i++) {
    if (!cubieMatchesStickers(initCubies[i], setupCubies[i])) {
      changed.push(initCubies[i].id);
    }
  }

  return changed;
}

/** 取得在 setup 盤面（逆序列）下，指定 3×3 頂面及四側頂層貼紙顏色，供 2D 辨認圖繪製 */
export function computeTopFaceDiagram(formula: Formula): TopFaceDiagramData {
  const cube = new CubeState(formula.size);
  const moves = parseNotation(formula.moves, formula.size);
  cube.applyMoves(invertMoves(moves, formula.size));

  const maxC = formula.size - 1;
  const coords = Array.from({ length: formula.size }, (_, i) => 2 * i - maxC);

  const findColor = (pos: Vec3Int, worldDir: Vec3Int): FaceColor => {
    for (const cubie of cube.getCubies()) {
      if (!vecEquals(cubie.position, pos)) continue;
      for (const sticker of cubie.stickers) {
        const wn = multiplyMatrixVec(cubie.rotation, sticker.localNormal);
        if (vecEquals(wn, worldDir)) return sticker.color;
      }
    }
    return 'white';
  };

  // z 從 -maxC (後排 B) 到 +maxC (前排 F)；x 從 -maxC (左 L) 到 +maxC (右 R)
  const topGrid: FaceColor[][] = coords.map((z) =>
    coords.map((x) => findColor([x, maxC, z], [0, 1, 0])),
  );

  const backRow = coords.map((x) => findColor([x, maxC, -maxC], [0, 0, -1]));
  const frontRow = coords.map((x) => findColor([x, maxC, maxC], [0, 0, 1]));
  const leftCol = coords.map((z) => findColor([-maxC, maxC, z], [-1, 0, 0]));
  const rightCol = coords.map((z) => findColor([maxC, maxC, z], [1, 0, 0]));

  return { topGrid, backRow, frontRow, leftCol, rightCol };
}

/**
 * 公式正確性自動驗證引擎（SPEC §7，附演算法原理供期末報告引用）：
 * 原理：將每條公式直接在唯一真相來源 CubeState 上模擬執行，並檢查四層條件：
 * 1. 記號語法合法性：parseNotation 成功且非空。
 * 2. 逆序列擺盤還原性：套用 invertMoves(moves) 後再執行 moves 必精準回到初始格點與矩陣。
 * 3. 有限群階數檢查：因魔術方塊群有限，連續重複執行必在有限次 k (2 <= k <= 1260) 回到原狀。
 * 4. 宣稱效果不變量：依 effectType 嚴格檢查底層／F2L 不被破壞、頂層邊／角朝向與置換效果。
 */
export function validateFormula(formula: Formula): FormulaValidationResult {
  const errors: string[] = [];
  let moves: MoveCommand[];

  try {
    moves = parseNotation(formula.moves, formula.size);
  } catch (err) {
    return {
      formulaId: formula.id,
      valid: false,
      order: 0,
      errors: [`記號解析失敗: ${err instanceof Error ? err.message : String(err)}`],
    };
  }

  if (moves.length === 0) {
    return {
      formulaId: formula.id,
      valid: false,
      order: 0,
      errors: ['公式步數不可為 0'],
    };
  }

  const initial = new CubeState(formula.size);

  // 1. 檢查 setup（逆序列）+ 原公式必精準還原
  const setupAndSolve = initial.clone();
  setupAndSolve.applyMoves(invertMoves(moves, formula.size));
  if (setupAndSolve.isSolved()) {
    errors.push('公式為恆等變換（setup 後盤面已還原）');
  }
  setupAndSolve.applyMoves(moves);
  if (!setupAndSolve.equalsExact(initial)) {
    errors.push('setup 逆序列後套用原公式無法精準還原');
  }

  // 2. 計算公式群階數（純色魔術方塊群中，3×3 單一元素最大階為 1260）
  const orderProbe = initial.clone();
  const initCubies = initial.getCubies();
  let order = 0;
  for (let k = 1; k <= 1260; k++) {
    orderProbe.applyMoves(moves);
    const probeCubies = orderProbe.getCubies();
    let allMatch = true;
    for (let i = 0; i < initCubies.length; i++) {
      if (!cubieMatchesStickers(initCubies[i], probeCubies[i])) {
        allMatch = false;
        break;
      }
    }
    if (allMatch) {
      order = k;
      break;
    }
  }
  if (order < 2) {
    errors.push(`群階數異常（order=${order}，應 >= 2 且 <= 1260）`);
  }

  // 3. 套用一次原公式（等效觀察其對盤面的實際作用），驗證宣稱效果
  const after = initial.clone();
  after.applyMoves(moves);

  const afterCubies = after.getCubies();
  const maxCoord = formula.size - 1;

  const checkRegionUntouched = (
    predicate: (pos: Vec3Int) => boolean,
    regionLabel: string,
  ): void => {
    for (let i = 0; i < initCubies.length; i++) {
      const initC = initCubies[i];
      if (!predicate(initC.position)) continue;
      const afterC = afterCubies[i];
      if (!cubieMatchesStickers(initC, afterC)) {
        errors.push(`宣稱不影響${regionLabel}，但 cubie #${initC.id} 發生位置或朝向改變`);
        return;
      }
    }
  };

  const countTopWhiteStickers = (): number =>
    after.getFaceColors('U').filter((c) => c === 'white').length;

  const countTopEdgesOriented = (): number => {
    let oriented = 0;
    for (const c of afterCubies) {
      if (c.stickers.length !== 2 || c.position[1] !== maxCoord) continue;
      const white = c.stickers.find((s) => s.color === 'white');
      if (!white) continue;
      const wn = multiplyMatrixVec(c.rotation, white.localNormal);
      if (vecEquals(wn, [0, 1, 0])) oriented++;
    }
    return oriented;
  };

  const countTopCornersOriented = (): number => {
    let oriented = 0;
    for (const c of afterCubies) {
      if (c.stickers.length !== 3 || c.position[1] !== maxCoord) continue;
      const white = c.stickers.find((s) => s.color === 'white');
      if (!white) continue;
      const wn = multiplyMatrixVec(c.rotation, white.localNormal);
      if (vecEquals(wn, [0, 1, 0])) oriented++;
    }
    return oriented;
  };

  const countTopCornersDisplaced = (): number => {
    let moved = 0;
    for (let i = 0; i < initCubies.length; i++) {
      const a = initCubies[i];
      if (a.stickers.length !== 3 || a.position[1] !== maxCoord) continue;
      if (!vecEquals(a.position, afterCubies[i].position)) moved++;
    }
    return moved;
  };

  const countTopEdgesDisplaced = (): number => {
    let moved = 0;
    for (let i = 0; i < initCubies.length; i++) {
      const a = initCubies[i];
      if (a.stickers.length !== 2 || a.position[1] !== maxCoord) continue;
      if (!vecEquals(a.position, afterCubies[i].position)) moved++;
    }
    return moved;
  };

  switch (formula.effectType) {
    case 'F2L_INSERT':
      // 基礎插入只需通過語法、非恆等與群階數檢查
      break;

    case 'SECOND_LAYER_EDGE':
      checkRegionUntouched((p) => p[1] === -maxCoord, '底層');
      break;

    case 'OLL_CROSS':
      checkRegionUntouched((p) => p[1] <= 0, '前兩層（F2L）');
      if (countTopEdgesOriented() === 4) {
        errors.push('OLL 十字公式未改變任何頂層邊塊朝向');
      }
      break;

    case 'OLL_OCLL':
      checkRegionUntouched((p) => p[1] <= 0, '前兩層（F2L）');
      if (countTopEdgesOriented() !== 4) {
        errors.push(`OCLL 公式破壞了頂層十字（僅 ${countTopEdgesOriented()}/4 條邊維持朝上）`);
      }
      if (countTopCornersOriented() === 4) {
        errors.push('OCLL 公式未翻轉任何頂層角塊');
      }
      break;

    case 'OLL_FULL':
      checkRegionUntouched((p) => p[1] <= 0, '前兩層（F2L）');
      if (countTopWhiteStickers() === formula.size * formula.size) {
        errors.push('OLL 公式未改變頂面任何貼紙朝向');
      }
      break;

    case 'PLL_CORNER':
      checkRegionUntouched((p) => p[1] <= 0, '前兩層（F2L）');
      if (countTopWhiteStickers() !== formula.size * formula.size) {
        errors.push('PLL 公式破壞了頂面純色朝向');
      }
      if (countTopCornersDisplaced() < 2) {
        errors.push('PLL 換角公式未置換頂層角塊');
      }
      break;

    case 'PLL_EDGE':
      checkRegionUntouched((p) => p[1] <= 0, '前兩層（F2L）');
      if (countTopWhiteStickers() !== formula.size * formula.size) {
        errors.push('PLL 換邊公式破壞了頂面純色朝向');
      }
      checkRegionUntouched(
        (p) => p[1] === maxCoord && Math.abs(p[0]) === maxCoord && Math.abs(p[2]) === maxCoord,
        '頂層四角',
      );
      if (countTopEdgesDisplaced() < 3) {
        errors.push('PLL 換邊公式未置換頂層邊塊');
      }
      break;

    case 'PLL_ANY':
      checkRegionUntouched((p) => p[1] <= 0, '前兩層（F2L）');
      if (countTopWhiteStickers() !== formula.size * formula.size) {
        errors.push('PLL 公式破壞了頂面純色朝向');
      }
      if (countTopCornersDisplaced() + countTopEdgesDisplaced() < 2) {
        errors.push('PLL 公式未置換任何頂層方塊');
      }
      break;

    case 'PARITY_PLL': {
      // 4×4 PLL Parity：六面中心純色（允許同色中心塊互換）、八角全不動、非頂層邊塊不動、頂面純色且置換頂層對邊
      const checkCentersSolid = (label: string): void => {
        for (const face of ['U', 'D', 'F', 'B', 'R', 'L'] as const) {
          const target: Record<typeof face, Vec3Int> = {
            U: [0, 1, 0],
            D: [0, -1, 0],
            F: [0, 0, 1],
            B: [0, 0, -1],
            R: [1, 0, 0],
            L: [-1, 0, 0],
          };
          const colors = afterCubies
            .filter((c) => c.stickers.length === 1)
            .filter((c) => vecEquals(multiplyMatrixVec(c.rotation, c.stickers[0].localNormal), target[face]))
            .map((c) => c.stickers[0].color);
          if (new Set(colors).size !== 1) {
            errors.push(`${label} 破壞了 ${face} 面中心塊純色`);
          }
        }
      };
      checkCentersSolid('PLL Parity');
      checkRegionUntouched((p) => Math.abs(p[0]) === maxCoord && Math.abs(p[1]) === maxCoord && Math.abs(p[2]) === maxCoord, '八個角塊');
      // 檢查所有非頂層邊塊（2 張貼紙且 y < maxCoord）完全不動
      for (let i = 0; i < initCubies.length; i++) {
        const initC = initCubies[i];
        if (initC.stickers.length !== 2 || initC.position[1] === maxCoord) continue;
        if (!cubieMatchesStickers(initC, afterCubies[i])) {
          errors.push(`PLL Parity 破壞了非頂層邊塊 #${initC.id}`);
          break;
        }
      }
      if (countTopWhiteStickers() !== formula.size * formula.size) {
        errors.push('PLL Parity 破壞了頂面純色');
      }
      if (countTopEdgesDisplaced() < 4) {
        errors.push('4×4 PLL Parity 未置換兩組對邊');
      }
      break;
    }

    case 'PARITY_OLL':
      // 4×4 / 5×5 純 OLL Parity：六面中心純色、八角全不動、非頂層邊塊全不動，僅翻轉頂層目標翼塊
      for (const face of ['U', 'D', 'F', 'B', 'R', 'L'] as const) {
        const target: Record<typeof face, Vec3Int> = {
          U: [0, 1, 0],
          D: [0, -1, 0],
          F: [0, 0, 1],
          B: [0, 0, -1],
          R: [1, 0, 0],
          L: [-1, 0, 0],
        };
        const colors = afterCubies
          .filter((c) => c.stickers.length === 1)
          .filter((c) => vecEquals(multiplyMatrixVec(c.rotation, c.stickers[0].localNormal), target[face]))
          .map((c) => c.stickers[0].color);
        if (new Set(colors).size !== 1) {
          errors.push(`OLL Parity 破壞了 ${face} 面中心塊純色`);
        }
      }
      checkRegionUntouched(
        (p) => Math.abs(p[0]) === maxCoord && Math.abs(p[1]) === maxCoord && Math.abs(p[2]) === maxCoord,
        '八個角塊',
      );
      for (let i = 0; i < initCubies.length; i++) {
        const initC = initCubies[i];
        if (initC.stickers.length !== 2 || initC.position[1] === maxCoord) continue;
        if (!cubieMatchesStickers(initC, afterCubies[i])) {
          errors.push(`OLL Parity 破壞了非頂層邊塊 #${initC.id}`);
          break;
        }
      }
      if (countTopWhiteStickers() === formula.size * formula.size) {
        errors.push('OLL Parity 未翻轉任何頂層翼塊');
      }
      break;

    case 'BIG_CUBE_CENTER': {
      // 大階最後兩中心交換：D/B/R/L 四面中心必須維持純色不動，且 U/F 中心確實發生交換
      const targetNormals: Record<'U' | 'D' | 'F' | 'B' | 'R' | 'L', Vec3Int> = {
        U: [0, 1, 0],
        D: [0, -1, 0],
        F: [0, 0, 1],
        B: [0, 0, -1],
        R: [1, 0, 0],
        L: [-1, 0, 0],
      };
      const getCenterColorSet = (face: 'U' | 'D' | 'F' | 'B' | 'R' | 'L'): Set<string> =>
        new Set(
          afterCubies
            .filter((c) => c.stickers.length === 1)
            .filter((c) =>
              vecEquals(multiplyMatrixVec(c.rotation, c.stickers[0].localNormal), targetNormals[face]),
            )
            .map((c) => c.stickers[0].color),
        );
      for (const safeFace of ['D', 'B', 'R', 'L'] as const) {
        if (getCenterColorSet(safeFace).size !== 1) {
          errors.push(`最後兩中心交換公式破壞了已完成的 ${safeFace} 面中心`);
        }
      }
      if (getCenterColorSet('U').size === 1 && getCenterColorSet('F').size === 1) {
        errors.push('最後兩中心交換公式未交換任何 U/F 中心塊');
      }
      break;
    }

    case 'BIG_CUBE_EDGE':
      // 大階併邊翻轉：檢查六面中心塊純色皆未受破壞
      for (const face of ['U', 'D', 'F', 'B', 'R', 'L'] as const) {
        const centerColors = afterCubies
          .filter((c) => c.stickers.length === 1)
          .filter((c) => {
            const wn = multiplyMatrixVec(c.rotation, c.stickers[0].localNormal);
            const target: Record<typeof face, Vec3Int> = {
              U: [0, 1, 0],
              D: [0, -1, 0],
              F: [0, 0, 1],
              B: [0, 0, -1],
              R: [1, 0, 0],
              L: [-1, 0, 0],
            };
            return vecEquals(wn, target[face]);
          })
          .map((c) => c.stickers[0].color);
        if (new Set(centerColors).size !== 1) {
          errors.push(`大階併邊公式破壞了 ${face} 面中心塊純色`);
        }
      }
      break;
  }

  return {
    formulaId: formula.id,
    valid: errors.length === 0,
    order,
    errors,
  };
}

/** 批次驗證整組公式清單 */
export function validateAllFormulas(
  formulas: readonly Formula[],
): FormulaValidationResult[] {
  return formulas.map((formula) => validateFormula(formula));
}
