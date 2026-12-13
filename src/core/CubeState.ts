import type {
  Axis,
  CubeSize,
  CubieState,
  Direction,
  Face,
  FaceColor,
  InvariantCheckResult,
  Matrix3Int,
  MoveCommand,
  Sticker,
  Vec3Int,
} from './types';

/** 六面對應之世界外法向量與西方標準配色 */
const FACE_DEFINITIONS: ReadonlyArray<{
  face: Face;
  normal: Vec3Int;
  color: FaceColor;
}> = [
  { face: 'U', normal: [0, 1, 0], color: 'white' },
  { face: 'D', normal: [0, -1, 0], color: 'yellow' },
  { face: 'F', normal: [0, 0, 1], color: 'green' },
  { face: 'B', normal: [0, 0, -1], color: 'blue' },
  { face: 'R', normal: [1, 0, 0], color: 'red' },
  { face: 'L', normal: [-1, 0, 0], color: 'orange' },
];

const AXIS_INDEX: Record<Axis, 0 | 1 | 2> = {
  x: 0,
  y: 1,
  z: 2,
};

/** 產生 3×3 單位矩陣 */
function identityMatrix(): Matrix3Int {
  return [
    [1, 0, 0],
    [0, 1, 0],
    [0, 0, 1],
  ];
}

/**
 * 依右手定則產生繞指定軸旋轉 ±90° 的 3×3 整數旋轉矩陣。
 * 僅包含 {-1, 0, 1}，確保連續旋轉任意次數皆無浮點累積誤差。
 */
function createQuarterRotationMatrix(axis: Axis, direction: Direction): Matrix3Int {
  const s = direction; // sin(±90°) = ±1，cos(±90°) = 0
  switch (axis) {
    case 'x':
      return [
        [1, 0, 0],
        [0, 0, -s],
        [0, s, 0],
      ];
    case 'y':
      return [
        [0, 0, s],
        [0, 1, 0],
        [-s, 0, 0],
      ];
    case 'z':
      return [
        [0, -s, 0],
        [s, 0, 0],
        [0, 0, 1],
      ];
  }
}

/** 3×3 整數矩陣乘以 3D 整數向量 */
export function multiplyMatrixVec(m: Matrix3Int, v: Vec3Int): Vec3Int {
  return [
    m[0][0] * v[0] + m[0][1] * v[1] + m[0][2] * v[2],
    m[1][0] * v[0] + m[1][1] * v[1] + m[1][2] * v[2],
    m[2][0] * v[0] + m[2][1] * v[1] + m[2][2] * v[2],
  ];
}

/** 3×3 整數矩陣相乘（a * b） */
export function multiplyMatrix(a: Matrix3Int, b: Matrix3Int): Matrix3Int {
  const result: Matrix3Int = [
    [0, 0, 0],
    [0, 0, 0],
    [0, 0, 0],
  ];
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 3; c++) {
      result[r][c] = a[r][0] * b[0][c] + a[r][1] * b[1][c] + a[r][2] * b[2][c];
    }
  }
  return result;
}

/** 3×3 正交整數矩陣的轉置（即反矩陣） */
function transposeMatrix(m: Matrix3Int): Matrix3Int {
  return [
    [m[0][0], m[1][0], m[2][0]],
    [m[0][1], m[1][1], m[2][1]],
    [m[0][2], m[1][2], m[2][2]],
  ];
}

/** 將層序號 i ∈ [0, N-1] 轉為整數座標 2i - (N - 1) */
export function coordFromLayerIndex(layerIndex: number, size: CubeSize): number {
  return 2 * layerIndex - (size - 1);
}

/** 將整數座標轉回層序號 i ∈ [0, N-1] */
export function layerIndexFromCoord(coord: number, size: CubeSize): number {
  return (coord + (size - 1)) / 2;
}

