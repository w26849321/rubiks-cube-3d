import type { Axis, CubeSize, Direction, Face, MoveCommand, Turns } from './types';

interface FaceAxisSpec {
  axis: Axis;
  /** 從該面外側看順時針旋轉時，繞座標軸正方向的方向（右手定則） */
  clockwiseDirection: Direction;
  /** true 表示位於軸正向外層（層序 N-1），false 表示軸負向外層（層序 0） */
  isPositiveSide: boolean;
}

/** 六個基本面的軸向與順時針右手定則對照表（SPEC §5） */
const FACE_SPECS: Record<Face, FaceAxisSpec> = {
  R: { axis: 'x', clockwiseDirection: -1, isPositiveSide: true },
  L: { axis: 'x', clockwiseDirection: 1, isPositiveSide: false },
  U: { axis: 'y', clockwiseDirection: -1, isPositiveSide: true },
  D: { axis: 'y', clockwiseDirection: 1, isPositiveSide: false },
  F: { axis: 'z', clockwiseDirection: -1, isPositiveSide: true },
  B: { axis: 'z', clockwiseDirection: 1, isPositiveSide: false },
};

/** 中層切片（WCA 慣例：M 同 L、E 同 D、S 同 F） */
const SLICE_SPECS: Record<'M' | 'E' | 'S', { axis: Axis; clockwiseDirection: Direction }> = {
  M: { axis: 'x', clockwiseDirection: 1 },
  E: { axis: 'y', clockwiseDirection: 1 },
  S: { axis: 'z', clockwiseDirection: -1 },
};

/** 整顆旋轉（WCA 慣例：x 同 R、y 同 U、z 同 F） */
const ROTATION_SPECS: Record<'x' | 'y' | 'z', { axis: Axis; clockwiseDirection: Direction }> = {
  x: { axis: 'x', clockwiseDirection: -1 },
  y: { axis: 'y', clockwiseDirection: -1 },
  z: { axis: 'z', clockwiseDirection: -1 },
};

/** 建立從外層算起連續 depth 層的升冪層序陣列 */
function buildWideLayers(size: CubeSize, isPositiveSide: boolean, depth: number): number[] {
  if (depth < 1 || depth > size) {
    throw new RangeError(`寬層深度 ${depth} 超出 ${size}×${size} 合法範圍 (1..${size})`);
  }
  const layers: number[] = [];
  if (isPositiveSide) {
    for (let i = size - depth; i < size; i++) layers.push(i);
  } else {
    for (let i = 0; i < depth; i++) layers.push(i);
  }
  return layers;
}

/** 計算從指定面算起第 depth 層（1-based）之單層序號 */
function buildSingleLayer(size: CubeSize, isPositiveSide: boolean, depth: number): number[] {
  if (depth < 1 || depth > size) {
    throw new RangeError(`層深度 ${depth} 超出 ${size}×${size} 合法範圍 (1..${size})`);
  }
  return [isPositiveSide ? size - depth : depth - 1];
}

/** 套用後綴修飾符（'、2、2'）至基準方向與步數 */
function applyModifier(
  baseDirection: Direction,
  modifier: string,
): { direction: Direction; turns: Turns } {
  if (modifier === '') {
    return { direction: baseDirection, turns: 1 };
  }
  if (modifier === "'") {
    return { direction: (baseDirection * -1) as Direction, turns: 1 };
  }
  if (modifier === '2') {
    return { direction: baseDirection, turns: 2 };
  }
  if (modifier === "2'") {
    return { direction: (baseDirection * -1) as Direction, turns: 2 };
  }
  throw new Error(`無法識別的轉動修飾符: "${modifier}"`);
}

/**
 * 解析單一魔術方塊記號為標準化 MoveCommand。
 * 支援：
 * - 基本面：U D L R F B（含 ' 與 2）
 * - 寬層：Rw / r / 3Rw（外兩層或外 k 層）
 * - 內層單層：2R / 3R / 2U 等
 * - 中層：M E S（奇數階 3×3 / 5×5）
 * - 整顆旋轉：x y z
 */
