import './styles/theme.css';
import { SoundEngine } from './audio/SoundEngine';
import type { AppearanceConfig } from './core/AppearanceConfig';
import { CoachGuideTracker } from './core/CoachGuideTracker';
import { CubeState, layerIndexFromCoord } from './core/CubeState';
import { FORMULAS, type Formula } from './core/formulas';
import { FormulaTrainer, type PlaybackSpeed, type TeachingMode } from './core/FormulaTrainer';
import { GameSession, type InputSource, type SolveSummary } from './core/GameSession';
import {
  formatKeyCodeLabel,
  type CustomGamepadBindings,
  type CustomKeyboardBindings,
} from './core/KeyBindings';
import { MoveHistory } from './core/MoveHistory';
import { MoveQueue } from './core/MoveQueue';
import { parseMoveToken } from './core/notation';
import {
  formatDisplaySequence,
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
import {
  computeCameraCubeBasis,
  remapMoveToCameraBasis,
  resolveIntuitiveMove,
  type CameraCubeBasis,
} from './scene/CameraRelativeMapper';
import { CubeAssemblyAnimator } from './scene/CubeAssemblyAnimator';
import { DragController } from './scene/DragController';
import { OrientationGizmo } from './scene/OrientationGizmo';
import { RubiksMesh } from './scene/RubiksMesh';
import { SceneManager, isWebGLAvailable } from './scene/SceneManager';
import { CelebrationEffect, prefersReducedMotion } from './ui/CelebrationEffect';
import {
  CoachPanel,
  loadSavedCoachStyle,
  loadSavedCoachVisible,
  saveCoachStyle,
  saveCoachVisible,
} from './ui/CoachPanel';
import {
  DirectionPad,
  loadSavedDirectionPadVisible,
  saveDirectionPadVisible,
} from './ui/DirectionPad';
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
import { downloadSolvedPoster } from './ui/PosterGenerator';
import { initPwaSupport } from './ui/pwaInstall';
import {
  SettingsModal,
  loadCameraRelativeKeyboard,
  loadCustomGamepadBindings,
  loadCustomKeyboardBindings,
  loadNotationDisplayMode,
  loadNumericNotationMap,
  loadStoredAppearance,
  saveCameraRelativeKeyboard,
  saveCustomGamepadBindings,
  saveCustomKeyboardBindings,
  saveNotationDisplayMode,
  saveNumericNotationMap,
  saveStoredAppearance,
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

/** 套用背景色彩漸層或自訂背景圖片（帶柔和暗角保護介面可讀性） */
function applyBackgroundAppearance(config: AppearanceConfig): void {
  if (config.bgImage) {
    document.body.style.backgroundImage = `linear-gradient(rgba(8, 12, 22, 0.36), rgba(8, 12, 22, 0.46)), url("${config.bgImage}")`;
    document.body.style.backgroundSize = 'cover';
    document.body.style.backgroundPosition = 'center';
    document.body.style.backgroundRepeat = 'no-repeat';
  } else {
    document.body.style.backgroundImage = `radial-gradient(ellipse 68% 60% at 50% 42%, ${config.bgCenter} 0%, ${config.bgEdge} 88%)`;
    document.body.style.backgroundSize = '';
    document.body.style.backgroundPosition = '';
    document.body.style.backgroundRepeat = '';
  }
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
  const directionPadRoot = document.getElementById('direction-pad');
  const coachPanelRoot = document.getElementById('coach-panel');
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
    !directionPadRoot ||
    !coachPanelRoot ||
    !celebrationCanvas
  ) {
    throw new Error('找不到必要的畫面容器元素');
  }

  if (!isWebGLAvailable()) {
    renderWebGLFallback(appRoot);
    return;
  }

  // 1. 場景、方位指示器、開局組裝動畫引擎與 Web Audio 磁力音效引擎
  const sceneManager = new SceneManager(sceneContainer);
  const gizmo = new OrientationGizmo(gizmoContainer);
  const soundEngine = new SoundEngine();
  const assemblyAnimator = new CubeAssemblyAnimator();

  type ScenePhase = 'cover' | 'assembling' | 'idle' | 'scrambling' | 'playing' | 'celebrating';
  let scenePhase: ScenePhase = 'cover';
  let lastInteractionMs = performance.now();
  let coverStartMs = performance.now();
  let lastCoverDemoMoveMs = performance.now();
  let coverDemoIdx = 0;
  let lastCoachStageId = '';
  let lastSolvedSummary: SolveSummary | null = null;
  let lastSolvedIsNewBest = false;
  let celebrationModalTimer: number | null = null;
  let celebrationSpinTimer: number | null = null;
  let pendingSolvedReveal: (() => void) | null = null;
  const COVER_DEMO_TOKENS = ['R', 'U', "R'", "U'", 'F', "F'", 'L', "L'"];

  // 2. 自由遊玩狀態、成績紀錄與無障礙偏好（localStorage 安全容錯）
  const gameSession = new GameSession(3);
  const moveHistory = new MoveHistory();
  const coachGuide = new CoachGuideTracker();
  coachGuide.setStyle(loadSavedCoachStyle());
  const pendingFreeMoveKinds: Array<'player' | 'undo'> = [];
  const celebrationEffect = new CelebrationEffect(celebrationCanvas);
  const netView = new NetView(netCardRoot, netSvgHost);
  let trialRecords: TrialRecord[] = loadStoredTrials();
  let colorblindMode = loadSavedColorblindMode();
  let celebrationEnabled = loadSavedCelebrationEnabled();
  let appearance: AppearanceConfig = loadStoredAppearance();
  soundEngine.configure({
    enabled: appearance.soundEnabled,
    volume: appearance.soundVolume,
    style: appearance.soundStyle,
    finish: appearance.surfaceFinish,
  });
  sceneManager.setAmbientDustColor(appearance.bgCenter);
  let cameraRelativeControls = loadCameraRelativeKeyboard();
  let currentCameraBasis: CameraCubeBasis = computeCameraCubeBasis(sceneManager.camera);
  let lastBasisKey = '';
  let customKbBindings: CustomKeyboardBindings = loadCustomKeyboardBindings();
  let customGpBindings: CustomGamepadBindings = loadCustomGamepadBindings();
  let isGamepadConnected = false;
  let lastGamepadLayerLabel = '';
  const initialKbMode = loadSavedKeyboardMode();
  let notationDisplayMode: NotationDisplayMode = loadNotationDisplayMode();
  let numericNotationMap: NumericNotationMap = loadNumericNotationMap();

  let freeCubeState = new CubeState(3);
  let activeCubeState: CubeState = freeCubeState;
  let rubiksMesh = new RubiksMesh(activeCubeState);
  rubiksMesh.applyAppearance(
    appearance.faceColors,
    appearance.faceImages,
    appearance.stickerImageMode,
    appearance.surfaceFinish,
  );
  rubiksMesh.setColorblindMode(colorblindMode);
  gizmo.setFaceColors(appearance.faceColors, activeCubeState);
  netView.setFaceColors(appearance.faceColors);
  netView.setColorblind(colorblindMode);
  netView.setVisible(loadSavedNetVisible(), activeCubeState);
  applyBackgroundAppearance(appearance);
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
  let coachPanel: CoachPanel;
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

  const renderCoachView = (): void => {
    coachPanel.render(
      coachGuide.getSnapshot(freeCubeState),
      freeCubeState,
      gameSession.getPhase() === 'SCRAMBLING',
    );
  };

  /** 全站記號顯示格式變更時，一次同步打亂列、歷史列、完成彈窗、教學面板與即時提醒 */
  const syncAllNotationDisplays = (): void => {
    hud.setNotationFormatter((seq) =>
      formatDisplaySequence(seq, notationDisplayMode, numericNotationMap),
    );
    syncHistoryHud(freeCubeState.isSolved());
    formulaPanel.render();
    renderCoachView();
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
    rubiksMesh.setTeachingNextMoveArc(nextCmd);
  };

  const createFreeQueue = (state: CubeState): MoveQueue =>
    new MoveQueue(state, {
      animate: (command, affectedCubieIds, onComplete, durationMs) => {
        if (scenePhase !== 'cover') {
          soundEngine.playMove({
            isDouble: command.turns === 2,
            isScramble: gameSession.getPhase() === 'SCRAMBLING',
          });
        }
        rubiksMesh.animateMove(command, affectedCubieIds, onComplete, durationMs);
      },
      onAbortActiveAnimation: () => {
        rubiksMesh.finishActiveAnimationImmediately();
      },
      onMoveSettled: (command, currentState, flushing) => {
        if (!flushing) {
          rubiksMesh.syncFromState(currentState);
          gizmo.syncFromState(currentState);
          netView.render(currentState);
          syncFacingBadge(true);
        }
        if (scenePhase === 'cover' || gameSession.getPhase() === 'SCRAMBLING') {
          return;
        }
        const moveKind = pendingFreeMoveKinds.shift() ?? 'player';
        const guideSnap =
          moveKind === 'undo'
            ? coachGuide.onUndoMove(command, currentState)
            : coachGuide.onPlayerMove(command, currentState);
        if (!flushing) {
          coachPanel.render(guideSnap, currentState, false);
          // 偵測即時公式提醒階段推進（例如十字完成、第一層完成），播放木琴上行提示音
          const nextStage = guideSnap.advice.stageId;
          if (
            moveKind === 'player' &&
            lastCoachStageId &&
            lastCoachStageId !== nextStage &&
            nextStage !== 'SOLVED'
          ) {
            soundEngine.playCoachStageUp();
          }
          lastCoachStageId = nextStage;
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
          lastSolvedSummary = summary;
          lastSolvedIsNewBest = isNewBest;

          const bestMs = computeBestMs(trialRecords, summary.size);
          const ao5Ms = computeAoN(trialRecords, summary.size, 5);

          hud.syncSession(gameSession.getSnapshot(performance.now()));

          // 模組五：三段式破關慶祝演出（0s 掃光＋琶音＋計時彈跳 → 0.15s 跳躍自轉＋彩帶爆發 → 0.75s 彈出 SOLVED 結算卡）
          const revealSolvedModal = (): void => {
            if (celebrationModalTimer !== null) {
              window.clearTimeout(celebrationModalTimer);
              celebrationModalTimer = null;
            }
            if (celebrationSpinTimer !== null) {
              window.clearTimeout(celebrationSpinTimer);
              celebrationSpinTimer = null;
            }
            pendingSolvedReveal = null;
            scenePhase = 'idle';
            hud.showSolvedModal(summary, { isNewBest, bestMs, ao5Ms });
          };

          soundEngine.playSolvedFanfare(isNewBest);
          hud.triggerTimerSolvedPop();

          if (celebrationEnabled && !prefersReducedMotion()) {
            scenePhase = 'celebrating';
            pendingSolvedReveal = revealSolvedModal;
            rubiksMesh.triggerSheenSweep(isNewBest ? 0xfef08a : 0x6ee7b7, 650);
            celebrationSpinTimer = window.setTimeout(() => {
              celebrationSpinTimer = null;
              rubiksMesh.playCelebrationSpin(1150, 0.3);
              celebrationEffect.trigger({
                colors: Object.values(appearance.faceColors),
                isNewBest,
              });
            }, 150);
            celebrationModalTimer = window.setTimeout(revealSolvedModal, 750);
          } else {
            revealSolvedModal();
          }
        } else if (!flushing) {
          gamepadController.vibrate('snap');
        }
      },
      onQueueDrained: (currentState) => {
        rubiksMesh.syncFromState(currentState);
        gizmo.syncFromState(currentState);
        netView.render(currentState);
        syncFacingBadge(true);
        if (scenePhase === 'cover') return;
        if (gameSession.getPhase() === 'SCRAMBLING') {
          gameSession.finishScramble();
          scenePhase = 'idle';
          pendingFreeMoveKinds.length = 0;
          coachGuide.syncFromScratch(currentState);
          lastCoachStageId = coachGuide.getSnapshot(currentState).advice.stageId;
          syncHistoryHud(currentState.isSolved());
          hud.syncSession(gameSession.getSnapshot(performance.now()));
        }
        renderCoachView();
      },
    });

  const createTeachingQueue = (state: CubeState): MoveQueue =>
    new MoveQueue(state, {
      animate: (command, affectedCubieIds, onComplete, durationMs) => {
        soundEngine.playMove({ isDouble: command.turns === 2, isScramble: false });
        if (command.layers.length < state.size && command.layers.length > 0) {
          rubiksMesh.showTurnArc(
            command.axis,
            command.layers[0],
            command.direction,
            0xfbbf24,
            420,
            command.turns,
          );
        }
        rubiksMesh.animateMove(command, affectedCubieIds, onComplete, durationMs);
      },
      onAbortActiveAnimation: () => {
        rubiksMesh.finishActiveAnimationImmediately();
      },
      onMoveSettled: (_command, currentState) => {
        rubiksMesh.syncFromState(currentState);
        gizmo.syncFromState(currentState);
        netView.render(currentState);
        syncFacingBadge(true);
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
      rubiksMesh.applyAppearance(
        appearance.faceColors,
        appearance.faceImages,
        appearance.stickerImageMode,
        appearance.surfaceFinish,
      );
      rubiksMesh.setColorblindMode(colorblindMode);
      sceneManager.add(rubiksMesh.group);
    } else {
      rubiksMesh.finishActiveAnimationImmediately();
      rubiksMesh.syncFromState(state);
    }
    gizmo.syncFromState(state);
    netView.render(state);
    if (hud) syncFacingBadge(true);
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

  const enterTeachingMode = (targetFormula?: Formula): void => {
    if (teachingActive) {
      if (targetFormula) {
        formulaPanel.setActiveLevel(targetFormula.level);
        formulaPanel.clearFollowFeedback();
        loadTeachingFormula(targetFormula);
      }
      return;
    }

    dragController.cancelActiveDrag();
    freeQueue.clearAll();

    // 若自由遊玩正在計時，自動暫停以保護自由紀錄不被污染
    if (gameSession.getPhase() === 'SOLVING') {
      gameSession.pause(performance.now());
    }

    teachingActive = true;
    hud.setTeachingModeActive(true);
    const initialFormula =
      targetFormula ?? trainer.getFormula() ?? trainer.getRecommendedNext(FORMULAS) ?? FORMULAS[0];
    formulaPanel.setActiveLevel(initialFormula.level);
    formulaPanel.open();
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
    renderCoachView();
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

      case 'half_turn_progress': {
        const displayExpected = formatDisplayToken(
          evalRes.expectedNotation,
          notationDisplayMode,
          numericNotationMap,
        );
        formulaPanel.setFollowFeedback(`再轉一次完成 ${displayExpected}（1/2）`);
        activeQueue.enqueue(command, { durationMs: 130 });
        break;
      }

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
        soundEngine.playCoachError();
        gamepadController.vibrate('error');
        formulaPanel.setFollowFeedback(null);
        activeQueue.enqueue(command, { durationMs: 140 });
        break;

      case 'blocked_by_mistake':
        soundEngine.playCoachError();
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

  /** 啟動開局／切換階數魔術方塊組裝動畫（支援雙模式、reduced-motion 降級、一鍵跳過與強制精準歸位） */
  const runAssemblySequence = (fast: boolean, onDone?: () => void): void => {
    assemblyAnimator.cancel();
    dragController.cancelActiveDrag();
    rubiksMesh.finishActiveAnimationImmediately();
    rubiksMesh.setVisualPose(0, 0);
    rubiksMesh.syncFromState(activeCubeState);

    if (appearance.assemblyStyle === 'off') {
      scenePhase = 'idle';
      onDone?.();
      return;
    }

    scenePhase = 'assembling';
    hud.setAssemblySkipVisible(!fast);
    const entries = rubiksMesh.getAssemblyEntries(activeCubeState);
    assemblyAnimator.start({
      style: appearance.assemblyStyle,
      rootGroup: rubiksMesh.group,
      state: activeCubeState,
      entries,
      fast,
      reducedMotion: prefersReducedMotion(),
      callbacks: {
        onTick: (p) => soundEngine.playAssemblyTick(p),
        onLockComplete: () => {
          soundEngine.playAssemblyLock();
          rubiksMesh.triggerSheenSweep(0x7dd3fc, 480);
        },
        onFinished: () => {
          hud.setAssemblySkipVisible(false);
          rubiksMesh.syncFromState(activeCubeState);
          gizmo.syncFromState(activeCubeState);
          scenePhase = 'idle';
          lastInteractionMs = performance.now();
          onDone?.();
        },
      },
    });
  };

  // ==================== 自由遊玩控制邏輯 ====================
  const rebuildForSize = (nextSize: CubeSize): void => {
    recordAbortedIfSolving();
    celebrationEffect.stop();
    assemblyAnimator.cancel();
    dragController.cancelActiveDrag();
    freeQueue.clearAll();
    pendingFreeMoveKinds.length = 0;
    moveHistory.clear();

    soundEngine.playSizeSwitch(nextSize);

    freeCubeState = new CubeState(nextSize);
    mountStateToMesh(freeCubeState);
    freeQueue = createFreeQueue(freeCubeState);
    activeQueue = freeQueue;

    gameSession.reset(nextSize);
    coachGuide.syncFromScratch(freeCubeState);
    lastCoachStageId = coachGuide.getSnapshot(freeCubeState).advice.stageId;
    const clampedDepth = keyboardMapper.setLayerDepth(
      keyboardMapper.getLayerDepth(),
      keyboardMapper.getLayerWide(),
    );
    hud.syncKeyboardStatus(
      keyboardMapper.getMode(),
      clampedDepth,
      nextSize,
      keyboardMapper.getLayerWide(),
    );
    gamepadController.syncForSize();
    syncHistoryHud(true);
    hud.syncSession(gameSession.getSnapshot(performance.now()));
    renderCoachView();
    // 階數切換重用組裝動畫快速版（約 0.65s）
    runAssemblySequence(true);
  };

  const executeReset = (): void => {
    recordAbortedIfSolving();
    celebrationEffect.stop();
    dragController.cancelActiveDrag();
    freeQueue.clearAll();
    pendingFreeMoveKinds.length = 0;
    moveHistory.clear();

    freeCubeState.reset();
    rubiksMesh.finishActiveAnimationImmediately();
    rubiksMesh.syncFromState(freeCubeState);
    gizmo.syncFromState(freeCubeState);
    netView.render(freeCubeState);
    syncFacingBadge(true);

    gameSession.reset(freeCubeState.size);
    coachGuide.syncFromScratch(freeCubeState);
    syncHistoryHud(true);
    hud.syncSession(gameSession.getSnapshot(performance.now()));
    renderCoachView();
  };

  const executeScramble = (): void => {
    recordAbortedIfSolving();
    celebrationEffect.stop();
    dragController.cancelActiveDrag();
    freeQueue.clearAll();
    pendingFreeMoveKinds.length = 0;
    moveHistory.clear();

    freeCubeState.reset();
    rubiksMesh.finishActiveAnimationImmediately();
    rubiksMesh.syncFromState(freeCubeState);
    gizmo.syncFromState(freeCubeState);
    syncFacingBadge(true);

    const { commands, notation } = generateScramble(freeCubeState.size);
    moveHistory.pushScrambleMoves(commands);
    gameSession.startScramble(notation, commands.length);
    syncHistoryHud(false);
    hud.syncSession(gameSession.getSnapshot(performance.now()));
    // 打亂開始瞬間立刻將即時公式提醒切換為「打亂中」，避免殘留「已完成 100%」
    renderCoachView();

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
    if (scenePhase === 'cover' || scenePhase === 'assembling' || scenePhase === 'celebrating') {
      return false;
    }
    if (hud.isBlockingModalOpen()) return false;
    if (teachingActive) {
      return trainer.getMode() === 'follow' && !activeQueue.isBusy;
    }
    const phase = gameSession.getPhase();
    return phase !== 'SCRAMBLING' && phase !== 'PAUSED';
  };

  const handlePlayerMove = (command: MoveCommand, source: InputSource): void => {
    soundEngine.unlock();
    lastInteractionMs = performance.now();
    rubiksMesh.stopCelebrationSpin();
    rubiksMesh.setVisualPose(0, 0);
    if (teachingActive) {
      handleTeachingFollowMove(command);
      return;
    }

    hud.markFirstInteractionDone();
    const now = performance.now();
    const wasReady = gameSession.getPhase() === 'READY';
    moveHistory.pushPlayerMove(command);
    const counted = gameSession.onPlayerMoveStarted(command, now, source);
    if (wasReady && counted) {
      soundEngine.playTimerStart();
      scenePhase = 'playing';
    }
    hud.syncSession(gameSession.getSnapshot(now));
    syncHistoryHud(freeCubeState.isSolved());
    pendingFreeMoveKinds.push('player');
    freeQueue.enqueue(command);
  };

  const handleUndo = (): void => {
    soundEngine.unlock();
    lastInteractionMs = performance.now();
    if (teachingActive) {
      // 教學跟隨模式有錯步時，Ctrl+Z / Backspace 亦支援一鍵復原錯步
      if (trainer.getMode() === 'follow' && trainer.getMistake() && !activeQueue.isBusy) {
        const undo = trainer.consumeMistakeUndo();
        if (undo) {
          soundEngine.playUndoRedo(true);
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

    soundEngine.playUndoRedo(true);
    gameSession.markAssisted();
    hud.syncSession(gameSession.getSnapshot(performance.now()));
    syncHistoryHud(freeCubeState.isSolved());
    pendingFreeMoveKinds.push('undo');
    freeQueue.enqueue(undone.inverseCommand, { durationMs: 115 });
  };

  const handleRedo = (): void => {
    soundEngine.unlock();
    lastInteractionMs = performance.now();
    if (teachingActive || !canPlayerTurnCube() || dragController.isDragging) return;
    const redone = moveHistory.popRedo();
    if (!redone) return;

    soundEngine.playUndoRedo(false);
    gameSession.markAssisted();
    hud.syncSession(gameSession.getSnapshot(performance.now()));
    syncHistoryHud(freeCubeState.isSolved());
    pendingFreeMoveKinds.push('player');
    freeQueue.enqueue(redone.command, { durationMs: 115 });
  };

  const handleToggleKeyboardMode = (): void => {
    const cur = keyboardMapper.getMode();
    const nextMode: KeyboardMode =
      cur === 'notation' ? 'speed' : cur === 'speed' ? 'custom' : 'notation';
    keyboardMapper.setMode(nextMode);
    saveKeyboardMode(nextMode);
    hud.syncKeyboardStatus(
      nextMode,
      keyboardMapper.getLayerDepth(),
      activeCubeState.size,
      keyboardMapper.getLayerWide(),
    );
    renderCoachView();
    formulaPanel.render();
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

  const directionPad = new DirectionPad(directionPadRoot, (dirId) => {
    if (!canPlayerTurnCube() || dragController.isDragging) return;
    const cmd = resolveIntuitiveMove(dirId, currentCameraBasis, activeCubeState.size);
    handlePlayerMove(cmd, 'mouse');
  });
  directionPad.setVisible(loadSavedDirectionPadVisible());

  const handleToggleDirPad = (): void => {
    const next = !directionPad.isVisible();
    saveDirectionPadVisible(next);
    directionPad.setVisible(next);
    hud.syncDirPadButton(next);
  };

  const handleToggleCoach = (): void => {
    const next = !coachPanel.isVisible();
    saveCoachVisible(next);
    coachPanel.setVisible(
      next,
      coachGuide.getSnapshot(freeCubeState),
      freeCubeState,
      gameSession.getPhase() === 'SCRAMBLING',
    );
    hud.syncCoachButton(next);
  };

  const getControlHintContext = () => {
    const gpPreset = gamepadController
      ? gamepadController.getCurrentLayerPreset()
      : { depth: 1, wide: false, label: '1（外層）' };
    return {
      gamepadConnected: isGamepadConnected,
      gamepadBindings: customGpBindings,
      gamepadDepth: gpPreset.depth,
      gamepadWide: gpPreset.wide,
      keyboardMode: keyboardMapper ? keyboardMapper.getMode() : initialKbMode,
      keyboardDepth: keyboardMapper ? keyboardMapper.getLayerDepth() : 1,
      keyboardWide: keyboardMapper ? keyboardMapper.getLayerWide() : false,
      keyboardCycleKeyLabel: formatKeyCodeLabel(customKbBindings.cycleLayer),
      keyboardBindings: customKbBindings,
      onSyncLayerForMove: (depth: number, wide: boolean) => {
        if (gamepadController) {
          gamepadController.setLayerPreset(depth, wide);
        }
        if (keyboardMapper) {
          const clamped = keyboardMapper.setLayerDepth(depth, wide);
          hud.syncKeyboardStatus(
            keyboardMapper.getMode(),
            clamped,
            activeCubeState.size,
            keyboardMapper.getLayerWide(),
          );
        }
        renderCoachView();
        formulaPanel.render();
      },
    };
  };

  coachPanel = new CoachPanel(coachPanelRoot, {
    getCoachStyle: () => coachGuide.getStyle(),
    onCoachStyleChange: (style) => {
      saveCoachStyle(style);
      coachGuide.setStyle(style, freeCubeState);
      renderCoachView();
    },
    getNotationDisplayMode: () => notationDisplayMode,
    getNumericNotationMap: () => numericNotationMap,
    getCameraRelativeContext: () => ({
      enabled: cameraRelativeControls,
      basis: currentCameraBasis,
    }),
    getControlHintContext,
    onNotationDisplayModeChange: (mode) => {
      notationDisplayMode = mode;
      saveNotationDisplayMode(mode);
      syncAllNotationDisplays();
    },
    onOpenFormulaInTrainer: (formula) => {
      enterTeachingMode(formula);
    },
    onUndoMistake: handleUndo,
    onReplanGuide: () => {
      coachGuide.syncFromScratch(freeCubeState);
      renderCoachView();
    },
    onClose: () => {
      saveCoachVisible(false);
      coachPanel.setVisible(false);
      hud.syncCoachButton(false);
    },
  });
  coachGuide.syncFromScratch(freeCubeState);
  coachPanel.setVisible(loadSavedCoachVisible(), coachGuide.getSnapshot(freeCubeState), freeCubeState);

  const basisKey = (b: CameraCubeBasis): string =>
    `${b.viewFront.join(',')}|${b.viewUp.join(',')}|${b.viewRight.join(',')}`;

  const syncFacingBadge = (force = false): void => {
    const nextBasis = computeCameraCubeBasis(sceneManager.camera, currentCameraBasis);
    const key = basisKey(nextBasis);
    if (!force && key === lastBasisKey) return;
    currentCameraBasis = nextBasis;
    lastBasisKey = key;
    hud.syncCameraRelative(
      cameraRelativeControls,
      currentCameraBasis,
      appearance.faceColors,
      activeCubeState,
    );
    if (!teachingActive && coachPanel) {
      renderCoachView();
    }
  };

  const applyNewAppearance = (next: AppearanceConfig): void => {
    appearance = next;
    const saved = saveStoredAppearance(next);
    if (!saved) {
      hud.showToast('圖片較大，本次會話已套用但超出瀏覽器儲存上限');
    }
    rubiksMesh.applyAppearance(
      next.faceColors,
      next.faceImages,
      next.stickerImageMode,
      next.surfaceFinish,
    );
    soundEngine.configure({
      enabled: next.soundEnabled,
      volume: next.soundVolume,
      style: next.soundStyle,
      finish: next.surfaceFinish,
    });
    hud.syncSoundButton(next.soundEnabled);
    gizmo.setFaceColors(next.faceColors, activeCubeState);
    netView.setFaceColors(next.faceColors, activeCubeState);
    applyBackgroundAppearance(next);
    sceneManager.setAmbientDustColor(next.bgCenter);
    syncFacingBadge(true);
  };

  const handleToggleSound = (): void => {
    soundEngine.unlock();
    const nextEnabled = !appearance.soundEnabled;
    applyNewAppearance({ ...appearance, soundEnabled: nextEnabled });
    if (nextEnabled) {
      soundEngine.playMove({ isDouble: false, isScramble: false });
    }
  };

  const handleDownloadPoster = (): void => {
    if (!lastSolvedSummary) return;
    const ok = downloadSolvedPoster({
      webglCanvas: sceneManager.renderer.domElement,
      renderFreshFrame: () => sceneManager.renderNow(),
      summary: lastSolvedSummary,
      formattedScramble: formatDisplaySequence(
        lastSolvedSummary.scrambleNotation,
        notationDisplayMode,
        numericNotationMap,
      ),
      isNewBest: lastSolvedIsNewBest,
      bgCenter: appearance.bgCenter,
      bgEdge: appearance.bgEdge,
    });
    if (ok) {
      hud.showToast('戰績海報 PNG 已下載完成！');
    }
  };

  /** 封面點擊入口：一鏡到底運鏡推軌 → 條狀／磁吸開局組裝動畫 → HUD 錯峰進場 → 接續動作 */
  const handleWelcomeEnter = (action: 'play' | 'formula' | 'free'): void => {
    soundEngine.unlock();
    if (scenePhase !== 'cover') return;

    // 清除封面展示期間的演示轉動並歸回完整還原狀態
    freeQueue.clearAll();
    freeCubeState.reset();
    rubiksMesh.finishActiveAnimationImmediately();
    rubiksMesh.setVisualPose(0, 0);
    rubiksMesh.syncFromState(freeCubeState);
    gizmo.syncFromState(freeCubeState);
    netView.render(freeCubeState);

    hud.closeWelcome();
    sceneManager.glideToGameplayView(450);

    const onEntryDone = (): void => {
      hud.playHudStaggerEntrance();
      syncFacingBadge(true);
      if (action === 'play') {
        executeScramble();
      } else if (action === 'formula') {
        enterTeachingMode();
      }
    };

    if (appearance.assemblyStyle === 'off') {
      scenePhase = 'idle';
      onEntryDone();
      return;
    }

    scenePhase = 'assembling';
    window.setTimeout(() => {
      runAssemblySequence(false, onEntryDone);
    }, 80);
  };

  const handleToggleCameraRelative = (): void => {
    cameraRelativeControls = !cameraRelativeControls;
    saveCameraRelativeKeyboard(cameraRelativeControls);
    syncFacingBadge(true);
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
    onToggleCoach: handleToggleCoach,
    onToggleDirPad: handleToggleDirPad,
    onToggleNet: handleToggleNet,
    onStatsClick: () => statsModal.open(freeCubeState.size),
    onSettingsClick: () => settingsModal.open('appearance'),
    onToggleColorblind: handleToggleColorblind,
    onToggleSound: handleToggleSound,
    onDownloadPoster: handleDownloadPoster,
    onWelcomeEnter: handleWelcomeEnter,
    onUndoClick: handleUndo,
    onRedoClick: handleRedo,
    onResetClick: handleResetAction,
    onResumeClick: handleTogglePause,
    onToggleKeyboardMode: handleToggleKeyboardMode,
    onToggleCameraRelative: handleToggleCameraRelative,
    onToggleBottomView: handleToggleBottomView,
    onFlipCubeUpsideDown: handleFlipCubeUpsideDown,
    onResetCameraView: handleResetCameraView,
  });

  settingsModal = new SettingsModal(settingsModalRoot, {
    getAppearance: () => appearance,
    onAppearanceChange: applyNewAppearance,
    onPreviewAssembly: () => {
      soundEngine.unlock();
      if (teachingActive) exitTeachingMode();
      runAssemblySequence(false);
    },
    onPreviewSound: () => {
      soundEngine.unlock();
      soundEngine.playMove({ isDouble: false, isScramble: false });
    },
    getCameraRelativeKeyboard: () => cameraRelativeControls,
    onCameraRelativeKeyboardChange: (enabled) => {
      cameraRelativeControls = enabled;
      saveCameraRelativeKeyboard(enabled);
      syncFacingBadge(true);
    },
    getKeyboardMode: () => keyboardMapper.getMode(),
    onKeyboardModeChange: (mode) => {
      keyboardMapper.setMode(mode);
      saveKeyboardMode(mode);
      hud.syncKeyboardStatus(
        mode,
        keyboardMapper.getLayerDepth(),
        activeCubeState.size,
        keyboardMapper.getLayerWide(),
      );
      renderCoachView();
      formulaPanel.render();
    },
    getKeyboardBindings: () => customKbBindings,
    onKeyboardBindingsChange: (bindings) => {
      customKbBindings = bindings;
      saveCustomKeyboardBindings(bindings);
      keyboardMapper.setCustomBindings(bindings);
      renderCoachView();
      formulaPanel.render();
    },
    setKeyboardSuspended: (s) => keyboardMapper.setSuspended(s),
    getGamepadBindings: () => customGpBindings,
    onGamepadBindingsChange: (bindings) => {
      customGpBindings = bindings;
      saveCustomGamepadBindings(bindings);
      gamepadController.setCustomBindings(bindings);
      renderCoachView();
      formulaPanel.render();
    },
    setGamepadCapture: (cb) => gamepadController.setButtonCapture(cb),
    getGamepadDiagnostics: () => gamepadController.getDiagnosticSnapshot(),
    onTestRumble: () => gamepadController.vibrate('solved'),
    getNotationDisplayMode: () => notationDisplayMode,
    onNotationDisplayModeChange: (mode) => {
      notationDisplayMode = mode;
      saveNotationDisplayMode(mode);
      syncAllNotationDisplays();
    },
    getNumericNotationMap: () => numericNotationMap,
    onNumericNotationMapChange: (map) => {
      numericNotationMap = map;
      saveNumericNotationMap(map);
      syncAllNotationDisplays();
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
    getControlHintContext,
    onNotationDisplayModeChange: (mode) => {
      notationDisplayMode = mode;
      saveNotationDisplayMode(mode);
      syncAllNotationDisplays();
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
  keyboardMapper = new KeyboardMapper({
    getSize: () => activeCubeState.size,
    onMove: (cmd) => {
      const finalCmd = cameraRelativeControls
        ? remapMoveToCameraBasis(cmd, currentCameraBasis, activeCubeState.size)
        : cmd;
      handlePlayerMove(finalCmd, 'keyboard');
    },
    canAcceptMove: () => canPlayerTurnCube() && !dragController.isDragging,
    onScramble: () => {
      soundEngine.unlock();
      if (assemblyAnimator.isRunning) {
        assemblyAnimator.skip();
        return;
      }
      if (pendingSolvedReveal) {
        pendingSolvedReveal();
        return;
      }
      if (scenePhase === 'cover') {
        handleWelcomeEnter('play');
        return;
      }
      handleScrambleAction();
    },
    onPause: handleTogglePause,
    onUndo: handleUndo,
    onRedo: handleRedo,
    onResetCube: handleResetAction,
    onToggleBottomView: handleToggleBottomView,
    onResetCamera: handleResetCameraView,
    onToggleCoach: handleToggleCoach,
    onToggleNet: handleToggleNet,
    onToggleDirPad: handleToggleDirPad,
    onLayerDepthChange: (depth, wide) => {
      hud.syncKeyboardStatus(
        keyboardMapper.getMode(),
        depth,
        activeCubeState.size,
        Boolean(wide),
      );
      renderCoachView();
      formulaPanel.render();
    },
    onEscape: () => {
      if (assemblyAnimator.isRunning) {
        assemblyAnimator.skip();
        return;
      }
      if (pendingSolvedReveal) {
        pendingSolvedReveal();
        return;
      }
      if (scenePhase === 'cover') {
        handleWelcomeEnter('free');
        return;
      }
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
    onMove: (cmd) => {
      // 全面套用「面向自己（最大面積正面）」換算：轉到哪一面，△/✕/□/○/R1/L1 就轉眼前對應面
      const finalCmd = cameraRelativeControls
        ? remapMoveToCameraBasis(cmd, currentCameraBasis, activeCubeState.size)
        : cmd;
      handlePlayerMove(finalCmd, 'gamepad');
    },
    onScramble: handleScrambleAction,
    onUndo: handleUndo,
    onRedo: handleRedo,
    onOrbit: (dAzimuth, dPolar) => {
      if (!dragController.isDragging) {
        sceneManager.orbitBy(dAzimuth, dPolar);
      }
    },
    onZoom: (dDist) => sceneManager.zoomBy(dDist),
    onResetCamera: handleResetCameraView,
    onFlipBottomView: handleToggleBottomView,
    onToggleCoach: handleToggleCoach,
    onToggleNet: handleToggleNet,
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
    onStatusChange: (status) => {
      const prevConnected = isGamepadConnected;
      const prevLayer = lastGamepadLayerLabel;
      isGamepadConnected = status.connected;
      lastGamepadLayerLabel = status.layerLabel;
      hud.syncGamepadStatus(status);
      if (prevConnected !== isGamepadConnected || prevLayer !== status.layerLabel) {
        renderCoachView();
        formulaPanel.render();
      }
    },
    onDisconnected: (name) => {
      // 手把斷線僅跳輕量提示，絕不中斷目前計時或遊戲（SPEC §12 第 5 輪）
      hud.showToast(`${name} 已斷線，可改用滑鼠或鍵盤繼續遊戲`);
    },
  });
  gamepadController.attach();

  // 組裝動畫或慶祝演出期間：點擊畫面任意處可立即跳過並精準歸位
  const handleStageSkipClick = (): void => {
    soundEngine.unlock();
    lastInteractionMs = performance.now();
    if (assemblyAnimator.isRunning) {
      assemblyAnimator.skip();
    } else if (pendingSolvedReveal) {
      pendingSolvedReveal();
    }
  };
  sceneContainer.addEventListener('pointerdown', handleStageSkipClick);
  document.getElementById('assembly-skip-hint')?.addEventListener('click', handleStageSkipClick);

  hud.syncColorblindButton(colorblindMode);
  hud.syncSoundButton(appearance.soundEnabled);
  hud.syncNetButton(netView.isVisible());
  hud.syncDirPadButton(directionPad.isVisible());
  hud.syncCoachButton(coachPanel.isVisible());
  hud.setNotationFormatter((seq) =>
    formatDisplaySequence(seq, notationDisplayMode, numericNotationMap),
  );
  hud.syncKeyboardStatus(
    initialKbMode,
    keyboardMapper.getLayerDepth(),
    activeCubeState.size,
    keyboardMapper.getLayerWide(),
  );
  syncFacingBadge(true);
  hud.syncSession(gameSession.getSnapshot(performance.now()));
  syncHistoryHud(true);
  renderCoachView();
  // 啟動活體封面展示模式（右側 3D 方塊自轉與每 3 秒單層演示）
  hud.setCoverMode(true);
  sceneManager.setCoverShowcaseView();
  coverStartMs = performance.now();
  lastCoverDemoMoveMs = coverStartMs;
  initPwaSupport(
    document.getElementById('btn-install-pwa') as HTMLButtonElement | null,
    (msg) => hud.showToast(msg),
  );

  // 7. 主渲染迴圈
  sceneManager.onFrame((now) => {
    syncFacingBadge(false);
    gamepadController.poll(now);
    settingsModal.updateLiveDiagnostics();

    if (assemblyAnimator.isRunning) {
      assemblyAnimator.update(now);
    } else if (scenePhase === 'cover' && !prefersReducedMotion()) {
      // 活體封面展示：慢速繞 Y 軸自轉（0.25 rad/s）＋輕微上下懸浮呼吸＋每 3.2 秒優雅單層演示
      const dtSec = (now - coverStartMs) / 1000;
      rubiksMesh.setVisualPose(Math.sin(dtSec * 1.6) * 0.08, dtSec * 0.25);
      if (now - lastCoverDemoMoveMs > 3200 && !freeQueue.isBusy && !rubiksMesh.isBusy) {
        lastCoverDemoMoveMs = now;
        const tok = COVER_DEMO_TOKENS[coverDemoIdx % COVER_DEMO_TOKENS.length];
        coverDemoIdx++;
        freeQueue.enqueue(parseMoveToken(tok, freeCubeState.size), { durationMs: 360 });
      }
    } else if (
      !prefersReducedMotion() &&
      scenePhase !== 'celebrating' &&
      !dragController.isDragging &&
      !activeQueue.isBusy &&
      !rubiksMesh.isBusy &&
      now - lastInteractionMs > 3000
    ) {
      // 超過 3 秒無操作：極輕微上下懸浮呼吸（週期約 4 秒）
      const idlePhase = ((now - lastInteractionMs - 3000) / 4000) * Math.PI * 2;
      rubiksMesh.setVisualPose(Math.sin(idlePhase) * 0.032, 0);
    }

    rubiksMesh.updateAnimation(now);
    gizmo.syncWithCamera(sceneManager.camera);
    if (!teachingActive && gameSession.getPhase() === 'SOLVING') {
      hud.updateTimer(gameSession.computeElapsedMs(now));
    }
  });

  sceneManager.start();
}

bootstrap();
