import * as THREE from 'three';
import { CubeState, layerIndexFromCoord, multiplyMatrixVec } from '../core/CubeState';
import { MoveQueue } from '../core/MoveQueue';
import { formatMove } from '../core/notation';
import type { Axis, Direction, MoveCommand, Turns, Vec3Int } from '../core/types';
import type { RubiksMesh } from './RubiksMesh';
import type { SceneManager } from './SceneManager';

const DEADZONE_PX = 10;
const PIXELS_PER_90_DEG = 115;
const COMMIT_ANGLE_THRESHOLD_RAD = (24 * Math.PI) / 180; // 約 24° 以上即視為有效轉動
const FLICK_VELOCITY_PX_PER_MS = 0.45; // 快速輕甩速度門檻

const AXIS_INDEX: Record<Axis, 0 | 1 | 2> = {
  x: 0,
  y: 1,
  z: 2,
};

export interface DragRotationResolution {
  axis: Axis;
  direction: Direction;
}

/**
 * 拖曳定軸核心演算法（叉積定軸與方向，供期末報告引用）：
 * 原理：命中面外法向量 N 與世界切線拖曳方向 T 皆為正交主軸單位整數向量；
 * 依右手定則計算外積 R = N × T，其唯一非零分量即為旋轉軸（x/y/z），
 * 該分量的正負號即對應繞座標軸正方向的旋轉方向（+1 / -1）。
 */
export function resolveDragAxisAndDirection(
  faceNormal: Vec3Int,
  dragTangent: Vec3Int,
): DragRotationResolution {
  const cx = faceNormal[1] * dragTangent[2] - faceNormal[2] * dragTangent[1];
  const cy = faceNormal[2] * dragTangent[0] - faceNormal[0] * dragTangent[2];
  const cz = faceNormal[0] * dragTangent[1] - faceNormal[1] * dragTangent[0];

  if (cx !== 0) return { axis: 'x', direction: (cx > 0 ? 1 : -1) as Direction };
  if (cy !== 0) return { axis: 'y', direction: (cy > 0 ? 1 : -1) as Direction };
  if (cz !== 0) return { axis: 'z', direction: (cz > 0 ? 1 : -1) as Direction };

  throw new Error(
    `面法向量 [${faceNormal.join(',')}] 與拖曳切線 [${dragTangent.join(',')}] 平行，無法決定旋轉軸`,
  );
}

/** 取得垂直於指定主軸法向量的兩個候選世界主軸切線 */
export function getCandidateTangents(faceNormal: Vec3Int): [Vec3Int, Vec3Int] {
  if (faceNormal[0] !== 0) {
    return [
      [0, 1, 0],
      [0, 0, 1],
    ];
  }
  if (faceNormal[1] !== 0) {
    return [
      [1, 0, 0],
      [0, 0, 1],
    ];
  }
  return [
    [1, 0, 0],
    [0, 1, 0],
  ];
}

/** 將任意世界向量吸附為最近的主軸整數單位向量（點擊黑框倒角時使用） */
function snapVectorToCardinal(v: THREE.Vector3): Vec3Int {
  const ax = Math.abs(v.x);
  const ay = Math.abs(v.y);
  const az = Math.abs(v.z);
  if (ax >= ay && ax >= az) return [v.x >= 0 ? 1 : -1, 0, 0];
  if (ay >= ax && ay >= az) return [0, v.y >= 0 ? 1 : -1, 0];
  return [0, 0, v.z >= 0 ? 1 : -1];
}

/** 將 3D 世界座標投影到 2D 視窗座標（px） */
function projectToScreen(
  worldPoint: THREE.Vector3,
  camera: THREE.Camera,
  rect: DOMRect,
): { x: number; y: number } {
  const ndc = worldPoint.clone().project(camera);
  return {
    x: ((ndc.x + 1) / 2) * rect.width + rect.left,
    y: ((-ndc.y + 1) / 2) * rect.height + rect.top,
  };
}

interface PendingDragSession {
  pointerId: number;
  startX: number;
  startY: number;
  startTime: number;
  hitPoint: THREE.Vector3;
  cubiePosition: Vec3Int;
  faceNormal: Vec3Int;
  locked: null | {
    axis: Axis;
    layerIndex: number;
    positiveDragDirection: Direction;
    screenTangentX: number;
    screenTangentY: number;
    currentAngle: number;
    lastProjectedPx: number;
    lastMoveTime: number;
    velocityPxPerMs: number;
  };
}

export interface DragControllerOptions {
  sceneManager: SceneManager;
  getRubiksMesh: () => RubiksMesh;
  getCubeState: () => CubeState;
  getMoveQueue: () => MoveQueue;
  /** 可選條件（例如打亂中、暫停中或彈窗開啟時停用拖曳轉層） */
  canDrag?: () => boolean;
  /** 玩家完成拖曳並產生標準 MoveCommand 時的回呼（經此送進狀態機與佇列） */
  onCommitMove?: (command: MoveCommand) => void;
}

