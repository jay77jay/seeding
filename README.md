# 播種配貨（手機）

EZFUN 倉庫散單播種用的手機頁。任務由整單系統 order-batcher 的「發布播種任務」建立（Firestore `seeding_tasks`），被指派的同事用 Google 登入後操作。

- 網址：https://jay77jay.github.io/seeding/
- 籃號：A 面 1～25、B 面 26～50，每面 5 層 × 5 格，從最上層左邊開始。
- 倉庫：登入後選「今天在哪個倉」（Hub 帳號勾的倉庫），只看那個倉的任務。選擇存在雲端 `hub_user_prefs/{email}`（換手機也跟著走；Hub 之後登入選倉時寫同一份，播種頁會自動跟著換）。
- 大型專案：order-batcher 發布時勾選（「專案出貨」模式預設勾），播種頁另外放在「大型專案」分頁。
- 客戶與位置開關：order-batcher 發布時選客戶（任務 `client`，只查這個客戶的位置）與「依庫存表顯示庫存位置」（任務 `showLoc`，false＝不顯示位置、撿貨依品名排）；發布時標成新品的商品（`isNew`）顯示「新品・尚無位置」。
- 商品位置：任務清單的「商品位置管理」上傳 SG 庫存匯出檔，或畇成「物品基本資料」（檔案沒有客戶，上傳時選；一次一家）（Hub 管理員與名單內的人）；撿貨依位置排序，同事可按「位置不對」修正，主管在修正清單結案。「產生 SG 專用檔」：選 SG 剛匯出的貨架分配檔，下載 ① 建立貨架檔 ② 移動位置檔，位置表順便更新；匯入 SG 後按「SG 已匯入完成」就更新位置並結案，下次選 SG 檔時核對有沒有漏匯（v2026-12-31-9）。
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
- 包材紀錄（v2026-12-09-1）：任務頁「📦 包材紀錄」，同仁整批做完再填（先選物流超商／蝦皮／宅配 → 選包材＋數量 → 儲存這筆，可以分好幾次往上疊、編輯、刪除）。系統用每單的物流自動算應填單數（取消、保留不出貨不算），外包裝少於單數提示「差 N 單」、多於提示「拆箱？」，不擋操作。下方自動換算 ERP 工序（包材合計＋寄件處理[超商／蝦皮](小中大)）。登記人從任務清單「📋 包材待登記」登記後按「已登記 ERP」鎖定；登記人名單在待登記頁最下面（只有 Hub 超級管理員能改，存 `pack_settings/config`）。資料存 `pack_records/{taskId}`，**任務刪除後保留**（之後累積包材規則用）。
- 裝箱（v2026-12-31-2，現場領取每 N 單一箱）：任務「⋯」→「裝箱設定」開啟，要拿標籤核對起始單序。批次頁寫每一段放第幾箱、「裝箱」分頁看哪幾箱到齊，數量對了才能封箱。資料在任務文件 `boxing`、`boxSeal`，不改單序與批次；箱號算法跟 order-batcher 的 `assignBoxes` 一樣，改一邊要兩邊一起改。測試 `tests/box.e2e.cjs`。
- 剩餘批次改散單播種（v2026-12-31-3）：要先開裝箱設定。還沒開始包的批次改成散單波次，一面 25 籃＝一箱、籃號＝箱內順序，單序與箱號不變；原批次留空殼 `moved` 供復原。測試 `tests/scatter.e2e.cjs`、真的 transaction 用模擬器 `tests/scatter.db.cjs`。
- 散單重排成一面一箱（v2026-12-31-5）：單序從箱子中間開始排、還沒人動過的散單波次可以重排（`realignPlan`）；重排前整份存在 log（action `realign`、`backup`）。
- 客戶進度（v2026-12-31-10，任務發布者與 Hub 管理員）：大型專案任務頁「📅 客戶進度」（日常任務在「⋯」）。每天下班前存一個回報節點，回報數可調整、實際數一起保留，隔天從回報累計接著算；漏按可補記。給客戶的文字範本只在 `progText`。資料 `seeding_reports/{taskId}`，任務刪除後保留。測試 `tests/progress.e2e.cjs`。
- 版本字串在 `seeding.html` 的 `SEED_VERSION`（`sw.js` 的 `SW_VERSION` 一起改）。
