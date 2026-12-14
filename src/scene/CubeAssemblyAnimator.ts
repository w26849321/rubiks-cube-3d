import * as THREE from 'three';
import type { AssemblyStyle } from '../core/AppearanceConfig';
import { CubeState, layerIndexFromCoord } from '../core/CubeState';

export interface AssemblyCubieEntry {
  cubieId: number;
  group: THREE.Group;
  ix: number;
  iy: number;
  iz: number;
  targetPos: THREE.Vector3;
  targetQuat: THREE.Quaternion;
}

export interface AssemblyCallbacks {
  onTick?: (progress01: number) => void;
  onLockComplete?: () => void;
  onFinished: () => void;
}

interface RibbonStripItem {
  pivot: THREE.Group;
  cubies: AssemblyCubieEntry[];
  p0: THREE.Vector3;
  p1: THREE.Vector3;
  p2: THREE.Vector3;
  startQuat: THREE.Quaternion;
  delayMs: number;
  durationMs: number;
  settled: boolean;
}

interface MagneticCubieItem {
  entry: AssemblyCubieEntry;
  p0: THREE.Vector3;
  p1: THREE.Vector3;
  p2: THREE.Vector3;
  startQuat: THREE.Quaternion;
  delayMs: number;
  durationMs: number;
  settled: boolean;
}

/** 帶結尾微過衝磁吸回彈的 Back-Out 曲線（最後 12% 行程輕微過衝再扣合） */
function easeBackOut(t: number, overshoot = 1.15): number {
  const u = t - 1;
  return 1 + (overshoot + 1) * u * u * u + overshoot * u * u;
}

function easeOutCubic(t: number): number {
  return 1 - Math.pow(1 - t, 3);
}

/** 二次貝茲曲線求值：B(t) = (1-t)^2 P0 + 2(1-t)t P1 + t^2 P2 */
function evalQuadBezier(
  p0: THREE.Vector3,
  p1: THREE.Vector3,
  p2: THREE.Vector3,
  t: number,
  out: THREE.Vector3,
): THREE.Vector3 {
  const inv = 1 - t;
  const w0 = inv * inv;
  const w1 = 2 * inv * t;
  const w2 = t * t;
  return out.set(
    w0 * p0.x + w1 * p1.x + w2 * p2.x,
    w0 * p0.y + w1 * p1.y + w2 * p2.y,
    w0 * p0.z + w1 * p1.z + w2 * p2.z,
  );
}

/**
 * 開局與階數切換魔術方塊組裝動畫引擎（純視覺層，絕不改動 CubeState 邏輯狀態）：
 * - 模式 A（ribbon）：N×N 連條交錯軸向飛舞合體（底層 X 軸切入 → 中層 Z 軸垂直 90° 盤旋扣上 → 頂層 X 軸俯衝，頂層正中央條延遲 80ms 壓入鎖死）
 * - 模式 B（magnetic）：逐塊星散球殼磁吸飛入（由內而外：中心軸塊 → 邊塊 → 角塊，結尾整顆微震動回饋）
 * - 內建 reduced-motion 降級、一鍵跳過（skip）與結束強制精準歸位（Hard Snap），確保後續轉層零誤差
 */
export class CubeAssemblyAnimator {
  private active = false;
  private mode: 'ribbon' | 'magnetic' | 'reduced' = 'ribbon';
  private rootGroup: THREE.Group | null = null;
  private startTime = 0;
  private totalDurationMs = 0;
  private lockPulseStartMs = 0;
  private lockPulsePlayed = false;
  private ribbonItems: RibbonStripItem[] = [];
  private magneticItems: MagneticCubieItem[] = [];
  private allEntries: AssemblyCubieEntry[] = [];
  private callbacks: AssemblyCallbacks | null = null;
  private readonly scratchVec = new THREE.Vector3();
  private readonly scratchQuat = new THREE.Quaternion();
  private readonly identityQuat = new THREE.Quaternion();

  public get isRunning(): boolean {
    return this.active;
  }

