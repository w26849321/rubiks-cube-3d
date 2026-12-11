# 專案規格書：3D 魔術方塊遊戲（Vibe Coding 期末專題）

> 用途：把本檔與 `AGENTS.md` 放進專案根目錄，開發時讓 Muse 依此規格實作。
> 截止：2026-12-18。平台：電腦瀏覽器。

## 1. 專題目標

以 Vibe Coding 流程（NotebookLM 查資料 → Gemini 規劃 → Muse 實作）開發一款可在電腦上遊玩的 3D 魔術方塊遊戲，具備：

- 3×3 / 4×4 / 5×5 三種尺寸
- 公式教學系統：初學層先法 → 4LLL → CFOP 精選（含 4×4/5×5 parity、reduction 概念）
- 三種操作：滑鼠拖曳、鍵盤、PS5 DualSense 手把
- 計時、步數、打亂、還原判定、Undo/Redo
- 實驗數據輸出（CSV），供期末報告「程式模擬與結果分析」使用

## 2. 技術棧（定案，不可更換）

- Vite + TypeScript + Three.js（npm 安裝，不用 CDN import map）
- 原生 DOM 做 HUD/UI，不引入 React/Vue 等框架
- Vitest 做 core 邏輯單元測試
- Git 版本控制，每個開發階段完成即 commit
- 部署：`npm run build` 靜態輸出，可放 GitHub Pages

## 3. 架構（分層，嚴格遵守）

```
src/
  core/     純邏輯：不 import three、不碰 DOM
    types.ts        MoveCommand、CubeSize、Face 等型別
    CubeState.ts    狀態模型與 applyMove、isSolved
    notation.ts     公式字串解析（R U R' U'、Rw、2R、M E S、x y z）
    scrambler.ts    打亂序列產生
    formulas.ts     公式庫資料（JSON 式陣列）
    validate.ts     公式正確性驗證
  scene/    Three.js 渲染與互動
    SceneManager.ts 場景、相機、光源、OrbitControls
    RubiksMesh.ts   cubie 網格、層旋轉動畫、格點吸附
    DragController.ts 滑鼠拖曳轉層/轉視角分流
  input/
    KeyboardMapper.ts
    GamepadController.ts
  ui/
    HudController.ts 計時/步數/按鈕
    FormulaPanel.ts  公式庫與教學播放
  main.ts   組裝以上模組、GameSession 狀態機
```

核心原則：**CubeState 是唯一真相來源**。Three.js Mesh 只是視覺投影；任何輸入先標準化為 MoveCommand，core 原子更新狀態，scene 再播放動畫，動畫結束把 Mesh 吸附回 CubeState 的精準格點。禁止從 Mesh 的浮點 rotation/position 反推邏輯狀態。

## 4. 狀態模型

- 參數化 N×N（N = 3 | 4 | 5），引擎不寫死 3。
- cubie 邏輯座標用整數：座標值 = 2i − (N−1)，i ∈ [0, N−1]。
  - 3×3：{-2, 0, 2}；4×4：{-3, -1, 1, 3}；5×5：{-4, -2, 0, 2, 4}（渲染時除以 2 再乘間距）
  - 用整數避免浮點比較誤差（尤其 4×4 半整數座標）。
- 只建立可見 cubie：N³ − (N−2)³ = 26 / 56 / 98 個。
- 每個 cubie：整數座標 (x,y,z) + 3×3 整數旋轉矩陣（元素只含 -1/0/1）+ 貼紙清單（localNormal、color）。
- 配色（西方標準）：U 白、D 黃、F 綠、B 藍、R 紅、L 橙。顏色跟著 cubie 本體走，不跟著位置走。
- isSolved：六個世界方向上所有朝外貼紙同色，且六面顏色互異（允許整顆旋轉後還原，不綁定白上綠前）。
- 合法性不變量（報告與測試用）：角扭轉總和 ≡ 0 (mod 3)、邊翻轉總和 ≡ 0 (mod 2)、角/邊置換奇偶性相同（3×3）。打亂必須由合法轉動序列產生，禁止隨機塗色。

## 5. MoveCommand 與記號

```ts
interface MoveCommand {
  axis: 'x' | 'y' | 'z';
  layers: number[];      // 層序號集合 0..N-1，支援單層/寬層/內層
  direction: 1 | -1;     // 繞軸正方向（右手定則）
  turns: 1 | 2;          // 90° 或 180°
  notation: string;      // 原始記號，如 "R'"、"Rw2"、"2R"
}
```

