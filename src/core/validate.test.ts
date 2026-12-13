import { describe, expect, it } from 'vitest';
import { FORMULAS, getFormulasByLevel, type Formula } from './formulas';
import {
  computeTopFaceDiagram,
  getFormulaTargetCubieIds,
  validateAllFormulas,
  validateFormula,
} from './validate';

describe('formulas 公式庫與 validate.ts 正確性驗證', () => {
  it('L1=8、L2=16、L3=119（完整 41 F2L + 57 OLL + 21 PLL）、L4=9（4×4/5×5），合計 152 條且 ID 互不重複', () => {
    expect(getFormulasByLevel('L1')).toHaveLength(8);
    expect(getFormulasByLevel('L2')).toHaveLength(16);
    expect(getFormulasByLevel('L3')).toHaveLength(119);
    expect(getFormulasByLevel('L4')).toHaveLength(9);
    expect(FORMULAS).toHaveLength(152);

    const uniqueIds = new Set(FORMULAS.map((f) => f.id));
    expect(uniqueIds.size).toBe(FORMULAS.length);
  });

  it('公式庫全部 152 條公式皆通過 validateFormula 嚴格群論與效果驗證', () => {
    const results = validateAllFormulas(FORMULAS);
    const failed = results.filter((r) => !r.valid);

    if (failed.length > 0) {
      const detail = failed
        .map((r) => `${r.formulaId}: ${r.errors.join('；')}`)
        .join('\n');
      throw new Error(`以下公式未通過驗證：\n${detail}`);
    }

    for (const r of results) {
      expect(r.valid).toBe(true);
      expect(r.order).toBeGreaterThanOrEqual(2);
    }
  });

  it('驗證器能正確攔截宣稱錯誤或語法錯誤的公式', () => {
    const brokenPll: Formula = {
      id: 'bad-pll',
      name: '錯誤 PLL',
      level: 'L2',
      category: 'PLL',
      effectType: 'PLL_EDGE',
      moves: 'R U', // 會破壞 F2L 與頂面顏色
      description: '測試用錯誤公式',
      recognition: '無',
      size: 3,
    };

    const res = validateFormula(brokenPll);
    expect(res.valid).toBe(false);
    expect(res.errors.length).toBeGreaterThan(0);

    const badSyntax: Formula = {
      ...brokenPll,
      id: 'bad-syntax',
      moves: 'R Q Z9',
    };
    expect(validateFormula(badSyntax).valid).toBe(false);
  });

  it('每條公式皆可算出非空目標塊 IDs 與完整 3×3 頂面 2D 辨認圖', () => {
    for (const formula of FORMULAS) {
      const targets = getFormulaTargetCubieIds(formula);
      expect(targets.length).toBeGreaterThan(0);

      const diagram = computeTopFaceDiagram(formula);
      expect(diagram.topGrid).toHaveLength(formula.size);
      expect(diagram.topGrid[0]).toHaveLength(formula.size);
      expect(diagram.frontRow).toHaveLength(formula.size);
    }

    // 額外確認 2-look OLL 十字三條：Line / L 各自翻 2 條邊、Dot 必翻全部 4 條邊
    const countWhiteEdges = (id: string): number => {
      const f = FORMULAS.find((item) => item.id === id)!;
      const g = computeTopFaceDiagram(f).topGrid;
      const edges = [g[0][1], g[1][0], g[1][2], g[2][1]];
      return edges.filter((c) => c === 'white').length;
    };
    expect(countWhiteEdges('l2-oll-line')).toBe(2);
    expect(countWhiteEdges('l2-oll-lshape')).toBe(2);
    expect(countWhiteEdges('l2-oll-dot')).toBe(0);
  });
});
