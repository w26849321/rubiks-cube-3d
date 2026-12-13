import { CubeState, multiplyMatrixVec } from './CubeState';
import { getFormulaById, type Formula } from './formulas';
import { parseMoveToken, parseNotation } from './notation';
import type { Face, FaceColor, Vec3Int } from './types';

export type CoachStageId =
  | 'SOLVED'
  | 'ALIGN_FIRST_LAYER'
  | 'FLIP_FIRST_LAYER'
  | 'CROSS'
  | 'FIRST_LAYER'
  | 'SECOND_LAYER'
  | 'TOP_CROSS'
  | 'TOP_FACE'
  | 'TOP_CORNERS'
  | 'TOP_EDGES'
  | 'AUF'
  | 'BIG_CENTERS'
  | 'BIG_EDGES'
  | 'BIG_3X3';

export interface CoachAdvice {
  readonly stageId: CoachStageId;
  /** 例如「步驟 3 / 7」或「降階 2 / 3」 */
  readonly stepBadge: string;
  /** 階段名稱，例如「第二層邊塊」 */
  readonly title: string;
  /** 進度摘要，例如「中層邊塊：2 / 4 條已歸位」 */
  readonly progressText: string;
  /** 進度百分比 (0..100) */
  readonly progressPercent: number;
  /** 針對當前卡關盤面的具體診斷（例如假一面、裝反卡住、底層轉偏） */
  readonly diagnosis?: string;
  /** 本組引導步驟對應的公式名稱（例如「OCLL 小魚 Sune」） */
  readonly activeFormulaName?: string;
  /** 經克隆盤面驗證、可一路引導至下一進度（直到 100% 還原）的 WCA 建議動作序列 */
  readonly nextMoves?: string;
  /** 給玩家的白話操作建議 */
  readonly tip: string;
  /** 依當下情境精準推薦的公式（全部來自已驗證之 FORMULAS） */
  readonly recommendedFormulas: readonly Formula[];
}

const FACE_NORMALS: Record<Face, Vec3Int> = {
  U: [0, 1, 0],
  D: [0, -1, 0],
  F: [0, 0, 1],
  B: [0, 0, -1],
  R: [1, 0, 0],
  L: [-1, 0, 0],
};

const COLOR_ZH: Record<FaceColor, string> = {
  white: '白',
  yellow: '黃',
  green: '綠',
  blue: '藍',
  red: '紅',
  orange: '橙',
};

const SIDE_FACES: readonly ('F' | 'R' | 'B' | 'L')[] = ['F', 'R', 'B', 'L'];
const U_PRE_MOVES: readonly string[] = ['', 'U', "U'", 'U2'];

function vecEq(a: Vec3Int, b: Vec3Int): boolean {
  return a[0] === b[0] && a[1] === b[1] && a[2] === b[2];
}

function pickFormulas(ids: readonly string[]): Formula[] {
  const out: Formula[] = [];
  for (const id of ids) {
    const f = getFormulaById(id);
    if (f) out.push(f);
  }
  return out;
}

/** 將只含 U/D/F/R/B/L 的 3×3 公式繞 y 軸旋轉 rot 次（0..3），以套用到任意角落或側面 */
function rotateSeqAroundY(seq: string, rot: 0 | 1 | 2 | 3): string {
  if (rot === 0) return seq;
  const mapFace = (f: string): string => {
    const idx = SIDE_FACES.indexOf(f as 'F' | 'R' | 'B' | 'L');
    if (idx < 0) return f;
    return SIDE_FACES[(idx + rot) % 4];
  };
  return seq
    .trim()
    .split(/\s+/)
    .map((tok) => `${mapFace(tok[0])}${tok.slice(1)}`)
    .join(' ');
}

function uTokenToQuarter(tok: string): number | null {
  if (tok === 'U') return 1;
  if (tok === 'U2') return 2;
  if (tok === "U'") return 3;
  return null;
}

function quarterToUToken(q: number): string {
  const m = ((q % 4) + 4) % 4;
  if (m === 1) return 'U';
  if (m === 2) return 'U2';
  if (m === 3) return "U'";
  return '';
}

/** 合併序列頭尾相鄰的 U / U' / U2，避免出現多餘的「U U'」或「U U」 */
function combineWithPrePostU(preU: string, coreSeq: string, postU = ''): string {
  const tokens = [
    ...(preU ? [preU] : []),
    ...coreSeq.trim().split(/\s+/).filter(Boolean),
    ...(postU ? [postU] : []),
  ];
  const merged: string[] = [];
  for (const tok of tokens) {
    const q = uTokenToQuarter(tok);
    const prev = merged.length > 0 ? uTokenToQuarter(merged[merged.length - 1]) : null;
    if (q !== null && prev !== null) {
      merged.pop();
      const sum = quarterToUToken(prev + q);
      if (sum) merged.push(sum);
    } else {
      merged.push(tok);
    }
  }
  return merged.join(' ');
}

/** 查詢 3×3 指定座標與世界朝向上的貼紙顏色 */
function getStickerColorAt(
  state: CubeState,
  pos: Vec3Int,
  face: Face,
): FaceColor | null {
  const targetNormal = FACE_NORMALS[face];
  for (const cubie of state.getCubies()) {
    if (!vecEq(cubie.position, pos)) continue;
    for (const s of cubie.stickers) {
      if (vecEq(multiplyMatrixVec(cubie.rotation, s.localNormal), targetNormal)) {
        return s.color;
      }
    }
  }
  return null;
}

/** 查詢指定世界面在奇數階盤面上的實際中心塊顏色 */
export function getFaceCenterColor(state: CubeState, face: Face): FaceColor | null {
  if (state.size % 2 === 0) return null;
  const maxC = state.size - 1;
  const n = FACE_NORMALS[face];
  return getStickerColorAt(state, [n[0] * maxC, n[1] * maxC, n[2] * maxC], face);
}

