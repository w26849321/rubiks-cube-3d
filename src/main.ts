import './styles/theme.css';
import { CubeState, layerIndexFromCoord } from './core/CubeState';
import { FORMULAS, type Formula } from './core/formulas';
import { FormulaTrainer, type PlaybackSpeed, type TeachingMode } from './core/FormulaTrainer';
import { GameSession, type InputSource, type SolveSummary } from './core/GameSession';
import type { CustomGamepadBindings, CustomKeyboardBindings } from './core/KeyBindings';
import { MoveHistory } from './core/MoveHistory';
import { MoveQueue } from './core/MoveQueue';
import { parseMoveToken } from './core/notation';
import {
  formatDisplayToken,
  type NotationDisplayMode,
  type NumericNotationMap,
} from './core/notationDisplay';
import { generateScramble } from './core/scrambler';
import {
  computeAoN,
  computeBestMs,
  computeTps,
  getNextTrialId,
  type TrialRecord,
} from './core/StatsStore';
import type { Axis, CubeSize, MoveCommand } from './core/types';
import { getFormulaTargetCubieIds } from './core/validate';
import { GamepadController } from './input/GamepadController';
import { KeyboardMapper, type KeyboardMode } from './input/KeyboardMapper';
import { DragController } from './scene/DragController';
import { OrientationGizmo } from './scene/OrientationGizmo';
import { RubiksMesh } from './scene/RubiksMesh';
import { SceneManager, isWebGLAvailable } from './scene/SceneManager';
import { CelebrationEffect, prefersReducedMotion } from './ui/CelebrationEffect';
import {
  FormulaPanel,
  loadCompletedFormulaIds,
  saveCompletedFormulaIds,
} from './ui/FormulaPanel';
import {
  HudController,
  loadSavedCelebrationEnabled,
  loadSavedColorblindMode,
  loadSavedKeyboardMode,
  saveCelebrationEnabled,
  saveColorblindMode,
  saveKeyboardMode,
} from './ui/HudController';
import { NetView, loadSavedNetVisible, saveNetVisible } from './ui/NetView';
import {
  SettingsModal,
  loadCustomGamepadBindings,
  loadCustomKeyboardBindings,
  loadNotationDisplayMode,
  loadNumericNotationMap,
  saveCustomGamepadBindings,
  saveCustomKeyboardBindings,
  saveNotationDisplayMode,
  saveNumericNotationMap,
} from './ui/SettingsModal';
import {
  StatsModal,
  loadStoredTrials,
  saveStoredTrials,
} from './ui/StatsModal';

const AXIS_INDEX: Record<Axis, 0 | 1 | 2> = { x: 0, y: 1, z: 2 };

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

/** 取得目前 CubeState 中屬於指令轉動層的 cubie IDs（供 3D 層高亮使用） */
function getLayerCubieIds(state: CubeState, command: MoveCommand | null): number[] {
  if (!command) return [];
  const axisIdx = AXIS_INDEX[command.axis];
  const layerSet = new Set(command.layers);
  const ids: number[] = [];
  for (const c of state.getCubies()) {
    if (layerSet.has(layerIndexFromCoord(c.position[axisIdx], state.size))) {
      ids.push(c.id);
    }
  }
  return ids;
}

