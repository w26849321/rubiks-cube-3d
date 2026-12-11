import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

export type CubeSize = 3 | 4 | 5;
export type FaceKey = 'U' | 'D' | 'F' | 'B' | 'R' | 'L';

/** 西方標準配色（U白 D黃 F綠 B藍 R紅 L橙） */
export const STANDARD_FACE_COLORS: Record<FaceKey, number> = {
  U: 0xf5f7fa,
  D: 0xffd500,
  F: 0x009b48,
  B: 0x0051ba,
  R: 0xc41e3a,
  L: 0xff5800,
};

interface StickerPlacement {
  face: FaceKey;
  position: [number, number, number];
  rotation: [number, number, number];
}

/** 建立圓角矩形貼紙幾何體（全方塊共用，減少 draw call 與記憶體負擔） */
function createRoundedStickerGeometry(size: number, radius: number, segments = 4): THREE.ShapeGeometry {
  const half = size / 2;
  const r = Math.min(radius, half * 0.45);
  const shape = new THREE.Shape();

  shape.moveTo(-half + r, -half);
  shape.lineTo(half - r, -half);
  shape.quadraticCurveTo(half, -half, half, -half + r);
  shape.lineTo(half, half - r);
  shape.quadraticCurveTo(half, half, half - r, half);
  shape.lineTo(-half + r, half);
  shape.quadraticCurveTo(-half, half, -half, half - r);
  shape.lineTo(-half, -half + r);
  shape.quadraticCurveTo(-half, -half, -half + r, -half);

  return new THREE.ShapeGeometry(shape, segments);
}

/**
 * N×N 魔術方塊視覺投影（參數化支援 3/4/5，不寫死 3×3 假設）
 * - 邏輯座標採整數 2i - (N - 1)，避免偶數階半整數浮點誤差，渲染時除以 2 乘間距
 * - 僅建立外殼可見 cubie：N^3 - (N - 2)^3（3×3 共 26 顆）
 */
export class RubiksMesh {
  public readonly group = new THREE.Group();
  public readonly size: CubeSize;
  public readonly cubieCount: number;

  private readonly bodyGeometry: RoundedBoxGeometry;
  private readonly stickerGeometry: THREE.ShapeGeometry;
  private readonly bodyMaterial: THREE.MeshStandardMaterial;
  private readonly stickerMaterials: Record<FaceKey, THREE.MeshStandardMaterial>;

  constructor(size: CubeSize = 3) {
    this.size = size;

    // 固定整體視覺邊長約為 3 單位，確保 3×3 / 4×4 / 5×5 在畫面中的大小一致
    const totalExtent = 3.0;
    const step = totalExtent / size;
    const cubieSize = step * 0.945; // 保留 5.5% 黑色縫隙
    const bodyRadius = cubieSize * 0.1;
    const stickerSize = cubieSize * 0.84; // 圓角貼紙略小於面，清楚露出黑框
    const stickerRadius = stickerSize * 0.14;
    const stickerOffset = cubieSize / 2 + 0.004;

    this.bodyGeometry = new RoundedBoxGeometry(cubieSize, cubieSize, cubieSize, 2, bodyRadius);
    this.stickerGeometry = createRoundedStickerGeometry(stickerSize, stickerRadius);

    this.bodyMaterial = new THREE.MeshStandardMaterial({
      color: 0x11151d,
      roughness: 0.42,
      metalness: 0.08,
    });

    this.stickerMaterials = {
      U: this.createStickerMaterial(STANDARD_FACE_COLORS.U),
      D: this.createStickerMaterial(STANDARD_FACE_COLORS.D),
      F: this.createStickerMaterial(STANDARD_FACE_COLORS.F),
      B: this.createStickerMaterial(STANDARD_FACE_COLORS.B),
      R: this.createStickerMaterial(STANDARD_FACE_COLORS.R),
      L: this.createStickerMaterial(STANDARD_FACE_COLORS.L),
    };

    this.cubieCount = this.buildCubies(size, step, stickerOffset);
  }

  private createStickerMaterial(color: number): THREE.MeshStandardMaterial {
    return new THREE.MeshStandardMaterial({
      color,
      roughness: 0.28,
      metalness: 0.04,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    });
  }

  private buildCubies(n: CubeSize, step: number, stickerOffset: number): number {
    const maxCoord = n - 1;
    let count = 0;

    for (let ix = 0; ix < n; ix++) {
      for (let iy = 0; iy < n; iy++) {
        for (let iz = 0; iz < n; iz++) {
          // 邏輯整數座標：2i - (N - 1)
          const lx = 2 * ix - (n - 1);
          const ly = 2 * iy - (n - 1);
          const lz = 2 * iz - (n - 1);

          // 跳過內部不可見 cubie，僅保留表面外殼
          const isSurface =
            Math.abs(lx) === maxCoord ||
            Math.abs(ly) === maxCoord ||
            Math.abs(lz) === maxCoord;
          if (!isSurface) continue;

          const cubieGroup = new THREE.Group();
          // 渲染座標換算：(整數座標 / 2) * step
          cubieGroup.position.set((lx / 2) * step, (ly / 2) * step, (lz / 2) * step);
          cubieGroup.userData = { logicalCoord: [lx, ly, lz] };

          const bodyMesh = new THREE.Mesh(this.bodyGeometry, this.bodyMaterial);
          cubieGroup.add(bodyMesh);

          const placements = this.getStickerPlacements(lx, ly, lz, maxCoord, stickerOffset);
          for (const item of placements) {
            const stickerMesh = new THREE.Mesh(
              this.stickerGeometry,
              this.stickerMaterials[item.face],
            );
            stickerMesh.position.set(...item.position);
            stickerMesh.rotation.set(...item.rotation);
            stickerMesh.userData = { face: item.face };
            cubieGroup.add(stickerMesh);
          }

          this.group.add(cubieGroup);
          count++;
        }
      }
    }

    return count;
  }

  private getStickerPlacements(
    lx: number,
    ly: number,
    lz: number,
    maxCoord: number,
    offset: number,
  ): StickerPlacement[] {
    const placements: StickerPlacement[] = [];

    if (ly === maxCoord) {
      placements.push({ face: 'U', position: [0, offset, 0], rotation: [-Math.PI / 2, 0, 0] });
    }
    if (ly === -maxCoord) {
      placements.push({ face: 'D', position: [0, -offset, 0], rotation: [Math.PI / 2, 0, 0] });
    }
    if (lz === maxCoord) {
      placements.push({ face: 'F', position: [0, 0, offset], rotation: [0, 0, 0] });
    }
    if (lz === -maxCoord) {
      placements.push({ face: 'B', position: [0, 0, -offset], rotation: [0, Math.PI, 0] });
    }
    if (lx === maxCoord) {
      placements.push({ face: 'R', position: [offset, 0, 0], rotation: [0, Math.PI / 2, 0] });
    }
    if (lx === -maxCoord) {
      placements.push({ face: 'L', position: [-offset, 0, 0], rotation: [0, -Math.PI / 2, 0] });
    }

    return placements;
  }

  public dispose(): void {
    this.bodyGeometry.dispose();
    this.stickerGeometry.dispose();
    this.bodyMaterial.dispose();
    for (const mat of Object.values(this.stickerMaterials)) {
      mat.dispose();
    }
  }
}