/** 將世界單位法向量對應為六面代號 */
function normalToFace(n: Vec3Int): Face {
  if (n[1] === 1) return 'U';
  if (n[1] === -1) return 'D';
  if (n[2] === 1) return 'F';
  if (n[2] === -1) return 'B';
  if (n[0] === 1) return 'R';
  if (n[0] === -1) return 'L';
  throw new Error(`非法的貼紙法向量: [${n.join(', ')}]`);
}

/**
 * 魔術方塊唯一真相來源（Single Source of Truth）。
 * - 參數化 N×N（3 / 4 / 5），不寫死 3×3 假設
 * - 全整數座標與整數旋轉矩陣運算，確保零浮點漂移
 */
export class CubeState {
  public readonly size: CubeSize;
  private cubies: CubieState[];

  constructor(size: CubeSize = 3, initialCubies?: CubieState[]) {
    this.size = size;
    this.cubies = initialCubies ?? this.createSolvedCubies(size);
  }

  /** 建立初始還原狀態之所有可見外殼 cubie（N^3 - (N - 2)^3 顆） */
  private createSolvedCubies(n: CubeSize): CubieState[] {
    const maxCoord = n - 1;
    const list: CubieState[] = [];
    let id = 0;

    for (let ix = 0; ix < n; ix++) {
      for (let iy = 0; iy < n; iy++) {
        for (let iz = 0; iz < n; iz++) {
          const lx = coordFromLayerIndex(ix, n);
          const ly = coordFromLayerIndex(iy, n);
          const lz = coordFromLayerIndex(iz, n);

          // 僅建立外殼可見 cubie，跳過內部不可見核心
          const isSurface =
            Math.abs(lx) === maxCoord ||
            Math.abs(ly) === maxCoord ||
            Math.abs(lz) === maxCoord;
          if (!isSurface) continue;

          const stickers: Sticker[] = [];
          if (ly === maxCoord) stickers.push({ localNormal: [0, 1, 0], color: 'white' });
          if (ly === -maxCoord) stickers.push({ localNormal: [0, -1, 0], color: 'yellow' });
          if (lz === maxCoord) stickers.push({ localNormal: [0, 0, 1], color: 'green' });
          if (lz === -maxCoord) stickers.push({ localNormal: [0, 0, -1], color: 'blue' });
          if (lx === maxCoord) stickers.push({ localNormal: [1, 0, 0], color: 'red' });
          if (lx === -maxCoord) stickers.push({ localNormal: [-1, 0, 0], color: 'orange' });

          list.push({
            id: id++,
            initialPosition: [lx, ly, lz],
            position: [lx, ly, lz],
            rotation: identityMatrix(),
            stickers,
          });
        }
      }
    }

    return list;
  }

  /** 取得所有可見 cubie 的唯讀視圖 */
  public getCubies(): readonly CubieState[] {
    return this.cubies;
  }

  /** 可見 cubie 總數（3×3=26, 4×4=56, 5×5=98） */
  public get cubieCount(): number {
    return this.cubies.length;
  }

  /** 重設回初始還原狀態 */
  public reset(): void {
    this.cubies = this.createSolvedCubies(this.size);
  }

  /** 深拷貝目前狀態（不共享內部陣列參考） */
  public clone(): CubeState {
    const copied: CubieState[] = this.cubies.map((c) => ({
      id: c.id,
      initialPosition: [...c.initialPosition] as Vec3Int,
      position: [...c.position] as Vec3Int,
      rotation: [
        [...c.rotation[0]] as Vec3Int,
        [...c.rotation[1]] as Vec3Int,
        [...c.rotation[2]] as Vec3Int,
      ],
      stickers: c.stickers.map((s) => ({
        localNormal: [...s.localNormal] as Vec3Int,
        color: s.color,
      })),
    }));
    return new CubeState(this.size, copied);
  }

