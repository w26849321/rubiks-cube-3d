import { describe, expect, it } from 'vitest';
import { layerIndexFromCoord } from '../core/CubeState';
import { formatMove } from '../core/notation';
import type { Axis, CubeSize, MoveCommand, Vec3Int } from '../core/types';
import { resolveDragAxisAndDirection } from './DragController';

const AXIS_INDEX: Record<Axis, 0 | 1 | 2> = { x: 0, y: 1, z: 2 };

function simulateDragNotation(
  cubiePos: Vec3Int,
  faceNormal: Vec3Int,
  dragTangent: Vec3Int,
  size: CubeSize = 3,
): string {
  const { axis, direction } = resolveDragAxisAndDirection(faceNormal, dragTangent);
  const layerIndex = layerIndexFromCoord(cubiePos[AXIS_INDEX[axis]], size);
  const cmd: MoveCommand = {
    axis,
    layers: [layerIndex],
    direction,
    turns: 1,
    notation: '',
  };
  return formatMove(cmd, size);
}

describe('DragController 拖曳定軸與方向幾何驗證', () => {
  it('正面 F(+Z) 貼紙往四方向拖曳符合魔術方塊直覺', () => {
    const faceF: Vec3Int = [0, 0, 1];
    // 右上角 UFR (+2, +2, +2)
    expect(simulateDragNotation([2, 2, 2], faceF, [-1, 0, 0])).toBe('U');
    expect(simulateDragNotation([2, 2, 2], faceF, [1, 0, 0])).toBe("U'");
    expect(simulateDragNotation([2, 2, 2], faceF, [0, 1, 0])).toBe('R');
    expect(simulateDragNotation([2, 2, 2], faceF, [0, -1, 0])).toBe("R'");

    // 左下角 DFL (-2, -2, +2)
    expect(simulateDragNotation([-2, -2, 2], faceF, [1, 0, 0])).toBe('D');
    expect(simulateDragNotation([-2, -2, 2], faceF, [0, -1, 0])).toBe('L');

    // 正面中心塊 (0, 0, +2) 往下拉為 M，往右拉為 E
    expect(simulateDragNotation([0, 0, 2], faceF, [0, -1, 0])).toBe('M');
    expect(simulateDragNotation([0, 0, 2], faceF, [1, 0, 0])).toBe('E');
  });

  it('頂面 U(+Y) 與右面 R(+X) 拖曳方向正確', () => {
    const faceU: Vec3Int = [0, 1, 0];
    // 頂面前排向右拖 = F，向左拖 = F'
    expect(simulateDragNotation([0, 2, 2], faceU, [1, 0, 0])).toBe('F');
    expect(simulateDragNotation([0, 2, 2], faceU, [-1, 0, 0])).toBe("F'");
    // 頂面右排往後(-Z)拖 = R，往前(+Z)拖 = R'
    expect(simulateDragNotation([2, 2, 0], faceU, [0, 0, -1])).toBe('R');
    expect(simulateDragNotation([2, 2, 0], faceU, [0, 0, 1])).toBe("R'");

    const faceR: Vec3Int = [1, 0, 0];
    // 右面上排往前(+Z)拖 = U，往後(-Z)拖 = U'
    expect(simulateDragNotation([2, 2, 0], faceR, [0, 0, 1])).toBe('U');
    expect(simulateDragNotation([2, 2, 0], faceR, [0, 0, -1])).toBe("U'");
    // 右面前排往下(-Y)拖 = F，往上(+Y)拖 = F'
    expect(simulateDragNotation([2, 0, 2], faceR, [0, -1, 0])).toBe('F');
    expect(simulateDragNotation([2, 0, 2], faceR, [0, 1, 0])).toBe("F'");
  });

  it('背面 B(-Z)、底面 D(-Y) 與左面 L(-X) 拖曳方向正確', () => {
    // 背面右緣 (+X=+2) 往上(+Y)拖：把背面往頂面推，即 R'
    expect(simulateDragNotation([2, 0, -2], [0, 0, -1], [0, 1, 0])).toBe("R'");
    // 背面頂緣 (+Y=+2) 往右(+X)拖 = U
    expect(simulateDragNotation([0, 2, -2], [0, 0, -1], [1, 0, 0])).toBe('U');

    // 底面前緣 (+Z=+2) 往左(-X)拖 = F
    expect(simulateDragNotation([0, -2, 2], [0, -1, 0], [-1, 0, 0])).toBe('F');
    // 左面前緣 (+Z=+2) 往上(+Y)拖 = F
    expect(simulateDragNotation([-2, 0, 2], [-1, 0, 0], [0, 1, 0])).toBe('F');
  });

  it('參數化支援 4×4 與 5×5 內層拖曳記號', () => {
    // 4×4 正面內右列 (lx=+1) 往上拉 = 2R
    expect(simulateDragNotation([1, 1, 3], [0, 0, 1], [0, 1, 0], 4)).toBe('2R');
    // 5×5 正面內右列 (lx=+2) 往下拉 = 2R'
    expect(simulateDragNotation([2, 0, 4], [0, 0, 1], [0, -1, 0], 5)).toBe("2R'");
  });
});
