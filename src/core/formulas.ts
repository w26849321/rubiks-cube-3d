import type { CubeSize } from './types';

export type FormulaLevel = 'L1' | 'L2' | 'L3' | 'L4';

/**
 * 供 validate.ts 自動驗證宣稱效果之分類：
 * - F2L_INSERT：基礎槽位插入（非恆等且具合法有限階數）
 * - SECOND_LAYER_EDGE：中層邊塊插入（保留底層 y=-2 完全不動）
 * - OLL_CROSS：頂層十字（保留前兩層 F2L 不動，且翻轉頂層邊塊）
 * - OLL_OCLL：頂層角塊翻轉（保留 F2L 與頂層四邊朝向不動，僅翻轉頂層角塊）
 * - PLL_CORNER：頂層換角（保留 F2L 與頂面全同色，且置換頂層角塊）
 * - PLL_EDGE：頂層換邊（保留 F2L、頂面全同色與頂層四角不動，僅置換頂層邊塊）
 * - PARITY：高階 Parity（預留給 4×4 / 5×5 特殊情況）
 */
export type FormulaEffectType =
  | 'F2L_INSERT'
  | 'SECOND_LAYER_EDGE'
  | 'OLL_CROSS'
  | 'OLL_OCLL'
  | 'PLL_CORNER'
  | 'PLL_EDGE'
  | 'PARITY';

/** 公式資料結構（SPEC §7，禁止寫死在 UI 程式碼中） */
export interface Formula {
  readonly id: string;
  readonly name: string;
  readonly level: FormulaLevel;
  readonly category: string;
  readonly effectType: FormulaEffectType;
  readonly moves: string;
  readonly description: string;
  readonly recognition: string;
  readonly size: CubeSize;
}

/**
 * 核心公式庫資料陣列：
 * - L1 初學層先法（8 條）
 * - L2 4LLL 進階頂層（16 條：2-look OLL 3+7 條、2-look PLL 2+4 條）
 * 每一條皆須通過 src/core/validate.ts 群論與效果驗證。
 */