  /**
   * 原子套用單一轉動指令。
   * 原理：依 MoveCommand 的軸與方向建立 90° 整數旋轉矩陣 M，
   * 對屬於目標層的每個 cubie 以 M 左乘更新其世界座標與旋轉矩陣（180° 則套用兩次）。
   */
  public applyMove(command: MoveCommand): void {
    const axisIdx = AXIS_INDEX[command.axis];
    const targetLayers = new Set<number>();

    for (const layer of command.layers) {
      if (!Number.isInteger(layer) || layer < 0 || layer >= this.size) {
        throw new RangeError(
          `無效的層序號 ${layer}（${this.size}×${this.size} 合法範圍為 0..${this.size - 1}）`,
        );
      }
      targetLayers.add(layer);
    }

    const quarterMat = createQuarterRotationMatrix(command.axis, command.direction);
    const rotMat =
      command.turns === 2 ? multiplyMatrix(quarterMat, quarterMat) : quarterMat;

    for (const cubie of this.cubies) {
      const layerIdx = layerIndexFromCoord(cubie.position[axisIdx], this.size);
      if (!targetLayers.has(layerIdx)) continue;

      cubie.position = multiplyMatrixVec(rotMat, cubie.position);
      cubie.rotation = multiplyMatrix(rotMat, cubie.rotation);
    }
  }

  /** 依序套用一組轉動指令 */
  public applyMoves(commands: readonly MoveCommand[]): void {
    for (const cmd of commands) {
      this.applyMove(cmd);
    }
  }

  /** 取得指定世界面上所有外露貼紙的顏色陣列（供判定與公式驗證使用） */
  public getFaceColors(face: Face): FaceColor[] {
    const colors: FaceColor[] = [];
    for (const cubie of this.cubies) {
      for (const sticker of cubie.stickers) {
        const worldNormal = multiplyMatrixVec(cubie.rotation, sticker.localNormal);
        if (normalToFace(worldNormal) === face) {
          colors.push(sticker.color);
        }
      }
    }
    return colors;
  }

  /**
   * 取得指定世界面之 N×N 二維貼紙配色矩陣（由上而下、由左而右對齊標準展開圖接縫，支援 3/4/5）。
   */
  public getFaceGrid(face: Face): FaceColor[][] {
    const n = this.size;
    const maxC = n - 1;
    const asc = Array.from({ length: n }, (_, i) => 2 * i - maxC);
    const desc = [...asc].reverse();

    const lookup = new Map<string, FaceColor>();
    for (const cubie of this.cubies) {
      for (const sticker of cubie.stickers) {
        const wn = multiplyMatrixVec(cubie.rotation, sticker.localNormal);
        if (normalToFace(wn) === face) {
          lookup.set(
            `${cubie.position[0]},${cubie.position[1]},${cubie.position[2]}`,
            sticker.color,
          );
        }
      }
    }

    const pick = (x: number, y: number, z: number): FaceColor =>
      lookup.get(`${x},${y},${z}`) ?? 'white';

    switch (face) {
      case 'U':
        return asc.map((z) => asc.map((x) => pick(x, maxC, z)));
      case 'D':
        return desc.map((z) => asc.map((x) => pick(x, -maxC, z)));
      case 'F':
        return desc.map((y) => asc.map((x) => pick(x, y, maxC)));
      case 'B':
        return desc.map((y) => desc.map((x) => pick(x, y, -maxC)));
      case 'L':
        return desc.map((y) => asc.map((z) => pick(-maxC, y, z)));
      case 'R':
        return desc.map((y) => desc.map((z) => pick(maxC, y, z)));
    }
  }

  /**
   * 還原判定（SPEC §4）：
   * 六個世界方向上所有朝外貼紙必須各自同色，且六面顏色互異。
   * 不綁定特定配色方向，允許整顆 x/y/z 旋轉後仍判定為已還原。
   */
  public isSolved(): boolean {
    const expectedPerFace = this.size * this.size;
    const faceBuckets: Record<Face, FaceColor[]> = {
      U: [],
      D: [],
      F: [],
      B: [],
      R: [],
      L: [],
    };

    for (const cubie of this.cubies) {
      for (const sticker of cubie.stickers) {
        const worldNormal = multiplyMatrixVec(cubie.rotation, sticker.localNormal);
        const face = normalToFace(worldNormal);
        faceBuckets[face].push(sticker.color);
      }
    }

    const seenColors = new Set<FaceColor>();
    for (const { face } of FACE_DEFINITIONS) {
      const colors = faceBuckets[face];
      if (colors.length !== expectedPerFace) return false;
      const firstColor = colors[0];
      for (let i = 1; i < colors.length; i++) {
        if (colors[i] !== firstColor) return false;
      }
      if (seenColors.has(firstColor)) return false;
      seenColors.add(firstColor);
    }

    return seenColors.size === 6;
  }

