import * as THREE from 'three';
import { formatMove } from '../core/notation';
import type { Axis, CubeSize, Direction, Face, FaceColor, MoveCommand, Vec3Int } from '../core/types';

/** 面向自己的 18 個直覺轉動方向（上中下左右轉 6 + 左中右上下推拉 6 + 前中後順逆轉 6） */
export type IntuitiveDirectionId =
  | 'top-left'
  | 'top-right'
  | 'midH-left'
  | 'midH-right'
  | 'bot-left'
  | 'bot-right'
  | 'left-up'
  | 'left-down'
  | 'midV-up'
  | 'midV-down'
  | 'right-up'
  | 'right-down'
  | 'front-cw'
  | 'front-ccw'
  | 'midF-cw'
  | 'midF-ccw'
  | 'back-cw'
  | 'back-ccw';

/** 相機對齊至最近的正交魔術方塊主軸右手基底（viewRight × viewUp = viewFront） */
export interface CameraCubeBasis {
  readonly viewRight: Vec3Int;
  readonly viewUp: Vec3Int;
  readonly viewFront: Vec3Int;
}

const CARDINAL_NORMALS: readonly Vec3Int[] = [
  [1, 0, 0],
  [-1, 0, 0],
  [0, 1, 0],
  [0, -1, 0],
  [0, 0, 1],
  [0, 0, -1],
];

/** 邊界防抖動遲滯門檻：新面可見投影面積須明確大於舊正面 0.06 以上才切換 */
const FACE_SWITCH_HYSTERESIS = 0.06;

function dotVec3Int(a: Vec3Int, b: THREE.Vector3): number {
  return a[0] * b.x + a[1] * b.y + a[2] * b.z;
}

function isPerpendicular(a: Vec3Int, b: Vec3Int): boolean {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2] === 0;
}

function crossVec3Int(a: Vec3Int, b: Vec3Int): Vec3Int {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
}

function vecToAxisSign(v: Vec3Int): { axis: Axis; sign: Direction } {
  if (v[0] !== 0) return { axis: 'x', sign: (v[0] > 0 ? 1 : -1) as Direction };
  if (v[1] !== 0) return { axis: 'y', sign: (v[1] > 0 ? 1 : -1) as Direction };
  return { axis: 'z', sign: (v[2] > 0 ? 1 : -1) as Direction };
}

/** 將主軸整數外法向量對應至世界面代號與初始顏色鍵（供 UI 狀態膠囊顯示色點） */
export function normalToFaceInfo(v: Vec3Int): { face: Face; colorKey: FaceColor; zhName: string } {
  if (v[1] === 1) return { face: 'U', colorKey: 'white', zhName: '白' };
  if (v[1] === -1) return { face: 'D', colorKey: 'yellow', zhName: '黃' };
  if (v[2] === 1) return { face: 'F', colorKey: 'green', zhName: '綠' };
  if (v[2] === -1) return { face: 'B', colorKey: 'blue', zhName: '藍' };
  if (v[0] === 1) return { face: 'R', colorKey: 'red', zhName: '紅' };
  return { face: 'L', colorKey: 'orange', zhName: '橙' };
}

/**
 * 以「面向鏡頭的可見投影面積最大」自動鎖定目前正面（v1.4，附演算法原理供期末報告引用）：
 * 原理：魔術方塊各面外法向量 n_i 朝向鏡頭單位視線向量 v 的可見投影面積正比於 max(0, n_i · v)。
 * 挑選內積最大者作為眼前正面 viewFront，並加入 0.06 遲滯避免在 45° 邊界處反覆跳動；
 * 再取垂直於 viewFront 的最近螢幕上方主軸為 viewUp，由外積 viewRight = viewUp × viewFront 構成右手正交基底。
 */
