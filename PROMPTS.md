# 分階段 Prompt（Antigravity / Muse 通用）（依序複製貼上）

用法：Antigravity 用 Planning 模式（見 ANTIGRAVITY使用說明.md），或 VS Code Copilot Chat Agent 模式。先把 `SPEC.md`、`AGENTS.md` 放進專案根目錄，每則 prompt 開頭加 @SPEC.md @AGENTS.md。
每階段貼一則 prompt，驗收通過 → commit → 再下一階段。不要一次貼全部。

---

## 階段 0 — 開場（每個新對話先貼）
```
請先閱讀專案根目錄的 SPEC.md 與 AGENTS.md，之後所有實作都遵循這兩份文件。
本專案是 3D 魔術方塊遊戲：Vite + TypeScript + Three.js，支援 3x3/4x4/5x5、公式教學、鍵盤與 PS5 手把操作。
確認你理解架構鐵則（core/scene/input/ui 分層、CubeState 為唯一真相來源、N×N 參數化）後，用三句話複述你的理解，不要開始寫程式。
```

## 階段 1 — 專案骨架與靜態方塊
```
依 SPEC.md 階段 1：初始化 Vite + TypeScript + Three.js 專案（npm 安裝 three 與 vitest）。
建立目錄結構 src/core、src/scene、src/input、src/ui。
scene 顯示一個靜態 3x3 魔術方塊：26 個可見 cubie，標準配色（U白 D黃 F綠 B藍 R紅 L橙），黑色縫隙，OrbitControls 可拖曳轉視角、滾輪縮放，深色背景與基本光源。
先不要做轉層、打亂、計時。驗收：npm run dev 可開啟、六面配色正確、拖曳可看遍六面。
```

## 階段 2 — core 純邏輯與測試（最重要）
```
依 SPEC.md §4、§5 實作 src/core：types.ts（MoveCommand 等）、CubeState.ts（參數化 N=3/4/5、整數座標 2i-(N-1)、applyMove、isSolved）、notation.ts（解析 "R U R' U'"、Rw、2R、M E S、x y z 與反向輸出）。
core 禁止 import three 與 DOM。用 Vitest 寫測試：初始 isSolved=true；R 後 false、R' 回 true；R U R' U' 重複 6 次還原；任一面轉 4 次還原；4x4 寬層 Rw 與 5x5 內層 2R 轉動後 Undo（反向指令）還原。
執行測試並貼結果。只改 core，不要動 scene。
```

## 階段 3 — 鍵盤操作與動畫佇列
```
把 core 與 scene 接起來：MoveQueue 依序播放轉動動畫（單步約 150ms ease-out），轉層時把該層 cubie 掛到暫時 pivot 旋轉，結束 detach 並吸附回 CubeState 格點。
鍵盤記號模式：U D L R F B 順時針、Shift 逆時針。畫面顯示目前公式歷史。
驗收：六面按鍵方向正確；快速連按 U R F 依序播放不吃鍵；連轉 100 次方塊不歪斜；R U R' U' 做 6 次回到還原。
```

## 階段 4 — 滑鼠拖曳轉層
```
實作 DragController：左鍵拖貼紙轉層（raycast 取命中 cubie 與面法向量，拖曳位移投影到面切線、叉積決定旋轉軸與方向，死區 10px，超過即軸鎖定，放開吸附最近 90°），左鍵拖背景或右鍵拖曳轉視角，兩者不可衝突。
驗收：任一面任一方向拖曳，轉的層與方向符合直覺；拖背景只轉視角不誤觸轉層。
```

## 階段 5 — 遊戲邏輯
```
加入：尺寸切換 3x3/4x4/5x5；打亂（20/40/60 步，過濾連續同面與同軸冗餘，顯示打亂公式，空白鍵觸發）；計時器（狀態機 IDLE→READY→SOLVING→SOLVED，第一下有效轉動啟動、還原凍結）；步數（HTM）；還原判定與完成訊息；Reset。
驗收：三種尺寸都能打亂、遊玩、還原判定正確；未打亂時不誤觸通關。
```