/**
 * 滑鼠拖曳轉層控制器（SPEC §6 & §8）：
 * - 左鍵命中貼紙／方塊表面並拖曳：超過 10px 死區後依切線投影與叉積鎖軸旋轉，放開吸附最近 90°
 * - 左鍵拖曳背景空白處或右鍵拖曳任意處：交由 OrbitControls 轉動視角，兩者絕不衝突
 */
export class DragController {
  private readonly sceneManager: SceneManager;
  private readonly getRubiksMesh: () => RubiksMesh;
  private readonly getCubeState: () => CubeState;
  private readonly getMoveQueue: () => MoveQueue;
  private readonly canDrag?: () => boolean;
  private readonly onCommitMove?: (command: MoveCommand) => void;

  private readonly raycaster = new THREE.Raycaster();
  private readonly pointerNdc = new THREE.Vector2();
  private session: PendingDragSession | null = null;
  private attached = false;

  constructor(options: DragControllerOptions) {
    this.sceneManager = options.sceneManager;
    this.getRubiksMesh = options.getRubiksMesh;
    this.getCubeState = options.getCubeState;
    this.getMoveQueue = options.getMoveQueue;
    this.canDrag = options.canDrag;
    this.onCommitMove = options.onCommitMove;
  }

  /** 是否正在進行方塊拖曳操作（供鍵盤等其他輸入端避免同時衝突） */
  public get isDragging(): boolean {
    return this.session !== null;
  }

  public attach(): void {
    if (this.attached) return;
    // 在 capture 階段搶先偵測是否點中方塊，以便於 OrbitControls 啟動前暫時停用轉視角
    this.sceneManager.renderer.domElement.addEventListener(
      'pointerdown',
      this.handlePointerDown,
      { capture: true },
    );
    window.addEventListener('pointermove', this.handlePointerMove);
    window.addEventListener('pointerup', this.handlePointerUp);
    window.addEventListener('pointercancel', this.handlePointerCancel);
    window.addEventListener('blur', this.handleWindowBlur);
    this.attached = true;
  }

  public detach(): void {
    if (!this.attached) return;
    this.abortSession();
    this.sceneManager.renderer.domElement.removeEventListener(
      'pointerdown',
      this.handlePointerDown,
      { capture: true },
    );
    window.removeEventListener('pointermove', this.handlePointerMove);
    window.removeEventListener('pointerup', this.handlePointerUp);
    window.removeEventListener('pointercancel', this.handlePointerCancel);
    window.removeEventListener('blur', this.handleWindowBlur);
    this.attached = false;
  }