  /**
   * 啟動組裝動畫（fast=true 用於 3×3/4×4/5×5 階數切換，總長壓縮至約 0.65s；開局約 1.20s）
   */
  public start(opts: {
    style: AssemblyStyle;
    rootGroup: THREE.Group;
    state: CubeState;
    entries: AssemblyCubieEntry[];
    fast?: boolean;
    reducedMotion?: boolean;
    callbacks: AssemblyCallbacks;
  }): void {
    this.abortInternal(false);

    if (opts.style === 'off' || opts.entries.length === 0) {
      opts.callbacks.onFinished();
      return;
    }

    this.active = true;
    this.rootGroup = opts.rootGroup;
    this.allEntries = opts.entries;
    this.callbacks = opts.callbacks;
    this.startTime = performance.now();
    this.lockPulsePlayed = false;

    if (opts.reducedMotion) {
      this.mode = 'reduced';
      this.totalDurationMs = 200;
      this.rootGroup.scale.setScalar(0.86);
      return;
    }

    const n = opts.state.size;
    const speedScale = opts.fast ? 0.54 : 1.0;

    if (opts.style === 'ribbon') {
      this.mode = 'ribbon';
      this.setupRibbonStrips(n, opts.rootGroup, opts.entries, speedScale);
    } else {
      this.mode = 'magnetic';
      this.setupMagneticPieces(n, opts.entries, speedScale);
    }
  }

  /** 建立 N×N 交錯連條編舞（底層 X 軸 → 中層 Z 軸 90° 交錯 → 頂層 X 軸，頂層中央鎖芯延遲 +80ms） */
  private setupRibbonStrips(
    size: number,
    rootGroup: THREE.Group,
    entries: AssemblyCubieEntry[],
    speedScale: number,
  ): void {
    const stripMap = new Map<
      string,
      { iy: number; axis: 'x' | 'z'; secondaryIdx: number; cubies: AssemblyCubieEntry[] }
    >();

    for (const entry of entries) {
      const isMiddleLayer = entry.iy > 0 && entry.iy < size - 1;
      const axis: 'x' | 'z' = isMiddleLayer ? 'z' : 'x';
      const secondaryIdx = axis === 'x' ? entry.iz : entry.ix;
      const key = `${entry.iy}:${axis}:${secondaryIdx}`;
      let bucket = stripMap.get(key);
      if (!bucket) {
        bucket = { iy: entry.iy, axis, secondaryIdx, cubies: [] };
        stripMap.set(key, bucket);
      }
      bucket.cubies.push(entry);
    }

    const centerIdx = Math.floor((size - 1) / 2);
    const buckets = Array.from(stripMap.values()).sort((a, b) => {
      // 頂層中央鎖芯條永遠排在最後壓入
      const aLock = a.iy === size - 1 && a.secondaryIdx === centerIdx ? 1 : 0;
      const bLock = b.iy === size - 1 && b.secondaryIdx === centerIdx ? 1 : 0;
      if (aLock !== bLock) return aLock - bLock;
      if (a.iy !== b.iy) return a.iy - b.iy;
      return Math.abs(a.secondaryIdx - centerIdx) - Math.abs(b.secondaryIdx - centerIdx);
    });

    const stripCount = Math.max(1, buckets.length);
    const staggerMs = (650 * speedScale) / stripCount;
    const flightMs = 490 * speedScale;
    const lockExtraDelayMs = 80 * speedScale;

    this.ribbonItems = [];
    let maxEndMs = 0;

    buckets.forEach((bucket, idx) => {
      const isLockCore = bucket.iy === size - 1 && bucket.secondaryIdx === centerIdx;
      const center = new THREE.Vector3();
      for (const c of bucket.cubies) {
        center.add(c.targetPos);
      }
      center.divideScalar(bucket.cubies.length);

      // 建立條狀暫時 Pivot，讓整條小方塊一體飛行不散開
      const pivot = new THREE.Group();
      pivot.position.copy(center);
      rootGroup.add(pivot);
      for (const c of bucket.cubies) {
        pivot.add(c.group);
        c.group.position.copy(c.targetPos).sub(center);
        c.group.quaternion.copy(c.targetQuat);
        c.group.scale.set(1, 1, 1);
      }

      const p2 = center.clone();
      const p0 = new THREE.Vector3();
      const p1 = new THREE.Vector3();
      const startEuler = new THREE.Euler();
      const sideSign = idx % 2 === 0 ? -1 : 1;

      if (isLockCore) {
        // 頂層正中央鎖芯：高空正上方垂直壓入鎖死
        p0.set(center.x, center.y + 8.8, center.z);
        p1.set(center.x, center.y + 4.2, center.z + 0.4);
        startEuler.set(0, Math.PI * 0.5, 0);
      } else if (bucket.iy === 0) {
        // 底層（X 軸條）：由左右前方高速劃弧切入扣合
        p0.set(sideSign * 10.5, -4.2, center.z + 4.8);
        p1.set(sideSign * 4.2, -2.6, center.z + 2.8);
        startEuler.set(0.35, sideSign * 0.65, sideSign * 0.4);
      } else if (bucket.iy < size - 1) {
        // 中層（Z 軸條，與底層垂直 90°）：由後方側邊盤旋飛入並自轉 90° 水平扣上
        p0.set(center.x + sideSign * 7.8, center.y + 2.0, -9.8);
        p1.set(center.x + sideSign * 5.2, center.y + 1.4, -3.5);
        startEuler.set(0, sideSign * (Math.PI / 2), sideSign * 0.35);
      } else {
        // 頂層其餘條（X 軸條）：自上方左右俯衝降落
        p0.set(sideSign * 7.6, 8.6, center.z - 2.4);
        p1.set(sideSign * 3.4, 4.4, center.z - 1.2);
        startEuler.set(-0.45, sideSign * 0.4, -sideSign * 0.35);
      }

      const startQuat = new THREE.Quaternion().setFromEuler(startEuler);
      const delayMs = idx * staggerMs + (isLockCore ? lockExtraDelayMs : 0);
      const durationMs = isLockCore ? flightMs * 0.88 : flightMs;
      maxEndMs = Math.max(maxEndMs, delayMs + durationMs);

      // 立即置於起點避免首幀閃現
      pivot.position.copy(p0);
      pivot.quaternion.copy(startQuat);
      pivot.scale.setScalar(0.35);

      this.ribbonItems.push({
        pivot,
        cubies: bucket.cubies,
        p0,
        p1,
        p2,
        startQuat,
        delayMs,
        durationMs,
        settled: false,
      });
    });

    this.lockPulseStartMs = maxEndMs;
    this.totalDurationMs = maxEndMs + 110 * speedScale;
  }

