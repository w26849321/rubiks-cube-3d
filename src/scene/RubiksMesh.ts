import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import {
  DEFAULT_FACE_COLORS,
  getContrastForeground,
  hexToNumber,
  type CubeSurfaceFinish,
  type FaceColorMap,
  type FaceImageMap,
  type StickerImageMode,
} from '../core/AppearanceConfig';
import { CubeState, layerIndexFromCoord } from '../core/CubeState';
import type { Axis, CubeSize, FaceColor, MoveCommand, Vec3Int } from '../core/types';

export type { CubeSize };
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

/** 邏輯顏色名稱對應至顯示色碼 */
const FACE_COLOR_HEX: Record<FaceColor, number> = {
  white: STANDARD_FACE_COLORS.U,
  yellow: STANDARD_FACE_COLORS.D,
  green: STANDARD_FACE_COLORS.F,
  blue: STANDARD_FACE_COLORS.B,
  red: STANDARD_FACE_COLORS.R,
  orange: STANDARD_FACE_COLORS.L,
};

interface ActiveLayerAnimation {
  axis: Axis;
  startAngle: number;
  targetAngle: number;
  startTime: number;
  durationMs: number;
  meshes: THREE.Group[];
  onComplete: () => void;
}

interface InteractiveDragState {
  axis: Axis;
  angle: number;
  meshes: THREE.Group[];
}

/** 依貼紙局部法向量計算在 cubie 上的偏移位置與朝向歐拉角 */
function getStickerTransform(
  normal: Vec3Int,
  offset: number,
): { position: [number, number, number]; rotation: [number, number, number] } {
  const [nx, ny, nz] = normal;
  if (ny === 1) return { position: [0, offset, 0], rotation: [-Math.PI / 2, 0, 0] };
  if (ny === -1) return { position: [0, -offset, 0], rotation: [Math.PI / 2, 0, 0] };
  if (nz === 1) return { position: [0, 0, offset], rotation: [0, 0, 0] };
  if (nz === -1) return { position: [0, 0, -offset], rotation: [0, Math.PI, 0] };
  if (nx === 1) return { position: [offset, 0, 0], rotation: [0, Math.PI / 2, 0] };
  return { position: [-offset, 0, 0], rotation: [0, -Math.PI / 2, 0] };
}

/** Ease-out cubic 動畫曲線（SPEC §12 第 4 輪） */
function easeOutCubic(t: number): number {
  return 1 - Math.pow(1 - t, 3);
}

/** 色盲友善標記規格：六面各自具高對比字母＋獨立幾何輔助圖騰（灰階亦 100% 可辨識） */
const COLORBLIND_MARK_SPECS: Record<
  FaceColor,
  { letter: string; fg: string; pattern: 'dot' | 'ring' | 'tri' | 'bar' | 'cross' | 'diamond' }
> = {
  white: { letter: 'U', fg: '#111827', pattern: 'ring' },
  yellow: { letter: 'D', fg: '#111827', pattern: 'dot' },
  green: { letter: 'F', fg: '#ffffff', pattern: 'tri' },
  blue: { letter: 'B', fg: '#ffffff', pattern: 'bar' },
  red: { letter: 'R', fg: '#ffffff', pattern: 'cross' },
  orange: { letter: 'L', fg: '#111827', pattern: 'diamond' },
};