- 基本面：U D L R F B，`'` 逆時針，`2` 為 180°。順時針 = 從該面外側朝中心看的順時針 = 繞外法向量 −90°。
- 寬層：Rw / r（外兩層）；內層：2R、3R；中層：M E S；整顆旋轉：x y z。
- notation 解析器把公式字串（如 `"R U R' U'"`）轉成 MoveCommand 陣列，也能反向輸出字串。
- MoveQueue：所有轉動排隊依序播放動畫（單步 120–180ms、ease-out），動畫中輸入不遺失、不交錯。

## 6. 功能規格（分級）

### Tier 1（必交）
- 3×3 顯示、拖曳轉視角、拖曳面轉層（死區 8–10px、軸鎖定、放開吸附 90° 倍數）
- 鍵盤記號模式：U D L R F B、Shift 逆時針、空白鍵打亂、Backspace Undo、Esc 暫停
- 打亂（3×3：20 步，過濾連續同面與同軸冗餘）、顯示打亂公式
- 計時（狀態機 IDLE→READY→SOLVING→SOLVED；第一下有效轉動啟動、還原凍結）、步數（HTM：90°/180° 皆 1 步）
- 還原判定與完成訊息、Undo/Redo（Ctrl+Z / Ctrl+Y，新操作清空 redo）
- L1 公式庫（8 條）＋播放示範

### Tier 2（應完成）
- 4×4 / 5×5 可玩（打亂 40 / 60 步、寬層與內層轉動、層深度選擇）
- L2 公式庫（4LLL 16 條）、公式教學跟隨模式（做錯提示＋一鍵復原）
- 鍵盤競速模式（csTimer 式主鍵盤配置，可切換）
- 成績統計：最佳、ao5、ao12（localStorage）

### Tier 3（加分）
- PS5 DualSense 手把完整支援（見 §8）＋分級震動
- CFOP 精選公式（F2L triggers、常用 OLL/PLL 各 4–6 條）、4×4 parity 與 5×5 reduction 互動示範
- 實驗數據 CSV 匯出、熱力圖分析面板（TPS、各面使用頻率、輸入方式比例）
- 盲解隱形貼紙模式、2D 展開圖、分享重播連結

### 明確不做
- Kociemba 通用求解器（Hint/Auto-Solve 若做，用逆向歷史或現成輕量庫，且僅 3×3）
- 多人連線、帳號系統、6×6 以上尺寸

## 7. 公式教學系統

資料結構（存 `core/formulas.ts`，不寫死在 UI）：

```ts
interface Formula {
  id: string;
  name: string;          // 如 "Sune"
  level: 'L1' | 'L2' | 'L3' | 'L4';
  category: string;      // 如 "LBL-頂層角方向"、"OLL"、"PLL"、"Parity"
  moves: string;         // 如 "R U R' U R U2 R'"
  description: string;   // 用途
  recognition: string;   // 辨認要點
  size: 3 | 4 | 5;       // 適用尺寸
}
```

- setup 盤面 = 公式逆序列，一鍵擺出情境。
- 播放器：播放/暫停/單步前後/重播、0.5x/1x/1.5x 調速、步驟條高亮當前步、3D 層高亮。
- 跟隨模式：玩家自己轉，轉錯提示「應為 U'，你轉了 U」並可一鍵復原該步；教學用獨立 session，不污染自由遊玩計時與紀錄。
- **公式驗證**：`validate.ts` 逐條在 CubeState 上執行並檢查宣稱效果（PLL 只動最後一層、OLL 不動前兩層、parity 只換目標塊、公式重複執行回到原狀的階數檢查）。未通過驗證的公式不准進公式庫。

### L1 初學層先法（8 條）
| 名稱 | 公式 |
|---|---|
| 右手插入 | `U R U' R'` |
| 左手插入 | `U' L' U L` |
| 右邊塊插入 | `U R U' R' U' F' U F` |
| 左邊塊插入 | `U' L' U L U F U' F'` |
| 黃十字 | `F U R U' R' F'` |
| Sune | `R U R' U R U2 R'` |
| 角塊三循環 | `R' F R' B2 R F' R' B2 R2` |
| 邊塊三循環 Ua | `R U' R U R U R U' R' U' R2` |

