# 播種配貨（手機）

EZFUN 倉庫散單播種用的手機頁。任務由整單系統 order-batcher 的「發布播種任務」建立（Firestore `seeding_tasks`），被指派的同事用 Google 登入後操作。

- 網址：https://jay77jay.github.io/seeding/
- 籃號：A 面 1～25、B 面 26～50，每面 5 層 × 5 格，從最上層左邊開始。
- 倉庫：登入後選「今天在哪個倉」（Hub 帳號勾的倉庫），只看那個倉的任務。選擇存在雲端 `hub_user_prefs/{email}`（換手機也跟著走；Hub 之後登入選倉時寫同一份，播種頁會自動跟著換）。
- 大型專案：order-batcher 發布時勾選（「專案出貨」模式預設勾），播種頁另外放在「大型專案」分頁。
- 客戶與位置開關：order-batcher 發布時選客戶（任務 `client`，只查這個客戶的位置）與「依庫存表顯示庫存位置」（任務 `showLoc`，false＝不顯示位置、撿貨依品名排）；發布時標成新品的商品（`isNew`）顯示「新品・尚無位置」。
- 商品位置：任務清單的「商品位置管理」上傳 SG 庫存匯出檔（Hub 管理員與名單內的人）；撿貨依位置排序，同事可按「位置不對」修正，主管在修正清單結案。
- 臨時人員：任務「⋯」→「臨時人員 QR Code」，臨時人員掃描後輸入姓名就能加入（匿名登入，不需要 Google 帳號、不進 Hub），只能操作這個任務；停用 QR Code 或結束任務後立刻失效。
- 資料庫規則：`firestore.rules`（變更紀錄與待觀察事項：`docs/firestore-rules-log.md`）（要貼到 Firebase 後台 Firestore → 規則）。改規則前先跑測試：`tests/rules.test.mjs`（需要 Firebase 模擬器，`npx firebase emulators:exec --only firestore "node tests/rules.test.mjs firestore.rules"`）。
- 物流：order-batcher 沒勾「依物流分段」時一波會混多家物流，每一籃記自己的物流（`orders[].ship`），籃子圖右上角與籃子頁會標示。
- `?demo=1`：假資料測試模式，不連資料庫（`&big=1` 多一個大型專案；`&join=DEMO` 以臨時人員身分進入；`&mix=1` 第 1 波混物流）。
- 畫面自動測試：`tests/e2e.cjs`（Playwright，示範模式跑完撿貨、播種、檢查、異動、位置管理、大型專案、臨時人員、混物流）。`cd tests && npm i && node e2e.cjs`；Playwright 已裝在全域時加 `NODE_PATH=$(npm root -g)`。
- 手機推播（v2026-12-03-4）：任務清單上方「🔔 新任務通知」，每支手機自己勾要收哪幾個倉；order-batcher 發布任務時寫 `push_outbox`，Cloud Function（`notify/`）發送，點通知打開任務清單。發布者本人不收。iPhone 要 iOS 16.4 以上、先加入主畫面（`manifest.webmanifest`、`icons/`），從主畫面開才收得到；`sw.js` 收推播。頁面開著時新任務另有提示音＋標題閃。
  - 資料：`push_subs/{endpoint 雜湊}`（email、endpoint、keys、topics＝`seeding:倉名`）、`push_outbox`（topic、title、body、url、tag、by、byName、app、at；Function 寫回 status、sent、removed…）、`push_rate`（每人每分鐘最多 6 則）。主題 `test`＝只送給發送者自己（測試鈕）。
  - 其他工具要發通知：在 `push_outbox` 新增一筆，`topic` 用 `系統:對象`（例如之後的 `leave:主管`），手機端照播種頁的訂閱方式存 `push_subs`。
  - 部署（同一個 Firebase 專案，獨立的 functions codebase，不動 Melvin 的 Hub functions）：`firebase deploy --only functions:notify`。金鑰在 `notify/.env`（不進 git，範本 `.env.example`）；公開金鑰同時寫在 `seeding.html` 的 `PUSH_KEY`。**換金鑰＝所有手機要重開通知**。
  - 測試：規則 `tests/rules.test.mjs`（含推播 27 項）；Function `tests/notify.test.mjs`（Firestore＋Functions 模擬器，推播送到本機假伺服器，用法寫在檔案開頭）。
- 版本字串在 `seeding.html` 的 `SEED_VERSION`（`sw.js` 的 `SW_VERSION` 一起改）。