function bootstrap(): void {
  const appRoot = document.getElementById('app');
  const sceneContainer = document.getElementById('scene-container');
  const gizmoContainer = document.getElementById('orientation-gizmo');
  const formulaPanelRoot = document.getElementById('formula-panel');
  const statsModalRoot = document.getElementById('stats-modal');
  const settingsModalRoot = document.getElementById('settings-modal');
  const netCardRoot = document.getElementById('net-card');
  const netSvgHost = document.getElementById('net-svg-host');
  const celebrationCanvas = document.getElementById('celebration-canvas') as HTMLCanvasElement | null;

  if (
    !appRoot ||
    !sceneContainer ||
    !gizmoContainer ||
    !formulaPanelRoot ||
    !statsModalRoot ||
    !settingsModalRoot ||
    !netCardRoot ||
    !netSvgHost ||
    !celebrationCanvas
  ) {
    throw new Error('找不到必要的畫面容器元素');
  }

  if (!isWebGLAvailable()) {
    renderWebGLFallback(appRoot);
    return;
  }

  // 1. 場景與方位指示器
  const sceneManager = new SceneManager(sceneContainer);
  const gizmo = new OrientationGizmo(gizmoContainer);

  // 2. 自由遊玩狀態、成績紀錄與無障礙偏好（localStorage 安全容錯）
  const gameSession = new GameSession(3);
  const moveHistory = new MoveHistory();
  const celebrationEffect = new CelebrationEffect(celebrationCanvas);
  const netView = new NetView(netCardRoot, netSvgHost);
  let trialRecords: TrialRecord[] = loadStoredTrials();
  let colorblindMode = loadSavedColorblindMode();
  let celebrationEnabled = loadSavedCelebrationEnabled();
  let customKbBindings: CustomKeyboardBindings = loadCustomKeyboardBindings();
  let customGpBindings: CustomGamepadBindings = loadCustomGamepadBindings();
  let notationDisplayMode: NotationDisplayMode = loadNotationDisplayMode();
  let numericNotationMap: NumericNotationMap = loadNumericNotationMap();

  let freeCubeState = new CubeState(3);
  let activeCubeState: CubeState = freeCubeState;
  let rubiksMesh = new RubiksMesh(activeCubeState);
  rubiksMesh.setColorblindMode(colorblindMode);
  netView.setColorblind(colorblindMode);
  netView.setVisible(loadSavedNetVisible(), activeCubeState);
  sceneManager.add(rubiksMesh.group);

  let teachingActive = false;
  let teachingCubeState: CubeState | null = null;
  let teachingTargetCubieIds: number[] = [];
  let demoStepTimer: number | null = null;

  const trainer = new FormulaTrainer(loadCompletedFormulaIds());

  // eslint-disable-next-line prefer-const
  let hud: HudController;
  // eslint-disable-next-line prefer-const
  let formulaPanel: FormulaPanel;
  // eslint-disable-next-line prefer-const
  let statsModal: StatsModal;
  // eslint-disable-next-line prefer-const
  let settingsModal: SettingsModal;
  // eslint-disable-next-line prefer-const
  let dragController: DragController;
  // eslint-disable-next-line prefer-const
  let keyboardMapper: KeyboardMapper;
  // eslint-disable-next-line prefer-const
  let gamepadController: GamepadController;

  /** 將完成或中途放棄的一局存入實驗紀錄（localStorage） */
  const appendTrialRecord = (summary: SolveSummary, solved: boolean): void => {
    const record: TrialRecord = {
      trial_id: getNextTrialId(trialRecords),
      size: summary.size,
      scramble_len: summary.scrambleLength,
      moves: summary.moves,
      elapsed_ms: Math.round(summary.elapsedMs),
      errors: summary.errors,
      solved,
      assisted: summary.assisted,
      tps: computeTps(summary.moves, summary.elapsedMs),
      input_mode: summary.inputMode,
      timestamp: new Date().toISOString(),
    };
    trialRecords = [...trialRecords, record];
    saveStoredTrials(trialRecords);
  };

  /** 若計時中途確認放棄（重設／換尺寸／重新打亂），補記一筆 solved=false 供實驗統計 */
  const recordAbortedIfSolving = (): void => {
    const aborted = gameSession.buildAbortedSummary(performance.now());
    if (aborted && aborted.moves > 0) {
      appendTrialRecord(aborted, false);
    }
  };

  const clearDemoTimer = (): void => {
    if (demoStepTimer !== null) {
      window.clearTimeout(demoStepTimer);
      demoStepTimer = null;
    }
  };

  const syncHistoryHud = (isSolved: boolean): void => {
    const displayTokens = moveHistory
      .getPlayerNotations()
      .map((tok) => formatDisplayToken(tok, notationDisplayMode, numericNotationMap));
    hud.syncHistory(
      displayTokens,
      isSolved,
      moveHistory.canUndo,
      moveHistory.canRedo,
    );
  };

  const updateTeachingHighlights = (): void => {
    if (!teachingActive || !teachingCubeState) {
      rubiksMesh.clearTeachingHighlights();
      return;
    }
    const nextCmd = trainer.getExpectedNextMove();
    if (!nextCmd) {
      rubiksMesh.clearTeachingHighlights();
      return;
    }
    const layerIds = getLayerCubieIds(teachingCubeState, nextCmd);
    rubiksMesh.setTeachingHighlights(layerIds, teachingTargetCubieIds);
  };

  const createFreeQueue = (state: CubeState): MoveQueue =>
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
          netView.render(currentState);
        }
        if (gameSession.getPhase() === 'SCRAMBLING') {
          return;
        }
        const isSolved = currentState.isSolved();
        syncHistoryHud(isSolved);

        const summary = gameSession.onMoveSettled(isSolved, performance.now());
        if (summary) {
          gamepadController.vibrate('solved');

          // 判斷是否刷新該尺寸最佳紀錄並寫入本機成績庫
          const prevBest = computeBestMs(trialRecords, summary.size);
          const isNewBest = prevBest === null || Math.round(summary.elapsedMs) < prevBest;
          appendTrialRecord(summary, true);

          const bestMs = computeBestMs(trialRecords, summary.size);
          const ao5Ms = computeAoN(trialRecords, summary.size, 5);

          if (celebrationEnabled && !prefersReducedMotion()) {
            rubiksMesh.playCelebrationSpin();
            celebrationEffect.trigger();
          }

          hud.syncSession(gameSession.getSnapshot(performance.now()));
          hud.showSolvedModal(summary, { isNewBest, bestMs, ao5Ms });
        } else if (!flushing) {
          gamepadController.vibrate('snap');
        }
      },
      onQueueDrained: (currentState) => {
        rubiksMesh.syncFromState(currentState);
        netView.render(currentState);
        if (gameSession.getPhase() === 'SCRAMBLING') {
          gameSession.finishScramble();
          syncHistoryHud(currentState.isSolved());
          hud.syncSession(gameSession.getSnapshot(performance.now()));
        }
      },
    });

  const createTeachingQueue = (state: CubeState): MoveQueue =>
    new MoveQueue(state, {
      animate: (command, affectedCubieIds, onComplete, durationMs) => {
        rubiksMesh.animateMove(command, affectedCubieIds, onComplete, durationMs);
      },
      onAbortActiveAnimation: () => {
        rubiksMesh.finishActiveAnimationImmediately();
      },
      onMoveSettled: (_command, currentState) => {
        rubiksMesh.syncFromState(currentState);
        netView.render(currentState);
        updateTeachingHighlights();
        formulaPanel.render();

        if (teachingActive && trainer.getMode() === 'demo' && trainer.isPlaying()) {
          if (trainer.isAtEnd()) {
            trainer.setPlaying(false);
            formulaPanel.render();
          } else {
            const gapMs = Math.round(170 / trainer.getSpeed());
            clearDemoTimer();
            demoStepTimer = window.setTimeout(() => {
              demoStepTimer = null;
              playNextDemoStep();
            }, gapMs);
          }
        }
      },
    });

  let freeQueue = createFreeQueue(freeCubeState);
  let activeQueue: MoveQueue = freeQueue;

  /** 依指定 CubeState 重建 3D Mesh（尺寸不同或切換自由／教學狀態時共用） */
  const mountStateToMesh = (state: CubeState): void => {
    activeCubeState = state;
    if (rubiksMesh.size !== state.size) {
      sceneManager.scene.remove(rubiksMesh.group);
      rubiksMesh.dispose();
      rubiksMesh = new RubiksMesh(state);
      rubiksMesh.setColorblindMode(colorblindMode);
      sceneManager.add(rubiksMesh.group);
    } else {
      rubiksMesh.finishActiveAnimationImmediately();
      rubiksMesh.syncFromState(state);
    }
    netView.render(state);
  };

  // ==================== 教學模式控制邏輯 ====================
  const playNextDemoStep = (): void => {
    if (!teachingActive || !trainer.isPlaying()) return;
    const nextCmd = trainer.consumeStepForward();
    if (!nextCmd) {
      trainer.setPlaying(false);
      formulaPanel.render();
      return;
    }
    formulaPanel.render();
    activeQueue.enqueue(nextCmd, {
      durationMs: trainer.getStepAnimationDurationMs(nextCmd),
    });
  };

  /** 載入並擺盤選定公式（setup 後先停住供玩家觀察，不自動播放） */
  const loadTeachingFormula = (formula: Formula): void => {
    clearDemoTimer();
    dragController.cancelActiveDrag();
    activeQueue.clearAll();

    const setupMoves = trainer.selectFormula(formula);
    teachingCubeState = new CubeState(formula.size);
    teachingCubeState.applyMoves(setupMoves);
    teachingTargetCubieIds = getFormulaTargetCubieIds(formula);

    mountStateToMesh(teachingCubeState);
    activeQueue = createTeachingQueue(teachingCubeState);
    updateTeachingHighlights();

    const clampedDepth = keyboardMapper.setLayerDepth(keyboardMapper.getLayerDepth());
    hud.syncKeyboardStatus(keyboardMapper.getMode(), clampedDepth, formula.size);
    gamepadController.syncForSize();
    formulaPanel.render();
  };

  const enterTeachingMode = (): void => {
    if (teachingActive) return;

    dragController.cancelActiveDrag();
    freeQueue.clearAll();

    // 若自由遊玩正在計時，自動暫停以保護自由紀錄不被污染
    if (gameSession.getPhase() === 'SOLVING') {
      gameSession.pause(performance.now());
    }

    teachingActive = true;
    hud.setTeachingModeActive(true);
    formulaPanel.open();

    const initialFormula =
      trainer.getFormula() ?? trainer.getRecommendedNext(FORMULAS) ?? FORMULAS[0];
    loadTeachingFormula(initialFormula);
  };

  const exitTeachingMode = (): void => {
    if (!teachingActive) return;

    clearDemoTimer();
    trainer.setPlaying(false);
    dragController.cancelActiveDrag();
    activeQueue.clearAll();
    rubiksMesh.clearTeachingHighlights();

    teachingActive = false;
    teachingCubeState = null;
    teachingTargetCubieIds = [];

    formulaPanel.close();
    hud.setTeachingModeActive(false);

    // 完整還原進入教學前的自由遊玩方塊狀態、佇列與 HUD
    mountStateToMesh(freeCubeState);
    activeQueue = freeQueue;
    const clampedDepth = keyboardMapper.setLayerDepth(keyboardMapper.getLayerDepth());
    hud.syncKeyboardStatus(keyboardMapper.getMode(), clampedDepth, freeCubeState.size);
    gamepadController.syncForSize();
    syncHistoryHud(freeCubeState.isSolved());
    hud.syncSession(gameSession.getSnapshot(performance.now()));
  };

  const handleToggleFormulaMode = (): void => {
    if (teachingActive) {
      exitTeachingMode();
    } else {
      enterTeachingMode();
    }
  };

  const handleTeachingFollowMove = (command: MoveCommand): void => {
    if (!teachingActive || !teachingCubeState) return;
    hud.markFirstInteractionDone();

    const evalRes = trainer.evaluateFollowMove(command);
    switch (evalRes.outcome) {
      case 'y_rotation':
        formulaPanel.setFollowFeedback('已整顆旋轉調整方向（容錯不判錯）');
        activeQueue.enqueue(command, { durationMs: 150 });
        break;

      case 'half_turn_progress':
        formulaPanel.setFollowFeedback(`再轉一次完成 ${evalRes.expectedNotation}（1/2）`);
        activeQueue.enqueue(command, { durationMs: 130 });
        break;

      case 'half_turn_cancelled':
        formulaPanel.setFollowFeedback(null);
        activeQueue.enqueue(command, { durationMs: 130 });
        break;

      case 'correct':
        if (evalRes.completedFormula) {
          saveCompletedFormulaIds(trainer.getCompletedIds());
          gamepadController.vibrate('solved');
          formulaPanel.setFollowFeedback(null, true);
        } else {
          gamepadController.vibrate('snap');
          formulaPanel.setFollowFeedback(null);
        }
        activeQueue.enqueue(command, { durationMs: 140 });
        break;

      case 'mistake_reverted':
        gamepadController.vibrate('snap');
        formulaPanel.setFollowFeedback('已復原錯步，請繼續下一步！');
        activeQueue.enqueue(command, { durationMs: 130 });
        break;

      case 'mistake':
        gamepadController.vibrate('error');
        formulaPanel.setFollowFeedback(null);
        activeQueue.enqueue(command, { durationMs: 140 });
        break;

      case 'blocked_by_mistake':
        gamepadController.vibrate('error');
        // 尚有未復原錯步：若來自拖曳則彈回原位並提示先復原該步
        rubiksMesh.cancelInteractiveDrag(() => {
          if (teachingCubeState) rubiksMesh.syncFromState(teachingCubeState);
        });
        formulaPanel.render();
        break;

      case 'already_completed':
        rubiksMesh.cancelInteractiveDrag(() => {
          if (teachingCubeState) rubiksMesh.syncFromState(teachingCubeState);
        });
        break;
    }
  };

  // ==================== 自由遊玩控制邏輯 ====================
  const rebuildForSize = (nextSize: CubeSize): void => {
    recordAbortedIfSolving();
    celebrationEffect.stop();
    dragController.cancelActiveDrag();
    freeQueue.clearAll();
    moveHistory.clear();

    freeCubeState = new CubeState(nextSize);
    mountStateToMesh(freeCubeState);
    freeQueue = createFreeQueue(freeCubeState);
    activeQueue = freeQueue;

    gameSession.reset(nextSize);
    const clampedDepth = keyboardMapper.setLayerDepth(keyboardMapper.getLayerDepth());
    hud.syncKeyboardStatus(keyboardMapper.getMode(), clampedDepth, nextSize);
    gamepadController.syncForSize();
    syncHistoryHud(true);
    hud.syncSession(gameSession.getSnapshot(performance.now()));
  };

  const executeReset = (): void => {
    recordAbortedIfSolving();
    celebrationEffect.stop();
    dragController.cancelActiveDrag();
    freeQueue.clearAll();
    moveHistory.clear();

    freeCubeState.reset();
    rubiksMesh.finishActiveAnimationImmediately();
    rubiksMesh.syncFromState(freeCubeState);
    netView.render(freeCubeState);

    gameSession.reset(freeCubeState.size);
    syncHistoryHud(true);
    hud.syncSession(gameSession.getSnapshot(performance.now()));
  };

  const executeScramble = (): void => {
    recordAbortedIfSolving();
    celebrationEffect.stop();
    dragController.cancelActiveDrag();
    freeQueue.clearAll();
    moveHistory.clear();

    freeCubeState.reset();
    rubiksMesh.finishActiveAnimationImmediately();
    rubiksMesh.syncFromState(freeCubeState);

    const { commands, notation } = generateScramble(freeCubeState.size);
    moveHistory.pushScrambleMoves(commands);
    gameSession.startScramble(notation, commands.length);
    syncHistoryHud(false);
    hud.syncSession(gameSession.getSnapshot(performance.now()));

    freeQueue.enqueueMany(commands, {
      durationMs: getScrambleStepDuration(freeCubeState.size),
    });
  };

  const handleScrambleAction = (): void => {
    if (teachingActive) return;

    if (gameSession.getPhase() === 'SCRAMBLING') {
      freeQueue.flushRemaining();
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
    if (teachingActive) return;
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
    if (teachingActive || nextSize === freeCubeState.size) return;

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
    if (teachingActive) return;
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
    if (hud.isBlockingModalOpen()) return false;
    if (teachingActive) {
      return trainer.getMode() === 'follow' && !activeQueue.isBusy;
    }
    const phase = gameSession.getPhase();
    return phase !== 'SCRAMBLING' && phase !== 'PAUSED';
  };

  const handlePlayerMove = (command: MoveCommand, source: InputSource): void => {
    rubiksMesh.stopCelebrationSpin();
    if (teachingActive) {
      handleTeachingFollowMove(command);
      return;
    }

    hud.markFirstInteractionDone();
    const now = performance.now();
    moveHistory.pushPlayerMove(command);
    gameSession.onPlayerMoveStarted(command, now, source);
    hud.syncSession(gameSession.getSnapshot(now));
    syncHistoryHud(freeCubeState.isSolved());
    freeQueue.enqueue(command);
  };

  const handleUndo = (): void => {
    if (teachingActive) {
      // 教學跟隨模式有錯步時，Ctrl+Z / Backspace 亦支援一鍵復原錯步
      if (trainer.getMode() === 'follow' && trainer.getMistake() && !activeQueue.isBusy) {
        const undo = trainer.consumeMistakeUndo();
        if (undo) {
          formulaPanel.clearFollowFeedback();
          activeQueue.enqueue(undo, { durationMs: 130 });
        }
      }
      return;
    }

    if (!canPlayerTurnCube() || dragController.isDragging) return;
    const undone = moveHistory.popUndo(freeCubeState.size);
    if (!undone) {
      gamepadController.vibrate('error');
      return;
    }

    gameSession.markAssisted();
    hud.syncSession(gameSession.getSnapshot(performance.now()));
    syncHistoryHud(freeCubeState.isSolved());
    freeQueue.enqueue(undone.inverseCommand, { durationMs: 115 });
  };

  const handleRedo = (): void => {
    if (teachingActive || !canPlayerTurnCube() || dragController.isDragging) return;
    const redone = moveHistory.popRedo();
    if (!redone) return;

    gameSession.markAssisted();
    hud.syncSession(gameSession.getSnapshot(performance.now()));
    syncHistoryHud(freeCubeState.isSolved());
    freeQueue.enqueue(redone.command, { durationMs: 115 });
  };

  const handleToggleKeyboardMode = (): void => {
    const cur = keyboardMapper.getMode();
    const nextMode: KeyboardMode =
      cur === 'notation' ? 'speed' : cur === 'speed' ? 'custom' : 'notation';
    keyboardMapper.setMode(nextMode);
    saveKeyboardMode(nextMode);
    hud.syncKeyboardStatus(nextMode, keyboardMapper.getLayerDepth(), activeCubeState.size);
  };

  const handleToggleColorblind = (): void => {
    colorblindMode = !colorblindMode;
    saveColorblindMode(colorblindMode);
    rubiksMesh.setColorblindMode(colorblindMode);
    netView.setColorblind(colorblindMode, activeCubeState);
    hud.syncColorblindButton(colorblindMode);
  };

  const handleToggleNet = (): void => {
    const next = !netView.isVisible();
    saveNetVisible(next);
    netView.setVisible(next, activeCubeState);
    hud.syncNetButton(next);
  };

  const handleToggleBottomView = (): void => {
    const viewingBottom = sceneManager.toggleBottomView();
    hud.syncBottomViewButton(viewingBottom);
  };

  const handleFlipCubeUpsideDown = (): void => {
    if (teachingActive) {
      // 教學模式不更動公式擺盤朝向，改為平滑翻看底面視角
      handleToggleBottomView();
      return;
    }
    if (!canPlayerTurnCube() || dragController.isDragging) return;
    handlePlayerMove(parseMoveToken('x2', freeCubeState.size), 'mouse');
  };

  const handleResetCameraView = (): void => {
    sceneManager.resetCameraView();
    hud.syncBottomViewButton(false);
  };

  // 3. 初始化 HUD、成績統計彈窗、個人化設定彈窗與左側公式教學面板
  hud = new HudController({
    onSelectSize: handleSelectSize,
    onCycleSize: () => {
      const next: CubeSize = freeCubeState.size === 3 ? 4 : freeCubeState.size === 4 ? 5 : 3;
      handleSelectSize(next);
    },
    onScrambleClick: handleScrambleAction,
    onFormulaClick: handleToggleFormulaMode,
    onToggleNet: handleToggleNet,
    onStatsClick: () => statsModal.open(freeCubeState.size),
    onSettingsClick: () => settingsModal.open('gamepad-diag'),
    onToggleColorblind: handleToggleColorblind,
    onUndoClick: handleUndo,
    onRedoClick: handleRedo,
    onResetClick: handleResetAction,
    onResumeClick: handleTogglePause,
    onToggleKeyboardMode: handleToggleKeyboardMode,
    onToggleBottomView: handleToggleBottomView,
    onFlipCubeUpsideDown: handleFlipCubeUpsideDown,
    onResetCameraView: handleResetCameraView,
  });

  settingsModal = new SettingsModal(settingsModalRoot, {
    getKeyboardMode: () => keyboardMapper.getMode(),
    onKeyboardModeChange: (mode) => {
      keyboardMapper.setMode(mode);
      saveKeyboardMode(mode);
      hud.syncKeyboardStatus(mode, keyboardMapper.getLayerDepth(), activeCubeState.size);
    },
    getKeyboardBindings: () => customKbBindings,
    onKeyboardBindingsChange: (bindings) => {
      customKbBindings = bindings;
      saveCustomKeyboardBindings(bindings);
      keyboardMapper.setCustomBindings(bindings);
    },
    setKeyboardSuspended: (s) => keyboardMapper.setSuspended(s),
    getGamepadBindings: () => customGpBindings,
    onGamepadBindingsChange: (bindings) => {
      customGpBindings = bindings;
      saveCustomGamepadBindings(bindings);
      gamepadController.setCustomBindings(bindings);
    },
    setGamepadCapture: (cb) => gamepadController.setButtonCapture(cb),
    getGamepadDiagnostics: () => gamepadController.getDiagnosticSnapshot(),
    onTestRumble: () => gamepadController.vibrate('solved'),
    getNotationDisplayMode: () => notationDisplayMode,
    onNotationDisplayModeChange: (mode) => {
      notationDisplayMode = mode;
      saveNotationDisplayMode(mode);
      syncHistoryHud(freeCubeState.isSolved());
      formulaPanel.render();
    },
    getNumericNotationMap: () => numericNotationMap,
    onNumericNotationMapChange: (map) => {
      numericNotationMap = map;
      saveNumericNotationMap(map);
      syncHistoryHud(freeCubeState.isSolved());
      formulaPanel.render();
    },
    onClose: () => {},
  });

  statsModal = new StatsModal(statsModalRoot, {
    getRecords: () => trialRecords,
    getCelebrationEnabled: () => celebrationEnabled,
    onToggleCelebration: () => {
      celebrationEnabled = !celebrationEnabled;
      saveCelebrationEnabled(celebrationEnabled);
    },
    onRequestClearAll: () => {
      hud.openConfirmModal(
        '確定清空所有本機成績？',
        '此動作將刪除所有尺寸的 Best / ao5 / ao12 與 CSV 紀錄，且無法復原。',
        () => {
          trialRecords = [];
          saveStoredTrials(trialRecords);
          statsModal.render();
          hud.showToast('已清空全部本機成績紀錄');
        },
      );
    },
    onClose: () => {},
  });

  formulaPanel = new FormulaPanel(formulaPanelRoot, trainer, {
    onClose: exitTeachingMode,
    onSelectFormula: (formula) => loadTeachingFormula(formula),
    onModeChange: (mode: TeachingMode) => {
      clearDemoTimer();
      trainer.setMode(mode);
      const current = trainer.getFormula();
      if (current) {
        // 切換模式時重新擺好標準情境，避免停在半途中造成困惑
        loadTeachingFormula(current);
      } else {
        formulaPanel.render();
      }
    },
    onSetupReset: () => {
      const current = trainer.getFormula();
      if (current) loadTeachingFormula(current);
    },
    onTogglePlay: () => {
      if (trainer.isPlaying()) {
        clearDemoTimer();
        trainer.setPlaying(false);
        formulaPanel.render();
      } else {
        trainer.setPlaying(true);
        formulaPanel.render();
        if (!activeQueue.isBusy) {
          playNextDemoStep();
        }
      }
    },
    onStepPrev: () => {
      if (activeQueue.isBusy) return;
      clearDemoTimer();
      const prevUndo = trainer.consumeStepBackward();
      if (!prevUndo) return;
      formulaPanel.render();
      activeQueue.enqueue(prevUndo, {
        durationMs: trainer.getStepAnimationDurationMs(prevUndo),
      });
    },
    onStepNext: () => {
      if (activeQueue.isBusy) return;
      clearDemoTimer();
      trainer.setPlaying(false);
      const nextCmd = trainer.consumeStepForward();
      if (!nextCmd) return;
      formulaPanel.render();
      activeQueue.enqueue(nextCmd, {
        durationMs: trainer.getStepAnimationDurationMs(nextCmd),
      });
    },
    onReplay: () => {
      const current = trainer.getFormula();
      if (!current) return;
      loadTeachingFormula(current);
      trainer.setPlaying(true);
      formulaPanel.render();
      playNextDemoStep();
    },
    onSpeedChange: (speed: PlaybackSpeed) => {
      trainer.setSpeed(speed);
      formulaPanel.render();
    },
    onUndoMistake: () => {
      if (activeQueue.isBusy) return;
      const undo = trainer.consumeMistakeUndo();
      if (!undo) return;
      formulaPanel.render();
      activeQueue.enqueue(undo, { durationMs: 140 });
    },
    getNotationDisplayMode: () => notationDisplayMode,
    getNumericNotationMap: () => numericNotationMap,
    onNotationDisplayModeChange: (mode) => {
      notationDisplayMode = mode;
      saveNotationDisplayMode(mode);
      syncHistoryHud(freeCubeState.isSolved());
      formulaPanel.render();
    },
    onOpenNumericSettings: () => settingsModal.open('notation'),
  });

  // 4. 滑鼠拖曳貼紙轉層（自動跟隨目前 activeCubeState 與 activeQueue）
  dragController = new DragController({
    sceneManager,
    getRubiksMesh: () => rubiksMesh,
    getCubeState: () => activeCubeState,
    getMoveQueue: () => activeQueue,
    canDrag: canPlayerTurnCube,
    onCommitMove: (cmd) => handlePlayerMove(cmd, 'mouse'),
  });
  dragController.attach();

  // 5. 鍵盤輸入
  const initialKbMode = loadSavedKeyboardMode();
  keyboardMapper = new KeyboardMapper({
    getSize: () => activeCubeState.size,
    onMove: (cmd) => handlePlayerMove(cmd, 'keyboard'),
    canAcceptMove: () => canPlayerTurnCube() && !dragController.isDragging,
    onScramble: handleScrambleAction,
    onUndo: handleUndo,
    onRedo: handleRedo,
    onToggleBottomView: handleToggleBottomView,
    onLayerDepthChange: (depth) => {
      hud.syncKeyboardStatus(keyboardMapper.getMode(), depth, activeCubeState.size);
    },
    onEscape: () => {
      if (settingsModal.isOpen()) {
        settingsModal.close();
        return;
      }
      if (hud.closeTopModalOnEscape()) return;
      if (teachingActive) {
        exitTeachingMode();
        return;
      }
      handleTogglePause();
    },
    initialMode: initialKbMode,
    customBindings: customKbBindings,
  });
  keyboardMapper.attach();

  // 6. PS5 DualSense 手把控制器（熱插拔偵測、每幀輪詢、遊戲／選單雙模式與分級震動）
  gamepadController = new GamepadController({
    getSize: () => activeCubeState.size,
    canAcceptMove: () => canPlayerTurnCube() && !dragController.isDragging,
    canAcceptRepeat: () => activeQueue.pendingCount < 2,
    isMenuActive: () => hud.isMenuNavigationActive(),
    onMove: (cmd) => handlePlayerMove(cmd, 'gamepad'),
    onScramble: handleScrambleAction,
    onUndo: handleUndo,
    onOrbit: (dAzimuth, dPolar) => {
      if (!dragController.isDragging) {
        sceneManager.orbitBy(dAzimuth, dPolar);
      }
    },
    onZoom: (dDist) => sceneManager.zoomBy(dDist),
    onResetCamera: handleResetCameraView,
    onFlipBottomView: handleToggleBottomView,
    customBindings: customGpBindings,
    onToggleMenu: () => {
      if (settingsModal.isOpen()) {
        settingsModal.close();
        return;
      }
      if (hud.closeTopModalOnEscape()) return;
      if (!teachingActive && gameSession.getPhase() === 'PAUSED') {
        handleTogglePause();
        return;
      }
      if (!teachingActive && gameSession.getPhase() === 'SOLVING') {
        handleTogglePause();
        return;
      }
      hud.openGamepadMenu();
    },
    onMenuNavigate: (dir) => hud.navigateActiveMenu(dir),
    onMenuConfirm: () => hud.confirmActiveMenu(),
    onMenuBack: () => {
      if (settingsModal.isOpen()) {
        settingsModal.close();
        return;
      }
      if (hud.closeTopModalOnEscape()) return;
      if (!teachingActive && gameSession.getPhase() === 'PAUSED') {
        handleTogglePause();
      }
    },
    onStatusChange: (status) => hud.syncGamepadStatus(status),
    onDisconnected: (name) => {
      // 手把斷線僅跳輕量提示，絕不中斷目前計時或遊戲（SPEC §12 第 5 輪）
      hud.showToast(`${name} 已斷線，可改用滑鼠或鍵盤繼續遊戲`);
    },
  });
  gamepadController.attach();

  hud.syncColorblindButton(colorblindMode);
  hud.syncNetButton(netView.isVisible());
  hud.syncKeyboardStatus(initialKbMode, keyboardMapper.getLayerDepth(), activeCubeState.size);
  hud.syncSession(gameSession.getSnapshot(performance.now()));
  syncHistoryHud(true);

  // 7. 主渲染迴圈
  sceneManager.onFrame((now) => {
    gamepadController.poll(now);
    settingsModal.updateLiveDiagnostics();
    rubiksMesh.updateAnimation(now);
    gizmo.syncWithCamera(sceneManager.camera);
    if (!teachingActive && gameSession.getPhase() === 'SOLVING') {
      hud.updateTimer(gameSession.computeElapsedMs(now));
    }
  });

  sceneManager.start();
}

bootstrap();