function get3x3Centers(state: CubeState): Record<Face, FaceColor> {
  return {
    U: getStickerColorAt(state, [0, 2, 0], 'U') ?? 'white',
    D: getStickerColorAt(state, [0, -2, 0], 'D') ?? 'yellow',
    F: getStickerColorAt(state, [0, 0, 2], 'F') ?? 'green',
    B: getStickerColorAt(state, [0, 0, -2], 'B') ?? 'blue',
    R: getStickerColorAt(state, [2, 0, 0], 'R') ?? 'red',
    L: getStickerColorAt(state, [-2, 0, 0], 'L') ?? 'orange',
  };
}

interface LayerProgress {
  cross: number;
  corners: number;
  faceSameColorCount: number;
  crossColorOnlyCount: number;
  wrongCrossSides: ('F' | 'R' | 'B' | 'L')[];
  wrongCornerLabels: string[];
}

/** 評估 3×3 某一水平面（D 或 U）的第一層完整度與「假一面」狀態 */
function measureHorizontalLayer(
  state: CubeState,
  yVal: -2 | 2,
  baseFace: 'D' | 'U',
): LayerProgress {
  const center = get3x3Centers(state);
  const baseColor = center[baseFace];

  const edgeDefs: Array<{ pos: Vec3Int; side: 'F' | 'R' | 'B' | 'L' }> = [
    { pos: [0, yVal, 2], side: 'F' },
    { pos: [2, yVal, 0], side: 'R' },
    { pos: [0, yVal, -2], side: 'B' },
    { pos: [-2, yVal, 0], side: 'L' },
  ];

  let cross = 0;
  let crossColorOnlyCount = 0;
  const wrongCrossSides: ('F' | 'R' | 'B' | 'L')[] = [];
  for (const e of edgeDefs) {
    const baseMatch = getStickerColorAt(state, e.pos, baseFace) === baseColor;
    if (baseMatch) crossColorOnlyCount++;
    const sideMatch = getStickerColorAt(state, e.pos, e.side) === center[e.side];
    if (baseMatch && sideMatch) {
      cross++;
    } else {
      wrongCrossSides.push(e.side);
    }
  }

  const cornerDefs: Array<{ pos: Vec3Int; s1: Face; s2: Face }> = [
    { pos: [2, yVal, 2], s1: 'R', s2: 'F' },
    { pos: [-2, yVal, 2], s1: 'L', s2: 'F' },
    { pos: [2, yVal, -2], s1: 'R', s2: 'B' },
    { pos: [-2, yVal, -2], s1: 'L', s2: 'B' },
  ];
  let corners = 0;
  const wrongCornerLabels: string[] = [];
  for (const c of cornerDefs) {
    const ok =
      getStickerColorAt(state, c.pos, baseFace) === baseColor &&
      getStickerColorAt(state, c.pos, c.s1) === center[c.s1] &&
      getStickerColorAt(state, c.pos, c.s2) === center[c.s2];
    if (ok) {
      corners++;
    } else {
      wrongCornerLabels.push(`${COLOR_ZH[center[c.s2]]}-${COLOR_ZH[center[c.s1]]}角`);
    }
  }

  let faceSameColorCount = 0;
  for (const x of [-2, 0, 2] as const) {
    for (const z of [-2, 0, 2] as const) {
      if (getStickerColorAt(state, [x, yVal, z], baseFace) === baseColor) {
        faceSameColorCount++;
      }
    }
  }

  return {
    cross,
    corners,
    faceSameColorCount,
    crossColorOnlyCount,
    wrongCrossSides,
    wrongCornerLabels,
  };
}

function countMiddleEdges(state: CubeState): { solved: number; wrongLabels: string[] } {
  const center = get3x3Centers(state);
  const midDefs: Array<{ pos: Vec3Int; s1: Face; s2: Face }> = [
    { pos: [2, 0, 2], s1: 'R', s2: 'F' },
    { pos: [-2, 0, 2], s1: 'L', s2: 'F' },
    { pos: [2, 0, -2], s1: 'R', s2: 'B' },
    { pos: [-2, 0, -2], s1: 'L', s2: 'B' },
  ];
  let solved = 0;
  const wrongLabels: string[] = [];
  for (const m of midDefs) {
    if (
      getStickerColorAt(state, m.pos, m.s1) === center[m.s1] &&
      getStickerColorAt(state, m.pos, m.s2) === center[m.s2]
    ) {
      solved++;
    } else {
      wrongLabels.push(`${COLOR_ZH[center[m.s2]]}-${COLOR_ZH[center[m.s1]]}邊`);
    }
  }
  return { solved, wrongLabels };
}

function countBottomColorCornersInTop(state: CubeState): number {
  const center = get3x3Centers(state);
  const topCorners: Vec3Int[] = [
    [2, 2, 2],
    [-2, 2, 2],
    [2, 2, -2],
    [-2, 2, -2],
  ];
  let count = 0;
  for (const p of topCorners) {
    const cols = (['U', 'F', 'B', 'R', 'L'] as const)
      .map((f) => getStickerColorAt(state, p, f))
      .filter((c): c is FaceColor => c !== null);
    if (cols.includes(center.D)) count++;
  }
  return count;
}

function countNonTopEdgesInTop(state: CubeState): number {
  const center = get3x3Centers(state);
  const topEdges: Array<{ pos: Vec3Int; side: 'F' | 'R' | 'B' | 'L' }> = [
    { pos: [0, 2, 2], side: 'F' },
    { pos: [2, 2, 0], side: 'R' },
    { pos: [0, 2, -2], side: 'B' },
    { pos: [-2, 2, 0], side: 'L' },
  ];
  let count = 0;
  for (const te of topEdges) {
    const upC = getStickerColorAt(state, te.pos, 'U');
    const sideC = getStickerColorAt(state, te.pos, te.side);
    if (upC && sideC && upC !== center.U && sideC !== center.U) count++;
  }
  return count;
}

