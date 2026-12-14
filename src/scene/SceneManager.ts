import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';

/** 建立方塊下方的柔和接觸陰影貼圖（避免高成本即時 shadow map，確保 5×5 流暢） */
function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    const center = size / 2;
    const grad = ctx.createRadialGradient(center, center, 8, center, center, center);
    grad.addColorStop(0, 'rgba(3, 6, 14, 0.56)');
    grad.addColorStop(0.45, 'rgba(3, 6, 14, 0.24)');
    grad.addColorStop(0.78, 'rgba(3, 6, 14, 0.06)');
    grad.addColorStop(1, 'rgba(3, 6, 14, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.needsUpdate = true;
  return texture;
}

/** 檢查瀏覽器是否支援 WebGL */
export function isWebGLAvailable(): boolean {
  try {
    const canvas = document.createElement('canvas');
    return Boolean(
      window.WebGLRenderingContext &&
        (canvas.getContext('webgl2') || canvas.getContext('webgl')),
    );
  } catch {
    return false;
  }
}

/**
 * 主 3D 場景管理器：負責相機、光源、柔和接觸陰影與 OrbitControls。
 * 預設相機位於第一象限斜上方，同時清楚呈現 U（白）/ F（綠）/ R（紅）三面。
 */
export class SceneManager {
  public readonly scene = new THREE.Scene();
  public readonly camera: THREE.PerspectiveCamera;
  public readonly renderer: THREE.WebGLRenderer;
  public readonly controls: OrbitControls;

  private readonly container: HTMLElement;
  private readonly shadowGeometry: THREE.PlaneGeometry;
  private readonly shadowTexture: THREE.CanvasTexture;
  private readonly shadowMaterial: THREE.MeshBasicMaterial;
  private readonly frameCallbacks = new Set<(now: number) => void>();
  private readonly scratchOffset = new THREE.Vector3();
  private readonly scratchSpherical = new THREE.Spherical();
  private cameraTween: {
    startPos: THREE.Vector3;
    endPos: THREE.Vector3;
    startTime: number;
    durationMs: number;
  } | null = null;
  private rafId: number | null = null;

