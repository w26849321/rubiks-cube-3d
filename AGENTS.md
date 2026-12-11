# AGENTS.md — Muse 開發守則

本專案是 3D 魔術方塊遊戲（Vibe Coding 期末專題）。完整規格見 `SPEC.md`，開發前先讀它。

## 技術棧
- Vite + TypeScript + Three.js，原生 DOM 做 UI，不引入 React/Vue。
- Vitest 做 core 單元測試。npm 安裝套件，不用 CDN。

## 架構鐵則
1. 分層：`src/core/`（純邏輯，禁止 import three、禁止碰 DOM）、`src/scene/`（Three.js 渲染互動）、`src/input/`（鍵盤/手把）、`src/ui/`（HUD/面板）、`src/main.ts`（組裝）。
2. **CubeState 是唯一真相來源**。Mesh 只是視覺投影；禁止從 Mesh 的浮點 rotation/position 反推邏輯狀態。
3. 所有輸入先標準化為 MoveCommand，經 MoveQueue 依序執行：core 先原子更新，scene 再播動畫，結束吸附回格點。
4. 引擎參數化 N×N（3/4/5），禁止寫死 3×3 假設。cubie 邏輯座標用整數（2i − (N−1)），渲染時才換算。
5. 公式資料放 `core/formulas.ts` 的資料陣列，禁止寫死在 UI 程式裡；新公式必須通過 `core/validate.ts` 驗證才可加入。

## 工作方式
- 一次只做被要求的那個階段/功能，不順手重構無關程式，不新增未要求的功能。
- 修改既有檔案時給最小修改，禁止整檔重寫（除非我明確要求）。
- 改 core 邏輯時同步補/改 Vitest 測試，並執行測試確認通過。
- 遇到錯誤：先說明你判斷的原因，再給修法，最後告訴我如何驗證修好了。
- 不確定魔術方塊公式或記號時明說不確定，不要編造；公式一律以 validate 執行結果為準。
- 每完成一個階段，提醒我 commit，並簡述本階段改了哪些檔案。

## 驗收底線（任何修改不得破壞）
- `R U R' U'` ×6 精準還原；R 後 R' 還原；連轉 100 次不歪斜。
- 快速連續輸入不吃鍵（MoveQueue）；打亂/計時/還原判定正確。
- 三種尺寸皆可玩；5×5 流暢；`npm run build` 成功。

## 註解與語言
- 程式註解與 UI 文字用繁體中文；變數/函式命名用英文。
- 關鍵演算法（拖曳定軸、格點吸附、公式驗證）加簡短註解說明原理，供期末報告引用。