  /** 檢查目前狀態是否與另一份 CubeState 完全同位置、同朝向 */
  public equalsExact(other: CubeState): boolean {
    if (this.size !== other.size || this.cubies.length !== other.cubies.length) {
      return false;
    }

    for (let i = 0; i < this.cubies.length; i++) {
      const a = this.cubies[i];
      const b = other.cubies[i];
      if (
        a.position[0] !== b.position[0] ||
        a.position[1] !== b.position[1] ||
        a.position[2] !== b.position[2]
      ) {
        return false;
      }
      for (let r = 0; r < 3; r++) {
        for (let c = 0; c < 3; c++) {
          if (a.rotation[r][c] !== b.rotation[r][c]) return false;
        }
      }
    }
    return true;
  }
}

/** 計算置換陣列 perm[slot] = homeSlot 的奇偶性（0=偶置換, 1=奇置換） */
function computePermutationParity(perm: number[]): 0 | 1 {
  const visited = new Array<boolean>(perm.length).fill(false);
  let parity = 0;

  for (let i = 0; i < perm.length; i++) {
    if (visited[i]) continue;
    let cycleLen = 0;
    let cur = i;
    while (!visited[cur]) {
      visited[cur] = true;
      cur = perm[cur];
      cycleLen++;
    }
    if (cycleLen > 1) {
      parity ^= (cycleLen - 1) & 1;
    }
  }

  return parity as 0 | 1;
}

/**
 * 檢驗 3×3 魔術方塊群論合法性不變量（SPEC §4）：
 * 1. 角扭轉總和 ≡ 0 (mod 3)
 * 2. 邊翻轉總和 ≡ 0 (mod 2)
 * 3. 角置換奇偶性 === 邊置換奇偶性
 * 先依 6 顆中心塊求出整體朝向並歸一回基準座標系，確保整顆旋轉後依然成立。
 */
