import { CubeState, multiplyMatrixVec } from './CubeState';
import { getFormulaById, type Formula } from './formulas';
import { parseMoveToken, parseNotation } from './notation';
import type { CubeSize, Face, FaceColor, Vec3Int } from './types';

/** 引導流派：初階(極簡 LBL) / 中階(4LLL 兩段頂層) / 高階(CFOP F2L + 1-look OLL + 完整 21 PLL) */
export type CoachStyle = 'beginner' | 'intermediate' | 'advanced';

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
  | 'BIG_PARITY'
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
  /** 針對當前卡關盤面的具體診斷（例如假一面、裝反卡住、底層轉偏、4×4 Parity） */
  readonly diagnosis?: string;
  /** 本組引導步驟對應的公式名稱（例如「PLL 16：T-perm」、「4×4 OLL Parity」） */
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

const L3_F2L_IDS: readonly string[] = Array.from(
  { length: 41 },
  (_, i) => `l3-f2l-${String(i + 1).padStart(2, '0')}`,
);

const L3_OLL_IDS: readonly string[] = Array.from(
  { length: 57 },
  (_, i) => `l3-oll-${String(i + 1).padStart(2, '0')}`,
);

const L2_OCLL_IDS: readonly string[] = [
  'l2-ocll-sune',
  'l2-ocll-antisune',
  'l2-ocll-h',
  'l2-ocll-pi',
  'l2-ocll-u',
  'l2-ocll-t',
  'l2-ocll-l',
];

const ALL_21_PLL_IDS: readonly string[] = [
  'l3-pll-ua',
  'l3-pll-ub',
  'l3-pll-h',
  'l3-pll-z',
  'l3-pll-t',
  'l3-pll-jb',
  'l3-pll-ja',
  'l3-pll-y',
  'l3-pll-aa',
  'l3-pll-ab',
  'l3-pll-e',
  'l3-pll-f',
  'l3-pll-ra',
  'l3-pll-rb',
  'l3-pll-v',
  'l3-pll-na',
  'l3-pll-nb',
  'l3-pll-ga',
  'l3-pll-gb',
  'l3-pll-gc',
  'l3-pll-gd',
];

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