/** 產生單色色盲友善標記貼圖（跟隨自訂配色動態產生，全方塊共用 6 張） */
function createColorblindStickerTexture(
  color: FaceColor,
  bgHex: string,
): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    const spec = COLORBLIND_MARK_SPECS[color];
    const fg = getContrastForeground(bgHex);

    ctx.fillStyle = bgHex;
    ctx.fillRect(0, 0, size, size);

    // 細緻內框增強高對比識別
    ctx.strokeStyle = fg;
    ctx.globalAlpha = 0.28;
    ctx.lineWidth = 4;
    ctx.strokeRect(10, 10, size - 20, size - 20);
    ctx.globalAlpha = 1;

    // 居中方位字母
    ctx.fillStyle = fg;
    ctx.font = '800 58px system-ui, -apple-system, Segoe UI, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(spec.letter, size / 2, size / 2 - 4);

    // 下方小型幾何圖案（即使顛倒旋轉也能區分不同面）
    ctx.fillStyle = fg;
    ctx.strokeStyle = fg;
    ctx.lineWidth = 4;
    const cx = size / 2;
    const cy = 99;
    switch (spec.pattern) {
      case 'ring':
        ctx.beginPath();
        ctx.arc(cx, cy, 8, 0, Math.PI * 2);
        ctx.stroke();
        break;
      case 'dot':
        ctx.beginPath();
        ctx.arc(cx, cy, 7, 0, Math.PI * 2);
        ctx.fill();
        break;
      case 'tri':
        ctx.beginPath();
        ctx.moveTo(cx, cy - 8);
        ctx.lineTo(cx + 9, cy + 7);
        ctx.lineTo(cx - 9, cy + 7);
        ctx.closePath();
        ctx.fill();
        break;
      case 'bar':
        ctx.fillRect(cx - 16, cy - 3, 32, 6);
        break;
      case 'cross':
        ctx.fillRect(cx - 10, cy - 2.5, 20, 5);
        ctx.fillRect(cx - 2.5, cy - 10, 5, 20);
        break;
      case 'diamond':
        ctx.beginPath();
        ctx.moveTo(cx, cy - 9);
        ctx.lineTo(cx + 9, cy);
        ctx.lineTo(cx, cy + 9);
        ctx.lineTo(cx - 9, cy);
        ctx.closePath();
        ctx.fill();
        break;
    }
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

/** 計算整面拼圖模式下，特定初始座標與貼紙法向量對應的 (col, rowFromBottom) 格位 */
function getPuzzleTileIndices(
  initialPos: Vec3Int,
  localNormal: Vec3Int,
  size: CubeSize,
): { col: number; rowFromBottom: number } {
  const ix = layerIndexFromCoord(initialPos[0], size);
  const iy = layerIndexFromCoord(initialPos[1], size);
  const iz = layerIndexFromCoord(initialPos[2], size);
  const maxIdx = size - 1;

  const [nx, ny, nz] = localNormal;
  if (nz === 1) return { col: ix, rowFromBottom: iy }; // F (+Z)
  if (nz === -1) return { col: maxIdx - ix, rowFromBottom: iy }; // B (-Z)
  if (nx === 1) return { col: maxIdx - iz, rowFromBottom: iy }; // R (+X)
  if (nx === -1) return { col: iz, rowFromBottom: iy }; // L (-X)
  if (ny === 1) return { col: ix, rowFromBottom: maxIdx - iz }; // U (+Y)
  return { col: ix, rowFromBottom: iz }; // D (-Y)
}

/** 建立圓角矩形貼紙幾何體，可指定 UV 子區間以支援整面拼圖切片 */
function createRoundedStickerGeometry(
  size: number,
  radius: number,
  segments = 4,
  uvRange: { u0: number; u1: number; v0: number; v1: number } = {
    u0: 0,
    u1: 1,
    v0: 0,
    v1: 1,
  },
): THREE.ShapeGeometry {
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

  const geom = new THREE.ShapeGeometry(shape, segments);
  const pos = geom.attributes.position;
  const uv = geom.attributes.uv;
  const uSpan = uvRange.u1 - uvRange.u0;
  const vSpan = uvRange.v1 - uvRange.v0;
  for (let i = 0; i < pos.count; i++) {
    const nu = (pos.getX(i) + half) / size;
    const nv = (pos.getY(i) + half) / size;
    uv.setXY(i, uvRange.u0 + nu * uSpan, uvRange.v0 + nv * vSpan);
  }
  uv.needsUpdate = true;
  return geom;
}

/**
 * N×N 魔術方塊視覺投影（參數化支援 3/4/5，不寫死 3×3 假設）
 * - 完全以 CubeState 為唯一真相來源建立與同步每個 cubie Mesh
 * - 旋轉層動畫採暫時 pivot 群組 + ease-out cubic，結束後 detach 並強制吸附回整數格點
 */