### L2 4LLL（16 條）
- 2-look OLL：黃十字 3 條（Line `F R U R' U' F'`、L `F U R U' R' F'`、Dot 兩者連做）＋ OCLL 7 條（Sune、Antisune `R U2 R' U' R U' R'`、H、Pi、T、U、L）
- 2-look PLL：T-perm、Y-perm（換角）＋ Ua、Ub、H、Z（換邊）
- 完整公式字串寫入前逐條查證並通過 validate。

### 進階概念（Tier 3 示範）
- 4×4：reduction（組 2×2 中心→配對邊→當 3×3）、OLL parity、PLL parity
- 5×5：reduction（3×3 中心→三件邊組→當 3×3）、僅 OLL 型 parity
- parity 公式寫入前務必驗證（寬層/小寫記號最易抄錯）。

## 8. 操作對應

### 滑鼠
- 左鍵拖貼紙：轉層（raycast 命中＋法向量、切線投影定軸、叉積定方向）
- 左鍵拖背景 / 右鍵拖曳：轉視角；滾輪縮放

### 鍵盤
- 記號模式：U D L R F B（Shift 逆時針）、方向鍵轉視角、Space 打亂、Backspace Undo、Ctrl+Z/Y Undo/Redo、Esc 暫停
- 競速模式（csTimer 式）：F=U'、J=U、D=L、K=R'、I=R、S=D、L=D'、H=F、G=F'、W=B、O=B'、E=L'、A=y'、;=y

### PS5 DualSense（Gamepad API）
- `gamepadconnected` 偵測＋每幀 `navigator.getGamepads()` 輪詢；搖桿 deadzone 0.15；按鈕 edge detection；連發初始延遲 350ms、之後每 140ms、受 MoveQueue 管制。
- 對應：△=U、✕=D、□=L、○=R、R1=F、L1=B；按住 L2=逆時針修飾、R2=180°（大方塊可切寬層）；方向鍵上/下選層深度、左/右整顆 y 旋轉；左搖桿轉視角、右搖桿縮放、L3 視角重置；Options 暫停/選單、Create 打亂、觸控板按下 Undo。
- 震動（`vibrationActuator.playEffect('dual-rumble')`，try/catch 包覆）：吸附完成 35ms 弱震、還原 180ms 明震、誤操作 45ms 極短震。
- 平台限制：瀏覽器讀不到自適應扳機阻力、燈條、陀螺儀、觸控板座標。藍牙連接時若 `mapping !== 'standard'` 且 id 含 Sony vendor `054c`，套用原始按鈕重排表。未連接手把時鍵鼠為主流程，hot-plug 偵測到才顯示手把提示。

## 9. 實驗與數據（報告用）

- Prompt Log：每階段記錄 prompt 次數、一次成功率、缺陷分類（型別漂移/空間幾何/狀態競態/越界修改）、修正方式。手動記錄於 `docs/prompt-log.md`。
- 實驗 A：打亂步數 5/10/15/20/25 vs 混亂度/求解步數（各 30 局，CSV 匯出）。
- 實驗 B：滑鼠 vs 鍵盤 vs 手把操作效率（TPS、誤觸/Undo 次數，平衡順序）。
- 實驗 C：動畫速度 60/120/240/400ms 對效率影響。
- CSV 欄位至少含：trial_id、mode/size、scramble_len、moves、elapsed_ms、errors、solved。

## 10. 驗收標準（每階段都要過）

1. `R U R' U'` 重複 6 次精準還原（3×3）。
2. 任一面轉 4 次（或 2 次 180°）回到原狀；R 後 R' 回到原狀。
3. 連續轉 100 次方塊不歪斜、不散開（格點吸附有效）。
4. 快速連按 U R F，MoveQueue 依序播放不吃鍵、不交錯。
5. 打亂後 Undo 逐步退回可還原；手動轉回還原狀態觸發完成且停表。
6. 三種尺寸切換、打亂、計時、判定皆正常；5×5 維持流暢（共用 geometry/材質、關高成本陰影）。
7. 公式庫每條通過 validate；播放與公式字串同步。
8. 手把每鍵功能正確、靜止無飄移、與鍵鼠同時使用不衝突；未接手把時鍵鼠正常。
9. `npm run build` 成功，1280×720 與 1920×1080 HUD 不遮擋方塊。

## 11. 時程（12/18 截止）

- 12/12–13：階段 1–3（骨架、core 邏輯、鍵盤＋佇列）
- 12/14–15：階段 4–6（拖曳、遊戲邏輯、Undo/Redo）→ 可玩 MVP
- 12/16：階段 7–8（公式庫、手把）＋跑實驗
- 12/17：階段 9（UI 美化/統計）＋寫報告、截圖、圖表
- 12/18：檢查、上傳（當晚只繳交）