function measureTopLayer(state: CubeState): {
  edgesUp: number;
  cornersUp: number;
  headlightCount: number;
  fullBarCount: number;
} {
  const center = get3x3Centers(state);
  const edgesUp =
    Number(getStickerColorAt(state, [0, 2, -2], 'U') === center.U) +
    Number(getStickerColorAt(state, [0, 2, 2], 'U') === center.U) +
    Number(getStickerColorAt(state, [-2, 2, 0], 'U') === center.U) +
    Number(getStickerColorAt(state, [2, 2, 0], 'U') === center.U);

  const cornersUp =
    Number(getStickerColorAt(state, [-2, 2, 2], 'U') === center.U) +
    Number(getStickerColorAt(state, [2, 2, 2], 'U') === center.U) +
    Number(getStickerColorAt(state, [-2, 2, -2], 'U') === center.U) +
    Number(getStickerColorAt(state, [2, 2, -2], 'U') === center.U);

  const topSides: Array<{ face: Face; c1: Vec3Int; edge: Vec3Int; c2: Vec3Int }> = [
    { face: 'F', c1: [-2, 2, 2], edge: [0, 2, 2], c2: [2, 2, 2] },
    { face: 'R', c1: [2, 2, 2], edge: [2, 2, 0], c2: [2, 2, -2] },
    { face: 'B', c1: [2, 2, -2], edge: [0, 2, -2], c2: [-2, 2, -2] },
    { face: 'L', c1: [-2, 2, -2], edge: [-2, 2, 0], c2: [-2, 2, 2] },
  ];
  let headlightCount = 0;
  let fullBarCount = 0;
  for (const side of topSides) {
    const col1 = getStickerColorAt(state, side.c1, side.face);
    const colE = getStickerColorAt(state, side.edge, side.face);
    const col2 = getStickerColorAt(state, side.c2, side.face);
    if (col1 !== null && col1 === col2) {
      headlightCount++;
      if (colE === col1) fullBarCount++;
    }
  }
  return { edgesUp, cornersUp, headlightCount, fullBarCount };
}

/** 檢查其他 5 面（U/F/B/R/L）是否已有某一面拼成完整真實第一層，回傳將其翻到底面的整顆旋轉 */
function findSolvedOtherFirstLayer(
  state: CubeState,
): { face: Face; color: FaceColor; flipMove: string } | null {
  const candidates: Array<{ face: Face; flipMove: string }> = [
    { face: 'U', flipMove: 'x2' },
    { face: 'F', flipMove: "x'" },
    { face: 'B', flipMove: 'x' },
    { face: 'R', flipMove: 'z' },
    { face: 'L', flipMove: "z'" },
  ];
  const centers = get3x3Centers(state);

  for (const cand of candidates) {
    const clone = state.clone();
    clone.applyMove(parseMoveToken(cand.flipMove, 3));
    const after = measureHorizontalLayer(clone, -2, 'D');
    if (after.cross === 4 && after.corners === 4) {
      return { face: cand.face, color: centers[cand.face], flipMove: cand.flipMove };
    }
  }
  return null;
}

/** 驗證是否只要轉 1 下底層 D / D' / D2 就能完成第一層或顯著對齊底面十字 */
function findBottomAlignmentMove(
  state: CubeState,
  current: LayerProgress,
): { move: 'D' | "D'" | 'D2'; completesFirstLayer: boolean; newCross: number } | null {
  let best: { move: 'D' | "D'" | 'D2'; completesFirstLayer: boolean; newCross: number; newCorners: number } | null =
    null;

  for (const move of ['D', "D'", 'D2'] as const) {
    const clone = state.clone();
    clone.applyMove(parseMoveToken(move, 3));
    const after = measureHorizontalLayer(clone, -2, 'D');
    const completesFirstLayer = after.cross === 4 && after.corners === 4;

    if (completesFirstLayer) {
      return { move, completesFirstLayer: true, newCross: 4 };
    }
    if (
      after.cross > current.cross &&
      (!best ||
        after.cross > best.newCross ||
        (after.cross === best.newCross && after.corners > best.newCorners))
    ) {
      best = { move, completesFirstLayer: false, newCross: after.cross, newCorners: after.corners };
    }
  }

  return best ? { move: best.move, completesFirstLayer: false, newCross: best.newCross } : null;
}

/**
 * 階段 1（底面十字）：在克隆盤面上搜尋 1～4 步「嚴格提升底面十字對齊數」的真實步法，
 * 涵蓋原地翻反邊 4 步保護公式（如 F' D R' D'），絕不回傳無效來回步。
 */
