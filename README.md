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
- 版本字串在 `seeding.html` 的 `SEED_VERSION`。