export function checkInvariants3x3(state: CubeState): InvariantCheckResult {
  if (state.size !== 3) {
    throw new Error('合法性不變量檢驗函式僅適用於 3×3 魔術方塊');
  }

  const cubies = state.getCubies();

  // 由紅(+X)、白(+Y)、綠(+Z) 三顆中心塊推得目前整顆方塊之朝向矩陣 C
  let vX: Vec3Int | null = null;
  let vY: Vec3Int | null = null;
  let vZ: Vec3Int | null = null;

  for (const c of cubies) {
    if (c.stickers.length !== 1) continue;
    const sticker = c.stickers[0];
    const worldNormal = multiplyMatrixVec(c.rotation, sticker.localNormal);
    if (sticker.color === 'red') vX = worldNormal;
    if (sticker.color === 'white') vY = worldNormal;
    if (sticker.color === 'green') vZ = worldNormal;
  }

  if (!vX || !vY || !vZ) {
    throw new Error('找不到完整的中心塊基準朝向');
  }

  // 矩陣 C 的三行分別為 vX, vY, vZ；C^T 可把所有 cubie 轉回白上綠前基準系
  const orientationC: Matrix3Int = [
    [vX[0], vY[0], vZ[0]],
    [vX[1], vY[1], vZ[1]],
    [vX[2], vY[2], vZ[2]],
  ];
  const toCanonical = transposeMatrix(orientationC);

  const cornerSlotKey = (p: Vec3Int): string => `${p[0]},${p[1]},${p[2]}`;
  const corners = cubies.filter((c) => c.stickers.length === 3);
  const edges = cubies.filter((c) => c.stickers.length === 2);

  const cornerIndexMap = new Map<string, number>();
  corners.forEach((c, idx) => cornerIndexMap.set(cornerSlotKey(c.initialPosition), idx));

  const edgeIndexMap = new Map<string, number>();
  edges.forEach((c, idx) => edgeIndexMap.set(cornerSlotKey(c.initialPosition), idx));

  const cornerPerm = new Array<number>(corners.length);
  let cornerTwistSum = 0;

  for (let homeIdx = 0; homeIdx < corners.length; homeIdx++) {
    const c = corners[homeIdx];
    const pos = multiplyMatrixVec(toCanonical, c.position);
    const rot = multiplyMatrix(toCanonical, c.rotation);
    const slotIdx = cornerIndexMap.get(cornerSlotKey(pos));
    if (slotIdx === undefined) {
      throw new Error(`找不到角塊槽位: [${pos.join(', ')}]`);
    }
    cornerPerm[slotIdx] = homeIdx;

    // 找出該角塊的 U/D（白或黃）參考貼紙，判定在目前槽位上的順時針扭轉量 (0/1/2)
    const udSticker = c.stickers.find((s) => s.color === 'white' || s.color === 'yellow');
    if (!udSticker) throw new Error('角塊缺少白/黃貼紙');
    const worldNormal = multiplyMatrixVec(rot, udSticker.localNormal);

    if (Math.abs(worldNormal[1]) === 1) {
      cornerTwistSum += 0;
    } else {
      const paritySign = Math.sign(pos[0]) * Math.sign(pos[1]) * Math.sign(pos[2]);
      const isAlongX = Math.abs(worldNormal[0]) === 1;
      // 偶象限 (p=+1)：Y -> X (+1) -> Z (+2)；奇象限 (p=-1)：Y -> Z (+1) -> X (+2)
      if (paritySign > 0) {
        cornerTwistSum += isAlongX ? 1 : 2;
      } else {
        cornerTwistSum += isAlongX ? 2 : 1;
      }
    }
  }

  const edgePerm = new Array<number>(edges.length);
  let edgeFlipSum = 0;

  for (let homeIdx = 0; homeIdx < edges.length; homeIdx++) {
    const e = edges[homeIdx];
    const pos = multiplyMatrixVec(toCanonical, e.position);
    const rot = multiplyMatrix(toCanonical, e.rotation);
    const slotIdx = edgeIndexMap.get(cornerSlotKey(pos));
    if (slotIdx === undefined) {
      throw new Error(`找不到邊塊槽位: [${pos.join(', ')}]`);
    }
    edgePerm[slotIdx] = homeIdx;

    // 標準 F/B 參考系邊塊翻轉判定：
    // 優先取白/黃貼紙，否則取綠/藍貼紙；U/D 槽位基準軸為 Y，中層槽位基準軸為 Z
    const primarySticker =
      e.stickers.find((s) => s.color === 'white' || s.color === 'yellow') ??
      e.stickers.find((s) => s.color === 'green' || s.color === 'blue');
    if (!primarySticker) throw new Error('邊塊缺少基準貼紙');

    const worldNormal = multiplyMatrixVec(rot, primarySticker.localNormal);
    const isUDSlot = Math.abs(pos[1]) === 2;
    const aligned = isUDSlot
      ? Math.abs(worldNormal[1]) === 1
      : Math.abs(worldNormal[2]) === 1;

    if (!aligned) edgeFlipSum += 1;
  }

  const cornerParity = computePermutationParity(cornerPerm);
  const edgeParity = computePermutationParity(edgePerm);

  return {
    cornerTwistSum,
    edgeFlipSum,
    cornerParity,
    edgeParity,
    valid:
      cornerTwistSum % 3 === 0 &&
      edgeFlipSum % 2 === 0 &&
      cornerParity === edgeParity,
  };
}