  constructor(container: HTMLElement) {
    this.container = container;
    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;

    this.renderer = new THREE.WebGLRenderer({
      alpha: true,
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(width, height);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.06;
    container.appendChild(this.renderer.domElement);

    // 預設三面視角：拉開約 15% 安全呼吸距，避免桌面頂部打亂列與底部卡片視覺壓迫
    this.camera = new THREE.PerspectiveCamera(40, width / height, 0.1, 100);
    this.updateResponsiveFov(width, height);
    this.camera.position.set(5.65, 4.55, 6.25);
    this.camera.lookAt(0, 0, 0);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.enablePan = false;
    // 左鍵拖背景與右鍵拖曳皆可旋轉視角（SPEC §8）
    this.controls.mouseButtons = {
      LEFT: THREE.MOUSE.ROTATE,
      MIDDLE: THREE.MOUSE.DOLLY,
      RIGHT: THREE.MOUSE.ROTATE,
    };
    this.controls.minDistance = 4.4;
    this.controls.maxDistance = 14;
    this.controls.rotateSpeed = 0.85;
    this.controls.zoomSpeed = 0.9;
    this.controls.addEventListener('start', this.handleControlsStart);

    this.renderer.domElement.addEventListener('contextmenu', this.handleContextMenu);

    this.setupLights();

    // 柔和接觸陰影平面（略低於方塊底部，強化展台落地立體感）
    this.shadowGeometry = new THREE.PlaneGeometry(5.8, 5.8);
    this.shadowTexture = createContactShadowTexture();
    this.shadowMaterial = new THREE.MeshBasicMaterial({
      map: this.shadowTexture,
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
    });
    const shadowPlane = new THREE.Mesh(this.shadowGeometry, this.shadowMaterial);
    shadowPlane.rotation.x = -Math.PI / 2;
    shadowPlane.position.y = -2.28;
    this.scene.add(shadowPlane);

    window.addEventListener('resize', this.handleResize);
  }

  private setupLights(): void {
    // 柔和雙色半球環境光（提升背光紅／綠貼紙的明度與色彩通透感）
    const hemiLight = new THREE.HemisphereLight(0xf6f9ff, 0x2a3b58, 1.24);
    this.scene.add(hemiLight);

    // 主方向光（照亮 U / F / R 主視角面，帶出速解方塊導角高光）
    const keyLight = new THREE.DirectionalLight(0xffffff, 1.38);
    keyLight.position.set(6.5, 9.5, 7.5);
    this.scene.add(keyLight);

    // 冷色輪廓背光（Rim Light：勾勒圓角黑膠立體邊緣）
    const rimLight = new THREE.DirectionalLight(0x8cc8ff, 0.92);
    rimLight.position.set(-6.5, 6.5, -7.5);
    this.scene.add(rimLight);

    // 側後方補光（轉到 B / L 面時仍保有柔和立體層次）
    const fillLight = new THREE.DirectionalLight(0xcbe0ff, 0.62);
    fillLight.position.set(-7, -1.5, -5.5);
    this.scene.add(fillLight);

    // 底部柔和補光（轉看 D 黃面時不致過暗）
    const bottomLight = new THREE.DirectionalLight(0xfff1d6, 0.48);
    bottomLight.position.set(1.5, -8, 2.5);
    this.scene.add(bottomLight);
  }

  public add(object: THREE.Object3D): void {
    this.scene.add(object);
  }

  /** 以球座標增量旋轉相機視角（供手把左搖桿使用，與 OrbitControls 共用狀態不衝突） */
  public orbitBy(deltaAzimuth: number, deltaPolar: number): void {
    this.scratchOffset.copy(this.camera.position).sub(this.controls.target);
    this.scratchSpherical.setFromVector3(this.scratchOffset);
    this.scratchSpherical.theta -= deltaAzimuth;
    this.scratchSpherical.phi = THREE.MathUtils.clamp(
      this.scratchSpherical.phi - deltaPolar,
      0.14,
      Math.PI - 0.14,
    );
    this.scratchOffset.setFromSpherical(this.scratchSpherical);
    this.camera.position.copy(this.controls.target).add(this.scratchOffset);
    this.camera.lookAt(this.controls.target);
  }

  /** 依增量縮放相機距離（供手把右搖桿使用，受 minDistance / maxDistance 限制） */
  public zoomBy(deltaDistance: number): void {
    this.scratchOffset.copy(this.camera.position).sub(this.controls.target);
    this.scratchSpherical.setFromVector3(this.scratchOffset);
    this.scratchSpherical.radius = THREE.MathUtils.clamp(
      this.scratchSpherical.radius + deltaDistance,
      this.controls.minDistance,
      this.controls.maxDistance,
    );
    this.scratchOffset.setFromSpherical(this.scratchSpherical);
    this.camera.position.copy(this.controls.target).add(this.scratchOffset);
    this.camera.lookAt(this.controls.target);
  }

  /** 平滑飛向指定相機位置（ease-out cubic）；使用者手動拖曳時自動中止不搶控制權 */
  public animateCameraTo(targetPos: THREE.Vector3, durationMs = 260): void {
    this.cameraTween = {
      startPos: this.camera.position.clone(),
      endPos: targetPos.clone(),
      startTime: performance.now(),
      durationMs,
    };
  }

  /** 一鍵切換俯視（U/F/R）與仰視底面（D/F/R），回傳是否正處於看底面視角 */
  public toggleBottomView(): boolean {
    const goingBottom = this.camera.position.y >= -0.2;
    const radius = this.camera.position.length() || 9.57;
    const baseDir = new THREE.Vector3(5.65, goingBottom ? -4.75 : 4.55, 6.25).normalize();
    this.animateCameraTo(baseDir.multiplyScalar(radius), 260);
    return goingBottom;
  }

  /** 將相機平滑重設回預設 U/F/R 三面視角（供按鈕與手把 L3 使用） */
  public resetCameraView(): void {
    this.controls.target.set(0, 0, 0);
    this.animateCameraTo(new THREE.Vector3(5.65, 4.55, 6.25), 240);
  }

  private readonly handleControlsStart = (): void => {
    this.cameraTween = null;
  };

  public onFrame(callback: (now: number) => void): void {
    this.frameCallbacks.add(callback);
  }

  public start(): void {
    if (this.rafId !== null) return;
    const tick = (now: number): void => {
      this.rafId = requestAnimationFrame(tick);
      if (this.cameraTween) {
        const elapsed = Math.max(0, now - this.cameraTween.startTime);
        const t = Math.min(1, elapsed / this.cameraTween.durationMs);
        const eased = 1 - Math.pow(1 - t, 3);
        // 沿球面維持距離平滑插值，避免直線穿過方塊中心
        const curRadius = THREE.MathUtils.lerp(
          this.cameraTween.startPos.length(),
          this.cameraTween.endPos.length(),
          eased,
        );
        this.camera.position
          .copy(this.cameraTween.startPos)
          .lerp(this.cameraTween.endPos, eased)
          .normalize()
          .multiplyScalar(curRadius);
        this.camera.lookAt(this.controls.target);
        if (t >= 1) {
          this.camera.position.copy(this.cameraTween.endPos);
          this.cameraTween = null;
        }
      }
      this.controls.update();
      for (const cb of this.frameCallbacks) {
        cb(now);
      }
      this.renderer.render(this.scene, this.camera);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  private readonly handleContextMenu = (event: MouseEvent): void => {
    event.preventDefault();
  };

  /** 依畫面長寬比自動微調垂直 FOV：橫向維持 40°，直向手機螢幕（aspect < 1）自動拉遠視野避免左右邊緣裁切 */
  private updateResponsiveFov(width: number, height: number): void {
    const aspect = width / Math.max(height, 1);
    const baseFov = 40;
    if (aspect < 1) {
      const halfRad = THREE.MathUtils.degToRad(baseFov / 2);
      const portraitFov = THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(halfRad) / Math.max(aspect, 0.45)));
      this.camera.fov = THREE.MathUtils.clamp(portraitFov, baseFov, 64);
    } else {
      this.camera.fov = baseFov;
    }
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
  }

  private readonly handleResize = (): void => {
    const width = this.container.clientWidth || window.innerWidth;
    const height = this.container.clientHeight || window.innerHeight;
    this.updateResponsiveFov(width, height);
    this.renderer.setSize(width, height);
  };

  public dispose(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    window.removeEventListener('resize', this.handleResize);
    this.controls.removeEventListener('start', this.handleControlsStart);
    this.renderer.domElement.removeEventListener('contextmenu', this.handleContextMenu);
    this.controls.dispose();
    this.shadowGeometry.dispose();
    this.shadowMaterial.dispose();
    this.shadowTexture.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