function findVerifiedCrossNextMoves(
  state: CubeState,
  currentCross: number,
  wrongSides: readonly ('F' | 'R' | 'B' | 'L')[],
): string | undefined {
  const testSeq = (seq: string): number => {
    const clone = state.clone();
    clone.applyMoves(parseNotation(seq, 3));
    return measureHorizontalLayer(clone, -2, 'D').cross;
  };

  const sideMoves: string[] = [];
  for (const f of SIDE_FACES) {
    sideMoves.push(f, `${f}'`, `${f}2`);
  }
  const uMods = ['U', "U'", 'U2'] as const;
  const dPairs: ReadonlyArray<readonly [string, string]> = [
    ['D', "D'"],
    ["D'", 'D'],
    ['D2', 'D2'],
  ];

  // 1. 1 步側面直接進底十字
  for (const m of sideMoves) {
    if (testSeq(m) > currentCross) return m;
  }

  // 2. 2 步：頂層對齊落底（U? + 側面）或側面連轉
  for (const u of uMods) {
    for (const m of sideMoves) {
      const seq = `${u} ${m}`;
      if (testSeq(seq) > currentCross) return seq;
    }
  }
  for (const m1 of sideMoves) {
    for (const m2 of sideMoves) {
      if (m1[0] === m2[0]) continue;
      const seq = `${m1} ${m2}`;
      if (testSeq(seq) > currentCross) return seq;
    }
  }

  // 3. 3 步：假一面錯邊置換、中層保護插入、頂層翻反邊
  for (const bad of wrongSides) {
    for (const u of U_PRE_MOVES) {
      for (const target of SIDE_FACES) {
        if (target === bad) continue;
        const seq = u ? `${bad}2 ${u} ${target}2` : `${bad}2 ${target}2`;
        if (testSeq(seq) > currentCross) return seq;
      }
    }
  }
  for (const [d, dInv] of dPairs) {
    for (const m of sideMoves) {
      const seq = `${d} ${m} ${dInv}`;
      if (testSeq(seq) > currentCross) return seq;
    }
  }
  for (const target of wrongSides) {
    const idx = SIDE_FACES.indexOf(target);
    const left = SIDE_FACES[(idx + 3) % 4];
    const right = SIDE_FACES[(idx + 1) % 4];
    for (const adj of [left, right]) {
      for (const [a1, aInv] of [
        [adj, `${adj}'`],
        [`${adj}'`, adj],
      ]) {
        for (const t of [target, `${target}'`, `${target}2`]) {
          const seq = `${a1} ${t} ${aInv}`;
          if (testSeq(seq) > currentCross) return seq;
        }
      }
    }
  }

  // 4. 4 步：底層原地翻反邊保護公式、頂層對齊後翻反插入、踢出落位
  for (const bad of wrongSides) {
    const idx = SIDE_FACES.indexOf(bad);
    const left = SIDE_FACES[(idx + 3) % 4];
    const right = SIDE_FACES[(idx + 1) % 4];
    for (const bMove of [bad, `${bad}'`]) {
      for (const [d, dInv] of dPairs) {
        for (const adj of [left, right]) {
          for (const aMove of [adj, `${adj}'`]) {
            const seq = `${bMove} ${d} ${aMove} ${dInv}`;
            if (testSeq(seq) > currentCross) return seq;
          }
        }
      }
    }
  }
  for (const u of uMods) {
    for (const target of wrongSides) {
      const idx = SIDE_FACES.indexOf(target);
      const left = SIDE_FACES[(idx + 3) % 4];
      const right = SIDE_FACES[(idx + 1) % 4];
      for (const adj of [left, right]) {
        for (const [a1, aInv] of [
          [adj, `${adj}'`],
          [`${adj}'`, adj],
        ]) {
          for (const t of [target, `${target}'`]) {
            const seq = `${u} ${a1} ${t} ${aInv}`;
            if (testSeq(seq) > currentCross) return seq;
          }
        }
      }
    }
  }
  for (const s of SIDE_FACES) {
    for (const [s1, sInv] of [
      [s, `${s}'`],
      [`${s}'`, s],
    ]) {
      for (const u of uMods) {
        const seq3 = `${s1} ${u} ${sInv}`;
        if (testSeq(seq3) > currentCross) return seq3;
        for (const target of wrongSides) {
          const seq4 = `${s1} ${u} ${sInv} ${target}2`;
          if (testSeq(seq4) > currentCross) return seq4;
        }
      }
    }
  }

  return undefined;
}

/**
 * 階段 2（第一層四角）：尋找最短已驗證的標準底角插入（或將卡在底層錯位的角塊踢至頂層）步法。
 */
function findVerifiedFirstLayerCornerMoves(
  state: CubeState,
  currentCorners: number,
): { moves: string; formulaName: string; isKickout: boolean } | null {
  const templates: ReadonlyArray<{ seq: string; name: string }> = [
    { seq: "R U R'", name: '右手插入' },
    { seq: "F' U' F", name: '左手插入' },
    { seq: "U R U' R'", name: '右手插入' },
    { seq: "U' F' U F", name: '左手插入' },
    { seq: "R U2 R' U' R U R'", name: '右手插入（底色朝上）' },
  ];

  let best: { moves: string; formulaName: string; len: number } | null = null;
  for (const tmpl of templates) {
    for (const rot of [0, 1, 2, 3] as const) {
      const rotated = rotateSeqAroundY(tmpl.seq, rot);
      for (const u of U_PRE_MOVES) {
        const seq = combineWithPrePostU(u, rotated);
        const clone = state.clone();
        clone.applyMoves(parseNotation(seq, 3));
        const after = measureHorizontalLayer(clone, -2, 'D');
        if (after.cross === 4 && after.corners > currentCorners) {
          const len = seq.split(/\s+/).length;
          if (!best || len < best.len) {
            best = { moves: seq, formulaName: tmpl.name, len };
          }
        }
      }
    }
  }
  if (best) {
    return { moves: best.moves, formulaName: best.formulaName, isKickout: false };
  }

  // 若所有錯位角塊都卡在底層槽位，挑選一個錯位角塊用 R U R' 踢上頂層（保留十字與其餘已對角塊）
  const curTopCount = countBottomColorCornersInTop(state);
  for (const rot of [0, 1, 2, 3] as const) {
    const seq = rotateSeqAroundY("R U R'", rot);
    const clone = state.clone();
    clone.applyMoves(parseNotation(seq, 3));
    const after = measureHorizontalLayer(clone, -2, 'D');
    if (
      after.cross === 4 &&
      after.corners >= currentCorners &&
      countBottomColorCornersInTop(clone) > curTopCount
    ) {
      return { moves: seq, formulaName: '踢出錯位底角', isKickout: true };
    }
  }

  return null;
}

/**
 * 階段 3（第二層中層四邊）：尋找已驗證的「對齊頂層＋右／左邊塊插入」或「踢出卡反中層邊」步法。
 */