export function parseMoveToken(rawToken: string, size: CubeSize = 3): MoveCommand {
  // 將全形或彎曲單引號統一轉為標準 ASCII 單引號
  const token = rawToken.trim().replace(/[’‘`]/g, "'");
  if (!token) {
    throw new Error('空的轉動記號');
  }

  // 1. 整顆旋轉：x, y, z
  const rotMatch = /^([xyz])(2'?|')?$/.exec(token);
  if (rotMatch) {
    const symbol = rotMatch[1] as 'x' | 'y' | 'z';
    const modifier = rotMatch[2] ?? '';
    const spec = ROTATION_SPECS[symbol];
    const { direction, turns } = applyModifier(spec.clockwiseDirection, modifier);
    const layers = Array.from({ length: size }, (_, i) => i);
    return { axis: spec.axis, layers, direction, turns, notation: token };
  }

  // 2. 中層切片：M, E, S
  const sliceMatch = /^([MES])(2'?|')?$/.exec(token);
  if (sliceMatch) {
    if (size % 2 === 0) {
      throw new Error(`${size}×${size} 偶數階魔術方塊不具單一中層，無法執行 "${token}"`);
    }
    const symbol = sliceMatch[1] as 'M' | 'E' | 'S';
    const modifier = sliceMatch[2] ?? '';
    const spec = SLICE_SPECS[symbol];
    const { direction, turns } = applyModifier(spec.clockwiseDirection, modifier);
    return {
      axis: spec.axis,
      layers: [(size - 1) / 2],
      direction,
      turns,
      notation: token,
    };
  }

  // 3. 小寫寬層簡寫：u, d, l, r, f, b（等同外兩層 Uw..Bw）
  const lowerWideMatch = /^([udlrfb])(2'?|')?$/.exec(token);
  if (lowerWideMatch) {
    const face = lowerWideMatch[1].toUpperCase() as Face;
    const modifier = lowerWideMatch[2] ?? '';
    const spec = FACE_SPECS[face];
    const { direction, turns } = applyModifier(spec.clockwiseDirection, modifier);
    return {
      axis: spec.axis,
      layers: buildWideLayers(size, spec.isPositiveSide, 2),
      direction,
      turns,
      notation: token,
    };
  }

  // 4. 一般／內層／寬層面轉動：[depth?][UDLRFB][w?][modifier?]
  // 例：R、R'、R2、Rw、Rw2、3Rw'、2R、3R'
  const faceMatch = /^(\d*)([UDLRFB])(w?)(2'?|')?$/.exec(token);
  if (faceMatch) {
    const depthStr = faceMatch[1];
    const face = faceMatch[2] as Face;
    const isWide = faceMatch[3] === 'w';
    const modifier = faceMatch[4] ?? '';
    const spec = FACE_SPECS[face];
    const { direction, turns } = applyModifier(spec.clockwiseDirection, modifier);

    let layers: number[];
    if (isWide) {
      const depth = depthStr ? Number.parseInt(depthStr, 10) : 2;
      layers = buildWideLayers(size, spec.isPositiveSide, depth);
    } else if (depthStr) {
      const depth = Number.parseInt(depthStr, 10);
      layers = buildSingleLayer(size, spec.isPositiveSide, depth);
    } else {
      layers = buildSingleLayer(size, spec.isPositiveSide, 1);
    }

    return {
      axis: spec.axis,
      layers,
      direction,
      turns,
      notation: token,
    };
  }

  throw new Error(`無法解析的魔術方塊記號: "${rawToken}"`);
}

/** 解析空白分隔的公式字串為 MoveCommand 陣列 */
export function parseNotation(input: string, size: CubeSize = 3): MoveCommand[] {
  const trimmed = input.trim();
  if (!trimmed) return [];
  const tokens = trimmed.split(/\s+/);
  return tokens.map((token) => parseMoveToken(token, size));
}

/** 檢查升冪層陣列是否連續 */
function isContiguousRange(sortedLayers: number[], start: number, end: number): boolean {
  if (sortedLayers.length !== end - start + 1) return false;
  for (let i = 0; i < sortedLayers.length; i++) {
    if (sortedLayers[i] !== start + i) return false;
  }
  return true;
}

/**
 * 將 MoveCommand 反向格式化為標準記號字串。
 * 即使指令來自拖曳或手把而非公式解析，也能產出正確標準記號。
 */
export function formatMove(command: MoveCommand, size: CubeSize = 3): string {
  const layers = [...new Set(command.layers)].sort((a, b) => a - b);
  if (layers.length === 0) {
    throw new Error('MoveCommand 缺少目標層');
  }

  const posFace: Record<Axis, Face> = { x: 'R', y: 'U', z: 'F' };
  const negFace: Record<Axis, Face> = { x: 'L', y: 'D', z: 'B' };
  const rotSymbol: Record<Axis, 'x' | 'y' | 'z'> = { x: 'x', y: 'y', z: 'z' };
  const sliceSymbol: Record<Axis, 'M' | 'E' | 'S'> = { x: 'M', y: 'E', z: 'S' };

  let baseSymbol: string;
  let baseDirection: Direction;

  if (isContiguousRange(layers, 0, size - 1)) {
    // 整顆旋轉
    const sym = rotSymbol[command.axis];
    baseSymbol = sym;
    baseDirection = ROTATION_SPECS[sym].clockwiseDirection;
  } else if (layers.length === 1) {
    const idx = layers[0];
    if (idx === size - 1) {
      const f = posFace[command.axis];
      baseSymbol = f;
      baseDirection = FACE_SPECS[f].clockwiseDirection;
    } else if (idx === 0) {
      const f = negFace[command.axis];
      baseSymbol = f;
      baseDirection = FACE_SPECS[f].clockwiseDirection;
    } else if (size % 2 === 1 && idx === (size - 1) / 2) {
      const sym = sliceSymbol[command.axis];
      baseSymbol = sym;
      baseDirection = SLICE_SPECS[sym].clockwiseDirection;
    } else if (idx >= size / 2) {
      // 偏向正側的內層單層，例如 4×4 的 idx=2 -> 2R
      const f = posFace[command.axis];
      const depth = size - idx;
      baseSymbol = `${depth}${f}`;
      baseDirection = FACE_SPECS[f].clockwiseDirection;
    } else {
      // 偏向負側的內層單層，例如 4×4 的 idx=1 -> 2L
      const f = negFace[command.axis];
      const depth = idx + 1;
      baseSymbol = `${depth}${f}`;
      baseDirection = FACE_SPECS[f].clockwiseDirection;
    }
  } else if (isContiguousRange(layers, size - layers.length, size - 1)) {
    // 正側寬層（Rw / 3Rw 等）
    const f = posFace[command.axis];
    const depth = layers.length;
    baseSymbol = depth === 2 ? `${f}w` : `${depth}${f}w`;
    baseDirection = FACE_SPECS[f].clockwiseDirection;
  } else if (isContiguousRange(layers, 0, layers.length - 1)) {
    // 負側寬層（Lw / 3Lw 等）
    const f = negFace[command.axis];
    const depth = layers.length;
    baseSymbol = depth === 2 ? `${f}w` : `${depth}${f}w`;
    baseDirection = FACE_SPECS[f].clockwiseDirection;
  } else {
    // 非標準層組合，退回保留原始記號
    return command.notation;
  }

  const suffix =
    command.turns === 2 ? '2' : command.direction === baseDirection ? '' : "'";
  return `${baseSymbol}${suffix}`;
}

/** 將 MoveCommand 陣列格式化為空白分隔的公式字串 */
export function formatMoves(commands: readonly MoveCommand[], size: CubeSize = 3): string {
  return commands.map((cmd) => formatMove(cmd, size)).join(' ');
}

/** 計算單一步驟之精確反向指令（供 Undo 與逆公式使用） */
export function invertMove(command: MoveCommand, size: CubeSize = 3): MoveCommand {
  const nextDirection: Direction =
    command.turns === 2 ? command.direction : ((command.direction * -1) as Direction);

  const inverted: MoveCommand = {
    axis: command.axis,
    layers: [...command.layers],
    direction: nextDirection,
    turns: command.turns,
    notation: '',
  };
  inverted.notation = formatMove(inverted, size);
  return inverted;
}

/** 計算公式序列的完整逆序列（反序且每步取逆） */
export function invertMoves(commands: readonly MoveCommand[], size: CubeSize = 3): MoveCommand[] {
  const result: MoveCommand[] = [];
  for (let i = commands.length - 1; i >= 0; i--) {
    result.push(invertMove(commands[i], size));
  }
  return result;
}