export class RubiksMesh {
  public readonly group = new THREE.Group();
  public readonly size: CubeSize;
  public readonly cubieCount: number;

  private readonly step: number;
  private readonly stickerSize: number;
  private readonly stickerRadius: number;
  private readonly bodyGeometry: RoundedBoxGeometry;
  private readonly stickerGeometry: THREE.ShapeGeometry;
  private readonly puzzleTileGeometries = new Map<string, THREE.ShapeGeometry>();
  private readonly layerHighlightGeometry: THREE.BoxGeometry;
  private readonly targetOutlineGeometry: THREE.EdgesGeometry;
  private readonly bodyMaterial: THREE.MeshStandardMaterial;
  private readonly layerHighlightMaterial: THREE.MeshBasicMaterial;
  private readonly targetOutlineMaterial: THREE.LineBasicMaterial;
  private readonly stickerMaterials: Record<FaceColor, THREE.MeshStandardMaterial>;
  private readonly colorblindTextures: Partial<Record<FaceColor, THREE.CanvasTexture>> = {};
  private readonly imageTextures: Partial<Record<FaceColor, THREE.Texture>> = {};
  private readonly stickerMeshesByColor: Record<
    FaceColor,
    Array<{ mesh: THREE.Mesh; col: number; rowFromBottom: number }>
  > = {
    white: [],
    yellow: [],
    green: [],
    blue: [],
    red: [],
    orange: [],
  };
  private faceColors: FaceColorMap = { ...DEFAULT_FACE_COLORS };
  private faceImages: FaceImageMap = {};
  private stickerImageMode: StickerImageMode = 'puzzle';
  private colorblindEnabled = false;
  private readonly cubieMap = new Map<number, THREE.Group>();
  private readonly layerOverlayMap = new Map<number, THREE.Mesh>();
  private readonly targetOutlineMap = new Map<number, THREE.LineSegments>();
  private readonly pivot = new THREE.Group();
  private readonly scratchMatrix = new THREE.Matrix4();
  private activeAnimation: ActiveLayerAnimation | null = null;
  private interactiveDrag: InteractiveDragState | null = null;
  private pendingDragCommitTarget: number | null = null;
  private celebrationSpin: { startTime: number; durationMs: number } | null = null;

