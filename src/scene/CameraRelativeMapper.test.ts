import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { parseMoveToken } from '../core/notation';
import {
  computeCameraCubeBasis,
  remapMoveToCameraBasis,
  resolveIntuitiveMove,
  worldMoveToCameraBasis,
  type CameraCubeBasis,
  type IntuitiveDirectionId,
} from './CameraRelativeMapper';

describe('CameraRelativeMapper 面向自己的 18 方向與相機相對映射', () => {
  const defaultBasis: CameraCubeBasis = {
    viewRight: [1, 0, 0],
    viewUp: [0, 1, 0],
    viewFront: [0, 0, 1],
  };

  it('預設正面視角（U/F/R）下全部 18 個直覺方向精準對應標準 WCA 記號', () => {
    const expected: Record<IntuitiveDirectionId, string> = {
      'top-left': 'U',
      'top-right': "U'",
      'midH-left': "E'",
      'midH-right': 'E',
      'bot-left': "D'",
      'bot-right': 'D',
      'left-up': "L'",
      'left-down': 'L',
      'midV-up': "M'",
      'midV-down': 'M',
      'right-up': 'R',
      'right-down': "R'",
      'front-cw': 'F',
      'front-ccw': "F'",
      'midF-cw': 'S',
      'midF-ccw': "S'",
      'back-cw': "B'",
      'back-ccw': 'B',
    };

    for (const [dirId, wca] of Object.entries(expected)) {
      const cmd = resolveIntuitiveMove(dirId as IntuitiveDirectionId, defaultBasis, 3);
      expect(cmd.notation).toBe(wca);
    }
  });

  it('鏡頭轉到背面（看 B 藍面）時，右層上推與前層順轉自動對齊眼前方位', () => {
    const cam = new THREE.PerspectiveCamera(40, 1, 0.1, 100);
    cam.position.set(0, 1.5, -8);
    cam.lookAt(0, 0, 0);
    cam.updateMatrixWorld();

    const basis = computeCameraCubeBasis(cam);
    expect(basis.viewFront).toEqual([0, 0, -1]);
    expect(basis.viewUp).toEqual([0, 1, 0]);
    expect(basis.viewRight).toEqual([-1, 0, 0]);

    // 面對背面（-Z）時，右側是世界 L(-X) 面；把它往上推（Back→Top）在 L 面外側看為順時針 = L
    expect(resolveIntuitiveMove('right-up', basis, 3).notation).toBe('L');
    // 面對背面時，前層順時針即轉動眼前的背面 = B
    expect(resolveIntuitiveMove('front-cw', basis, 3).notation).toBe('B');
    // 鍵盤按 R（順時針上推右側）經相機相對轉換後，改轉動眼前的右側上推 = L
    expect(remapMoveToCameraBasis(parseMoveToken('R', 3), basis, 3).notation).toBe('L');
  });

  it('4×4 中層左右／上下轉動自動選取中央雙層 [1, 2]', () => {
    const midH = resolveIntuitiveMove('midH-left', defaultBasis, 4);
    expect(midH.axis).toBe('y');
    expect(midH.layers).toEqual([1, 2]);
  });

  it('最大投影面積判斷含 0.06 防抖遲滯，且大幅轉至右面(R 紅)時自動以紅面為新正面', () => {
    const cam = new THREE.PerspectiveCamera(40, 1, 0.1, 100);
    // 略微超過 45° 偏向 +X（差距 < 0.06）時維持原本正面 +Z 不抖動
    cam.position.set(5.1, 0, 4.9);
    cam.lookAt(0, 0, 0);
    cam.updateMatrixWorld();

    const stable = computeCameraCubeBasis(cam, defaultBasis);
    expect(stable.viewFront).toEqual([0, 0, 1]);

    // 明確轉向 +X（紅面面積明顯最大）→ 正面自動切換為 +X，右側自動變為 -Z (藍面)
    cam.position.set(8, 1.5, 1.0);
    cam.lookAt(0, 0, 0);
    cam.updateMatrixWorld();

    const rightFaceBasis = computeCameraCubeBasis(cam, stable);
    expect(rightFaceBasis.viewFront).toEqual([1, 0, 0]);
    expect(rightFaceBasis.viewUp).toEqual([0, 1, 0]);
    expect(rightFaceBasis.viewRight).toEqual([0, 0, -1]);

    // 此時按手把 △(U) 仍轉白面、R1(F) 轉眼前的紅面(R)、○(R) 轉眼前的右側藍面(B)
    expect(remapMoveToCameraBasis(parseMoveToken('U', 3), rightFaceBasis, 3).notation).toBe('U');
    expect(remapMoveToCameraBasis(parseMoveToken('F', 3), rightFaceBasis, 3).notation).toBe('R');
    expect(remapMoveToCameraBasis(parseMoveToken('R', 3), rightFaceBasis, 3).notation).toBe('B');

    // 驗證反變換 worldMoveToCameraBasis：所有標準面經反變換再正向映射皆精準還原
    for (const tok of ['U', "U'", 'D', 'D2', 'F', "F'", 'B', 'R', 'R2', "L'", 'x2', "x'"]) {
      const worldCmd = parseMoveToken(tok, 3);
      const localCmd = worldMoveToCameraBasis(worldCmd, rightFaceBasis, 3);
      const backToWorld = remapMoveToCameraBasis(localCmd, rightFaceBasis, 3);
      expect(backToWorld.notation).toBe(worldCmd.notation);
    }
  });
});