export const FORMULAS: readonly Formula[] = [
  // ==================== L1 初學層先法（8 條） ====================
  {
    id: 'l1-right-insert',
    name: '右手插入',
    level: 'L1',
    category: 'LBL-底層角塊',
    effectType: 'F2L_INSERT',
    moves: "U R U' R'",
    description: '將頂層前右上方角塊以右手節奏插入底層右前槽位。',
    recognition: '目標底層角塊位於頂層右前（UFR）正上方，重複使用即可歸位。',
    size: 3,
  },
  {
    id: 'l1-left-insert',
    name: '左手插入',
    level: 'L1',
    category: 'LBL-底層角塊',
    effectType: 'F2L_INSERT',
    moves: "U' L' U L",
    description: '將頂層前左上方角塊以左手鏡像節奏插入底層左前槽位。',
    recognition: '目標底層角塊位於頂層左前（UFL）正上方，與右手插入左右對稱。',
    size: 3,
  },
  {
    id: 'l1-right-edge',
    name: '右邊塊插入',
    level: 'L1',
    category: 'LBL-中層邊塊',
    effectType: 'SECOND_LAYER_EDGE',
    moves: "U R U' R' U' F' U F",
    description: '不破壞底層，將頂層前緣邊塊安全送入中層右前（FR）位置。',
    recognition: '頂層前邊塊正面色與前面中心對齊，且頂面色與右面中心同色。',
    size: 3,
  },
  {
    id: 'l1-left-edge',
    name: '左邊塊插入',
    level: 'L1',
    category: 'LBL-中層邊塊',
    effectType: 'SECOND_LAYER_EDGE',
    moves: "U' L' U L U F U' F'",
    description: '不破壞底層，將頂層前緣邊塊安全送入中層左前（FL）位置。',
    recognition: '頂層前邊塊正面色與前面中心對齊，且頂面色與左面中心同色。',
    size: 3,
  },
  {
    id: 'l1-yellow-cross',
    name: '頂層十字（拐角）',
    level: 'L1',
    category: 'LBL-頂層十字',
    effectType: 'OLL_CROSS',
    moves: "F U R U' R' F'",
    description: '保持前兩層完整，將頂層小拐角（9 點鐘）翻出完整十字。',
    recognition: '觀察頂面已朝上的兩條邊塊呈 90° 拐角，置於左方與後方（9 點鐘）。',
    size: 3,
  },
  {
    id: 'l1-sune',
    name: 'Sune（小魚）',
    level: 'L1',
    category: 'LBL-頂層角方向',
    effectType: 'OLL_OCLL',
    moves: "R U R' U R U2 R'",
    description: '保持前兩層與頂層十字不變，一次翻正三個頂層角塊朝向。',
    recognition: '頂面已有十字且僅左前角（UFL）朝上，前右角（UFR）頂色朝向正面。',
    size: 3,
  },
  {
    id: 'l1-corner-3cycle',
    name: '角塊三循環（Aa）',
    level: 'L1',
    category: 'LBL-頂層角位置',
    effectType: 'PLL_CORNER',
    moves: "R' F R' B2 R F' R' B2 R2",
    description: '保持前兩層與頂面純色不變，將三個頂層角塊依循環歸位。',
    recognition: '頂面全同色，將已歸位（或無對色）角塊放在左後方觀察三顆角塊循環。',
    size: 3,
  },
  {
    id: 'l1-edge-ua',
    name: '邊塊三循環（Ua）',
    level: 'L1',
    category: 'LBL-頂層邊位置',
    effectType: 'PLL_EDGE',
    moves: "R U' R U R U R U' R' U' R2",
    description: '保持前兩層、頂面與四角完全不動，逆時針三循環頂層三條邊塊。',
    recognition: '頂層四角已對好且後方整條已還原（單面完整），其餘三條邊逆時針互換。',
    size: 3,
  },

  // ==================== L2 4LLL — 2-look OLL 黃十字（3 條） ====================
  {
    id: 'l2-oll-line',
    name: 'OLL 十字：一字形（Line）',
    level: 'L2',
    category: '2-look OLL 十字',
    effectType: 'OLL_CROSS',
    moves: "F R U R' U' F'",
    description: '將頂面橫向一字形直接翻正為頂層十字，前兩層完全不動。',
    recognition: '頂面兩條已朝上的邊塊排成左右水平一字（左—中—右）。',
    size: 3,
  },
  {
    id: 'l2-oll-lshape',
    name: 'OLL 十字：小拐角（L）',
    level: 'L2',
    category: '2-look OLL 十字',
    effectType: 'OLL_CROSS',
    moves: "F U R U' R' F'",
    description: '將頂面 9 點鐘小拐角直接翻正為頂層十字，前兩層完全不動。',
    recognition: '頂面兩條已朝上的邊塊位於左與後，構成 9 點鐘方向直角。',
    size: 3,
  },
  {
    id: 'l2-oll-dot',
    name: 'OLL 十字：單點形（Dot）',
    level: 'L2',
    category: '2-look OLL 十字',
    effectType: 'OLL_CROSS',
    moves: "F R U R' U' F' Fw R U R' U' Fw'",
    description: '先做一字形再接寬層轉，一次翻正全部四條翻反的頂層邊塊。',
    recognition: '頂面四條邊塊皆未朝上，頂面邊位只見中心一顆點。',
    size: 3,
  },

  // ==================== L2 4LLL — 2-look OLL OCLL（7 條） ====================
  {
    id: 'l2-ocll-sune',
    name: 'OCLL：Sune（順小魚）',
    level: 'L2',
    category: '2-look OLL 角向',
    effectType: 'OLL_OCLL',
    moves: "R U R' U R U2 R'",
    description: '頂層已出十字且僅 1 角朝上（魚頭朝左前），一次翻正剩餘 3 角。',
    recognition: '左前角（UFL）朝上，前右角（UFR）頂色朝前面看你。',
    size: 3,
  },
  {
    id: 'l2-ocll-antisune',
    name: 'OCLL：Antisune（逆小魚）',
    level: 'L2',
    category: '2-look OLL 角向',
    effectType: 'OLL_OCLL',
    moves: "R U2 R' U' R U' R'",
    description: 'Sune 的逆鏡像情境，一次翻正逆向三顆頂層角塊。',
    recognition: '右後角（UBR）朝上，前右角（UFR）頂色朝向右側。',
    size: 3,
  },
  {
    id: 'l2-ocll-h',
    name: 'OCLL：H（雙車頭燈）',
    level: 'L2',
    category: '2-look OLL 角向',
    effectType: 'OLL_OCLL',
    moves: "R U R' U R U' R' U R U2 R'",
    description: '頂面四個角皆未朝上且前後各有兩顆對稱車頭燈，一次全翻正。',
    recognition: '僅有十字無角朝上，前面與後面各看到一對同排頂色車頭燈。',
    size: 3,
  },
  {
    id: 'l2-ocll-pi',
    name: 'OCLL：Pi（布魯諾）',
    level: 'L2',
    category: '2-look OLL 角向',
    effectType: 'OLL_OCLL',
    moves: "R U2 R2 U' R2 U' R2 U2 R",
    description: '四角皆未朝上、左側一對車頭燈且右側兩角分別朝前後時翻正頂面。',
    recognition: '僅有十字，左側有一對車頭燈，右前與右後兩角頂色背對朝前後。',
    size: 3,
  },
  {
    id: 'l2-ocll-t',
    name: 'OCLL：T（變色龍）',
    level: 'L2',
    category: '2-look OLL 角向',
    effectType: 'OLL_OCLL',
    moves: "Rw U R' U' Rw' F R F'",
    description: '右側兩角已朝上、左側兩角頂色分別朝前後時，8 步俐落翻正。',
    recognition: '頂面右側兩角已朝上，左前角頂色朝前、左後角頂色朝後。',
    size: 3,
  },
  {
    id: 'l2-ocll-u',
    name: 'OCLL：U（同側車頭燈）',
    level: 'L2',
    category: '2-look OLL 角向',
    effectType: 'OLL_OCLL',
    moves: "R2 D R' U2 R D' R' U2 R'",
    description: '後方兩角已朝上、前方兩角組成一對正面車頭燈時翻正頂面。',
    recognition: '頂面後方兩角已朝上，正面左右兩角頂色同時朝前（一對車頭燈）。',
    size: 3,
  },
  {
    id: 'l2-ocll-l',
    name: 'OCLL：L（領結）',
    level: 'L2',
    category: '2-look OLL 角向',
    effectType: 'OLL_OCLL',
    moves: "F' Rw U R' U' Rw' F R",
    description: '對角兩顆已朝上、另兩顆對角呈領結狀分佈時翻正頂面。',
    recognition: '頂面左後與右前已朝上，前左角頂色朝左、右後角頂色朝後。',
    size: 3,
  },

  // ==================== L2 4LLL — 2-look PLL 換角（2 條） ====================
  {
    id: 'l2-pll-t',
    name: 'PLL 換角：T-perm（鄰角互換）',
    level: 'L2',
    category: '2-look PLL 換角',
    effectType: 'PLL_CORNER',
    moves: "R U R' U' R' F R2 U' R' U' R U R' F'",
    description: '交換右側相鄰兩角（並同時交換左右對邊），最經典高頻 PLL。',
    recognition: '左側有一對同色角塊車頭燈，將該車頭燈放左側即可對齊所有角塊。',
    size: 3,
  },
  {
    id: 'l2-pll-y',
    name: 'PLL 換角：Y-perm（對角互換）',
    level: 'L2',
    category: '2-look PLL 換角',
    effectType: 'PLL_CORNER',
    moves: "F R U' R' U' R U R' F' R U R' U' R' F R F'",
    description: '四面完全找不到車頭燈時，直接交換對角兩顆頂層角塊。',
    recognition: '頂面全同色但四周四面皆無同色角塊車頭燈（需對角交換）。',
    size: 3,
  },

  // ==================== L2 4LLL — 2-look PLL 換邊（4 條） ====================
  {
    id: 'l2-pll-ua',
    name: 'PLL 換邊：Ua-perm（逆三邊）',
    level: 'L2',
    category: '2-look PLL 換邊',
    effectType: 'PLL_EDGE',
    moves: "R U' R U R U R U' R' U' R2",
    description: '四角已歸位且後方一整條已還原，將前、左、右三邊逆時針循環。',
    recognition: '將已還原的一面置於後方，前面邊塊顏色與右側顏色相同。',
    size: 3,
  },
  {
    id: 'l2-pll-ub',
    name: 'PLL 換邊：Ub-perm（順三邊）',
    level: 'L2',
    category: '2-look PLL 換邊',
    effectType: 'PLL_EDGE',
    moves: "R2 U R U R' U' R' U' R' U R'",
    description: '四角已歸位且後方一整條已還原，將前、左、右三邊順時針循環。',
    recognition: '將已還原的一面置於後方，前面邊塊顏色與左側顏色相同。',
    size: 3,
  },
  {
    id: 'l2-pll-h',
    name: 'PLL 換邊：H-perm（對邊兩組換）',
    level: 'L2',
    category: '2-look PLL 換邊',
    effectType: 'PLL_EDGE',
    moves: 'M2 U M2 U2 M2 U M2',
    description: '前後對邊互換、左右對邊互換，全中層節奏極快且完全對稱。',
    recognition: '四面中央邊塊皆與左右角塊互為對面色（如綠夾藍、紅夾橙）。',
    size: 3,
  },
  {
    id: 'l2-pll-z',
    name: 'PLL 換邊：Z-perm（鄰邊兩組換）',
    level: 'L2',
    category: '2-look PLL 換邊',
    effectType: 'PLL_EDGE',
    moves: "M2 U M2 U M' U2 M2 U2 M' U2",
    description: '兩組相鄰邊塊各自互換，保持前兩層與四角完全不動。',
    recognition: '四面皆無完整條，且相鄰兩面（如前與右）的邊塊顏色彼此互換。',
    size: 3,
  },
];

/** 依 ID 查詢公式 */
export function getFormulaById(id: string): Formula | undefined {
  return FORMULAS.find((f) => f.id === id);
}

/** 依分級篩選公式 */
export function getFormulasByLevel(level: FormulaLevel): Formula[] {
  return FORMULAS.filter((f) => f.level === level);
}