---

## 12. 客戶驗收修訂 v1.1（五輪模擬使用後新增，優先於前文衝突處）

### 第 1 輪：第一次打開的玩家
問題：規格沒定義首屏，玩家不知道要拖方塊還是拖背景、不知道先按什麼。
修訂：
- 首屏三個入口：**開始遊玩**（主 CTA，直接打亂）、**學公式**、**操作說明**。
- 預設視角同時看見 U/F/R 三面；畫面角落放**方位指示器**（小方塊或軸向標籤），轉視角後仍知道哪面是哪面。
- 首次進入顯示一次性拖曳提示（手指/滑鼠動畫示意「拖貼紙轉層、拖背景轉視角」），操作一次後消失並記住。
- 未打亂時計時器顯示 `--:--.--`，不顯示 0 造成誤會；打亂按鈕為畫面最醒目元素。

### 第 2 輪：初學者學公式
問題：公式庫若只是清單，初學者不知道先學哪條、認不出情境、跟不上播放速度。
修訂：
- 公式庫改**學習路徑地圖**：L1→L2 依序排列，完成的公式打勾（localStorage），標示「建議下一條」。
- 每條公式附**情境辨認說明**（文字＋2D 小示意圖），setup 擺盤後先停住讓玩家觀察，再按播放。
- 教學播放預設 **0.5x**；高亮不只亮層，**目標塊加描邊**，讓玩家看懂哪幾塊在移動。
- 跟隨模式容錯：整顆 y 旋轉不判錯；轉錯只提示不懲罰，可一鍵復原該步或重來本條。

### 第 3 輪：競速玩家與手把玩家
問題：按鈕焦點會偷走空白鍵/方向鍵；4×4/5×5 內層與寬轉在鍵盤/手把上不好按；手把進選單後沒法導航。
修訂：
- **焦點管理**：按鈕點擊後自動 blur；焦點在輸入框時停用遊戲按鍵；空白鍵永遠是打亂/計時，不觸發按鈕。
- 鍵盤：記號模式 **Alt+面鍵 = 寬轉**（Alt+R = Rw）；數字鍵 1/2/3 選層深度，HUD 顯示目前深度。
- 手把分**遊戲模式/選單模式**：Options 開選單後十字鍵導航、✕ 確認、○ 返回，關選單回遊戲模式；目前模式與層深度都要有畫面指示。
- 計時中按 Reset 或切換尺寸需**二次確認**，避免誤觸毀掉一局。

### 第 4 輪：視覺美化
問題：規格只寫「深色質感」，Copilot 自由發揮容易做出廉價感。
修訂（設計系統，寫死給 Copilot 遵循）：
- 背景：深藍灰 radial gradient；UI 面板半透明毛玻璃（backdrop-blur）＋細邊框；主強調色琥珀橘，按鈕有 hover/active 狀態。
- 方塊：黑色塑膠本體＋**圓角貼紙**（貼紙平面略小於面、圓角），貼紙間留黑縫；環境光＋主光＋補光，方塊下方柔和接觸陰影。
- 動畫曲線統一 ease-out cubic；還原完成時方塊緩慢自轉一圈＋光暈/彩帶慶祝（可關閉，見第 5 輪）。
- 字體：系統無襯線，計時器用等寬數字（tabular-nums）避免跳動；標題與數字層級分明。

### 第 5 輪：邊界情況與無障礙
問題：色盲玩家分不清紅橙綠；WebGL/手把出問題時畫面死掉；打亂動畫太長不能跳過。
修訂：
- **色盲友善模式**：貼紙加字母/圖案標記選項（U/D/F/B/R/L 或不同紋理），設定記住。
- 尊重 `prefers-reduced-motion`：關閉慶祝動畫與提示動畫。
- WebGL 不支援時顯示友善錯誤頁與建議瀏覽器；手把斷線只跳提示、不中斷計時；視窗縮放保持方塊完整可見。
- 打亂動畫可**再按一次打亂鍵跳過**（瞬間完成）；Undo 不計步數但成績標記 assisted；localStorage 資料損壞時自動重置不崩潰。
- 新增驗收：色盲模式可辨識六面；計時中誤按 Reset 有確認；手把拔除遊戲不中斷；打亂可跳過。
