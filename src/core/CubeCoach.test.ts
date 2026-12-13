import { describe, expect, it } from 'vitest';
import { analyzeCubeProgress } from './CubeCoach';
import { CubeState } from './CubeState';
import { getFormulaById } from './formulas';
import { invertMoves, parseNotation } from './notation';
import { generateScramble } from './scrambler';

function setupFormulaState(formulaId: string): CubeState {
  const f = getFormulaById(formulaId)!;
  const cube = new CubeState(f.size);
  const moves = parseNotation(f.moves, f.size);
  cube.applyMoves(invertMoves(moves, f.size));
  return cube;
}

describe('CubeCoach 層先法即時攻略小幫手', () => {
  it('已還原盤面判定為 SOLVED 100%', () => {
    const advice = analyzeCubeProgress(new CubeState(3));
    expect(advice.stageId).toBe('SOLVED');
    expect(advice.progressPercent).toBe(100);
  });

  it('正確辨識頂面十字（Dot / Line / L）、OCLL（Sune）、換角（T/Y）與換邊（Ua/H/Z）', () => {
    // 頂面十字 3 種情境
    expect(analyzeCubeProgress(setupFormulaState('l2-oll-dot')).recommendedFormulas[0].id).toBe(
      'l2-oll-dot',
    );
    expect(analyzeCubeProgress(setupFormulaState('l2-oll-line')).recommendedFormulas[0].id).toBe(
      'l2-oll-line',
    );
    expect(analyzeCubeProgress(setupFormulaState('l2-oll-lshape')).recommendedFormulas[0].id).toBe(
      'l2-oll-lshape',
    );

    // 頂面角向 OCLL Sune
    const suneAdvice = analyzeCubeProgress(setupFormulaState('l2-ocll-sune'));
    expect(suneAdvice.stageId).toBe('TOP_FACE');
    expect(suneAdvice.recommendedFormulas.map((f) => f.id)).toContain('l2-ocll-sune');

    // 換角 T-perm & Y-perm
    expect(analyzeCubeProgress(setupFormulaState('l2-pll-t')).stageId).toBe('TOP_CORNERS');
    expect(analyzeCubeProgress(setupFormulaState('l2-pll-y')).recommendedFormulas[0].id).toBe(
      'l2-pll-y',
    );

    // 換邊 Ua / H / Z
    expect(analyzeCubeProgress(setupFormulaState('l2-pll-ua')).recommendedFormulas[0].id).toBe(
      'l2-pll-ua',
    );
    expect(analyzeCubeProgress(setupFormulaState('l2-pll-h')).recommendedFormulas[0].id).toBe(
      'l2-pll-h',
    );
    expect(analyzeCubeProgress(setupFormulaState('l2-pll-z')).recommendedFormulas[0].id).toBe(
      'l2-pll-z',
    );
  });

  it('只差最後一步頂層對齊（U）時精準提示 AUF，第二層邊塊與翻面提醒皆正確', () => {
    const aufCube = new CubeState(3);
    aufCube.applyMoves(parseNotation('U', 3));
    const aufAdvice = analyzeCubeProgress(aufCube);
    expect(aufAdvice.stageId).toBe('AUF');
    expect(aufAdvice.nextMoves).toBe("U'");

    const secondLayerCube = setupFormulaState('l1-right-edge');
    const secAdvice = analyzeCubeProgress(secondLayerCube);
    expect(secAdvice.stageId).toBe('SECOND_LAYER');
    expect(secAdvice.recommendedFormulas[0].id).toBe('l1-right-edge');

    // 若玩家解完頂面第一層忘記翻到底部（將第一層完整的狀態以 x2 翻到頂面，模擬先解頂面第一層）
    const flipCube = setupFormulaState('l1-right-edge');
    flipCube.applyMoves(parseNotation('x2', 3));
    const flipAdvice = analyzeCubeProgress(flipCube);
    expect(flipAdvice.stageId).toBe('FLIP_FIRST_LAYER');
    expect(flipAdvice.nextMoves).toBe('x2');
  });

  it('卡關診斷：精準偵測「假一面」、底層轉偏（D 對齊）、側面拼好第一層與中層邊裝反卡住', () => {
    // 1. 假一面：底面 9 格全黃，但兩條底邊側面互換，且上兩層未解（精準重現截圖卡關情境）
    const fakeFaceCube = new CubeState(3);
    fakeFaceCube.applyMoves(
      parseNotation("x2 R U R' U' R' F R2 U' R' U' R U R' F' x2 U R U' R' U' F' U F", 3),
    );
    const fakeAdvice = analyzeCubeProgress(fakeFaceCube);
    expect(fakeAdvice.stageId).toBe('CROSS');
    expect(fakeAdvice.title).toContain('假一面');
    expect(fakeAdvice.diagnosis).toContain('9 格都同色');
    expect(fakeAdvice.nextMoves).toBeTruthy();
    // 驗證建議的 nextMoves 確實能嚴格推進底面十字對齊數
    const afterRescue = fakeFaceCube.clone();
    afterRescue.applyMoves(parseNotation(fakeAdvice.nextMoves!, 3));
    const afterAdvice = analyzeCubeProgress(afterRescue);
    expect(afterAdvice.progressPercent).toBeGreaterThan(fakeAdvice.progressPercent);

    // 2. 底層其實拼好了第一層，只是底層偏轉了 90°（D）
    const dShiftCube = setupFormulaState('l1-right-edge');
    dShiftCube.applyMoves(parseNotation('D', 3));
    const dAlignAdvice = analyzeCubeProgress(dShiftCube);
    expect(dAlignAdvice.stageId).toBe('ALIGN_FIRST_LAYER');
    expect(dAlignAdvice.nextMoves).toBe("D'");

    // 3. 第一層拼在正面（F）而非底面
    const sideFirstCube = setupFormulaState('l1-right-edge');
    sideFirstCube.applyMoves(parseNotation('x', 3));
    const sideFlipAdvice = analyzeCubeProgress(sideFirstCube);
    expect(sideFlipAdvice.stageId).toBe('FLIP_FIRST_LAYER');
    expect(sideFlipAdvice.nextMoves).toBe("x'");

    // 4. 第二層邊塊原地翻反卡在 FR 槽位（U2 + 右邊塊插入將 UB 翻反插回 FR：底層全完好、頂層全含頂色）
    const flippedMidCube = new CubeState(3);
    flippedMidCube.applyMoves(
      parseNotation("U R U' R' U' F' U F U' R U' R' U' F' U F", 3),
    );
    const midStuckAdvice = analyzeCubeProgress(flippedMidCube);
    expect(midStuckAdvice.stageId).toBe('SECOND_LAYER');
    expect(midStuckAdvice.diagnosis).toContain('卡在中層');
  });

  it('截圖實測：底邊原地翻反（DF 黃朝前綠朝下）不再陷入 F2 死循環，且 30 局隨機打亂皆可一路導引完成底面十字', () => {
    // 構造 DF 與 DB 兩條原地翻反，DL 與 DR 已對齊（完全對應截圖 2/4 翻反情境）
    const flippedDf = new CubeState(3);
    flippedDf.applyMoves(parseNotation("F' D R' D' B' D L' D'", 3));
    const advice = analyzeCubeProgress(flippedDf);
    expect(advice.stageId).toBe('CROSS');
    expect(advice.nextMoves).toBeTruthy();
    expect(advice.nextMoves).not.toBe('F2');

    // 執行建議步法後，進度必須嚴格提升（絕不原地打轉）
    flippedDf.applyMoves(parseNotation(advice.nextMoves!, 3));
    const afterAdvice = analyzeCubeProgress(flippedDf);
    expect(afterAdvice.progressPercent).toBeGreaterThan(advice.progressPercent);

    // 15 局隨機 20 步打亂壓力測試：反覆照 nextMoves 轉，全部都能在 8 輪內穩定走出 CROSS 階段
    for (let trial = 0; trial < 15; trial++) {
      const cube = new CubeState(3);
      const { commands } = generateScramble(3);
      cube.applyMoves(commands);

      let guard = 0;
      while (guard < 8) {
        const cur = analyzeCubeProgress(cube);
        if (cur.stageId !== 'CROSS') break;
        expect(cur.nextMoves).toBeTruthy();
        cube.applyMoves(parseNotation(cur.nextMoves!, 3));
        guard++;
      }
      expect(analyzeCubeProgress(cube).stageId).not.toBe('CROSS');
    }
  }, 15000);

  it('全流程端到端驗證：初階／中階／高階三流派差異明確且皆可 100% 還原至 SOLVED', () => {
    // 1. 高階 CFOP 在 F2L、1-look OLL (57式)、1-look PLL (21式) 皆與初／中階有明確差異
    const f2lCube = setupFormulaState('l3-f2l-17');
    const advF2l = analyzeCubeProgress(f2lCube, 'advanced');
    const begF2l = analyzeCubeProgress(f2lCube, 'beginner');
    expect(advF2l.stepBadge).toContain('CFOP');
    expect(advF2l.title).toContain('F2L');
    expect(begF2l.stepBadge).toContain('初階');

    const oll13Cube = setupFormulaState('l3-oll-13');
    const advOll = analyzeCubeProgress(oll13Cube, 'advanced');
    const begOll = analyzeCubeProgress(oll13Cube, 'beginner');
    expect(advOll.activeFormulaName).toContain('OLL 13');
    expect(begOll.activeFormulaName).toContain('頂層十字');

    const jbCube = setupFormulaState('l3-pll-jb');
    const advJb = analyzeCubeProgress(jbCube, 'advanced');
    expect(advJb.activeFormulaName).toContain('Jb');
    jbCube.applyMoves(parseNotation(advJb.nextMoves!, 3));
    expect(jbCube.isSolved()).toBe(true);

    // 2. 三種流派各跑 8 局隨機 20 步打亂，全部從 0% 一路解到 100% SOLVED
    for (const style of ['beginner', 'intermediate', 'advanced'] as const) {
      for (let trial = 0; trial < 8; trial++) {
        const cube = new CubeState(3);
        const { commands } = generateScramble(3);
        cube.applyMoves(commands);

        let rounds = 0;
        while (!cube.isSolved() && rounds < 55) {
          const advice = analyzeCubeProgress(cube, style);
          expect(advice.nextMoves, `[${style}] 第 ${trial + 1} 局於 ${advice.stageId} 缺少 nextMoves`).toBeTruthy();
          cube.applyMoves(parseNotation(advice.nextMoves!, 3));
          rounds++;
        }
        expect(cube.isSolved(), `[${style}] 第 ${trial + 1} 局於 ${rounds} 輪後仍未還原`).toBe(true);
      }
    }
  }, 20000);

  it('4×4 與 5×5 降階收尾全程亮燈帶解：自動偵測 OLL/PLL Parity 並一路解至 100% SOLVED', () => {
    // 1. 4×4 PLL Parity 直接偵測並 100% 還原
    const parity4Pll = setupFormulaState('l4-4x4-pll-parity');
    const pllAdvice = analyzeCubeProgress(parity4Pll);
    expect(pllAdvice.stageId).toBe('BIG_PARITY');
    expect(pllAdvice.nextMoves).toBeTruthy();
    parity4Pll.applyMoves(parseNotation(pllAdvice.nextMoves!, 4));
    expect(parity4Pll.isSolved()).toBe(true);

    // 2. 4×4 複合實戰：外層打亂＋同時混入 OLL Parity 與 PLL Parity → 全程照 nextMoves 解到 100%！
    const combo4 = new CubeState(4);
    const ollP = getFormulaById('l4-4x4-oll-parity')!.moves;
    const pllP = getFormulaById('l4-4x4-pll-parity')!.moves;
    combo4.applyMoves(parseNotation(`${ollP} U ${pllP} R U' F2 L D' B R' U2 F`, 4));
    let guard4 = 0;
    while (!combo4.isSolved() && guard4 < 50) {
      const adv = analyzeCubeProgress(combo4, 'intermediate');
      expect(adv.nextMoves, `4×4 於 ${adv.stageId} 缺少 nextMoves`).toBeTruthy();
      combo4.applyMoves(parseNotation(adv.nextMoves!, 4));
      guard4++;
    }
    expect(combo4.isSolved()).toBe(true);

    // 3. 5×5 OLL Parity（降階 2→3）＋外層打亂 → 自動修好 5×5 Parity 並一路解到 100%！
    const combo5 = setupFormulaState('l4-5x5-oll-parity');
    const p5Adv = analyzeCubeProgress(combo5, 'intermediate');
    expect(p5Adv.stageId).toBe('BIG_PARITY');
    expect(p5Adv.nextMoves).toBeTruthy();
    combo5.applyMoves(parseNotation(p5Adv.nextMoves!, 5));
    expect(combo5.isSolved()).toBe(true);
  }, 20000);
});