function findVerifiedSecondLayerMoves(
  state: CubeState,
  currentMid: number,
): { moves: string; formulaName: string; formulaId: string; isKickout: boolean } | null {
  const templates: ReadonlyArray<{ seq: string; name: string; id: string }> = [
    { seq: "U R U' R' U' F' U F", name: '右邊塊插入', id: 'l1-right-edge' },
    { seq: "U' L' U L U F U' F'", name: '左邊塊插入', id: 'l1-left-edge' },
  ];

  let best: { moves: string; name: string; id: string; len: number } | null = null;
  for (const tmpl of templates) {
    for (const rot of [0, 1, 2, 3] as const) {
      const rotated = rotateSeqAroundY(tmpl.seq, rot);
      for (const u of U_PRE_MOVES) {
        const seq = combineWithPrePostU(u, rotated);
        const clone = state.clone();
        clone.applyMoves(parseNotation(seq, 3));
        const afterBottom = measureHorizontalLayer(clone, -2, 'D');
        const afterMid = countMiddleEdges(clone).solved;
        if (afterBottom.cross === 4 && afterBottom.corners === 4 && afterMid > currentMid) {
          const len = seq.split(/\s+/).length;
          if (!best || len < best.len) {
            best = { moves: seq, name: tmpl.name, id: tmpl.id, len };
          }
        }
      }
    }
  }
  if (best) {
    return { moves: best.moves, formulaName: best.name, formulaId: best.id, isKickout: false };
  }

  // 若頂層無可用中層邊（全部卡在中層裝反／錯位），用右邊塊插入把其中一條踢上頂層
  const curTopNonU = countNonTopEdgesInTop(state);
  for (const rot of [0, 1, 2, 3] as const) {
    const seq = rotateSeqAroundY("U R U' R' U' F' U F", rot);
    const clone = state.clone();
    clone.applyMoves(parseNotation(seq, 3));
    const afterBottom = measureHorizontalLayer(clone, -2, 'D');
    const afterMid = countMiddleEdges(clone).solved;
    if (
      afterBottom.cross === 4 &&
      afterBottom.corners === 4 &&
      afterMid >= currentMid &&
      countNonTopEdgesInTop(clone) > curTopNonU
    ) {
      return {
        moves: seq,
        formulaName: '右邊塊插入（踢出卡反邊）',
        formulaId: 'l1-right-edge',
        isKickout: true,
      };
    }
  }

  return null;
}

/** 階段 4～7（頂層 4LLL）：透過克隆實測找出精確 U 前置對齊＋對應標準公式（一路解到 100% 還原） */
function findVerifiedFormulaWithU(
  state: CubeState,
  formulaIds: readonly string[],
  checkGoal: (after: CubeState) => boolean,
  allowPostU = false,
): { moves: string; formula: Formula } | null {
  const postCandidates = allowPostU ? U_PRE_MOVES : [''];
  let best: { moves: string; formula: Formula; len: number } | null = null;

  for (const id of formulaIds) {
    const formula = getFormulaById(id);
    if (!formula) continue;
    for (const preU of U_PRE_MOVES) {
      for (const postU of postCandidates) {
        const seq = combineWithPrePostU(preU, formula.moves, postU);
        const clone = state.clone();
        clone.applyMoves(parseNotation(seq, 3));
        if (checkGoal(clone)) {
          const len = seq.split(/\s+/).length;
          if (!best || len < best.len) {
            best = { moves: seq, formula, len };
          }
        }
      }
    }
  }

  return best ? { moves: best.moves, formula: best.formula } : null;
}

