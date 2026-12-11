import './styles/theme.css';
import { CubeState } from './core/CubeState';
import { GameSession } from './core/GameSession';
import { MoveQueue } from './core/MoveQueue';
import { generateScramble } from './core/scrambler';
import type { CubeSize, MoveCommand } from './core/types';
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

function getScrambleStepDuration(size: CubeSize): number {
  if (size === 3) return 42;
  if (size === 4) return 28;
  return 22;
}

function bootstrap(): void {
  const appRoot = document.getElementById('app');
  const sceneContainer = document.getElementById('scene-container');
  const gizmoContainer = document.getElementById('orientation-gizmo');

  if (!appRoot || !sceneContainer || !gizmoContainer) {
    throw new Error('找不到必要的畫面容器元素');
  }

  if (!isWebGLAvailable()) {
    renderWebGLFallback(appRoot);
    return;
  }

  // 1. 場景與方位指示器
  const sceneManager = new SceneManager(sceneContainer);
  const gizmo = new OrientationGizmo(gizmoContainer);

  // 2. 遊戲狀態機與可動態切換尺寸之核心狀態／視覺網格
  const gameSession = new GameSession(3);
  let cubeState = new CubeState(3);
  let rubiksMesh = new RubiksMesh(cubeState);
  sceneManager.add(rubiksMesh.group);

  // eslint-disable-next-line prefer-const
  let hud: HudController;
  // eslint-disable-next-line prefer-const
  let dragController: DragController;

  const createQueue = (state: CubeState): MoveQueue =>
    new MoveQueue(state, {
      animate: (command, affectedCubieIds, onComplete, durationMs) => {
        rubiksMesh.animateMove(command, affectedCubieIds, onComplete, durationMs);
      },
      onAbortActiveAnimation: () => {
        rubiksMesh.finishActiveAnimationImmediately();
      },
      onMoveSettled: (command, currentState, flushing) => {
        if (!flushing) {
          rubiksMesh.syncFromState(currentState);
        }

        // 打亂步驟不記錄到玩家操作歷史，也不觸發還原結算
        if (gameSession.getPhase() === 'SCRAMBLING') {
          return;
        }

        const isSolved = currentState.isSolved();
        hud.recordMove(command, isSolved);

        const summary = gameSession.onMoveSettled(isSolved, performance.now());
        if (summary) {
          hud.syncSession(gameSession.getSnapshot(performance.now()));
          hud.showSolvedModal(summary);
        }
      },
      onQueueDrained: (currentState) => {
        rubiksMesh.syncFromState(currentState);
        if (gameSession.getPhase() === 'SCRAMBLING') {
          gameSession.finishScramble();
          hud.updateSolvedBadge(currentState.isSolved());
          hud.syncSession(gameSession.getSnapshot(performance.now()));
        }
      },
    });

  let moveQueue = createQueue(cubeState);

  const rebuildForSize = (nextSize: CubeSize): void => {
    dragController.cancelActiveDrag();
    moveQueue.clearAll();

    sceneManager.scene.remove(rubiksMesh.group);
    rubiksMesh.dispose();

    cubeState = new CubeState(nextSize);
    rubiksMesh = new RubiksMesh(cubeState);
    sceneManager.add(rubiksMesh.group);
    moveQueue = createQueue(cubeState);

    gameSession.reset(nextSize);
    hud.clearHistory(true);
    hud.syncSession(gameSession.getSnapshot(performance.now()));
  };

  const executeReset = (): void => {
    dragController.cancelActiveDrag();
    moveQueue.clearAll();

    cubeState.reset();
    rubiksMesh.syncFromState(cubeState);

    gameSession.reset(cubeState.size);
    hud.clearHistory(true);
    hud.syncSession(gameSession.getSnapshot(performance.now()));
  };

  const executeScramble = (): void => {
    dragController.cancelActiveDrag();
    moveQueue.clearAll();

    cubeState.reset();
    rubiksMesh.syncFromState(cubeState);
    hud.clearHistory(true);

    const { commands, notation } = generateScramble(cubeState.size);
    gameSession.startScramble(notation);
    hud.syncSession(gameSession.getSnapshot(performance.now()));

    moveQueue.enqueueMany(commands, {
      durationMs: getScrambleStepDuration(cubeState.size),
    });
  };

  const handleScrambleAction = (): void => {
    // 若正在播放打亂動畫，再按一次打亂鍵即可瞬間跳過完成（SPEC §12 第 5 輪）
    if (gameSession.getPhase() === 'SCRAMBLING') {
      moveQueue.flushRemaining();
      return;
    }

    if (hud.isBlockingModalOpen()) return;

    if (gameSession.needsConfirmationToReset()) {
      hud.openConfirmModal(
        '確定重新打亂？',
        '目前正在計時中，重新打亂將會放棄這一局的成績與步數。',
        executeScramble,
      );
      return;
    }

    executeScramble();
  };

  const handleResetAction = (): void => {
    if (gameSession.needsConfirmationToReset()) {
      hud.openConfirmModal(
        '確定重設方塊？',
        '目前正在計時中，重設將會放棄這一局的進度並回到未打亂狀態。',
        executeReset,
      );
      return;
    }
    executeReset();
  };

  const handleSelectSize = (nextSize: CubeSize): void => {
    if (nextSize === cubeState.size) return;

    if (gameSession.needsConfirmationToReset()) {
      hud.openConfirmModal(
        `確定切換至 ${nextSize}×${nextSize}？`,
        '目前正在計時中，切換尺寸將會放棄這一局的進度。',
        () => rebuildForSize(nextSize),
      );
      return;
    }

    rebuildForSize(nextSize);
  };

  const handleTogglePause = (): void => {
    const phase = gameSession.getPhase();
    if (phase === 'SOLVING') {
      dragController.cancelActiveDrag();
      gameSession.pause(performance.now());
      hud.syncSession(gameSession.getSnapshot(performance.now()));
    } else if (phase === 'PAUSED') {
      gameSession.resume(performance.now());
      hud.syncSession(gameSession.getSnapshot(performance.now()));
    }
  };

  const canPlayerTurnCube = (): boolean => {
    const phase = gameSession.getPhase();
    if (phase === 'SCRAMBLING' || phase === 'PAUSED') return false;
    if (hud.isBlockingModalOpen()) return false;
    return true;
  };

  const handlePlayerMove = (command: MoveCommand): void => {
    hud.markFirstInteractionDone();
    const now = performance.now();
    gameSession.onPlayerMoveStarted(command, now);
    hud.syncSession(gameSession.getSnapshot(now));
    moveQueue.enqueue(command);
  };

  // 3. HUD 控制器
  hud = new HudController({
    onSelectSize: handleSelectSize,
    onScrambleClick: handleScrambleAction,
    onResetClick: handleResetAction,
    onResumeClick: handleTogglePause,
  });
  hud.syncSession(gameSession.getSnapshot(performance.now()));

  // 4. 滑鼠拖曳貼紙轉層
  dragController = new DragController({
    sceneManager,
    getRubiksMesh: () => rubiksMesh,
    getCubeState: () => cubeState,
    getMoveQueue: () => moveQueue,
    canDrag: canPlayerTurnCube,
    onCommitMove: handlePlayerMove,
  });
  dragController.attach();

  // 5. 鍵盤輸入（面鍵 + Space 打亂／跳過 + Esc 暫停／關彈窗）
  const keyboardMapper = new KeyboardMapper({
    getSize: () => cubeState.size,
    onMove: handlePlayerMove,
    canAcceptMove: () => canPlayerTurnCube() && !dragController.isDragging,
    onScramble: handleScrambleAction,
    onEscape: () => {
      if (hud.closeTopModalOnEscape()) return;
      handleTogglePause();
    },
  });
  keyboardMapper.attach();

  // 6. 主渲染迴圈：驅動動畫、方位指示器與即時計時數字
  sceneManager.onFrame((now) => {
    rubiksMesh.updateAnimation(now);
    gizmo.syncWithCamera(sceneManager.camera);
    if (gameSession.getPhase() === 'SOLVING') {
      hud.updateTimer(gameSession.computeElapsedMs(now));
    }
  });

  sceneManager.start();
}

bootstrap();