/** 過濾偶數階（4×4）無法執行的單一中層（M/E/S）或寬層混用公式 */
function isFormulaCompatibleWithSize(formula: Formula, size: CubeSize): boolean {
  if (size === 3) return true;
  if (size % 2 === 0 && /\b[MES][2']?\b/.test(formula.moves)) return false;
  if (size > 3 && /\b[UDLRFB]w|\b[udlrfb]/.test(formula.moves) && formula.size === 3) {
    return false;
  }
  return true;
}

/** 將只含 U/D/F/R/B/L 的公式繞 y 軸旋轉 rot 次（0..3），套用到任意角落或側面 */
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

/** 查詢指定座標與世界朝向上的貼紙顏色 */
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

/**
 * 泛化讀取 N×N（3×3 或已完成降階中心的 4×4 / 5×5）之六面中心色：
 * 奇數階讀中央塊，偶數階取該面任一中心塊貼紙色（降階完成時全中心同色）。
 */
function getVirtualCenters(state: CubeState): Record<Face, FaceColor> {
  const fallback: Record<Face, FaceColor> = {
    U: 'white',
    D: 'yellow',
    F: 'green',
    B: 'blue',
    R: 'red',
    L: 'orange',
  };
  const out = { ...fallback };
  const cubies = state.getCubies();
  for (const face of ['U', 'D', 'F', 'B', 'R', 'L'] as const) {
    if (state.size % 2 === 1) {
      out[face] = getFaceCenterColor(state, face) ?? fallback[face];
      continue;
    }
    const target = FACE_NORMALS[face];
    for (const c of cubies) {
      if (c.stickers.length !== 1) continue;
      if (vecEq(multiplyMatrixVec(c.rotation, c.stickers[0].localNormal), target)) {
        out[face] = c.stickers[0].color;
        break;
      }
    }
  }
  return out;
}

/** 泛化讀取 N×N（3×3 或已併邊的 4×4 / 5×5）指定稜線槽位朝向 queryFace 的貼紙色 */
function getVirtualEdgeColor(
  state: CubeState,
  faceA: Face,
  faceB: Face,
  queryFace: Face,
): FaceColor | null {
  const maxC = state.size - 1;
  const nA = FACE_NORMALS[faceA];
  const nB = FACE_NORMALS[faceB];
  const qNorm = FACE_NORMALS[queryFace];
  for (const c of state.getCubies()) {
    if (c.stickers.length !== 2) continue;
    const [x, y, z] = c.position;
    const matchA =
      (nA[0] === 0 || x === nA[0] * maxC) &&
      (nA[1] === 0 || y === nA[1] * maxC) &&
      (nA[2] === 0 || z === nA[2] * maxC);
    if (!matchA) continue;
    const matchB =
      (nB[0] === 0 || x === nB[0] * maxC) &&
      (nB[1] === 0 || y === nB[1] * maxC) &&
      (nB[2] === 0 || z === nB[2] * maxC);
    if (!matchB) continue;
    for (const s of c.stickers) {
      if (vecEq(multiplyMatrixVec(c.rotation, s.localNormal), qNorm)) {
        return s.color;
      }
    }
  }
  return null;
}

/** 泛化讀取 N×N 指定角塊（xSign, ySign, zSign ∈ {-1, 1}）朝向 queryFace 的貼紙色 */
function getVirtualCornerColor(
  state: CubeState,
  sx: -1 | 1,
  sy: -1 | 1,
  sz: -1 | 1,
  queryFace: Face,
): FaceColor | null {
  const maxC = state.size - 1;
  return getStickerColorAt(state, [sx * maxC, sy * maxC, sz * maxC], queryFace);
}

interface LayerProgress {
  cross: number;
  corners: number;
  faceSameColorCount: number;
  crossColorOnlyCount: number;
  wrongCrossSides: ('F' | 'R' | 'B' | 'L')[];
  wrongCornerLabels: string[];
}

/** 評估 N×N（3×3 或已降階 4×4/5×5）某一水平面（D 或 U）的第一層完整度與「假一面」狀態 */
function measureHorizontalLayer(
  state: CubeState,
  baseFace: 'D' | 'U',
): LayerProgress {
  const sy: -1 | 1 = baseFace === 'D' ? -1 : 1;
  const center = getVirtualCenters(state);
  const baseColor = center[baseFace];

  let cross = 0;
  let crossColorOnlyCount = 0;
  const wrongCrossSides: ('F' | 'R' | 'B' | 'L')[] = [];
  for (const side of SIDE_FACES) {
    const baseMatch = getVirtualEdgeColor(state, baseFace, side, baseFace) === baseColor;
    if (baseMatch) crossColorOnlyCount++;
    const sideMatch = getVirtualEdgeColor(state, baseFace, side, side) === center[side];
    if (baseMatch && sideMatch) {
      cross++;
    } else {
      wrongCrossSides.push(side);
    }
  }

  const cornerDefs: Array<{ sx: -1 | 1; sz: -1 | 1; s1: Face; s2: Face }> = [
    { sx: 1, sz: 1, s1: 'R', s2: 'F' },
    { sx: -1, sz: 1, s1: 'L', s2: 'F' },
    { sx: 1, sz: -1, s1: 'R', s2: 'B' },
    { sx: -1, sz: -1, s1: 'L', s2: 'B' },
  ];
  let corners = 0;
  let cornersBaseMatch = 0;
  const wrongCornerLabels: string[] = [];
  for (const c of cornerDefs) {
    const baseOk = getVirtualCornerColor(state, c.sx, sy, c.sz, baseFace) === baseColor;
    if (baseOk) cornersBaseMatch++;
    const ok =
      baseOk &&
      getVirtualCornerColor(state, c.sx, sy, c.sz, c.s1) === center[c.s1] &&
      getVirtualCornerColor(state, c.sx, sy, c.sz, c.s2) === center[c.s2];
    if (ok) {
      corners++;
    } else {
      wrongCornerLabels.push(`${COLOR_ZH[center[c.s2]]}-${COLOR_ZH[center[c.s1]]}角`);
    }
  }

  // 換算等效 9 格面純色數（1 中心 + 4 邊 + 4 角）
  const faceSameColorCount = 1 + crossColorOnlyCount + cornersBaseMatch;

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
  const center = getVirtualCenters(state);
  const midDefs: Array<{ s1: Face; s2: Face }> = [
    { s1: 'R', s2: 'F' },
    { s1: 'L', s2: 'F' },
    { s1: 'R', s2: 'B' },
    { s1: 'L', s2: 'B' },
  ];
  let solved = 0;
  const wrongLabels: string[] = [];
  for (const m of midDefs) {
    if (
      getVirtualEdgeColor(state, m.s1, m.s2, m.s1) === center[m.s1] &&
      getVirtualEdgeColor(state, m.s1, m.s2, m.s2) === center[m.s2]
    ) {
      solved++;
    } else {
      wrongLabels.push(`${COLOR_ZH[center[m.s2]]}-${COLOR_ZH[center[m.s1]]}邊`);
    }
  }
  return { solved, wrongLabels };
}

function countBottomColorCornersInTop(state: CubeState): number {
  const center = getVirtualCenters(state);
  const topCorners: Array<[ -1 | 1, -1 | 1 ]> = [
    [1, 1],
    [-1, 1],
    [1, -1],
    [-1, -1],
  ];
  let count = 0;
  for (const [sx, sz] of topCorners) {
    const s1: Face = sx > 0 ? 'R' : 'L';
    const s2: Face = sz > 0 ? 'F' : 'B';
    const cols = [
      getVirtualCornerColor(state, sx, 1, sz, 'U'),
      getVirtualCornerColor(state, sx, 1, sz, s1),
      getVirtualCornerColor(state, sx, 1, sz, s2),
    ];
    if (cols.includes(center.D)) count++;
  }
  return count;
}

function countNonTopEdgesInTop(state: CubeState): number {
  const center = getVirtualCenters(state);
  let count = 0;
  for (const side of SIDE_FACES) {
    const upC = getVirtualEdgeColor(state, 'U', side, 'U');
    const sideC = getVirtualEdgeColor(state, 'U', side, side);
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
  const center = getVirtualCenters(state);
  let edgesUp = 0;
  for (const side of SIDE_FACES) {
    if (getVirtualEdgeColor(state, 'U', side, 'U') === center.U) edgesUp++;
  }

  const cornersUp =
    Number(getVirtualCornerColor(state, -1, 1, 1, 'U') === center.U) +
    Number(getVirtualCornerColor(state, 1, 1, 1, 'U') === center.U) +
    Number(getVirtualCornerColor(state, -1, 1, -1, 'U') === center.U) +
    Number(getVirtualCornerColor(state, 1, 1, -1, 'U') === center.U);

  const topSides: Array<{ face: Face; c1: [-1 | 1, -1 | 1]; c2: [-1 | 1, -1 | 1] }> = [
    { face: 'F', c1: [-1, 1], c2: [1, 1] },
    { face: 'R', c1: [1, 1], c2: [1, -1] },
    { face: 'B', c1: [1, -1], c2: [-1, -1] },
    { face: 'L', c1: [-1, -1], c2: [-1, 1] },
  ];
  let headlightCount = 0;
  let fullBarCount = 0;
  for (const side of topSides) {
    const col1 = getVirtualCornerColor(state, side.c1[0], 1, side.c1[1], side.face);
    const colE = getVirtualEdgeColor(state, 'U', side.face, side.face);
    const col2 = getVirtualCornerColor(state, side.c2[0], 1, side.c2[1], side.face);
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
  const centers = getVirtualCenters(state);

  for (const cand of candidates) {
    const clone = state.clone();
    clone.applyMove(parseMoveToken(cand.flipMove, state.size));
    const after = measureHorizontalLayer(clone, 'D');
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
    clone.applyMove(parseMoveToken(move, state.size));
    const after = measureHorizontalLayer(clone, 'D');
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
 * 同時相容 3×3 與已完成降階的 4×4 / 5×5。
 */
function findVerifiedCrossNextMoves(
  state: CubeState,
  currentCross: number,
  wrongSides: readonly ('F' | 'R' | 'B' | 'L')[],
): string | undefined {
  const n = state.size;
  const testSeq = (seq: string): number => {
    const clone = state.clone();
    clone.applyMoves(parseNotation(seq, n));
    return measureHorizontalLayer(clone, 'D').cross;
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

  for (const m of sideMoves) {
    if (testSeq(m) > currentCross) return m;
  }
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

/** 統計 4 個 F2L 槽位（FR/FL/BR/BL 各自的「底角＋中層邊同時歸位」）已完成槽數 */
function countSolvedF2LSlots(state: CubeState): number {
  const center = getVirtualCenters(state);
  const slots: Array<{ sx: -1 | 1; sz: -1 | 1; s1: Face; s2: Face }> = [
    { sx: 1, sz: 1, s1: 'R', s2: 'F' },
    { sx: -1, sz: 1, s1: 'L', s2: 'F' },
    { sx: 1, sz: -1, s1: 'R', s2: 'B' },
    { sx: -1, sz: -1, s1: 'L', s2: 'B' },
  ];
  let solved = 0;
  for (const sl of slots) {
    const cornerOk =
      getVirtualCornerColor(state, sl.sx, -1, sl.sz, 'D') === center.D &&
      getVirtualCornerColor(state, sl.sx, -1, sl.sz, sl.s1) === center[sl.s1] &&
      getVirtualCornerColor(state, sl.sx, -1, sl.sz, sl.s2) === center[sl.s2];
    const edgeOk =
      getVirtualEdgeColor(state, sl.s1, sl.s2, sl.s1) === center[sl.s1] &&
      getVirtualEdgeColor(state, sl.s1, sl.s2, sl.s2) === center[sl.s2];
    if (cornerOk && edgeOk) solved++;
  }
  return solved;
}

/**
 * 高階 CFOP 完整 41 式 F2L 引擎：
 * 掃描全部 41 條無換手 F2L（繞 y 軸套用至四個槽位＋前置 U 對齊），
 * 直接把「底角＋中層邊」成對送入槽位，並保護所有已完成的 F2L 槽位與底面十字！
 * 若所有剩餘槽位的角邊互相卡在別的槽位內，則自動產出 3 步無損取出（R U R'）拆槽。
 */
function findVerifiedF2LPairMoves(
  state: CubeState,
  currentSlots: number,
): { moves: string; formula: Formula; isExtract: boolean } | null {
  const n = state.size;
  let best: { moves: string; formula: Formula; len: number } | null = null;

  for (const id of L3_F2L_IDS) {
    const formula = getFormulaById(id);
    if (!formula || !isFormulaCompatibleWithSize(formula, n)) continue;
    for (const rot of [0, 1, 2, 3] as const) {
      const rotated = rotateSeqAroundY(formula.moves, rot);
      for (const u of U_PRE_MOVES) {
        const seq = combineWithPrePostU(u, rotated);
        const clone = state.clone();
        clone.applyMoves(parseNotation(seq, n));
        if (measureHorizontalLayer(clone, 'D').cross !== 4) continue;
        if (countSolvedF2LSlots(clone) > currentSlots) {
          const len = seq.split(/\s+/).length;
          if (!best || len < best.len) {
            best = { moves: seq, formula, len };
          }
        }
      }
    }
  }
  if (best) {
    return { moves: best.moves, formula: best.formula, isExtract: false };
  }

  // 若剩餘配對的角與邊彼此交叉卡在別的未完成槽位：挑一個未完成槽位用 3 步 R U R' 無損取出至頂層！
  const curTopPieces = countBottomColorCornersInTop(state) + countNonTopEdgesInTop(state);
  const f2l04 = getFormulaById('l3-f2l-04')!;
  for (const rot of [0, 1, 2, 3] as const) {
    const seq = rotateSeqAroundY("R U R'", rot);
    const clone = state.clone();
    clone.applyMoves(parseNotation(seq, n));
    if (
      measureHorizontalLayer(clone, 'D').cross === 4 &&
      countSolvedF2LSlots(clone) >= currentSlots &&
      countBottomColorCornersInTop(clone) + countNonTopEdgesInTop(clone) > curTopPieces
    ) {
      return { moves: seq, formula: f2l04, isExtract: true };
    }
  }

  return null;
}

/** 階段 2（第一層四角）：依初階（只用標準右手/左手 4 步插入）與中階（最短 3 步插入）提供差異化步法 */
function findVerifiedFirstLayerCornerMoves(
  state: CubeState,
  currentCorners: number,
  style: CoachStyle,
): { moves: string; formulaName: string; isKickout: boolean } | null {
  const n = state.size;
  const templates: ReadonlyArray<{ seq: string; name: string }> =
    style === 'beginner'
      ? [
          { seq: "U R U' R'", name: '右手插入（初階）' },
          { seq: "U' L' U L", name: '左手插入（初階）' },
          { seq: "R U R' U' R U R' U' R U R'", name: '右手循環×3（底色朝上）' },
        ]
      : [
          { seq: "R U R'", name: '3步快速右入槽' },
          { seq: "F' U' F", name: '3步快速前入槽' },
          { seq: "U R U' R'", name: '右手插入' },
          { seq: "U' F' U F", name: '左手插入' },
          { seq: "R U2 R' U' R U R'", name: '底色朝上配對' },
        ];

  let best: { moves: string; formulaName: string; len: number } | null = null;
  for (const tmpl of templates) {
    for (const rot of [0, 1, 2, 3] as const) {
      const rotated = rotateSeqAroundY(tmpl.seq, rot);
      for (const u of U_PRE_MOVES) {
        const seq = combineWithPrePostU(u, rotated);
        const clone = state.clone();
        clone.applyMoves(parseNotation(seq, n));
        const after = measureHorizontalLayer(clone, 'D');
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

  const curTopCount = countBottomColorCornersInTop(state);
  for (const rot of [0, 1, 2, 3] as const) {
    const seq = rotateSeqAroundY("R U R'", rot);
    const clone = state.clone();
    clone.applyMoves(parseNotation(seq, n));
    const after = measureHorizontalLayer(clone, 'D');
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

/** 階段 3（第二層中層四邊）：尋找已驗證的「對齊頂層＋右／左邊塊插入」或「踢出卡反中層邊」步法 */
function findVerifiedSecondLayerMoves(
  state: CubeState,
  currentMid: number,
): { moves: string; formulaName: string; formulaId: string; isKickout: boolean } | null {
  const n = state.size;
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
        clone.applyMoves(parseNotation(seq, n));
        const afterBottom = measureHorizontalLayer(clone, 'D');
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

  const curTopNonU = countNonTopEdgesInTop(state);
  for (const rot of [0, 1, 2, 3] as const) {
    const seq = rotateSeqAroundY("U R U' R' U' F' U F", rot);
    const clone = state.clone();
    clone.applyMoves(parseNotation(seq, n));
    const afterBottom = measureHorizontalLayer(clone, 'D');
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

/** 透過克隆實測找出精確 U 前置對齊（與可選 U 後置）＋對應標準公式 */
function findVerifiedFormulaWithU(
  state: CubeState,
  formulaIds: readonly string[],
  checkGoal: (after: CubeState) => boolean,
  allowPostU = false,
): { moves: string; formula: Formula } | null {
  const n = state.size;
  const postCandidates = allowPostU ? U_PRE_MOVES : [''];
  let best: { moves: string; formula: Formula; len: number } | null = null;

  for (const id of formulaIds) {
    const formula = getFormulaById(id);
    if (!formula || !isFormulaCompatibleWithSize(formula, n)) continue;
    for (const preU of U_PRE_MOVES) {
      for (const postU of postCandidates) {
        const seq = combineWithPrePostU(preU, formula.moves, postU);
        const clone = state.clone();
        clone.applyMoves(parseNotation(seq, n));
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

/** 檢查 3×3 或已降階 4×4 / 5×5 的單步或多步 3×3 階段（支援初階／中階／高階三流派＋4×4 Parity） */
function analyzeReducedAs3x3(
  state: CubeState,
  style: CoachStyle,
  isBigCubeStage3: boolean,
): CoachAdvice {
  const n = state.size;
  const center = getVirtualCenters(state);
  const bottom = measureHorizontalLayer(state, 'D');
  const styleTag =
    style === 'beginner' ? '初階 LBL' : style === 'advanced' ? '高階 CFOP' : '中階 4LLL';
  const stepBadgeFor = (lblStep: string, cfopStep: string): string =>
    isBigCubeStage3
      ? `降階 3/3 · ${styleTag}`
      : style === 'advanced'
        ? `CFOP ${cfopStep}`
        : `${styleTag} ${lblStep}`;

  const stagePrefix = isBigCubeStage3 ? `${n}×${n} 降階收尾 · ` : '';

  // 0. 優先檢查：是否底層已經拼好第一層，只是轉偏了 D / D' / D2！
  if (!(bottom.cross === 4 && bottom.corners === 4)) {
    const dAlign = findBottomAlignmentMove(state, bottom);
    if (dAlign?.completesFirstLayer) {
      return {
        stageId: 'ALIGN_FIRST_LAYER',
        stepBadge: stepBadgeFor('2/7', '2/4'),
        title: `${stagePrefix}第一層已完成（底層只差對齊）`,
        progressText: '底面第一層已拼妥，僅底層偏了角度！',
        progressPercent: isBigCubeStage3 ? 82 : 26,
        diagnosis: `你的${COLOR_ZH[center.D]}色第一層其實已經全部拼好，只是底層沒有對齊中間層的四面中心色。`,
        nextMoves: dAlign.move,
        tip: '照上方亮燈步驟轉一下底層，第一層立刻對齊完成，馬上進入下一步！',
        recommendedFormulas: [],
      };
    }

    const solvedOther = findSolvedOtherFirstLayer(state);
    if (solvedOther) {
      return {
        stageId: 'FLIP_FIRST_LAYER',
        stepBadge: stepBadgeFor('2/7', '2/4'),
        title: `${stagePrefix}${COLOR_ZH[solvedOther.color]}面第一層完成（請翻到底部）`,
        progressText: `${COLOR_ZH[solvedOther.color]}色第一層已完整歸位！`,
        progressPercent: isBigCubeStage3 ? 82 : 28,
        diagnosis: `你已經完整拼好「${COLOR_ZH[solvedOther.color]}色」第一層（含側面第一圈全對齊），只是它目前不在底面。`,
        nextMoves: solvedOther.flipMove,
        tip:
          solvedOther.face === 'U'
            ? '請點右下角「⇅ 翻面」把完成的一面翻到底部，接著就能繼續解第二層！'
            : `請將「${COLOR_ZH[solvedOther.color]}面」轉到底部當底面（或照上方建議轉整顆方塊），就能接續解第二層！`,
        recommendedFormulas: pickFormulas(['l1-right-edge', 'l1-left-edge']),
      };
    }

    if (dAlign && dAlign.newCross > bottom.cross) {
      return {
        stageId: 'CROSS',
        stepBadge: stepBadgeFor('1/7', '1/4'),
        title: `${stagePrefix}底面十字只差轉底層對齊`,
        progressText: `底面十字：${bottom.cross} → ${dAlign.newCross} / 4 條`,
        progressPercent: isBigCubeStage3 ? 76 : Math.round((bottom.cross / 4) * 14),
        diagnosis: `底面${COLOR_ZH[center.D]}色邊塊已經排好位置，只是底層角度偏了，轉一下底層就能對齊更多中心！`,
        nextMoves: dAlign.move,
        tip: '照上方亮燈步驟轉一下底層對齊中間層中心色，即可繼續下一條十字邊。',
        recommendedFormulas: [],
      };
    }
  }

  // 階段 1：底面十字
  if (bottom.cross < 4) {
    const wrongFaceNames = bottom.wrongCrossSides.map((f) => `${COLOR_ZH[center[f]]}面`).join('、');
    const nextMoves = findVerifiedCrossNextMoves(state, bottom.cross, bottom.wrongCrossSides);

    if (bottom.faceSameColorCount === 9 || bottom.crossColorOnlyCount === 4) {
      const isFullFakeFace = bottom.faceSameColorCount === 9;
      return {
        stageId: 'CROSS',
        stepBadge: stepBadgeFor('1/7', '1/4'),
        title: `${stagePrefix}${isFullFakeFace ? '偵測到「假一面」（側面沒對齊）' : '底面十字側面顏色未對齊'}`,
        progressText: `底面十字：${bottom.cross} / 4 條側面正確（錯誤：${wrongFaceNames}）`,
        progressPercent: isBigCubeStage3 ? 76 + bottom.cross : Math.round((bottom.cross / 4) * 14),
        diagnosis: isFullFakeFace
          ? `你的${COLOR_ZH[center.D]}色底面雖然 9 格都同色了，但「${wrongFaceNames}」底邊的側面顏色沒跟中心對齊！必須「底面＋側面第一圈」全對齊才能進下一步。`
          : `底面${COLOR_ZH[center.D]}色十字 4 條都朝下了，但「${wrongFaceNames}」側面顏色裝錯位！`,
        nextMoves,
        tip: '依序按完上方全部亮燈步驟，就能把錯位的底邊安全調整到正確中心！',
        recommendedFormulas: [],
      };
    }

    const crossRoadmapTip =
      style === 'advanced'
        ? '高階 CFOP 路線：Cross → 完整 41 式 F2L（角邊同時入槽）→ 57 式 1-look OLL → 21 式 1-look PLL！'
        : style === 'beginner'
          ? '初階 LBL 路線：十字 → 底角（右手/左手）→ 中邊 → 單一十字 → 小魚 Sune → Aa → Ua，公式最少最易背！'
          : '中階 4LLL 路線：十字 → 快速底角 → 中邊 → 兩段 OLL（7 OCLL）→ 兩段 PLL！';

    return {
      stageId: 'CROSS',
      stepBadge: stepBadgeFor('1/7', '1/4'),
      title: `${stagePrefix}組裝${COLOR_ZH[center.D]}色底面十字`,
      progressText: `底面十字：${bottom.cross} / 4 條已對齊`,
      progressPercent: isBigCubeStage3 ? 76 + bottom.cross : Math.round((bottom.cross / 4) * 14),
      diagnosis:
        wrongFaceNames.length > 0
          ? `還缺「${wrongFaceNames}」的${COLOR_ZH[center.D]}色底邊未歸位。`
          : undefined,
      nextMoves,
      tip: crossRoadmapTip,
      recommendedFormulas: [],
    };
  }

  // 高階 CFOP 步驟 2/4：完整 41 式 F2L 四槽引擎（徹底取代分開解底角＋中邊！）
  const mid = countMiddleEdges(state);
  if (style === 'advanced' && (bottom.corners < 4 || mid.solved < 4)) {
    const solvedSlots = countSolvedF2LSlots(state);
    const f2lPlan = findVerifiedF2LPairMoves(state, solvedSlots);
    if (f2lPlan) {
      return {
        stageId: 'FIRST_LAYER',
        stepBadge: stepBadgeFor('2/7', '2/4'),
        title: `${stagePrefix}${f2lPlan.isExtract ? 'F2L 拆槽取出角邊' : `F2L 四槽組對（${f2lPlan.formula.name}）`}`,
        progressText: `CFOP F2L 槽位：${solvedSlots} / 4 槽已完成`,
        progressPercent: isBigCubeStage3
          ? 80 + solvedSlots * 2
          : 16 + Math.round((solvedSlots / 4) * 34),
        diagnosis: f2lPlan.isExtract
          ? '剩餘配對的角與邊交叉卡在別的槽位中，先用 3 步無損取出至頂層再一式入槽！'
          : `命中高階 41 式 F2L！同步歸位 1 顆底角＋1 條中層邊（不拆成初階兩階段）。`,
        activeFormulaName: f2lPlan.isExtract ? 'F2L 拆槽取出' : f2lPlan.formula.name,
        nextMoves: f2lPlan.moves,
        tip: '高階 CFOP 全程角邊同步入槽！按完上方亮燈步驟立即完成 1 組 F2L 槽位！',
        recommendedFormulas: [f2lPlan.formula],
      };
    }
  }

  // 階段 2：底層四角（初階只用 4 步右手/左手插入；中階用 3 步快速入槽）
  if (bottom.corners < 4) {
    const isFakeCornerFace = bottom.faceSameColorCount === 9;
    const cornerPlan = findVerifiedFirstLayerCornerMoves(state, bottom.corners, style);

    return {
      stageId: 'FIRST_LAYER',
      stepBadge: stepBadgeFor('2/7', '2/4'),
      title: `${stagePrefix}${isFakeCornerFace ? '底面十字已對，但底角裝錯位！' : `完成第一層角塊（${style === 'beginner' ? '初階右手/左手' : '中階快速入槽'}）`}`,
      progressText: `底層角塊：${bottom.corners} / 4 顆已歸位`,
      progressPercent: isBigCubeStage3
        ? 80 + bottom.corners
        : 14 + Math.round((bottom.corners / 4) * 14),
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

  // 階段 3：第二層中層四條邊塊
  if (mid.solved < 4) {
    const midPlan = findVerifiedSecondLayerMoves(state, mid.solved);

    return {
      stageId: 'SECOND_LAYER',
      stepBadge: stepBadgeFor('3/7', '2/4'),
      title: `${stagePrefix}${midPlan?.isKickout ? '第二層邊塊卡在中層（請先踢出）' : '還原第二層邊塊'}`,
      progressText: `中層邊塊：${mid.solved} / 4 條已歸位`,
      progressPercent: isBigCubeStage3
        ? 84 + mid.solved
        : 28 + Math.round((mid.solved / 4) * 16),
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

  const top = measureTopLayer(state);

  // 4×4 專屬偵測：頂面十字出現奇數條（1 或 3 條）→ 100% 是 4×4 OLL Parity！
  if (n === 4 && (top.edgesUp === 1 || top.edgesUp === 3)) {
    const parityFormula = getFormulaById('l4-4x4-oll-parity');
    const parityPlan =
      findVerifiedFormulaWithU(
        state,
        ['l4-4x4-oll-parity'],
        (after) => {
          const afterEdges = measureTopLayer(after).edgesUp;
          return afterEdges % 2 === 0 && afterEdges >= top.edgesUp;
        },
      ) ??
      findVerifiedFormulaWithU(
        state,
        ['l4-4x4-oll-parity'],
        (after) => measureTopLayer(after).edgesUp % 2 === 0,
      );
    return {
      stageId: 'BIG_PARITY',
      stepBadge: '4×4 Parity',
      title: '偵測到 4×4 OLL Parity（奇數條頂邊）',
      progressText: `頂面邊塊：${top.edgesUp} / 4 條朝上（3×3 不可能出現的奇數翻反）`,
      progressPercent: 90,
      diagnosis:
        '4×4 偶數階獨有的單邊翻轉（OLL Parity）！已自動排好對齊步驟，照著亮燈執行 15 步內層公式即可修正為正常偶數條！',
      activeFormulaName: parityFormula?.name ?? '4×4 OLL Parity',
      nextMoves: parityPlan?.moves ?? parityFormula?.moves,
      tip: '注意公式內含「內層（2R / 2L）」與「外層」切換，請依照亮燈與橘色切層提示依序按下！',
      recommendedFormulas: pickFormulas(['l4-4x4-oll-parity']),
    };
  }

  // 高階 CFOP 步驟 3/4：完整 57 條 1-look OLL 全集掃描（3×3 100% 一步直接完成純色頂面！）
  if (style === 'advanced' && (top.edgesUp < 4 || top.cornersUp < 4)) {
    const oneLookOll = findVerifiedFormulaWithU(
      state,
      L3_OLL_IDS,
      (after) => {
        const t = measureTopLayer(after);
        return t.edgesUp === 4 && t.cornersUp === 4;
      },
    );
    if (oneLookOll) {
      return {
        stageId: 'TOP_FACE',
        stepBadge: stepBadgeFor('5/7', '3/4'),
        title: `${stagePrefix}1-look OLL（${oneLookOll.formula.name}）`,
        progressText: `頂面邊 ${top.edgesUp}/4 · 角 ${top.cornersUp}/4 → 57 式全集一步翻正！`,
        progressPercent: isBigCubeStage3 ? 91 : 72,
        activeFormulaName: oneLookOll.formula.name,
        nextMoves: oneLookOll.moves,
        tip: '高階 CFOP 完整 57 式 1-look OLL！一次按完直接跳過十字、整面全翻同色！',
        recommendedFormulas: [oneLookOll.formula],
      };
    }
  }

  // 階段 4：頂面十字
  if (top.edgesUp < 4) {
    const isLine =
      (getVirtualEdgeColor(state, 'U', 'L', 'U') === center.U &&
        getVirtualEdgeColor(state, 'U', 'R', 'U') === center.U) ||
      (getVirtualEdgeColor(state, 'U', 'F', 'U') === center.U &&
        getVirtualEdgeColor(state, 'U', 'B', 'U') === center.U);
    const shapeLabel =
      top.edgesUp === 0 ? '單點形 Dot' : isLine ? '一字形 Line' : '小拐角 L';

    if (style === 'beginner') {
      // 初階流派：只靠 1 條 l1-yellow-cross (F U R U' R' F')，最多 2 次完成頂面十字！
      const directPlan = findVerifiedFormulaWithU(
        state,
        ['l1-yellow-cross'],
        (after) => measureTopLayer(after).edgesUp > top.edgesUp,
      );
      const fallbackPlan =
        directPlan ??
        findVerifiedFormulaWithU(
          state,
          ['l1-yellow-cross'],
          (after) => measureTopLayer(after).edgesUp >= 2,
        );
      return {
        stageId: 'TOP_CROSS',
        stepBadge: stepBadgeFor('4/7', '3/4'),
        title: `${stagePrefix}頂面十字（初階單一公式 · ${shapeLabel}）`,
        progressText: `頂面邊塊：${top.edgesUp} / 4 條朝上`,
        progressPercent: isBigCubeStage3 ? 90 : top.edgesUp === 0 ? 48 : 52,
        activeFormulaName: '頂層十字（拐角）',
        nextMoves: fallbackPlan?.moves,
        tip: '初階流派只需背 1 條頂面十字公式！照上方亮燈按 1～2 輪就能翻出完整十字！',
        recommendedFormulas: pickFormulas(['l1-yellow-cross']),
      };
    }

    const preferredIds =
      top.edgesUp === 0
        ? ['l2-oll-dot', 'l2-oll-line']
        : isLine
          ? ['l2-oll-line']
          : ['l2-oll-lshape'];

    const crossPlan =
      findVerifiedFormulaWithU(
        state,
        preferredIds,
        (after) => measureTopLayer(after).edgesUp === 4,
      ) ??
      findVerifiedFormulaWithU(
        state,
        ['l2-oll-line', 'l2-oll-lshape'],
        (after) => measureTopLayer(after).edgesUp > top.edgesUp,
      );

    return {
      stageId: 'TOP_CROSS',
      stepBadge: stepBadgeFor('4/7', '3/4'),
      title: `${stagePrefix}頂面十字（偵測：${shapeLabel}）`,
      progressText: `頂面邊塊：${top.edgesUp} / 4 條朝上（${shapeLabel}）`,
      progressPercent: isBigCubeStage3 ? 90 : top.edgesUp === 0 ? 48 : 52,
      activeFormulaName: crossPlan?.formula.name,
      nextMoves: crossPlan?.moves,
      tip: '前兩層已完美還原！照上方亮燈步驟依序按完，即可一步翻出完整頂面十字！',
      recommendedFormulas: pickFormulas(preferredIds),
    };
  }

  // 階段 5：頂面全同色（初階：只用 Sune 小魚；中／高階：7 條 OCLL 一步翻正）
  if (top.cornersUp < 4) {
    if (style === 'beginner') {
      // 1. 先試能否 1 次 Sune 直接全翻正 (cornersUp === 4)
      // 2. 否則找 1 次 Sune 能變成「下一輪 1 次 Sune 就能全翻正的小魚」
      // 3. 否則找 1 次 Sune 能轉出 1 角朝上（小魚），確保嚴格收斂不循環！
      const canSolveInOneSune = (s: CubeState): boolean =>
        findVerifiedFormulaWithU(
          s,
          ['l1-sune'],
          (a) => {
            const t = measureTopLayer(a);
            return t.edgesUp === 4 && t.cornersUp === 4;
          },
        ) !== null;

      const sunePlan =
        findVerifiedFormulaWithU(
          state,
          ['l1-sune'],
          (a) => {
            const t = measureTopLayer(a);
            return t.edgesUp === 4 && t.cornersUp === 4;
          },
        ) ??
        findVerifiedFormulaWithU(
          state,
          ['l1-sune'],
          (a) => measureTopLayer(a).edgesUp === 4 && canSolveInOneSune(a),
        ) ??
        findVerifiedFormulaWithU(
          state,
          ['l1-sune'],
          (a) => {
            const t = measureTopLayer(a);
            return t.edgesUp === 4 && t.cornersUp === 1;
          },
        );

      return {
        stageId: 'TOP_FACE',
        stepBadge: stepBadgeFor('5/7', '3/4'),
        title: `${stagePrefix}頂面全同色（初階小魚 Sune）`,
        progressText: `頂面角塊：${top.cornersUp} / 4 顆朝上`,
        progressPercent: isBigCubeStage3 ? 92 : 62 + top.cornersUp * 3,
        activeFormulaName: 'Sune（小魚）',
        nextMoves: sunePlan?.moves,
        tip: '初階流派只用 1 條「Sune 小魚公式」，最多 1～3 輪就能把頂面全部翻成同色！',
        recommendedFormulas: pickFormulas(['l1-sune']),
      };
    }

    const ocllPlan = findVerifiedFormulaWithU(
      state,
      L2_OCLL_IDS,
      (after) => {
        const t = measureTopLayer(after);
        return t.edgesUp === 4 && t.cornersUp === 4;
      },
    );

    const recIds = ocllPlan ? [ocllPlan.formula.id] : ['l2-ocll-sune', 'l2-ocll-antisune'];
    return {
      stageId: 'TOP_FACE',
      stepBadge: stepBadgeFor('5/7', '3/4'),
      title: `${stagePrefix}頂面全同色（${ocllPlan ? ocllPlan.formula.name : `${top.cornersUp} 角朝上`}）`,
      progressText: `頂面角塊：${top.cornersUp} / 4 顆朝上`,
      progressPercent: isBigCubeStage3 ? 92 : 62 + top.cornersUp * 3,
      activeFormulaName: ocllPlan?.formula.name,
      nextMoves: ocllPlan?.moves,
      tip: '照上方亮燈步驟依序按完（已含頂層對齊），即可一次把整個頂面全部翻成同色！',
      recommendedFormulas: pickFormulas(recIds),
    };
  }

  // 最後 1 步 AUF 檢查（四面皆已有完整頂排）
  if (top.fullBarCount === 4) {
    let aufMove: string | undefined;
    for (const u of ['U', "U'", 'U2']) {
      const clone = state.clone();
      clone.applyMove(parseMoveToken(u, n));
      if (clone.isSolved()) {
        aufMove = u;
        break;
      }
    }
    return {
      stageId: 'AUF',
      stepBadge: '最後 1 步！',
      title: `${stagePrefix}頂層對齊（AUF）`,
      progressText: '只差轉這一下就 100% 還原！',
      progressPercent: 98,
      activeFormulaName: '最後對齊 (AUF)',
      nextMoves: aufMove,
      tip: '全部方塊都已就定位！按下最後這一步即刻通關！',
      recommendedFormulas: [],
    };
  }

  // 高階 CFOP：頂面全同色後直接掃描完整 21 條 1-look PLL，一步到位 100% 還原！
  if (style === 'advanced') {
    const oneLookPll = findVerifiedFormulaWithU(
      state,
      ALL_21_PLL_IDS,
      (after) => after.isSolved(),
      true,
    );
    if (oneLookPll) {
      return {
        stageId: 'TOP_EDGES',
        stepBadge: stepBadgeFor('7/7', '4/4'),
        title: `${stagePrefix}1-look PLL 收尾（${oneLookPll.formula.name}）`,
        progressText: '高階 21 條 PLL 精準命中，一步直接通關！',
        progressPercent: 94,
        activeFormulaName: oneLookPll.formula.name,
        nextMoves: oneLookPll.moves,
        tip: '高階 CFOP 一步收尾！照上方亮燈步驟按完直接 100% 還原通關！',
        recommendedFormulas: [oneLookPll.formula],
      };
    }
  }

  // 4×4 專屬偵測：若頂面全同色，先檢查是否直接一條 4×4 PLL Parity 就能還原！
  if (n === 4) {
    const directPllParity = findVerifiedFormulaWithU(
      state,
      ['l4-4x4-pll-parity'],
      (after) => after.isSolved(),
      true,
    );
    if (directPllParity) {
      return {
        stageId: 'BIG_PARITY',
        stepBadge: '4×4 Parity',
        title: '最後一步：4×4 PLL Parity（對邊互換）',
        progressText: '僅剩兩組對邊互換，做完即 100% 還原！',
        progressPercent: 95,
        diagnosis: '偵測到 4×4 偶數階獨有的兩組對邊互換（PLL Parity），照上方步驟執行即可直接通關！',
        activeFormulaName: directPllParity.formula.name,
        nextMoves: directPllParity.moves,
        tip: '請注意 2R2（內層）與 Uw2（寬層）的切層提示，按完立刻通關！',
        recommendedFormulas: [directPllParity.formula],
      };
    }
  }

  // 階段 6：頂層角塊位置
  if (top.headlightCount < 4) {
    const cornerPllIds =
      style === 'beginner'
        ? top.headlightCount >= 1
          ? ['l1-corner-3cycle', 'l2-pll-t']
          : ['l1-corner-3cycle', 'l2-pll-t']
        : top.headlightCount >= 1
          ? ['l2-pll-t', 'l1-corner-3cycle']
          : ['l2-pll-y', 'l2-pll-t'];

    const pllCornerPlan =
      findVerifiedFormulaWithU(
        state,
        cornerPllIds,
        (after) => {
          const t = measureTopLayer(after);
          return t.cornersUp === 4 && t.headlightCount === 4;
        },
      ) ??
      findVerifiedFormulaWithU(
        state,
        cornerPllIds,
        (after) => {
          const t = measureTopLayer(after);
          return t.cornersUp === 4 && t.headlightCount > top.headlightCount;
        },
      );

    return {
      stageId: 'TOP_CORNERS',
      stepBadge: isBigCubeStage3 ? '降階 3/3' : '步驟 6 / 7',
      title: `${stagePrefix}頂層角塊歸位（${top.headlightCount >= 1 ? '鄰角互換' : '對角互換'}）`,
      progressText:
        top.headlightCount >= 1
          ? '已找到車頭燈，執行換角公式即可對齊四角'
          : '四面無車頭燈，執行換角公式轉出車頭燈／對齊四角',
      progressPercent: isBigCubeStage3 ? 93 : 80,
      activeFormulaName: pllCornerPlan?.formula.name,
      nextMoves: pllCornerPlan?.moves,
      tip: '頂面已全同色！照上方亮燈步驟依序按完，即可將四顆頂層角塊全部歸位！',
      recommendedFormulas: pickFormulas(
        pllCornerPlan ? [pllCornerPlan.formula.id] : cornerPllIds,
      ),
    };
  }

  // 階段 7：頂層邊塊歸位（含 4×4 PLL Parity 鄰邊／奇數置換解救，以及初階單一 Ua 公式收尾）
  const edgePllIds =
    style === 'beginner'
      ? ['l1-edge-ua']
      : ['l2-pll-ua', 'l2-pll-ub', 'l2-pll-h', 'l2-pll-z'];

  const directEdgePlan = findVerifiedFormulaWithU(
    state,
    edgePllIds,
    (after) => after.isSolved(),
    true,
  );
  if (directEdgePlan) {
    return {
      stageId: 'TOP_EDGES',
      stepBadge: isBigCubeStage3 ? '降階 3/3' : '步驟 7 / 7',
      title: `${stagePrefix}最後一步收尾（${directEdgePlan.formula.name}）`,
      progressText: '最後一段公式，按完即 100% 還原！',
      progressPercent: 95,
      activeFormulaName: directEdgePlan.formula.name,
      nextMoves: directEdgePlan.moves,
      tip: '照上方亮燈步驟一路按到底就會直接 100% 還原通關！',
      recommendedFormulas: [directEdgePlan.formula],
    };
  }

  // 4×4 奇數邊置換（鄰邊互換等 3×3 不可能的 PLL Parity）：先做一次 4×4 PLL Parity 轉為偶數置換，下輪即可通關！
  if (n === 4) {
    const pllParity = getFormulaById('l4-4x4-pll-parity');
    if (pllParity) {
      // 檢查套用 4×4 PLL Parity 後是否立刻可被 Ua / Ub 解開（代表原本確實是奇數 PLL Parity）
      const probe = state.clone();
      probe.applyMoves(parseNotation(pllParity.moves, 4));
      const solvableAfterParity =
        probe.isSolved() ||
        measureTopLayer(probe).fullBarCount === 4 ||
        findVerifiedFormulaWithU(probe, ['l2-pll-ua', 'l2-pll-ub'], (a) => a.isSolved(), true) !== null ||
        findVerifiedFormulaWithU(probe, ['l2-pll-ua'], (a) => measureTopLayer(a).fullBarCount === 1) !== null;
      if (solvableAfterParity) {
        return {
          stageId: 'BIG_PARITY',
          stepBadge: '4×4 Parity',
          title: '偵測到 4×4 PLL Parity（兩邊互換）',
          progressText: '頂層出現偶數階專屬奇數邊置換，需先做一次 PLL Parity！',
          progressPercent: 93,
          diagnosis:
            '四角已對齊，但邊塊呈現 3×3 不可能出現的兩邊互換！先執行一次 4×4 PLL Parity 後即可用標準換邊公式收尾。',
          activeFormulaName: pllParity.name,
          nextMoves: pllParity.moves,
          tip: '照亮燈步驟完成 6 步 PLL Parity 後，下一組步驟會直接帶你 100% 還原！',
          recommendedFormulas: [pllParity],
        };
      }
    }
  }

  // 初階流派（或 4×4 遇到 H/Z 無法用 M2）：用 1 次 Ua 轉成可一步 Ua/Ub 收尾的狀態！
  const stepEdgePlan =
    findVerifiedFormulaWithU(
      state,
      ['l1-edge-ua'],
      (after) =>
        findVerifiedFormulaWithU(after, ['l1-edge-ua', 'l2-pll-ub'], (a) => a.isSolved(), true) !==
        null,
    ) ??
    findVerifiedFormulaWithU(
      state,
      ['l1-edge-ua'],
      (after) => measureTopLayer(after).fullBarCount >= 1,
    );

  return {
    stageId: 'TOP_EDGES',
    stepBadge: isBigCubeStage3 ? '降階 3/3' : '步驟 7 / 7',
    title: `${stagePrefix}頂層邊塊歸位（${stepEdgePlan?.formula.name ?? '三邊循環 Ua'}）`,
    progressText:
      top.fullBarCount === 1
        ? '已有 1 面完整，再做 1～2 次 Ua 即可通關'
        : '先做一次 Ua 轉出單面完整，下輪即一步通關！',
    progressPercent: 91,
    activeFormulaName: stepEdgePlan?.formula.name ?? '邊塊三循環（Ua）',
    nextMoves: stepEdgePlan?.moves,
    tip: '照上方亮燈步驟依序按完，接著就能進入最後收尾！',
    recommendedFormulas: pickFormulas(
      style === 'beginner' || n === 4 ? ['l1-edge-ua'] : ['l2-pll-ua', 'l2-pll-ub', 'l2-pll-h', 'l2-pll-z'],
    ),
  };
}

/** 分析 4×4 / 5×5 高階方塊降階法（Reduction）進度，並在降階 3/3 接軌全程亮燈帶解＋Parity 偵測 */
function analyzeBigCube(state: CubeState, style: CoachStyle): CoachAdvice {
  const n = state.size;
  const maxC = n - 1;
  const cubies = state.getCubies();

  // 1. 統計六面中心塊純色完成面數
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
      diagnosis:
        solvedCenters >= 4
          ? `太棒了！已經完成 ${solvedCenters} 面中心，剩最後兩面可用下方「最後兩中心交換」微調，不會弄亂已完成的四面！`
          : `先拼好白與黃兩組相對中心，再依「綠→紅→藍→橙」順時針順序拼好側面四組 ${n - 2}×${n - 2} 中心。`,
      tip: '完成全部 6 面純色中心後會自動進入「降階 2/3 併邊」；全併完後會開啟全程亮燈帶解！',
      recommendedFormulas: pickFormulas(
        n === 4
          ? ['l4-4x4-center-swap', 'l4-4x4-edge-flip']
          : ['l4-5x5-center-swap', 'l4-5x5-edge-flip'],
      ),
    };
  }

  // 2. 統計 12 組邊塊配對完成組數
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

  // 5×5 特殊偵測：11 / 12 邊已完成，檢查看是否為 5×5 最後一組邊 OLL Parity（可用 l4-5x5-oll-parity 一步配好第 12 組！）
  if (n === 5 && pairedEdges === 11) {
    const parity5 = getFormulaById('l4-5x5-oll-parity');
    if (parity5) {
      const checkAll12Paired = (s: CubeState): boolean => {
        const groups = new Map<string, Set<string>>();
        for (const c of s.getCubies()) {
          if (c.stickers.length !== 2) continue;
          const [x, y, z] = c.position;
          const k = [
            Math.abs(x) === maxC ? `x${x}` : 'xm',
            Math.abs(y) === maxC ? `y${y}` : 'ym',
            Math.abs(z) === maxC ? `z${z}` : 'zm',
          ].join('|');
          const sig = c.stickers
            .map((st) => `${multiplyMatrixVec(c.rotation, st.localNormal).join(',')}:${st.color}`)
            .sort()
            .join('+');
          let set = groups.get(k);
          if (!set) {
            set = new Set();
            groups.set(k, set);
          }
          set.add(sig);
        }
        let cnt = 0;
        for (const set of groups.values()) if (set.size === 1) cnt++;
        return cnt === 12;
      };

      const parity5Plan = findVerifiedFormulaWithU(
        state,
        ['l4-5x5-oll-parity'],
        checkAll12Paired,
      );
      if (parity5Plan) {
        return {
          stageId: 'BIG_PARITY',
          stepBadge: '5×5 Parity',
          title: '偵測到 5×5 最後單邊 OLL Parity！',
          progressText: '已配對邊組：11 / 12 組（最後 1 組翼塊翻反）',
          progressPercent: 72,
          diagnosis: '5×5 最後一組邊塊兩側翼塊方向翻反！照上方亮燈步驟做完即可 12/12 併邊完成並進入 3×3 收尾！',
          activeFormulaName: parity5.name,
          nextMoves: parity5Plan.moves,
          tip: '請留意 2R / 2L 內層切換提示，做完立刻進入全程亮燈收尾階段！',
          recommendedFormulas: [parity5],
        };
      }
    }
  }

  if (pairedEdges < 12) {
    return {
      stageId: 'BIG_EDGES',
      stepBadge: '降階 2 / 3',
      title: `${n}×${n} 邊塊配對（併邊）`,
      progressText: `已配對邊組：${pairedEdges} / 12 組`,
      progressPercent: 33 + Math.round((pairedEdges / 12) * 39),
      diagnosis:
        pairedEdges >= 10
          ? '剩最後 2 組邊了！把兩組未配對邊擺在前左（FL）與前右（FR）同高度，直接用「最後兩組併邊」公式一次配對！'
          : '六面中心已完成！用寬層橫切配對同色邊塊，換入頂層空槽後再切回中心。',
      tip: '12 組邊全配對完成後，系統會自動開啟「3×3 全程亮燈帶解＋Parity 自動偵測」一路帶你還原！',
      recommendedFormulas: pickFormulas(
        n === 4
          ? ['l4-4x4-l2e-pair', 'l4-4x4-edge-flip', 'l4-4x4-oll-parity']
          : ['l4-5x5-l2e-pair', 'l4-5x5-edge-flip', 'l4-5x5-oll-parity'],
      ),
    };
  }

  // 3. 降階 3 / 3：6 中心＋12 邊全完成！無縫接軌 3×3 全程亮燈帶解（含 4×4 OLL/PLL Parity 自動偵測）！
  return analyzeReducedAs3x3(state, style, true);
}

/**
 * 即時攻略小幫手（純邏輯，零 Three.js / DOM 依賴）：
 * 讀取唯一真相來源 CubeState，支援初階／中階／高階三種流派，
 * 涵蓋 3×3 從 0% 到 100% 全程亮燈引導，以及 4×4 / 5×5 降階實戰公式＋收尾全程亮燈帶解（含 Parity）。
 */
export function analyzeCubeProgress(
  state: CubeState,
  style: CoachStyle = 'intermediate',
): CoachAdvice {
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
    return analyzeReducedAs3x3(state, style, false);
  }
  return analyzeBigCube(state, style);
}