  constructor(state: CubeState) {
    this.size = state.size;

    // 固定整體視覺邊長約為 3 單位，確保 3×3 / 4×4 / 5×5 在畫面中的大小一致
    const totalExtent = 3.0;
    this.step = totalExtent / this.size;
    const cubieSize = this.step * 0.945; // 保留 5.5% 黑色縫隙
    const bodyRadius = cubieSize * 0.1;
    this.stickerSize = cubieSize * 0.84; // 圓角貼紙略小於面，清楚露出黑框
    this.stickerRadius = this.stickerSize * 0.14;
    const stickerOffset = cubieSize / 2 + 0.004;

    this.bodyGeometry = new RoundedBoxGeometry(cubieSize, cubieSize, cubieSize, 2, bodyRadius);
    this.stickerGeometry = createRoundedStickerGeometry(this.stickerSize, this.stickerRadius);
    // 教學用高亮採用圓角微光罩取代銳利直角方框，與圓潤速解方塊造型融為一體
    this.layerHighlightGeometry = new RoundedBoxGeometry(
      cubieSize * 1.032,
      cubieSize * 1.032,
      cubieSize * 1.032,
      2,
      bodyRadius * 1.12,
    );
    const outlineBox = new THREE.BoxGeometry(
      cubieSize * 1.04,
      cubieSize * 1.04,
      cubieSize * 1.04,
    );
    this.targetOutlineGeometry = new THREE.EdgesGeometry(outlineBox);
    outlineBox.dispose();

    this.bodyMaterial = new THREE.MeshStandardMaterial({
      color: 0x11151d,
      roughness: 0.36,
      metalness: 0.08,
    });

    // 教學用：當前待轉層柔和冰藍外暈，目標塊低刺眼度暖金細邊
    this.layerHighlightMaterial = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.16,
      depthWrite: false,
    });
    this.targetOutlineMaterial = new THREE.LineBasicMaterial({
      color: 0xfbbf24,
      transparent: true,
      opacity: 0.52,
    });

    this.stickerMaterials = {
      white: this.createStickerMaterial(FACE_COLOR_HEX.white),
      yellow: this.createStickerMaterial(FACE_COLOR_HEX.yellow),
      green: this.createStickerMaterial(FACE_COLOR_HEX.green),
      blue: this.createStickerMaterial(FACE_COLOR_HEX.blue),
      red: this.createStickerMaterial(FACE_COLOR_HEX.red),
      orange: this.createStickerMaterial(FACE_COLOR_HEX.orange),
    };

    this.cubieCount = this.buildCubiesFromState(state, stickerOffset);
    this.syncFromState(state);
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

  /** 依 CubeState 建立各可見 cubie 的視覺節點並以 cubie.id 綁定 */
  private buildCubiesFromState(state: CubeState, stickerOffset: number): number {
    const cubies = state.getCubies();
    for (const cubie of cubies) {
      const cubieGroup = new THREE.Group();
      cubieGroup.userData = { cubieId: cubie.id };

      const bodyMesh = new THREE.Mesh(this.bodyGeometry, this.bodyMaterial);
      bodyMesh.userData = { cubieId: cubie.id, isBody: true };
      cubieGroup.add(bodyMesh);

      for (const sticker of cubie.stickers) {
        const tf = getStickerTransform(sticker.localNormal, stickerOffset);
        const stickerMesh = new THREE.Mesh(
          this.stickerGeometry,
          this.stickerMaterials[sticker.color],
        );
        stickerMesh.position.set(...tf.position);
        stickerMesh.rotation.set(...tf.rotation);
        stickerMesh.userData = {
          cubieId: cubie.id,
          color: sticker.color,
          localNormal: sticker.localNormal,
        };
        const tile = getPuzzleTileIndices(
          cubie.initialPosition,
          sticker.localNormal,
          this.size,
        );
        this.stickerMeshesByColor[sticker.color].push({
          mesh: stickerMesh,
          col: tile.col,
          rowFromBottom: tile.rowFromBottom,
        });
        cubieGroup.add(stickerMesh);
      }

      this.cubieMap.set(cubie.id, cubieGroup);
      this.group.add(cubieGroup);
    }

    return cubies.length;
  }

  /**
   * 格點吸附演算法（Grid Snap，SPEC §3 & §10）：
   * 原理：不依賴旋轉動畫結束後的浮點 worldMatrix，而是直接讀取 CubeState 的
   * 整數座標 (2i - (N-1)) 與 3×3 整數正交矩陣，將其轉為精準渲染座標與四元數，
   * 徹底消除連續旋轉造成的浮點誤差累積與方塊歪斜。
   */
  public syncFromState(state: CubeState): void {
    for (const cubie of state.getCubies()) {
      const mesh = this.cubieMap.get(cubie.id);
      if (!mesh) continue;

      const [lx, ly, lz] = cubie.position;
      mesh.position.set(
        (lx / 2) * this.step,
        (ly / 2) * this.step,
        (lz / 2) * this.step,
      );

      const m = cubie.rotation;
      this.scratchMatrix.set(
        m[0][0], m[0][1], m[0][2], 0,
        m[1][0], m[1][1], m[1][2], 0,
        m[2][0], m[2][1], m[2][2], 0,
        0, 0, 0, 1,
      );
      mesh.quaternion.setFromRotationMatrix(this.scratchMatrix);
      mesh.scale.set(1, 1, 1);
    }
  }

  /** 目前是否有旋轉動畫或互動拖曳進行中 */
  public get isBusy(): boolean {
    return this.activeAnimation !== null || this.interactiveDrag !== null;
  }

  /** 開始互動拖曳預覽：將目標層 cubie 暫時掛入 pivot 跟隨游標旋轉 */
  public beginInteractiveDrag(axis: Axis, affectedCubieIds: readonly number[]): void {
    if (this.activeAnimation || this.interactiveDrag) return;
    const meshes: THREE.Group[] = [];
    for (const id of affectedCubieIds) {
      const mesh = this.cubieMap.get(id);
      if (mesh) meshes.push(mesh);
    }
    if (meshes.length === 0) return;

    this.pivot.position.set(0, 0, 0);
    this.pivot.rotation.set(0, 0, 0);
    this.group.add(this.pivot);
    for (const mesh of meshes) {
      this.pivot.add(mesh);
    }

    this.interactiveDrag = { axis, angle: 0, meshes };
  }

  /** 更新互動拖曳預覽角度（弧度） */
  public setInteractiveDragAngle(angle: number): void {
    if (!this.interactiveDrag) return;
    this.interactiveDrag.angle = angle;
    this.pivot.rotation[this.interactiveDrag.axis] = angle;
  }

  /** 放開時若判定為有效轉動，預告即將接續吸附之目標角度，讓 MoveQueue 無縫補完剩餘角度 */
  public prepareCommitFromDrag(targetAngle: number): void {
    this.pendingDragCommitTarget = targetAngle;
  }

  /** 放開時若判定歸零（取消轉動），將 pivot 平滑彈回 0° 後拆回主群組 */
  public cancelInteractiveDrag(onComplete: () => void): void {
    const drag = this.interactiveDrag;
    this.interactiveDrag = null;
    this.pendingDragCommitTarget = null;
    if (!drag) {
      onComplete();
      return;
    }

    const remaining = Math.abs(drag.angle);
    if (remaining < 0.001) {
      for (const mesh of drag.meshes) {
        this.group.add(mesh);
      }
      this.group.remove(this.pivot);
      this.pivot.rotation.set(0, 0, 0);
      onComplete();
      return;
    }

    this.activeAnimation = {
      axis: drag.axis,
      startAngle: drag.angle,
      targetAngle: 0,
      startTime: performance.now(),
      durationMs: Math.max(70, Math.min(130, (remaining / (Math.PI / 2)) * 130)),
      meshes: drag.meshes,
      onComplete,
    };
  }

  /**
   * 啟動單層（或寬層／全顆）旋轉動畫：
   * 將該層 cubie 掛入歸零的暫時 pivot 群組，交由 updateAnimation() 逐幀插值旋轉。
   * 若是由互動拖曳銜接而來，則直接從目前拖曳角度無縫補完剩餘角度。
   */
  public animateMove(
    command: MoveCommand,
    affectedCubieIds: readonly number[],
    onComplete: () => void,
    durationMs = command.turns === 2 ? 210 : 150,
  ): void {
    if (this.interactiveDrag) {
      const drag = this.interactiveDrag;
      this.interactiveDrag = null;

      const targetAngle =
        this.pendingDragCommitTarget ?? command.direction * command.turns * (Math.PI / 2);
      this.pendingDragCommitTarget = null;

      const remaining = Math.abs(targetAngle - drag.angle);
      const snapDuration = Math.max(65, Math.min(150, (remaining / (Math.PI / 2)) * 140));

      this.activeAnimation = {
        axis: command.axis,
        startAngle: drag.angle,
        targetAngle,
        startTime: performance.now(),
        durationMs: snapDuration,
        meshes: drag.meshes,
        onComplete,
      };
      return;
    }

    this.pendingDragCommitTarget = null;

    const meshes: THREE.Group[] = [];
    for (const id of affectedCubieIds) {
      const mesh = this.cubieMap.get(id);
      if (mesh) meshes.push(mesh);
    }

    if (durationMs <= 0 || meshes.length === 0) {
      onComplete();
      return;
    }

    this.pivot.position.set(0, 0, 0);
    this.pivot.rotation.set(0, 0, 0);
    this.group.add(this.pivot);

    for (const mesh of meshes) {
      this.pivot.add(mesh);
    }

    this.activeAnimation = {
      axis: command.axis,
      startAngle: 0,
      targetAngle: command.direction * command.turns * (Math.PI / 2),
      startTime: performance.now(),
      durationMs,
      meshes,
      onComplete,
    };
  }

  /** 每幀由 SceneManager 呼叫，更新進行中的層旋轉動畫與還原慶祝自轉 */
  public updateAnimation(now: number): void {
    if (this.celebrationSpin) {
      const t = Math.min(
        1,
        Math.max(0, (now - this.celebrationSpin.startTime) / this.celebrationSpin.durationMs),
      );
      // 平滑 ease-in-out cubic 自轉一圈 360°（純視覺群組旋轉，不動 CubeState）
      const eased = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
      this.group.rotation.y = eased * Math.PI * 2;
      if (t >= 1) {
        this.group.rotation.y = 0;
        this.celebrationSpin = null;
      }
    }

    const anim = this.activeAnimation;
    if (!anim) return;

    const elapsed = Math.max(0, now - anim.startTime);
    const rawT = Math.min(1, elapsed / anim.durationMs);
    const easedT = easeOutCubic(rawT);

    this.pivot.rotation[anim.axis] =
      anim.startAngle + (anim.targetAngle - anim.startAngle) * easedT;

    if (rawT >= 1) {
      // 動畫結束：將 cubie 從暫時 pivot 拆回主群組，隨後交由 onComplete 觸發格點吸附
      for (const mesh of anim.meshes) {
        this.group.add(mesh);
      }
      this.group.remove(this.pivot);
      this.pivot.rotation.set(0, 0, 0);

      this.activeAnimation = null;
      anim.onComplete();
    }
  }

  /**
   * 教學模式 3D 視覺輔助（SPEC §7 & §12 第 2 輪）：
   * - layerCubieIds：當前下一步待轉層加上柔和青藍高亮
   * - targetCubieIds：本公式實際會移動／翻轉的目標塊加上琥珀橘描邊
   * 兩者皆停用 raycast，絕不干擾滑鼠拖曳貼紙操作。
   */
  public setTeachingHighlights(
    layerCubieIds: readonly number[],
    targetCubieIds: readonly number[],
  ): void {
    const layerSet = new Set(layerCubieIds);
    const targetSet = new Set(targetCubieIds);

    for (const [id, cubieGroup] of this.cubieMap.entries()) {
      const wantLayer = layerSet.has(id);
      let overlay = this.layerOverlayMap.get(id);
      if (wantLayer && !overlay) {
        overlay = new THREE.Mesh(this.layerHighlightGeometry, this.layerHighlightMaterial);
        overlay.raycast = () => {};
        cubieGroup.add(overlay);
        this.layerOverlayMap.set(id, overlay);
      }
      if (overlay) overlay.visible = wantLayer;

      const wantTarget = targetSet.has(id);
      let outline = this.targetOutlineMap.get(id);
      if (wantTarget && !outline) {
        outline = new THREE.LineSegments(
          this.targetOutlineGeometry,
          this.targetOutlineMaterial,
        );
        outline.raycast = () => {};
        cubieGroup.add(outline);
        this.targetOutlineMap.set(id, outline);
      }
      if (outline) outline.visible = wantTarget;
    }
  }

  /** 清除全部教學層高亮與目標塊描邊 */
  public clearTeachingHighlights(): void {
    for (const overlay of this.layerOverlayMap.values()) {
      overlay.visible = false;
    }
    for (const outline of this.targetOutlineMap.values()) {
      outline.visible = false;
    }
  }

  private getPuzzleTileGeometry(col: number, rowFromBottom: number): THREE.ShapeGeometry {
    const key = `${col},${rowFromBottom}`;
    let geom = this.puzzleTileGeometries.get(key);
    if (!geom) {
      const n = this.size;
      geom = createRoundedStickerGeometry(this.stickerSize, this.stickerRadius, 4, {
        u0: col / n,
        u1: (col + 1) / n,
        v0: rowFromBottom / n,
        v1: (rowFromBottom + 1) / n,
      });
      this.puzzleTileGeometries.set(key, geom);
    }
    return geom;
  }

  /** 套用自訂六面配色、表面圖片、貼圖模式與方塊材質（經典亮面／霧面磨砂／無貼紙磁力） */
  public applyAppearance(
    faceColors: FaceColorMap,
    faceImages: FaceImageMap,
    imageMode: StickerImageMode,
    surfaceFinish: CubeSurfaceFinish = 'glossy',
  ): void {
    this.faceColors = { ...faceColors };
    this.faceImages = { ...faceImages };
    this.stickerImageMode = imageMode;

    // 依材質模式微調塊體與貼紙粗糙度／尺寸比例
    const isFrosted = surfaceFinish === 'frosted';
    const isStickerless = surfaceFinish === 'stickerless';
    this.bodyMaterial.color.setHex(isStickerless ? 0x1c2433 : isFrosted ? 0x171c26 : 0x11151d);
    this.bodyMaterial.roughness = isFrosted ? 0.66 : isStickerless ? 0.34 : 0.36;
    this.bodyMaterial.needsUpdate = true;

    const stickerScale = isStickerless ? 1.13 : 1.0;
    for (const color of Object.keys(this.stickerMaterials) as FaceColor[]) {
      const mat = this.stickerMaterials[color];
      mat.roughness = isFrosted ? 0.62 : isStickerless ? 0.28 : 0.22;
      mat.metalness = isFrosted ? 0.02 : 0.05;
      mat.needsUpdate = true;
      for (const entry of this.stickerMeshesByColor[color]) {
        entry.mesh.scale.set(stickerScale, stickerScale, 1);
      }
    }

    // 清除舊色盲快取以反映最新配色
    for (const key of Object.keys(this.colorblindTextures) as FaceColor[]) {
      this.colorblindTextures[key]?.dispose();
      delete this.colorblindTextures[key];
    }

    this.refreshStickerVisuals();
  }

  /** 切換色盲友善標記模式（SPEC §12 第 5 輪：貼紙印上 U/D/F/B/R/L 字母與幾何記號） */
  public setColorblindMode(enabled: boolean): void {
    this.colorblindEnabled = enabled;
    this.refreshStickerVisuals();
  }

  private refreshStickerVisuals(): void {
    const colors: FaceColor[] = ['white', 'yellow', 'green', 'blue', 'red', 'orange'];

    for (const color of colors) {
      const mat = this.stickerMaterials[color];
      const imgDataUrl = this.faceImages[color];
      const bgHex = this.faceColors[color];
      const entries = this.stickerMeshesByColor[color];

      // 依是否使用圖片與模式切換貼紙 UV（整面拼圖 vs 單格重複／純色）
      const usePuzzleUv = Boolean(imgDataUrl) && this.stickerImageMode === 'puzzle';
      for (const entry of entries) {
        entry.mesh.geometry = usePuzzleUv
          ? this.getPuzzleTileGeometry(entry.col, entry.rowFromBottom)
          : this.stickerGeometry;
      }

      if (imgDataUrl) {
        this.loadFaceImageTexture(color, imgDataUrl, bgHex);
      } else {
        if (this.imageTextures[color]) {
          this.imageTextures[color]?.dispose();
          delete this.imageTextures[color];
        }
        if (this.colorblindEnabled) {
          let tex = this.colorblindTextures[color];
          if (!tex) {
            tex = createColorblindStickerTexture(color, bgHex);
            this.colorblindTextures[color] = tex;
          }
          mat.map = tex;
          mat.color.setHex(0xffffff);
        } else {
          mat.map = null;
          mat.color.setHex(hexToNumber(bgHex));
        }
        mat.needsUpdate = true;
      }
    }
  }

  /** 將自訂圖片繪入帶淡色外框的 CanvasTexture（確保每面仍保有可辨識邊色與色盲標記） */
  private loadFaceImageTexture(color: FaceColor, dataUrl: string, borderHex: string): void {
    const img = new Image();
    img.onload = () => {
      // 確認載入完成時使用者尚未清除或更換該面圖片
      if (this.faceImages[color] !== dataUrl) return;

      const size = 512;
      const canvas = document.createElement('canvas');
      canvas.width = size;
      canvas.height = size;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.fillStyle = borderHex;
        ctx.fillRect(0, 0, size, size);

        // 置中裁切（object-fit: cover）填入正方形貼圖
        const scale = Math.max(size / img.width, size / img.height);
        const drawW = img.width * scale;
        const drawH = img.height * scale;
        ctx.drawImage(img, (size - drawW) / 2, (size - drawH) / 2, drawW, drawH);

        // 細緻外框保留原面色彩辨識度
        ctx.strokeStyle = borderHex;
        ctx.lineWidth = this.stickerImageMode === 'puzzle' ? 14 : 22;
        ctx.strokeRect(0, 0, size, size);

        if (this.colorblindEnabled) {
          const spec = COLORBLIND_MARK_SPECS[color];
          const n = this.stickerImageMode === 'puzzle' ? this.size : 1;
          const tile = size / n;
          ctx.font = `800 ${Math.round(tile * 0.28)}px system-ui, sans-serif`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          for (let r = 0; r < n; r++) {
            for (let c = 0; c < n; c++) {
              const cx = c * tile + tile / 2;
              const cy = r * tile + tile / 2;
              ctx.lineWidth = 6;
              ctx.strokeStyle = 'rgba(0,0,0,0.72)';
              ctx.strokeText(spec.letter, cx, cy);
              ctx.fillStyle = '#ffffff';
              ctx.fillText(spec.letter, cx, cy);
            }
          }
        }
      }

      const nextTex = new THREE.CanvasTexture(canvas);
      nextTex.colorSpace = THREE.SRGBColorSpace;
      nextTex.needsUpdate = true;

      this.imageTextures[color]?.dispose();
      this.imageTextures[color] = nextTex;

      const mat = this.stickerMaterials[color];
      mat.map = nextTex;
      mat.color.setHex(0xffffff);
      mat.needsUpdate = true;
    };
    img.src = dataUrl;
  }

  /** 還原完成時播放柔和自轉一圈慶祝動畫（SPEC §12 第 4 輪） */
  public playCelebrationSpin(durationMs = 1650): void {
    this.celebrationSpin = { startTime: performance.now(), durationMs };
  }

  /** 立即停止慶祝自轉並歸零外層角度（確保不干擾新操作或拖曳定軸） */
  public stopCelebrationSpin(): void {
    this.celebrationSpin = null;
    this.group.rotation.y = 0;
  }

  /** 立即中止並清除進行中的旋轉動畫與暫時 pivot（供跳過打亂或重設使用） */
  public finishActiveAnimationImmediately(): void {
    this.stopCelebrationSpin();
    const meshes = this.activeAnimation?.meshes ?? this.interactiveDrag?.meshes ?? [];
    for (const mesh of meshes) {
      this.group.add(mesh);
    }
    if (this.pivot.parent === this.group) {
      this.group.remove(this.pivot);
    }
    this.pivot.rotation.set(0, 0, 0);
    this.activeAnimation = null;
    this.interactiveDrag = null;
    this.pendingDragCommitTarget = null;
  }

  public dispose(): void {
    this.finishActiveAnimationImmediately();
    this.bodyGeometry.dispose();
    this.stickerGeometry.dispose();
    for (const g of this.puzzleTileGeometries.values()) {
      g.dispose();
    }
    this.layerHighlightGeometry.dispose();
    this.targetOutlineGeometry.dispose();
    this.bodyMaterial.dispose();
    this.layerHighlightMaterial.dispose();
    this.targetOutlineMaterial.dispose();
    for (const mat of Object.values(this.stickerMaterials)) {
      mat.dispose();
    }
    for (const tex of Object.values(this.colorblindTextures)) {
      tex?.dispose();
    }
    for (const tex of Object.values(this.imageTextures)) {
      tex?.dispose();
    }
  }
}