  /** 建立逐塊星散磁吸飛入（中心軸塊 → 邊塊 → 角塊，由內而外磁吸合體） */
  private setupMagneticPieces(
    _size: number,
    entries: AssemblyCubieEntry[],
    speedScale: number,
  ): void {
    const sorted = [...entries].sort((a, b) => {
      const ra = a.targetPos.lengthSq();
      const rb = b.targetPos.lengthSq();
      if (Math.abs(ra - rb) > 0.01) return ra - rb;
      if (a.iy !== b.iy) return a.iy - b.iy;
      return Math.atan2(a.targetPos.z, a.targetPos.x) - Math.atan2(b.targetPos.z, b.targetPos.x);
    });

    const count = Math.max(1, sorted.length);
    const staggerTotalMs = 660 * speedScale;
    const flightMs = 460 * speedScale;

    this.magneticItems = [];
    let maxEndMs = 0;

    sorted.forEach((entry, idx) => {
      const dir = entry.targetPos.clone();
      if (dir.lengthSq() < 1e-4) {
        dir.set(0, 1, 0);
      } else {
        dir.normalize();
      }

      // 球殼半徑 6 ~ 10.5，並沿切線方向微偏形成盤旋感
      const radius = 6.2 + ((idx * 1.618) % 1) * 4.4;
      const tangent = new THREE.Vector3(-dir.z, 0.35, dir.x).normalize();
      const p0 = dir
        .clone()
        .multiplyScalar(radius)
        .addScaledVector(tangent, (idx % 2 === 0 ? 1 : -1) * 1.4);
      const p1 = entry.targetPos
        .clone()
        .lerp(p0, 0.45)
        .addScaledVector(tangent, (idx % 2 === 0 ? 1 : -1) * 1.15);
      const p2 = entry.targetPos.clone();

      const startQuat = new THREE.Quaternion().setFromEuler(
        new THREE.Euler(
          ((idx * 1.37) % 1) * Math.PI * 1.4,
          ((idx * 2.13) % 1) * Math.PI * 1.4,
          ((idx * 0.79) % 1) * Math.PI * 1.4,
        ),
      );

      const delayMs = (idx / Math.max(1, count - 1)) * staggerTotalMs;
      maxEndMs = Math.max(maxEndMs, delayMs + flightMs);

      entry.group.position.copy(p0);
      entry.group.quaternion.copy(startQuat);
      entry.group.scale.setScalar(0.25);

      this.magneticItems.push({
        entry,
        p0,
        p1,
        p2,
        startQuat,
        delayMs,
        durationMs: flightMs,
        settled: false,
      });
    });

    this.lockPulseStartMs = maxEndMs;
    this.totalDurationMs = maxEndMs + 130 * speedScale;
  }

