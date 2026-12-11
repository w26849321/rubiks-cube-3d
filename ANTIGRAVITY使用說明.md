# Antigravity 使用說明（取代 Muse 版流程）

規格不用重寫：Antigravity 會自動讀專案根目錄的 `AGENTS.md`（always-on），`SPEC.md` 用 `@SPEC.md` 引用即可。`.github/muse-instructions.md` 是 Copilot 用的，改用 Antigravity 後可刪可留，不影響。

## 設定（一次就好）
1. Antigravity 開啟專案資料夾（把本檔案包解壓進去，SPEC.md / AGENTS.md / PROMPTS.md 在根目錄）。
2. Settings → General → **Plan Review Policy 設為 Always Ask**：每個階段 agent 先出 Implementation Plan，你看過批准才動手。
3. 模型選最強的（Gemini Pro 系列）；小修改才用 Fast 模式。

## 每階段流程（對照 PROMPTS.md 階段 0–9）
1. 用 **Planning 模式**，貼該階段 prompt，開頭加 `@SPEC.md @AGENTS.md` 讓它讀規格原文，不要只靠記憶。
2. 讀它產出的 **Implementation Plan**：檢查要改哪些檔案、有沒有偷加套件、測試計畫。方向錯就在 plan 上留言修正，不要等它寫完才改。
3. 批准執行；完成後讀 **Walkthrough**（它做了什麼、如何驗證），並看它附的瀏覽器截圖/錄影確認畫面真的對。
4. 自己照該階段驗收標準玩一遍；通過就 commit（Review 面板可直接 commit），並在 `docs/prompt-log.md` 記錄本階段迭代次數與 bug。
5. 小 bug 用 Fast 模式＋除錯 prompt 範本，不要重跑整個階段。

## 第一則 prompt（直接貼）
```
@SPEC.md @AGENTS.md
請先讀這兩份文件。本專案是 3D 魔術方塊遊戲期末專題，規格與架構鐵則都在裡面。
現在執行 PROMPTS.md 的階段 1（專案骨架與靜態方塊，含 SPEC §12 的設計系統與預設三面視角、方位指示器）。
先給我 Implementation Plan，不要直接寫程式。Plan 裡列出：要建立的檔案、要安裝的套件、驗收方式。
```

## Antigravity 特別注意
- **Agent Manager 平行 agent 只用在互不相交的工作**（例如一個寫公式資料、一個寫文件）；同一個專案同時改同一批檔案會打架，主線開發一次一個 agent。
- 讓它用內建瀏覽器自己開 `npm run dev` 截圖驗證 UI，walkthrough 附截圖才算完成。
- AGENTS.md 每輪都會載入，內容保持精簡（目前版本剛好）；長規格放 SPEC.md 用 @ 引用，不要把 SPEC 全文塞進 AGENTS.md。
- 它若想一次做完所有階段，拒絕：照 PROMPTS.md 一階段一批准，這是報告「人定規格、AI 產碼、測試把關」的證據鏈。
- 每階段的 Implementation Plan 與 Walkthrough 截圖存下來，期末報告「方法與應用」章節直接可用。