## 階段 6 — Undo/Redo 與競速鍵盤
```
加入 Undo/Redo（Ctrl+Z / Ctrl+Y、Backspace Undo，新操作清空 redo，空堆疊不報錯），以及鍵盤競速模式切換（csTimer 式：F=U' J=U D=L K=R' I=R S=D L=D' H=F G=F' W=B O=B' E=L' A=y' ;=y）。
驗收：打亂後 Undo 逐步退回可還原；Undo 後做新轉動，Redo 必須無效；兩種鍵盤模式切換正常。
```

## 階段 7 — 公式庫與教學
```
依 SPEC.md §7：建立 core/formulas.ts 資料與 core/validate.ts 驗證（逐條執行檢查：PLL 只動最後一層、OLL 不動前兩層、重複執行階數），先放入 L1 八條與 L2 4LLL 十六條（公式字串寫入前逐條查證，不確定就標記待確認不要編造）。
UI 公式庫分級分頁：點選公式可一鍵 setup 擺出情境、播放/暫停/單步/調速（0.5x/1x/1.5x）、步驟條高亮當前步、3D 層高亮；跟隨模式玩家自己轉，轉錯提示應轉步法並可一鍵復原。教學不影響自由遊玩計時與紀錄。
驗收：全部公式通過 validate；播放與公式字串同步；跟隨模式轉錯有提示。
```

## 階段 8 — PS5 DualSense 手把
```
依 SPEC.md §8 加入 GamepadController：gamepadconnected 偵測、每幀輪詢、deadzone 0.15、edge detection、連發節奏（延遲 350ms 後每 140ms、受 MoveQueue 管制）。
對應：△=U ✕=D □=L ○=R R1=F L1=B；按住 L2 逆時針、R2 轉 180°；方向鍵上/下選層深度、左/右整顆 y 旋轉；左搖桿轉視角、右搖桿縮放、L3 視角重置；Options 暫停、Create 打亂、觸控板 Undo。
震動：吸附完成 35ms 弱震、還原 180ms 明震（try/catch 包覆）。若 mapping 不是 standard 且 id 含 054c，套用 Sony 原始按鈕重排。畫面顯示手把連接狀態。
驗收：實機每鍵正確、靜止無飄移、與鍵鼠同時使用不衝突、未接手把時鍵鼠正常。
```

## 階段 9 — UI 美化、統計與部署
```
設計遊戲介面：標題、尺寸切換、計時/步數、打亂/重設/Undo 按鈕、操作說明（滑鼠/鍵盤/手把對應圖）、完成彈窗、最佳與 ao5/ao12 統計（localStorage）。深色質感風格、響應式排版。
加入實驗 CSV 匯出（trial_id、size、scramble_len、moves、elapsed_ms、errors、solved）。
驗收：1280x720 與 1920x1080 不遮擋方塊；npm run build 成功；說明如何部署到 GitHub Pages。
```

---

## 除錯 Prompt 範本
```
這是目前的錯誤：[貼錯誤訊息或描述現象，附上重現步驟]。
請先說明你判斷的原因，再給最小修改，不要重寫整個檔案，不要改無關模組。
修改後告訴我如何驗證修好了，並確認 SPEC.md §10 的驗收底線沒有被破壞。
```

## 每階段結束提醒自己
1. 驗收通過 → git commit（訊息寫階段名稱）
2. 在 docs/prompt-log.md 記錄：本階段 prompt 次數、出現的 bug、缺陷分類、修正方式、耗時（報告實驗數據）
3. 回來跟 Muse 討論改進清單，再進下一階段

---

## v1.1 客戶驗收修訂（五輪模擬使用後追加）
實作各階段時一併遵循 SPEC.md §12：
- 階段 1 加：預設三面視角、方位指示器、設計系統（背景漸層、毛玻璃面板、圓角貼紙、琥珀橘強調色）。
- 階段 5 加：首屏三入口、首次拖曳提示、計時未開始顯示 --:--.--、打亂動畫可跳過、計時中 Reset/換尺寸二次確認。
- 階段 7 加：學習路徑地圖與完成打勾、情境辨認說明、教學預設 0.5x、目標塊描邊高亮、跟隨模式 y 旋轉不判錯。
- 階段 6/8 加：按鈕 blur 焦點管理、Alt+面鍵寬轉、數字鍵選層深度與 HUD 指示、手把選單模式導航。
- 階段 9 加：色盲標記模式、reduced-motion、WebGL 錯誤頁、手把斷線提示、完成慶祝動畫。