  /** 每幀更新組裝進度 */
  public update(now: number): void {
    if (!this.active || !this.rootGroup) return;
    const elapsed = Math.max(0, now - this.startTime);

    if (this.mode === 'reduced') {
      const t = Math.min(1, elapsed / Math.max(1, this.totalDurationMs));
      this.rootGroup.scale.setScalar(0.86 + 0.14 * easeOutCubic(t));
      if (t >= 1) {
        this.finishAndSnap();
      }
      return;
    }

    if (this.mode === 'ribbon') {
      const totalStrips = Math.max(1, this.ribbonItems.length);
      let settledCount = 0;

      for (let i = 0; i < this.ribbonItems.length; i++) {
        const item = this.ribbonItems[i];
        const localMs = elapsed - item.delayMs;
        if (localMs <= 0) {
          item.pivot.position.copy(item.p0);
          item.pivot.quaternion.copy(item.startQuat);
          item.pivot.scale.setScalar(0.35);
          continue;
        }
        const rawT = Math.min(1, localMs / item.durationMs);
        // 前 88% 走平滑貝茲弧線，最後 12% 套用 Back-Out 微過衝回扣
        const posT = rawT < 0.88 ? easeOutCubic(rawT) : easeBackOut(rawT, 1.05);
        const clampedT = Math.min(1.035, Math.max(0, posT));
        evalQuadBezier(item.p0, item.p1, item.p2, clampedT, this.scratchVec);
        item.pivot.position.copy(this.scratchVec);

        const rotT = easeOutCubic(Math.min(1, rawT * 1.12));
        this.scratchQuat.copy(item.startQuat).slerp(this.identityQuat, rotT);
        item.pivot.quaternion.copy(this.scratchQuat);

        const sc = 0.35 + 0.65 * easeOutCubic(Math.min(1, rawT * 1.35));
        item.pivot.scale.setScalar(Math.min(1, sc));

        if (rawT >= 1) {
          settledCount++;
          if (!item.settled) {
            item.settled = true;
            item.pivot.position.copy(item.p2);
            item.pivot.quaternion.identity();
            item.pivot.scale.setScalar(1);
            this.callbacks?.onTick?.(settledCount / totalStrips);
          }
        }
      }
    } else {
      const totalPieces = Math.max(1, this.magneticItems.length);
      let settledCount = 0;

      for (let i = 0; i < this.magneticItems.length; i++) {
        const item = this.magneticItems[i];
        const localMs = elapsed - item.delayMs;
        if (localMs <= 0) {
          item.entry.group.position.copy(item.p0);
          item.entry.group.quaternion.copy(item.startQuat);
          item.entry.group.scale.setScalar(0.25);
          continue;
        }
        const rawT = Math.min(1, localMs / item.durationMs);
        const posT = easeBackOut(rawT, 0.9);
        evalQuadBezier(item.p0, item.p1, item.p2, posT, this.scratchVec);
        item.entry.group.position.copy(this.scratchVec);

        const rotT = easeOutCubic(rawT);
        this.scratchQuat.copy(item.startQuat).slerp(item.entry.targetQuat, rotT);
        item.entry.group.quaternion.copy(this.scratchQuat);

        const sc = 0.25 + 0.75 * easeBackOut(Math.min(1, rawT * 1.1), 0.35);
        item.entry.group.scale.setScalar(Math.min(1.04, sc));

        if (rawT >= 1) {
          settledCount++;
          if (!item.settled) {
            item.settled = true;
            item.entry.group.position.copy(item.p2);
            item.entry.group.quaternion.copy(item.entry.targetQuat);
            item.entry.group.scale.setScalar(1);
            this.callbacks?.onTick?.(settledCount / totalPieces);
          }
        }
      }
    }

    // 全部到位瞬間：觸發磁吸鎖定重音＋極細微合體震動（scale 1.0 → 1.03 → 1.0）
    if (elapsed >= this.lockPulseStartMs) {
      if (!this.lockPulsePlayed) {
        this.lockPulsePlayed = true;
        this.callbacks?.onLockComplete?.();
      }
      const pulseDur = Math.max(1, this.totalDurationMs - this.lockPulseStartMs);
      const pt = Math.min(1, (elapsed - this.lockPulseStartMs) / pulseDur);
      const pulse = 1 + Math.sin(pt * Math.PI) * 0.03;
      this.rootGroup.scale.setScalar(pulse);
    }

    if (elapsed >= this.totalDurationMs) {
      this.finishAndSnap();
    }
  }

