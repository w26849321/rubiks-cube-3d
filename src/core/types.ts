/** 魔術方塊尺寸（參數化 N×N，支援 3×3 / 4×4 / 5×5） */
export type CubeSize = 3 | 4 | 5;

/** 三維座標軸（對齊 Three.js 右手座標系） */
export type Axis = 'x' | 'y' | 'z';

/** 六個基本面代號（+Y=U, -Y=D, +Z=F, -Z=B, +X=R, -X=L） */
export type Face = 'U' | 'D' | 'F' | 'B' | 'R' | 'L';

/** 西方標準六面配色名稱 */
export type FaceColor = 'white' | 'yellow' | 'green' | 'blue' | 'red' | 'orange';

/** 繞座標軸正方向旋轉方向（右手定則：1 為 +90°，-1 為 -90°） */
export type Direction = 1 | -1;

/** 旋轉步數（1 為 90°，2 為 180°） */
export type Turns = 1 | 2;

/** 整數三維向量，避免浮點誤差（尤其 4×4 半整數格點） */
export type Vec3Int = [number, number, number];

/** 3×3 整數旋轉矩陣（列優先，元素必為 -1 / 0 / 1） */
export type Matrix3Int = [Vec3Int, Vec3Int, Vec3Int];

/** 貼附於單一 cubie 上的貼紙（顏色隨 cubie 本體移動） */
export interface Sticker {
  /** 貼紙在 cubie 局部座標下的外法向量（單位整數向量） */
  readonly localNormal: Vec3Int;
  /** 貼紙顏色 */
  readonly color: FaceColor;
}

/** 單一可見 cubie 的邏輯狀態 */
export interface CubieState {
  /** 唯一穩定識別碼，供 scene 層綁定對應 Mesh */
  readonly id: number;
  /** 初始還原狀態時的整數座標 2i - (N - 1) */
  readonly initialPosition: Vec3Int;
  /** 目前整數座標 2i - (N - 1) */
  position: Vec3Int;
  /** 目前累積之 3×3 整數旋轉矩陣 */
  rotation: Matrix3Int;
  /** 本 cubie 所攜帶的外露貼紙清單 */
  readonly stickers: readonly Sticker[];
}

/** 標準化轉動指令（所有輸入裝置與公式皆先轉換為此結構） */
export interface MoveCommand {
  /** 旋轉軸 */
  axis: Axis;
  /** 參與旋轉的層序號集合（0..N-1，支援單層／寬層／內層／全顆） */
  layers: number[];
  /** 繞軸正方向（右手定則） */
  direction: Direction;
  /** 旋轉次數（1=90°, 2=180°） */
  turns: Turns;
  /** 原始或標準記號字串，例如 "R'"、"Rw2"、"2R" */
  notation: string;
}

/** 3×3 合法性不變量檢驗結果（供測試與期末報告驗證用） */
export interface InvariantCheckResult {
  /** 角塊扭轉總和（合法狀態必 ≡ 0 mod 3） */
  cornerTwistSum: number;
  /** 邊塊翻轉總和（合法狀態必 ≡ 0 mod 2） */
  edgeFlipSum: number;
  /** 角塊置換奇偶性（0=偶置換, 1=奇置換） */
  cornerParity: 0 | 1;
  /** 邊塊置換奇偶性（0=偶置換, 1=奇置換） */
  edgeParity: 0 | 1;
  /** 是否滿足全部三項群論合法性不變量 */
  valid: boolean;
}
