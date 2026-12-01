# 交接：EZFUN 播種系統（seeding）＋整單系統（order-batcher）

## 使用者偏好
- 一律用**繁體中文**回覆；專有名詞第一次出現要先解釋，確認懂了之後才繼續用。
- 使用者提出設計時，先想過目前有哪些可行方案，再提出建議。
- 使用者給過的長期指示：「完成就合併 PR」。每個工作段落做完：commit → push → 開 PR → merge。
- 動到 Firebase 規則這類共用、對外的設定時，使用者要求**謹慎、不能危害公司和員工權益**：先在模擬器測過，再一步一步教使用者在後台操作，絕不顛倒順序。

## Repo 與分支
- `jay77jay/seeding`（`seeding.html` 單一檔案，手機播種頁，線上 https://jay77jay.github.io/seeding/）
- `jay77jay/order-batcher`（`order-batcher.html` 單一檔案，電腦整單系統）
- 前一個工作階段的開發分支：`claude/multi-branch-inventory-order-menu-fvwp4u`（已全部合併進 main）。新工作階段請用自己被指定的分支。
- 版本字串：seeding 用 `SEED_VERSION`（目前 `2026-11-30-8`）；order-batcher 用 `CHANGELOG` 陣列第一筆（目前 `1.39`）。每次改動都要更新。

## 已完成（細節看 PR 和 commit，這裡不重複）
- order-batcher PR #1、#2：結果分頁分組（v1.36）、發布播種任務必選倉庫（v1.37）、大型專案勾選（v1.38）
- seeding PR #1～#6：任務頁簡化、登入後選倉庫、大型專案頁、商品位置（上傳 SG 檔／依位置排序／現場修正清單）、臨時人員 QR Code（匿名登入）、改名「商品位置管理」、大型專案頁固定展開 5 波
- 設計與資料結構說明：`seeding/seeding.html` 開頭的註解（Firestore 集合）、`seeding/README.md`
- **Firestore 規則最新一版由使用者在 2026-12-01 發布**（只有 Hub 名單內的員工能讀寫＋開通申請＋訪客唯讀）：內容＝`seeding/firestore.rules`。變更紀錄、還原點、待觀察事項、尚未處理的風險都在 `seeding/docs/firestore-rules-log.md`，接手前**務必先看這份**。

## 尚未完成／待辦
1. **臨時人員流程的實際測試**（正式環境）還沒做：正職在任務「⋯」→ 臨時人員 QR Code → 用無痕視窗報到 → 停用後應顯示「權限已停用」。建議在 12 月底 10,000 單的專案之前完成。
2. **待觀察**：少用的 Hub 系統如果出現「Missing or insufficient permissions」，最可能是 7～8 月某個用匿名登入的舊程式（使用者忘了是哪個）。處理方式：補上專用規則，在模擬器測過再請使用者發布，或請使用者用版本紀錄還原。
3. ~~已知風險：任何 Gmail 都能讀寫整個資料庫~~ → 2026-12-01 規則改成只有 Hub 名單能讀寫（見規則紀錄）。要讓 Melvin 知道 Hub 改了開通申請／訪客流程，請他 `git pull`。
4. 位置表目前只上傳了汐止倉的一部分，其他倉庫等需要時再上傳。
5. Hub 現在每個人都被勾了全部 7 個倉庫（Melvin 之後會讓 Hub 登入時選倉別）。到時播種頁的「選倉」要改成讀 Hub 的選擇。

## 測試方法
- 如果 CDN（cdnjs / jsdelivr / gstatic）被網路政策擋住：用 Playwright 測時，攔截網址改成本機 npm 套件（`xlsx-js-style`、`qrcodejs`）或空檔案。注意 `page.route` **後註冊的優先**。
- 示範模式：`seeding.html?demo=1`（`&big=1` 會多一個 14 波的大型專案；`&join=DEMO` 以臨時人員身分進入；`&mix=1` 第 1 波混物流）。
- 畫面自動測試（改完先跑）：`seeding/tests/e2e.cjs`、`order-batcher/tests/e2e.cjs`（後者會順便把發布結果餵進播種頁，需要兩個 repo 放在同一層）、`order-batcher/tests/shipgroup.test.mjs`（物流欄歸類，免瀏覽器）。各 repo 的 `tests/` 裡 `npm i` 安裝本機套件（CDN 被擋時代替），雲端環境 Playwright 已在全域：`NODE_PATH=$(npm root -g) node e2e.cjs`。
- 規則測試：`seeding/tests/rules.test.mjs`。需要 Firebase 模擬器（需要 Java）：`npm i firebase-tools@13.29.1 @firebase/rules-unit-testing@3.0.4 firebase@10.14.1`，再執行 `npx firebase emulators:exec --only firestore --project demo-seeding "node tests/rules.test.mjs firestore.rules"`。

## 建議使用的 skills
- `mattpocock-skills:grilling`：使用者提出新需求或設計時，先用這個釐清（使用者喜歡一輪一輪的問答，每題附推薦答案）
- `mattpocock-skills:diagnosing-bugs`：使用者回報某系統出現權限錯誤或畫面異常時
- `run`：要實際打開頁面截圖確認時
- `anthropic-skills:xlsx`：要處理使用者上傳的 SG 匯出檔或 Excel 時