export function computeCameraCubeBasis(
  camera: THREE.Camera,
  previousBasis?: CameraCubeBasis | null,
): CameraCubeBasis {
  const camOutwardFront = new THREE.Vector3(0, 0, 1).applyQuaternion(camera.quaternion);
  const camUp = new THREE.Vector3(0, 1, 0).applyQuaternion(camera.quaternion);

  // 1. 依最大投影面積挑選 viewFront（含遲滯防抖）
  let bestFront: Vec3Int = CARDINAL_NORMALS[0];
  let bestFrontScore = -Infinity;
  for (const n of CARDINAL_NORMALS) {
    const score = dotVec3Int(n, camOutwardFront);
    if (score > bestFrontScore) {
      bestFrontScore = score;
      bestFront = n;
    }
  }

  let viewFront = bestFront;
  if (previousBasis) {
    const prevScore = dotVec3Int(previousBasis.viewFront, camOutwardFront);
    if (prevScore > 0.1 && bestFrontScore - prevScore < FACE_SWITCH_HYSTERESIS) {
      viewFront = previousBasis.viewFront;
    }
  }

  // 2. 將 camUp 投影至垂直於 viewFront 平面，從 4 個正交主軸中取最佳 viewUp（含遲滯防抖）
  const frontV3 = new THREE.Vector3(viewFront[0], viewFront[1], viewFront[2]);
  const orthoUp = camUp.clone().addScaledVector(frontV3, -camUp.dot(frontV3));
  if (orthoUp.lengthSq() < 1e-6) {
    orthoUp.set(0, 1, 0);
  } else {
    orthoUp.normalize();
  }

  let bestUp: Vec3Int = [0, 1, 0];
  let bestUpScore = -Infinity;
  for (const n of CARDINAL_NORMALS) {
    if (!isPerpendicular(n, viewFront)) continue;
    const score = dotVec3Int(n, orthoUp);
    if (score > bestUpScore) {
      bestUpScore = score;
      bestUp = n;
    }
  }

  let viewUp = bestUp;
  if (previousBasis && isPerpendicular(previousBasis.viewUp, viewFront)) {
    const prevUpScore = dotVec3Int(previousBasis.viewUp, orthoUp);
    if (prevUpScore > 0.1 && bestUpScore - prevUpScore < FACE_SWITCH_HYSTERESIS) {
      viewUp = previousBasis.viewUp;
    }
  }

  const viewRight = crossVec3Int(viewUp, viewFront);
  return { viewRight, viewUp, viewFront };
}

function resolveSliceLayers(
  sign: Direction,
  band: 'pos' | 'mid' | 'neg',
  size: CubeSize,
): number[] {
  if (band === 'pos') {
    return [sign > 0 ? size - 1 : 0];
  }
  if (band === 'neg') {
    return [sign > 0 ? 0 : size - 1];
  }
  // 中層：奇數階（3×3 / 5×5）取正中單層；偶數階（4×4）取中央兩層 [1, 2]
  if (size % 2 === 1) {
    return [(size - 1) / 2];
  }
  return [size / 2 - 1, size / 2];
}

/**
 * 將「面向自己的 18 個直覺方向」依目前相機基底換算為標準 MoveCommand。
 * 無論鏡頭轉至背面、側面或底面，操作永遠符合眼前的直覺方向（支援 3×3 / 4×4 / 5×5）。
 */