/** 分析 3×3 魔術方塊目前屬於層先法（LBL）哪一階段並給出從頭到尾可執行的引導序列 */
function analyze3x3(state: CubeState): CoachAdvice {
  const center = get3x3Centers(state);
  const bottom = measureHorizontalLayer(state, -2, 'D');

  // 0. 優先檢查：是否底層已經拼好第一層，只是轉偏了 D / D' / D2！
  if (!(bottom.cross === 4 && bottom.corners === 4)) {
    const dAlign = findBottomAlignmentMove(state, bottom);
    if (dAlign?.completesFirstLayer) {
      return {
        stageId: 'ALIGN_FIRST_LAYER',
        stepBadge: '步驟 2 / 7',
        title: '第一層已完成（底層只差對齊中心）',
        progressText: '底面第一層已拼妥，僅底層偏了角度！',
        progressPercent: 26,
        diagnosis: `你的${COLOR_ZH[center.D]}色第一層其實已經全部拼好，只是底層沒有對齊中間層的四面中心色。`,
        nextMoves: dAlign.move,
        tip: '照上方亮燈步驟轉一下底層，第一層立刻對齊完成，馬上進入第二層！',
        recommendedFormulas: [],
      };
    }

    // 0.5 檢查：其他 5 面（U/F/B/R/L）是否已經拼好完整第一層！
    const solvedOther = findSolvedOtherFirstLayer(state);
    if (solvedOther) {
      return {
        stageId: 'FLIP_FIRST_LAYER',
        stepBadge: '步驟 2 / 7',
        title: `${COLOR_ZH[solvedOther.color]}面第一層完成（請翻到底部）`,
        progressText: `${COLOR_ZH[solvedOther.color]}色第一層已完整歸位！`,
        progressPercent: 28,
        diagnosis: `你已經完整拼好「${COLOR_ZH[solvedOther.color]}色」第一層（含側面第一圈全對齊），只是它目前不在底面。`,
        nextMoves: solvedOther.flipMove,
        tip:
          solvedOther.face === 'U'
            ? '請點右下角「⇅ 翻面」把完成的一面翻到底部，接著就能直接套用第二層邊塊公式！'
            : `請將「${COLOR_ZH[solvedOther.color]}面」轉到底部當底面（或照上方建議轉整顆方塊），就能接續解第二層！`,
        recommendedFormulas: pickFormulas(['l1-right-edge', 'l1-left-edge']),
      };
    }

    if (dAlign && dAlign.newCross > bottom.cross) {
      return {
        stageId: 'CROSS',
        stepBadge: '步驟 1 / 7',
        title: '底面十字只差轉底層對齊',
        progressText: `底面十字：${bottom.cross} → ${dAlign.newCross} / 4 條`,
        progressPercent: Math.round((bottom.cross / 4) * 14),
        diagnosis: `底面${COLOR_ZH[center.D]}色邊塊已經排好位置，只是底層角度偏了，轉一下底層就能對齊更多中心！`,
        nextMoves: dAlign.move,
        tip: '照上方亮燈步驟轉一下底層對齊中間層中心色，即可繼續下一條十字邊。',
        recommendedFormulas: [],
      };
    }
  }

  // 階段 1：底面十字（特別區分「假一面」與一般組裝十字）
  if (bottom.cross < 4) {
    const wrongFaceNames = bottom.wrongCrossSides.map((f) => `${COLOR_ZH[center[f]]}面`).join('、');
    const nextMoves = findVerifiedCrossNextMoves(state, bottom.cross, bottom.wrongCrossSides);

    if (bottom.faceSameColorCount === 9 || bottom.crossColorOnlyCount === 4) {
      const isFullFakeFace = bottom.faceSameColorCount === 9;
      return {
        stageId: 'CROSS',
        stepBadge: '步驟 1 / 7',
        title: isFullFakeFace ? '偵測到「假一面」（側面沒對齊）' : '底面十字側面顏色未對齊',
        progressText: `底面十字：${bottom.cross} / 4 條側面正確（錯誤：${wrongFaceNames}）`,
        progressPercent: Math.round((bottom.cross / 4) * 14),
        diagnosis: isFullFakeFace
          ? `你的${COLOR_ZH[center.D]}色底面雖然 9 格都同色了，但「${wrongFaceNames}」底邊的側面顏色沒跟中心對齊！層先法必須「底面＋側面第一圈」全對齊才能解第二層。`
          : `底面${COLOR_ZH[center.D]}色十字 4 條都朝下了，但「${wrongFaceNames}」側面顏色裝錯位！`,
        nextMoves,
        tip: '依序按完上方全部亮燈步驟，就能把錯位的底邊安全調整到正確中心！',
        recommendedFormulas: [],
      };
    }

    return {
      stageId: 'CROSS',
      stepBadge: '步驟 1 / 7',
      title: `組裝${COLOR_ZH[center.D]}色底面十字`,
      progressText: `底面十字：${bottom.cross} / 4 條已對齊`,
      progressPercent: Math.round((bottom.cross / 4) * 14),
      diagnosis:
        wrongFaceNames.length > 0
          ? `還缺「${wrongFaceNames}」的${COLOR_ZH[center.D]}色底邊未歸位。`
          : undefined,
      nextMoves,
      tip: `請照上方亮燈步驟依序全部按完，就能再對好 1 條${COLOR_ZH[center.D]}色底邊！`,
      recommendedFormulas: [],
    };
  }

  // 階段 2：底層四角（完成第一面＋第一層，全程給出具體可執行的插入／踢出步驟）
  if (bottom.corners < 4) {
    const isFakeCornerFace = bottom.faceSameColorCount === 9;
    const cornerPlan = findVerifiedFirstLayerCornerMoves(state, bottom.corners);

    return {
      stageId: 'FIRST_LAYER',
      stepBadge: '步驟 2 / 7',
      title: isFakeCornerFace ? '底面十字已對，但底角裝錯位！' : '完成第一層角塊',
      progressText: `底層角塊：${bottom.corners} / 4 顆已歸位`,
      progressPercent: 14 + Math.round((bottom.corners / 4) * 14),
      diagnosis: isFakeCornerFace
        ? `底面雖然 9 格都${COLOR_ZH[center.D]}色，但「${bottom.wrongCornerLabels.join('、')}」側面顏色裝反或裝錯槽位！`
        : cornerPlan?.isKickout
          ? `剩餘未歸位底角（${bottom.wrongCornerLabels.join('、')}）正卡在底層槽位裡，先用 3 步踢上頂層再插回！`
          : undefined,
      activeFormulaName: cornerPlan?.formulaName,
      nextMoves: cornerPlan?.moves,
      tip: cornerPlan
        ? `依序按完上方「${cornerPlan.formulaName}」亮燈步驟，就能${cornerPlan.isKickout ? '把錯位底角安全踢上頂層' : '讓 1 顆底角精準歸位'}！`
        : `在頂層找到含${COLOR_ZH[center.D]}色的角塊，轉到目標槽位正上方做「右手插入」直到歸位。`,
      recommendedFormulas: pickFormulas(['l1-right-insert', 'l1-left-insert']),
    };
  }

  // 階段 3：第二層中層四條邊塊（全程給出對齊＋右／左邊塊插入，或踢出卡反邊步驟）
  const mid = countMiddleEdges(state);
  if (mid.solved < 4) {
    const midPlan = findVerifiedSecondLayerMoves(state, mid.solved);

    return {
      stageId: 'SECOND_LAYER',
      stepBadge: '步驟 3 / 7',
      title: midPlan?.isKickout ? '第二層邊塊卡在中層（請先踢出）' : '還原第二層邊塊',
      progressText: `中層邊塊：${mid.solved} / 4 條已歸位`,
      progressPercent: 28 + Math.round((mid.solved / 4) * 16),
      diagnosis: midPlan?.isKickout
        ? `頂層已經沒有不含${COLOR_ZH[center.U]}色的邊塊了！「${mid.wrongLabels.join('、')}」卡在中層槽位裡（裝錯位或顏色裝反），先照步驟踢回頂層。`
        : `還剩「${mid.wrongLabels.join('、')}」未歸位，已自動對齊並帶入完整插邊步驟！`,
      activeFormulaName: midPlan?.formulaName,
      nextMoves: midPlan?.moves,
      tip: '依序按完上方亮燈步驟（完整套用中層邊塊公式），按完後會自動進入下一條邊！',
      recommendedFormulas: pickFormulas(
        midPlan?.formulaId === 'l1-left-edge'
          ? ['l1-left-edge', 'l1-right-edge']
          : ['l1-right-edge', 'l1-left-edge'],
      ),
    };
  }

  // 階段 4：頂面十字（精準偵測 Dot / Line / L-shape，並附精確 U 前置對齊＋完整公式步驟）
  const top = measureTopLayer(state);
  if (top.edgesUp < 4) {
    const topEdgeUp = {
      B: getStickerColorAt(state, [0, 2, -2], 'U') === center.U,
      F: getStickerColorAt(state, [0, 2, 2], 'U') === center.U,
      L: getStickerColorAt(state, [-2, 2, 0], 'U') === center.U,
      R: getStickerColorAt(state, [2, 2, 0], 'U') === center.U,
    };
    const isLine = (topEdgeUp.L && topEdgeUp.R) || (topEdgeUp.F && topEdgeUp.B);
    const preferredIds =
      top.edgesUp === 0
        ? ['l2-oll-dot', 'l2-oll-line']
        : isLine
          ? ['l2-oll-line']
          : ['l2-oll-lshape'];

    const crossPlan = findVerifiedFormulaWithU(
      state,
      preferredIds,
      (after) => measureTopLayer(after).edgesUp === 4,
    );

    const shapeLabel =
      top.edgesUp === 0 ? '單點形 Dot' : isLine ? '一字形 Line' : '小拐角 L';

    return {
      stageId: 'TOP_CROSS',
      stepBadge: '步驟 4 / 7',
      title: `頂面十字（偵測：${shapeLabel}）`,
      progressText: `頂面邊塊：${top.edgesUp} / 4 條朝上（${shapeLabel}）`,
      progressPercent: top.edgesUp === 0 ? 48 : 52,
      activeFormulaName: crossPlan?.formula.name,
      nextMoves: crossPlan?.moves,
      tip: '前兩層已完美還原！照上方亮燈步驟依序按完，即可一步翻出完整頂面十字！',
      recommendedFormulas: pickFormulas(preferredIds),
    };
  }

  // 階段 5：頂面全同色（OCLL，精準套用 7 條 OCLL 一步翻正四顆頂角！）
  if (top.cornersUp < 4) {
    const ocllIds = [
      'l2-ocll-sune',
      'l2-ocll-antisune',
      'l2-ocll-h',
      'l2-ocll-pi',
      'l2-ocll-u',
      'l2-ocll-t',
      'l2-ocll-l',
    ];
    const ocllPlan = findVerifiedFormulaWithU(
      state,
      ocllIds,
      (after) => {
        const t = measureTopLayer(after);
        return t.edgesUp === 4 && t.cornersUp === 4;
      },
    );

    const recIds = ocllPlan ? [ocllPlan.formula.id] : ['l2-ocll-sune', 'l2-ocll-antisune'];
    return {
      stageId: 'TOP_FACE',
      stepBadge: '步驟 5 / 7',
      title: `頂面全同色（${ocllPlan ? ocllPlan.formula.name : `${top.cornersUp} 角朝上`}）`,
      progressText: `頂面角塊：${top.cornersUp} / 4 顆朝上`,
      progressPercent: 62 + top.cornersUp * 3,
      activeFormulaName: ocllPlan?.formula.name,
      nextMoves: ocllPlan?.moves,
      tip: '照上方亮燈步驟依序按完（已含頂層對齊），即可一次把整個頂面全部翻成同色！',
      recommendedFormulas: pickFormulas(recIds),
    };
  }

  // 階段 6：頂層角塊位置（T-perm / Y-perm 一步對好四組車頭燈！）
  if (top.headlightCount < 4) {
    const cornerPllIds =
      top.headlightCount >= 1 ? ['l2-pll-t', 'l1-corner-3cycle'] : ['l2-pll-y', 'l2-pll-t'];
    const pllCornerPlan = findVerifiedFormulaWithU(
      state,
      cornerPllIds,
      (after) => {
        const t = measureTopLayer(after);
        return t.cornersUp === 4 && t.headlightCount === 4;
      },
    );

    return {
      stageId: 'TOP_CORNERS',
      stepBadge: '步驟 6 / 7',
      title: `頂層角塊歸位（${top.headlightCount >= 1 ? '鄰角互換' : '對角互換'}）`,
      progressText:
        top.headlightCount >= 1 ? '已找到車頭燈（套用 T-perm 一次歸位）' : '四面無車頭燈（套用 Y-perm 對角互換）',
      progressPercent: 80,
      activeFormulaName: pllCornerPlan?.formula.name,
      nextMoves: pllCornerPlan?.moves,
      tip: '頂面已全同色！照上方亮燈步驟依序按完，即可將四顆頂層角塊全部歸位！',
      recommendedFormulas: pickFormulas(
        pllCornerPlan ? [pllCornerPlan.formula.id] : cornerPllIds,
      ),
    };
  }

  // 階段 7：頂層邊塊歸位（或最後一步 AUF 對齊 → 直接 100% 還原！）
  if (top.fullBarCount === 4) {
    let aufMove: string | undefined;
    for (const u of ['U', "U'", 'U2']) {
      const clone = state.clone();
      clone.applyMove(parseMoveToken(u, 3));
      if (clone.isSolved()) {
        aufMove = u;
        break;
      }
    }
    return {
      stageId: 'AUF',
      stepBadge: '最後 1 步！',
      title: '頂層對齊（AUF）',
      progressText: '只差轉這一下就 100% 還原！',
      progressPercent: 96,
      activeFormulaName: '最後對齊 (AUF)',
      nextMoves: aufMove,
      tip: '全部方塊都已就定位！按下最後這一步即刻通關！',
      recommendedFormulas: [],
    };
  }

  const edgePllIds = ['l2-pll-ua', 'l2-pll-ub', 'l2-pll-h', 'l2-pll-z'];
  const edgePlan = findVerifiedFormulaWithU(
    state,
    edgePllIds,
    (after) => after.isSolved(),
    true,
  );

  const fallbackIds =
    top.fullBarCount === 1
      ? ['l2-pll-ua', 'l2-pll-ub']
      : ['l2-pll-h', 'l2-pll-z'];

  return {
    stageId: 'TOP_EDGES',
    stepBadge: '步驟 7 / 7',
    title: `最後一步收尾（${edgePlan ? edgePlan.formula.name : '頂層換邊'}）`,
    progressText:
      top.fullBarCount === 1 ? '已有 1 面完整，剩 3 條邊塊循環' : '最後四邊對換即可通關！',
    progressPercent: 90,
    activeFormulaName: edgePlan?.formula.name,
    nextMoves: edgePlan?.moves,
    tip: '最後一段公式！照上方亮燈步驟一路按到底就會直接 100% 還原通關！',
    recommendedFormulas: pickFormulas(edgePlan ? [edgePlan.formula.id] : fallbackIds),
  };
}

