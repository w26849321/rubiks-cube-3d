import * as THREE from 'three';
import {
  DEFAULT_FACE_COLORS,
  getContrastForeground,
  type FaceColorMap,
} from '../core/AppearanceConfig';
import { getFaceCenterColor } from '../core/CubeCoach';
import type { CubeState } from '../core/CubeState';
import type { Face, FaceColor } from '../core/types';

interface GizmoFaceSpec {
  face: Face;
  colorKey: FaceColor;
  label: string;
}

/** Three.js BoxGeometry 材質順序：+X(R), -X(L), +Y(U), -Y(D), +Z(F), -Z(B) */
const BOX_FACE_SPECS: GizmoFaceSpec[] = [
  { face: 'R', colorKey: 'red', label: 'R' },
  { face: 'L', colorKey: 'orange', label: 'L' },
  { face: 'U', colorKey: 'white', label: 'U' },
  { face: 'D', colorKey: 'yellow', label: 'D' },
  { face: 'F', colorKey: 'green', label: 'F' },
  { face: 'B', colorKey: 'blue', label: 'B' },
];

/** 產生單面帶圓角框與方向字母的 Canvas 貼圖（自動依自訂色票計算高對比字色） */
function createFaceTexture(label: string, bgHex: string): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    // 黑色外框（呼應魔術方塊黑縫）
    ctx.fillStyle = '#11151d';
    ctx.fillRect(0, 0, size, size);

    // 圓角色塊
    const pad = 12;
    const r = 18;
    const w = size - pad * 2;
    ctx.fillStyle = bgHex;
    ctx.beginPath();
    ctx.roundRect(pad, pad, w, w, r);
    ctx.fill();

    // 面代號文字
    ctx.fillStyle = getContrastForeground(bgHex);
    ctx.font = '800 58px system-ui, -apple-system, Segoe UI, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, size / 2, size / 2 + 3);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

/**
 * 角落方位指示器（SPEC §12 第 1 輪）
 * 以主相機四元數的逆旋轉同步小方塊朝向，旋轉視角後仍能辨識 U/D/F/B/R/L 六面。
 */
export class OrientationGizmo {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera: THREE.PerspectiveCamera;
  private readonly cubeMesh: THREE.Mesh;
  private readonly geometry: THREE.BoxGeometry;
  private readonly materials: THREE.MeshBasicMaterial[];
  private readonly textures: THREE.CanvasTexture[];
  private faceColors: FaceColorMap = { ...DEFAULT_FACE_COLORS };
  private lastCenterKey = '';

  constructor(container: HTMLElement) {
    const pixelSize = 108;

    this.renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(pixelSize, pixelSize);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    container.appendChild(this.renderer.domElement);

    this.camera = new THREE.PerspectiveCamera(34, 1, 0.1, 20);
    this.camera.position.set(0, 0, 3.6);
    this.camera.lookAt(0, 0, 0);

    this.geometry = new THREE.BoxGeometry(1.25, 1.25, 1.25);
    this.textures = BOX_FACE_SPECS.map((spec) =>
      createFaceTexture(spec.label, DEFAULT_FACE_COLORS[spec.colorKey]),
    );
    this.materials = this.textures.map((map) => new THREE.MeshBasicMaterial({ map }));

    this.cubeMesh = new THREE.Mesh(this.geometry, this.materials);
    this.scene.add(this.cubeMesh);
  }

  /** 同步自訂六面配色至右下角方位指示器（若提供目前 CubeState 亦同步實際中心色） */
  public setFaceColors(faceColors: FaceColorMap, state?: CubeState): void {
    this.faceColors = { ...faceColors };
    this.lastCenterKey = '';
    this.redrawFaces(state);
  }

  /** 依目前 CubeState 各面中心色即時更新方位指示小方塊（執行 x/y/z 整顆翻面後完全同步） */
  public syncFromState(state: CubeState): void {
    const resolved = BOX_FACE_SPECS.map(
      (spec) => getFaceCenterColor(state, spec.face) ?? spec.colorKey,
    );
    const key = resolved.join(',');
    if (key === this.lastCenterKey) return;
    this.lastCenterKey = key;
    this.applyResolvedColors(resolved);
  }

  private redrawFaces(state?: CubeState): void {
    const resolved = BOX_FACE_SPECS.map((spec) =>
      state ? (getFaceCenterColor(state, spec.face) ?? spec.colorKey) : spec.colorKey,
    );
    this.lastCenterKey = resolved.join(',');
    this.applyResolvedColors(resolved);
  }

  private applyResolvedColors(resolvedColors: readonly FaceColor[]): void {
    BOX_FACE_SPECS.forEach((spec, idx) => {
      const nextTex = createFaceTexture(spec.label, this.faceColors[resolvedColors[idx]]);
      this.textures[idx].dispose();
      this.textures[idx] = nextTex;
      this.materials[idx].map = nextTex;
      this.materials[idx].needsUpdate = true;
    });
  }

  /** 與主場景相機同步朝向並重繪 */
  public syncWithCamera(mainCamera: THREE.Camera): void {
    this.cubeMesh.quaternion.copy(mainCamera.quaternion).invert();
    this.renderer.render(this.scene, this.camera);
  }

  public dispose(): void {
    this.geometry.dispose();
    for (const mat of this.materials) mat.dispose();
    for (const tex of this.textures) tex.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