export function resolveIntuitiveMove(
  directionId: IntuitiveDirectionId,
  basis: CameraCubeBasis,
  size: CubeSize,
): MoveCommand {
  let axisVec: Vec3Int;
  let band: 'pos' | 'mid' | 'neg';
  /** 以 axisVec 為正向軸時的右手定則符號（-1 表示繞 +axisVec 轉 -90°） */
  let relativeSign: Direction;

  switch (directionId) {
    // 橫向三層（繞 viewUp）：向左撥 = -viewUp、向右撥 = +viewUp
    case 'top-left':
      axisVec = basis.viewUp; band = 'pos'; relativeSign = -1; break;
    case 'top-right':
      axisVec = basis.viewUp; band = 'pos'; relativeSign = 1; break;
    case 'midH-left':
      axisVec = basis.viewUp; band = 'mid'; relativeSign = -1; break;
    case 'midH-right':
      axisVec = basis.viewUp; band = 'mid'; relativeSign = 1; break;
    case 'bot-left':
      axisVec = basis.viewUp; band = 'neg'; relativeSign = -1; break;
    case 'bot-right':
      axisVec = basis.viewUp; band = 'neg'; relativeSign = 1; break;

    // 縱向三層（繞 viewRight）：往上推 = -viewRight、往下拉 = +viewRight
    case 'right-up':
      axisVec = basis.viewRight; band = 'pos'; relativeSign = -1; break;
    case 'right-down':
      axisVec = basis.viewRight; band = 'pos'; relativeSign = 1; break;
    case 'midV-up':
      axisVec = basis.viewRight; band = 'mid'; relativeSign = -1; break;
    case 'midV-down':
      axisVec = basis.viewRight; band = 'mid'; relativeSign = 1; break;
    case 'left-up':
      axisVec = basis.viewRight; band = 'neg'; relativeSign = -1; break;
    case 'left-down':
      axisVec = basis.viewRight; band = 'neg'; relativeSign = 1; break;

    // 前後三層（繞 viewFront）：面對自己順時針 = -viewFront、逆時針 = +viewFront
    case 'front-cw':
      axisVec = basis.viewFront; band = 'pos'; relativeSign = -1; break;
    case 'front-ccw':
      axisVec = basis.viewFront; band = 'pos'; relativeSign = 1; break;
    case 'midF-cw':
      axisVec = basis.viewFront; band = 'mid'; relativeSign = -1; break;
    case 'midF-ccw':
      axisVec = basis.viewFront; band = 'mid'; relativeSign = 1; break;
    case 'back-cw':
      axisVec = basis.viewFront; band = 'neg'; relativeSign = -1; break;
    case 'back-ccw':
      axisVec = basis.viewFront; band = 'neg'; relativeSign = 1; break;
  }

  const { axis, sign } = vecToAxisSign(axisVec);
  const layers = resolveSliceLayers(sign, band, size);
  const direction = (sign * relativeSign) as Direction;

  const cmd: MoveCommand = {
    axis,
    layers,
    direction,
    turns: 1,
    notation: '',
  };
  cmd.notation = formatMove(cmd, size);
  return cmd;
}

/**
 * 將標準世界座標系的鍵盤 MoveCommand 轉換為「面向目前相機」的相對指令。
 * 例：鏡頭轉到背面（viewFront = -Z, viewRight = -X）時，按 R 會轉動你眼前的右側（即世界 L 面）。
 */
export function remapMoveToCameraBasis(
  worldCommand: MoveCommand,
  basis: CameraCubeBasis,
  size: CubeSize,
): MoveCommand {
  const mappedVec =
    worldCommand.axis === 'x'
      ? basis.viewRight
      : worldCommand.axis === 'y'
        ? basis.viewUp
        : basis.viewFront;

  const { axis, sign } = vecToAxisSign(mappedVec);
  const layers =
    sign > 0
      ? [...worldCommand.layers]
      : worldCommand.layers.map((l) => size - 1 - l).sort((a, b) => a - b);
  const direction = (worldCommand.direction * sign) as Direction;

  const cmd: MoveCommand = {
    axis,
    layers,
    direction,
    turns: worldCommand.turns,
    notation: '',
  };
  cmd.notation = formatMove(cmd, size);
  return cmd;
}

/**
 * remapMoveToCameraBasis 的精確反變換：
 * 將世界座標系 MoveCommand（例如教練建議的 R2 U F2）換算成「目前鏡頭眼前」對應的相對指令，
 * 使「面向自己：開」的玩家直接照字面按下手把或鍵盤即可執行正確的世界面。
 */
export function worldMoveToCameraBasis(
  worldCommand: MoveCommand,
  basis: CameraCubeBasis,
  size: CubeSize,
): MoveCommand {
  const axisIdx = worldCommand.axis === 'x' ? 0 : worldCommand.axis === 'y' ? 1 : 2;
  let localAxis: Axis;
  let sign: Direction;

  if (basis.viewRight[axisIdx] !== 0) {
    localAxis = 'x';
    sign = (basis.viewRight[axisIdx] > 0 ? 1 : -1) as Direction;
  } else if (basis.viewUp[axisIdx] !== 0) {
    localAxis = 'y';
    sign = (basis.viewUp[axisIdx] > 0 ? 1 : -1) as Direction;
  } else {
    localAxis = 'z';
    sign = (basis.viewFront[axisIdx] > 0 ? 1 : -1) as Direction;
  }

  const layers =
    sign > 0
      ? [...worldCommand.layers]
      : worldCommand.layers.map((l) => size - 1 - l).sort((a, b) => a - b);
  const direction = (worldCommand.direction * sign) as Direction;

  const cmd: MoveCommand = {
    axis: localAxis,
    layers,
    direction,
    turns: worldCommand.turns,
    notation: '',
  };
  cmd.notation = formatMove(cmd, size);
  return cmd;
}