  private readonly handlePointerDown = (event: PointerEvent): void => {
    this.getRubiksMesh().setHoveredSticker(null);
    // 僅左鍵觸發轉層；右鍵與中鍵直接交由 OrbitControls 處理轉視角／縮放
    if (event.button !== 0) return;
    if (this.canDrag && !this.canDrag()) return;
    const rubiksMesh = this.getRubiksMesh();
    const moveQueue = this.getMoveQueue();
    if (this.session || moveQueue.isBusy || rubiksMesh.isBusy) return;

    const canvas = this.sceneManager.renderer.domElement;
    const rect = canvas.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;

    this.pointerNdc.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointerNdc.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;

    this.raycaster.setFromCamera(this.pointerNdc, this.sceneManager.camera);
    const hits = this.raycaster.intersectObjects(rubiksMesh.group.children, true);
    if (hits.length === 0) {
      // 未命中方塊（點擊背景）：保留 OrbitControls 啟用，讓左鍵拖曳背景旋轉視角
      return;
    }

    const hit = hits[0];
    const cubieId = hit.object.userData?.cubieId as number | undefined;
    if (cubieId === undefined) return;

    const state = this.getCubeState();
    const cubie = state.getCubies().find((c) => c.id === cubieId);
    if (!cubie) return;

    // 優先取貼紙在 CubeState 中的精準整數法向量，若命中黑框倒角則對齊最近主軸
    let faceNormal: Vec3Int;
    const stickerLocalNormal = hit.object.userData?.localNormal as Vec3Int | undefined;
    if (stickerLocalNormal) {
      faceNormal = multiplyMatrixVec(cubie.rotation, stickerLocalNormal);
    } else if (hit.face) {
      const worldNormal = hit.face.normal
        .clone()
        .transformDirection(hit.object.matrixWorld);
      faceNormal = snapVectorToCardinal(worldNormal);
    } else {
      return;
    }

    // 命中方塊：暫停 OrbitControls，避免拖曳貼紙時鏡頭跟著亂轉
    this.sceneManager.controls.enabled = false;

    this.session = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      startTime: performance.now(),
      hitPoint: hit.point.clone(),
      cubiePosition: [...cubie.position] as Vec3Int,
      faceNormal,
      locked: null,
    };
  };

  private readonly handlePointerMove = (event: PointerEvent): void => {
    const session = this.session;
    if (!session) {
      // 未拖曳時進行輕量 3D 貼紙 Hover 微高亮偵測（傳達「可直接抓起來轉」）
      if (event.pointerType === 'mouse') {
        this.updateHoverHighlight(event);
      }
      return;
    }
    if (event.pointerId !== session.pointerId) return;

    const dx = event.clientX - session.startX;
    const dy = event.clientY - session.startY;
    const now = performance.now();

    if (!session.locked) {
      const dist = Math.hypot(dx, dy);
      if (dist < DEADZONE_PX) return;

      this.lockDragAxis(session, dx, dy, now);
    }

    const locked = session.locked;
    if (!locked) return;

    const projectedPx = dx * locked.screenTangentX + dy * locked.screenTangentY;
    const dt = Math.max(1, now - locked.lastMoveTime);
    locked.velocityPxPerMs = (projectedPx - locked.lastProjectedPx) / dt;
    locked.lastProjectedPx = projectedPx;
    locked.lastMoveTime = now;

    // 依螢幕切線位移換算層旋轉角度並即時預覽
    const angle =
      (projectedPx / PIXELS_PER_90_DEG) * (Math.PI / 2) * locked.positiveDragDirection;
    locked.currentAngle = angle;
    this.getRubiksMesh().setInteractiveDragAngle(angle);
  };

  /** 超過 10px 死區後，透過螢幕切線投影與叉積鎖定本次拖曳之旋轉軸、層與方向 */
  private lockDragAxis(
    session: PendingDragSession,
    dx: number,
    dy: number,
    now: number,
  ): void {
    const rect = this.sceneManager.renderer.domElement.getBoundingClientRect();
    const camera = this.sceneManager.camera;
    const p0 = projectToScreen(session.hitPoint, camera, rect);

    const [t1, t2] = getCandidateTangents(session.faceNormal);
    const p1 = projectToScreen(
      session.hitPoint.clone().add(new THREE.Vector3(t1[0] * 0.5, t1[1] * 0.5, t1[2] * 0.5)),
      camera,
      rect,
    );
    const p2 = projectToScreen(
      session.hitPoint.clone().add(new THREE.Vector3(t2[0] * 0.5, t2[1] * 0.5, t2[2] * 0.5)),
      camera,
      rect,
    );

    const s1x = p1.x - p0.x;
    const s1y = p1.y - p0.y;
    const s1Len = Math.hypot(s1x, s1y) || 1;
    const u1x = s1x / s1Len;
    const u1y = s1y / s1Len;

    const s2x = p2.x - p0.x;
    const s2y = p2.y - p0.y;
    const s2Len = Math.hypot(s2x, s2y) || 1;
    const u2x = s2x / s2Len;
    const u2y = s2y / s2Len;

    const dot1 = dx * u1x + dy * u1y;
    const dot2 = dx * u2x + dy * u2y;

    let chosenTangent: Vec3Int;
    let screenTangentX: number;
    let screenTangentY: number;

    if (Math.abs(dot1) >= Math.abs(dot2)) {
      const sign = dot1 >= 0 ? 1 : -1;
      chosenTangent = [t1[0] * sign, t1[1] * sign, t1[2] * sign];
      screenTangentX = u1x * sign;
      screenTangentY = u1y * sign;
    } else {
      const sign = dot2 >= 0 ? 1 : -1;
      chosenTangent = [t2[0] * sign, t2[1] * sign, t2[2] * sign];
      screenTangentX = u2x * sign;
      screenTangentY = u2y * sign;
    }

    const { axis, direction } = resolveDragAxisAndDirection(
      session.faceNormal,
      chosenTangent,
    );

    const state = this.getCubeState();
    const axisIdx = AXIS_INDEX[axis];
    const layerIndex = layerIndexFromCoord(session.cubiePosition[axisIdx], state.size);

    // 拖曳剛鎖定轉軸與方向瞬間，於該層外側閃現發光方向弧光箭頭
    this.getRubiksMesh().showTurnArc(axis, layerIndex, direction);

    const affectedIds: number[] = [];
    for (const c of state.getCubies()) {
      if (layerIndexFromCoord(c.position[axisIdx], state.size) === layerIndex) {
        affectedIds.push(c.id);
      }
    }

    const mesh = this.getRubiksMesh();
    mesh.beginInteractiveDrag(axis, affectedIds);
    // 鎖定拖曳轉軸瞬間，在該層外側顯示清晰發光方向弧形箭頭
    mesh.showTurnArc(axis, layerIndex, direction, 0x38bdf8, 460, 1);
    session.locked = {
      axis,
      layerIndex,
      positiveDragDirection: direction,
      screenTangentX,
      screenTangentY,
      currentAngle: 0,
      lastProjectedPx: 0,
      lastMoveTime: now,
      velocityPxPerMs: 0,
    };
  }

  private readonly handlePointerUp = (event: PointerEvent): void => {
    const session = this.session;
    if (!session || event.pointerId !== session.pointerId) return;

    this.session = null;
    this.sceneManager.controls.enabled = true;

    const locked = session.locked;
    if (!locked) {
      // 未超過死區即放開（單純點擊），不做任何轉動
      return;
    }

    const angle = locked.currentAngle;
    const quarterPi = Math.PI / 2;

    // 放開吸附最近 90° 倍數；若剛過死區且快速輕甩，亦協助吸附至 ±90°
    let snappedSteps = Math.round(angle / quarterPi);
    if (snappedSteps === 0) {
      const hasEnoughAngle = Math.abs(angle) >= COMMIT_ANGLE_THRESHOLD_RAD;
      const isQuickFlick =
        Math.abs(locked.velocityPxPerMs) >= FLICK_VELOCITY_PX_PER_MS &&
        Math.abs(angle) > 0.06;
      if (hasEnoughAngle || isQuickFlick) {
        snappedSteps = angle >= 0 ? 1 : -1;
      }
    }

    const normalizedMod4 = ((snappedSteps % 4) + 4) % 4;
    const state = this.getCubeState();

    const rubiksMesh = this.getRubiksMesh();
    if (normalizedMod4 === 0) {
      // 吸附回原位（取消本次轉動，不改動 CubeState）
      rubiksMesh.cancelInteractiveDrag(() => {
        rubiksMesh.syncFromState(state);
      });
      return;
    }

    const turns: Turns = normalizedMod4 === 2 ? 2 : 1;
    const direction: Direction =
      normalizedMod4 === 1
        ? 1
        : normalizedMod4 === 3
          ? -1
          : snappedSteps >= 0
            ? 1
            : -1;

    const command: MoveCommand = {
      axis: locked.axis,
      layers: [locked.layerIndex],
      direction,
      turns,
      notation: '',
    };
    command.notation = formatMove(command, state.size);

    // 通知 RubiksMesh 由目前拖曳角度無縫補完剩餘角度，並經 MoveQueue 原子更新 CubeState
    rubiksMesh.prepareCommitFromDrag(snappedSteps * quarterPi);
    if (this.onCommitMove) {
      this.onCommitMove(command);
    } else {
      this.getMoveQueue().enqueue(command);
    }
  };

  private readonly handlePointerCancel = (event: PointerEvent): void => {
    if (!this.session || event.pointerId !== this.session.pointerId) return;
    this.abortSession();
  };

  private readonly handleWindowBlur = (): void => {
    if (!this.session) return;
    this.abortSession();
  };

  private updateHoverHighlight(event: PointerEvent): void {
    const rubiksMesh = this.getRubiksMesh();
    const canvas = this.sceneManager.renderer.domElement;
    if (
      (this.canDrag && !this.canDrag()) ||
      this.getMoveQueue().isBusy ||
      rubiksMesh.isBusy
    ) {
      rubiksMesh.setHoveredSticker(null);
      return;
    }
    const rect = canvas.getBoundingClientRect();
    if (
      rect.width === 0 ||
      rect.height === 0 ||
      event.clientX < rect.left ||
      event.clientX > rect.right ||
      event.clientY < rect.top ||
      event.clientY > rect.bottom
    ) {
      rubiksMesh.setHoveredSticker(null);
      return;
    }
    this.pointerNdc.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointerNdc.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointerNdc, this.sceneManager.camera);
    const hits = this.raycaster.intersectObjects(rubiksMesh.group.children, true);
    const topHit = hits[0]?.object;
    if (topHit instanceof THREE.Mesh && topHit.userData?.localNormal) {
      rubiksMesh.setHoveredSticker(topHit);
      canvas.style.cursor = 'pointer';
    } else {
      rubiksMesh.setHoveredSticker(null);
      canvas.style.cursor = '';
    }
  }

  /** 外部強制中止進行中的拖曳（例如 Reset 或切換尺寸時） */
  public cancelActiveDrag(): void {
    this.getRubiksMesh().setHoveredSticker(null);
    this.abortSession();
  }

  private abortSession(): void {
    const hadLocked = Boolean(this.session?.locked);
    this.session = null;
    this.sceneManager.controls.enabled = true;
    if (hadLocked) {
      const state = this.getCubeState();
      const rubiksMesh = this.getRubiksMesh();
      rubiksMesh.cancelInteractiveDrag(() => {
        rubiksMesh.syncFromState(state);
      });
    }
  }
}