  /** 一鍵跳過組裝動畫並立即強制精準歸位（Hard Snap） */
  public skip(): void {
    if (!this.active) return;
    if (!this.lockPulsePlayed) {
      this.lockPulsePlayed = true;
      this.callbacks?.onLockComplete?.();
    }
    this.finishAndSnap();
  }

  /** 強制中止（不觸發 onFinished，供重建 Mesh 時呼叫） */
  public cancel(): void {
    this.abortInternal(false);
  }

  private finishAndSnap(): void {
    this.abortInternal(true);
  }

  private abortInternal(triggerFinished: boolean): void {
    if (!this.active && this.ribbonItems.length === 0) return;

    const root = this.rootGroup;
    const cb = this.callbacks;

    // 強制將所有條狀子方塊拆回主群組，並全部精準歸回目標格點／旋轉／縮放
    if (root) {
      for (const item of this.ribbonItems) {
        for (const c of item.cubies) {
          root.add(c.group);
        }
        root.remove(item.pivot);
      }
      for (const entry of this.allEntries) {
        entry.group.position.copy(entry.targetPos);
        entry.group.quaternion.copy(entry.targetQuat);
        entry.group.scale.set(1, 1, 1);
      }
      root.scale.set(1, 1, 1);
    }

    this.active = false;
    this.ribbonItems = [];
    this.magneticItems = [];
    this.allEntries = [];
    this.rootGroup = null;
    this.callbacks = null;

    if (triggerFinished) {
      cb?.onFinished();
    }
  }
}

/** 協助從 CubeState 與 cubieMap 萃取組裝動畫所需的目標格點陣列 */
export function buildAssemblyEntries(
  state: CubeState,
  cubieMap: ReadonlyMap<number, THREE.Group>,
  step: number,
): AssemblyCubieEntry[] {
  const entries: AssemblyCubieEntry[] = [];
  const halfStep = step / 2;
  const mat = new THREE.Matrix4();

  for (const cubie of state.getCubies()) {
    const group = cubieMap.get(cubie.id);
    if (!group) continue;
    const [cx, cy, cz] = cubie.position;
    const targetPos = new THREE.Vector3(cx * halfStep, cy * halfStep, cz * halfStep);
    const r = cubie.rotation;
    mat.set(
      r[0][0], r[0][1], r[0][2], 0,
      r[1][0], r[1][1], r[1][2], 0,
      r[2][0], r[2][1], r[2][2], 0,
      0, 0, 0, 1,
    );
    const targetQuat = new THREE.Quaternion().setFromRotationMatrix(mat);
    entries.push({
      cubieId: cubie.id,
      group,
      ix: layerIndexFromCoord(cx, state.size),
      iy: layerIndexFromCoord(cy, state.size),
      iz: layerIndexFromCoord(cz, state.size),
      targetPos,
      targetQuat,
    });
  }
  return entries;
}