/** 分析 4×4 / 5×5 高階方塊降階法（Reduction）進度並提示 Parity */
function analyzeBigCube(state: CubeState): CoachAdvice {
  const n = state.size;
  const maxC = n - 1;
  const cubies = state.getCubies();

  let solvedCenters = 0;
  for (const face of ['U', 'D', 'F', 'B', 'R', 'L'] as const) {
    const target = FACE_NORMALS[face];
    const centerColors = new Set<FaceColor>();
    for (const c of cubies) {
      if (c.stickers.length !== 1) continue;
      if (vecEq(multiplyMatrixVec(c.rotation, c.stickers[0].localNormal), target)) {
        centerColors.add(c.stickers[0].color);
      }
    }
    if (centerColors.size === 1) solvedCenters++;
  }

  if (solvedCenters < 6) {
    return {
      stageId: 'BIG_CENTERS',
      stepBadge: '降階 1 / 3',
      title: `${n}×${n} 組裝六面中心`,
      progressText: `中心純色完成：${solvedCenters} / 6 面`,
      progressPercent: Math.round((solvedCenters / 6) * 33),
      tip: `高階降階第一步：先在六面中央各自拼出 ${n - 2}×${n - 2} 純色中心（注意白黃、紅橙、綠藍相對順序）。`,
      recommendedFormulas: pickFormulas(
        n === 4 ? ['l4-4x4-edge-flip'] : ['l4-5x5-edge-flip'],
      ),
    };
  }

  const edgeGroups = new Map<string, Set<string>>();
  for (const c of cubies) {
    if (c.stickers.length !== 2) continue;
    const [x, y, z] = c.position;
    const key = [
      Math.abs(x) === maxC ? `x${x}` : 'xm',
      Math.abs(y) === maxC ? `y${y}` : 'ym',
      Math.abs(z) === maxC ? `z${z}` : 'zm',
    ].join('|');

    const sig = c.stickers
      .map((s) => {
        const wn = multiplyMatrixVec(c.rotation, s.localNormal);
        return `${wn.join(',')}:${s.color}`;
      })
      .sort()
      .join('+');

    let set = edgeGroups.get(key);
    if (!set) {
      set = new Set();
      edgeGroups.set(key, set);
    }
    set.add(sig);
  }

  let pairedEdges = 0;
  for (const sigSet of edgeGroups.values()) {
    if (sigSet.size === 1) pairedEdges++;
  }

  if (pairedEdges < 12) {
    return {
      stageId: 'BIG_EDGES',
      stepBadge: '降階 2 / 3',
      title: `${n}×${n} 邊塊配對（併邊）`,
      progressText: `已配對邊組：${pairedEdges} / 12 組`,
      progressPercent: 33 + Math.round((pairedEdges / 12) * 37),
      tip: '六面中心皆已完成！請用寬層橫切配對 12 組邊塊，若最後兩組方向相反可用「併邊槽位翻轉」修正。',
      recommendedFormulas: pickFormulas(
        n === 4 ? ['l4-4x4-edge-flip', 'l4-4x4-oll-parity'] : ['l4-5x5-edge-flip', 'l4-5x5-oll-parity'],
      ),
    };
  }

  return {
    stageId: 'BIG_3X3',
    stepBadge: '降階 3 / 3',
    title: `${n}×${n} 當作 3×3 收尾（含 Parity）`,
    progressText: '6 中心與 12 邊組已全部配對完成！',
    progressPercent: 78,
    tip:
      n === 4
        ? '現在只轉外層即可當作 3×3 解！若頂面十字奇數條請用 4×4 OLL Parity；最後剩兩組對邊互換請用 4×4 PLL Parity。'
        : '現在只轉外層即可當作 3×3 解！若最後邊塊兩側翼塊翻反請用 5×5 OLL Parity。',
    recommendedFormulas: pickFormulas(
      n === 4
        ? ['l4-4x4-oll-parity', 'l4-4x4-pll-parity', 'l1-sune']
        : ['l4-5x5-oll-parity', 'l1-sune'],
    ),
  };
}

/**
 * 即時攻略小幫手（純邏輯，零 Three.js / DOM 依賴）：
 * 讀取唯一真相來源 CubeState，自動判斷當前進度、卡關病因（如假一面／底層轉偏／中層裝反），
 * 並針對 3×3 全流程 1～7 階段輸出經克隆驗證、可從頭解到 100% 還原的完整引導步驟。
 */
export function analyzeCubeProgress(state: CubeState): CoachAdvice {
  if (state.isSolved()) {
    return {
      stageId: 'SOLVED',
      stepBadge: '已完成',
      title: '魔術方塊已完全還原！',
      progressText: '全部六面已歸位',
      progressPercent: 100,
      tip: '按空白鍵或點「打亂」就能開啟下一局挑戰，或打開「學公式」精進新手法！',
      recommendedFormulas: [],
    };
  }

  if (state.size === 3) {
    return analyze3x3(state);
  }
  return analyzeBigCube(state);
}
