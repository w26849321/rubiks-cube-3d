import './styles/theme.css';
import { CubeState } from './core/CubeState';
import { GameSession } from './core/GameSession';
import { MoveHistory } from './core/MoveHistory';
import { MoveQueue } from './core/MoveQueue';
import { generateScramble } from './core/scrambler';
import type { CubeSize, MoveCommand } from './core/types';
import { KeyboardMapper, type KeyboardMode } from './input/KeyboardMapper';
import { DragController } from './scene/DragController';
import { OrientationGizmo } from './scene/OrientationGizmo';
import { RubiksMesh } from './scene/RubiksMesh';
import { SceneManager, isWebGLAvailable } from './scene/SceneManager';
import {
  HudController,
  loadSavedKeyboardMode,
  saveKeyboardMode,
} from './ui/HudController';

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

  // 2. 遊戲狀態機、歷史堆疊與可動態切換尺寸之核心狀態／視覺網格
  const gameSession = new GameSession(3);
  const moveHistory = new MoveHistory();
  let cubeState = new CubeState(3);
  let rubiksMesh = new RubiksMesh(cubeState);
  sceneManager.add(rubiksMesh.group);

  // eslint-disable-next-line prefer-const
  let hud: HudController;
  // eslint-disable-next-line prefer-const
  let dragController: DragController;
  // eslint-disable-next-line prefer-const
  let keyboardMapper: KeyboardMapper;

  const syncHistoryHud = (isSolved: boolean): void => {
    hud.syncHistory(
      moveHistory.getPlayerNotations(),
      isSolved,
      moveHistory.canUndo,
      moveHistory.canRedo,
    );
  };

  const createQueue = (state: CubeState): MoveQueue =>
    new MoveQueue(state, {
      animate: (command, affectedCubieIds, onComplete, durationMs) => {
        rubiksMesh.animateMove(command, affectedCubieIds, onComplete, durationMs);
      },
      onAbortActiveAnimation: () => {
        rubiksMesh.finishActiveAnimationImmediately();
      },
      onMoveSettled: (_command, currentState, flushing) => {
        if (!flushing) {
          rubiksMesh.syncFromState(currentState);
        }

        // 打亂步驟不觸發還原結算
        if (gameSession.getPhase() === 'SCRAMBLING') {
          return;
        }

        const isSolved = currentState.isSolved();
        syncHistoryHud(isSolved);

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
          syncHistoryHud(currentState.isSolved());
          hud.syncSession(gameSession.getSnapshot(performance.now()));
        }
      },
    });

  let moveQueue = createQueue(cubeState);

  const rebuildForSize = (nextSize: CubeSize): void => {
    dragController.cancelActiveDrag();
    moveQueue.clearAll();
    moveHistory.clear();

    sceneManager.scene.remove(rubiksMesh.group);
    rubiksMesh.dispose();

    cubeState = new CubeState(nextSize);
    rubiksMesh = new RubiksMesh(cubeState);
    sceneManager.add(rubiksMesh.group);
    moveQueue = createQueue(cubeState);

    gameSession.reset(nextSize);
    // 切換尺寸後將層深度夾限至新尺寸合法範圍
    const clampedDepth = keyboardMapper.setLayerDepth(keyboardMapper.getLayerDepth());
    hud.syncKeyboardStatus(keyboardMapper.getMode(), clampedDepth, nextSize);
    syncHistoryHud(true);
    hud.syncSession(gameSession.getSnapshot(performance.now()));
  };

  const executeReset = (): void => {
    dragController.cancelActiveDrag();
    moveQueue.clearAll();
    moveHistory.clear();

    cubeState.reset();
    rubiksMesh.syncFromState(cubeState);

    gameSession.reset(cubeState.size);
    syncHistoryHud(true);
    hud.syncSession(gameSession.getSnapshot(performance.now()));
  };

  const executeScramble = (): void => {
    dragController.cancelActiveDrag();
    moveQueue.clearAll();
    moveHistory.clear();

    cubeState.reset();
    rubiksMesh.syncFromState(cubeState);

    const { commands, notation } = generateScramble(cubeState.size);
    moveHistory.pushScrambleMoves(commands);
    gameSession.startScramble(notation);
    syncHistoryHud(false);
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
    moveHistory.pushPlayerMove(command);
    gameSession.onPlayerMoveStarted(command, now);
    hud.syncSession(gameSession.getSnapshot(now));
    syncHistoryHud(cubeState.isSolved());
    moveQueue.enqueue(command);
  };

  const handleUndo = (): void => {
    if (!canPlayerTurnCube() || dragController.isDragging) return;
    const undone = moveHistory.popUndo(cubeState.size);
    if (!undone) return;

    // Undo 不計 HTM 步數，但標記本局為輔助（SPEC §12 第 5 輪）
    gameSession.markAssisted();
    hud.syncSession(gameSession.getSnapshot(performance.now()));
    syncHistoryHud(cubeState.isSolved());
    moveQueue.enqueue(undone.inverseCommand, { durationMs: 115 });
  };

  const handleRedo = (): void => {
    if (!canPlayerTurnCube() || dragController.isDragging) return;
    const redone = moveHistory.popRedo();
    if (!redone) return;

    gameSession.markAssisted();
    hud.syncSession(gameSession.getSnapshot(performance.now()));
    syncHistoryHud(cubeState.isSolved());
    moveQueue.enqueue(redone.command, { durationMs: 115 });
  };

  const handleToggleKeyboardMode = (): void => {
    const nextMode: KeyboardMode =
      keyboardMapper.getMode() === 'notation' ? 'speed' : 'notation';
    keyboardMapper.setMode(nextMode);
    saveKeyboardMode(nextMode);
    hud.syncKeyboardStatus(nextMode, keyboardMapper.getLayerDepth(), cubeState.size);
  };

  // 3. HUD 控制器
  hud = new HudController({
    onSelectSize: handleSelectSize,
    onScrambleClick: handleScrambleAction,
    onUndoClick: handleUndo,
    onRedoClick: handleRedo,
    onResetClick: handleResetAction,
    onResumeClick: handleTogglePause,
    onToggleKeyboardMode: handleToggleKeyboardMode,
  });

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

  // 5. 鍵盤輸入（雙模式 + Alt 寬轉 + 1/2/3 層深度 + Undo/Redo + Space/Esc）
  const initialKbMode = loadSavedKeyboardMode();
  keyboardMapper = new KeyboardMapper({
    getSize: () => cubeState.size,
    onMove: handlePlayerMove,
    canAcceptMove: () => canPlayerTurnCube() && !dragController.isDragging,
    onScramble: handleScrambleAction,
    onUndo: handleUndo,
    onRedo: handleRedo,
    onLayerDepthChange: (depth) => {
      hud.syncKeyboardStatus(keyboardMapper.getMode(), depth, cubeState.size);
    },
    onEscape: () => {
      if (hud.closeTopModalOnEscape()) return;
      handleTogglePause();
    },
    initialMode: initialKbMode,
  });
  keyboardMapper.attach();

  hud.syncKeyboardStatus(initialKbMode, keyboardMapper.getLayerDepth(), cubeState.size);
  hud.syncSession(gameSession.getSnapshot(performance.now()));
  syncHistoryHud(true);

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
