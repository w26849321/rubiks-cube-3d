import './styles/theme.css';
import { CubeState } from './core/CubeState';
import { MoveQueue } from './core/MoveQueue';
import { KeyboardMapper } from './input/KeyboardMapper';
import { DragController } from './scene/DragController';
import { OrientationGizmo } from './scene/OrientationGizmo';
import { RubiksMesh } from './scene/RubiksMesh';
import { SceneManager, isWebGLAvailable } from './scene/SceneManager';
import { HudController } from './ui/HudController';

function renderWebGLFallback(root: HTMLElement): void {
  root.innerHTML = `
    <div class="webgl-fallback">
      <div class="webgl-fallback-card glass-panel">
        <h2>目前瀏覽器無法啟用 WebGL</h2>
        <p>
          本 3D 魔術方塊遊戲需要 WebGL 進行畫面渲染。請確認已開啟硬體加速，或改用最新版 Chrome、Edge 或 Firefox 開啟本頁。
        </p>
      </div>
    </div>
  `;
}

function bootstrap(): void {
  const appRoot = document.getElementById('app');
  const sceneContainer = document.getElementById('scene-container');
  const gizmoContainer = document.getElementById('orientation-gizmo');
  const historyList = document.getElementById('history-list');
  const moveCount = document.getElementById('move-count');
  const solvedBadge = document.getElementById('solved-badge');

  if (
    !appRoot ||
    !sceneContainer ||
    !gizmoContainer ||
    !historyList ||
    !moveCount ||
    !solvedBadge
  ) {
    throw new Error('找不到必要的畫面容器元素');
  }

  if (!isWebGLAvailable()) {
    renderWebGLFallback(appRoot);
    return;
  }

  // 1. 唯一真相來源（Core）
  const cubeState = new CubeState(3);

  // 2. 3D 場景與視覺投影（Scene）
  const sceneManager = new SceneManager(sceneContainer);
  const rubiksMesh = new RubiksMesh(cubeState);
  sceneManager.add(rubiksMesh.group);

  const gizmo = new OrientationGizmo(gizmoContainer);
  sceneManager.onFrame((now) => {
    rubiksMesh.updateAnimation(now);
    gizmo.syncWithCamera(sceneManager.camera);
  });

  // 3. 畫面 HUD（UI）
  const hud = new HudController({ historyList, moveCount, solvedBadge });

  // 4. 標準化轉動佇列：core 先原子更新 → scene 播放動畫 → 強制吸附回格點
  const moveQueue = new MoveQueue(cubeState, {
    animate: (command, affectedCubieIds, onComplete) => {
      rubiksMesh.animateMove(command, affectedCubieIds, onComplete);
    },
    onMoveSettled: (command, state) => {
      rubiksMesh.syncFromState(state);
      hud.recordMove(command, state.isSolved());
    },
  });

  // 5. 滑鼠拖曳貼紙轉層（左鍵拖貼紙轉層；左鍵拖背景／右鍵拖曳轉視角）
  const dragController = new DragController({
    sceneManager,
    rubiksMesh,
    getCubeState: () => cubeState,
    moveQueue,
  });
  dragController.attach();

  // 6. 鍵盤記號模式輸入（Input）
  const keyboardMapper = new KeyboardMapper({
    getSize: () => cubeState.size,
    onMove: (command) => moveQueue.enqueue(command),
    canAcceptInput: () => !dragController.isDragging,
  });
  keyboardMapper.attach();

  sceneManager.start();
}

bootstrap();
