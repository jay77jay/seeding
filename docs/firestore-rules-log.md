# Firestore 規則變更紀錄（Firebase 專案 ezfun-warehouse-billing）

Hub 所有系統共用同一份規則。改規則前，先在 Firebase 模擬器跑 `tests/rules.test.mjs`；發布後若有異常，到 Firebase 後台 Firestore → 規則 → 左側版本紀錄還原。


## 2026-12-31（第二次）播種客戶進度：seeding_reports（**待發布**）

- **為什麼**：主管每天記錄回報客戶幾單，一般員工、臨時人員、訪客不該看到。
- **改了什麼**：`seeding_reports` 從員工預設規則排除；只有任務發布者（`owner`）和 Hub 管理員能讀寫，`v` 每次要加 1（舊的不能蓋掉新的），不能刪。其他集合不變。
- **搭配**：先發布規則再推播種頁。規則沒發布時功能照常能用，但資料庫擋不住一般員工讀取。
- **待觀察**：任務的 `createdBy` 員工本來就能改（任務預設規則），所以擋不住刻意竄改發布者的內部人員。
- **測試**：模擬器 248 項全過（新增 20 項）。
- **發布**：還沒。還原點＝同日第一次那版（ruleset e398ef7b…）。

## 2026-12-31 播種臨時人員：開放撿貨的人可以「一起撿／接手」

- **為什麼**：同一批中途換人撿，第二個人沒有紀錄。播種頁 v2026-12-31-1 加「我也來撿」「我接手」。
- **改了什麼**：開放撿貨（canPick）的臨時人員，`picked` 多一個可以寫的格子 `hp_<自己的 uid>`，`by` 必須是自己；別人的格子不能動。其他不變。包裝的「我從這一單開始做」寫在 `placed`，原本就可以，沒有改規則。
- **搭配**：規則先發布，再推播種頁。規則還是舊版時，只有這些臨時人員按「我也來撿」會儲存失敗，員工不受影響。
- **測試**：模擬器 228 項全過（新增 10 項）。
- **發布**：2026-12-31 Claude 用 `firebase deploy --only firestore:rules`（Jay 同意）。發布前線上版＝12/30 第二次那版（ruleset 6b47786c…），**還原點就是那一版**。發布後線上版＝本機檔案（ruleset e398ef7b…）。

## 2026-12-30（第二次）播種臨時人員：可以對個別人開放批次撿貨

- **為什麼**：Jay 希望表現好的臨時人員也能撿批次的貨。
- **改了什麼**（只動臨時人員在 `kind:'batch'` 的寫入）
  - `seeding_guests/{uid}.canPick == true` 的人可以寫 `picked`（start／done／open／place）；只能寫自己的，不能取消或蓋掉別人的（place 可以改）
  - `canPick` 由員工寫（畫面只給發布者和管理員按鈕）；臨時人員報到時不能帶、之後也不能自己改
  - 還是不能標取消、按已處理
- **搭配**：規則先發布，再推播種頁 v2026-12-30-3。
- **測試**：模擬器 218 項全過（新增 24 項）。
- **發布**：2026-12-30 Claude 用 `firebase deploy --only firestore:rules`（Jay 同意）。發布前線上版＝同日第一次那版（ruleset 27332eb5…），**還原點就是那一版**。發布後線上版＝本機檔案（ruleset 6b47786c…）。

## 2026-12-30 播種臨時人員：批次只能檢查包裝

- **為什麼**：批次的「撿好了」「已處理」「取消」，臨時人員的畫面沒有按鈕，但規則沒擋。
- **改了什麼**（只收緊臨時人員在 `kind:'batch'` 的寫入；散單、員工、其他系統不變）
  - 只能改 `placed`、`checked`、`issues`、`issueKey`；不能改 `picked`
  - 問題一次一筆，key 要寫在 `issueKey`；只能是缺件／多件／拿錯／其他，不能帶 `solved`、不能標取消或蓋掉取消，`by` 必須是自己
- **搭配**：播種頁 v2026-12-30-2 先上線。更舊的畫面回報批次問題會「儲存失敗」，重新整理即可。
- **測試**：模擬器 194 項全過（新增 26 項）。
- **發布**：2026-12-30 Claude 用 `firebase deploy --only firestore:rules`（Jay 同意）。發布前線上版＝repo 12/24 版（ruleset 9071e025…），**還原點就是那一版**。發布後線上版＝本機檔案（ruleset 27332eb5…）。

## 2026-12-24 線上點貨訪客：count_invites、count_guests、count_projects

- **為什麼**：線上點貨（`goods-count`）要讓沒有 Hub 帳號的人掃 QR Code、填名字就能點貨（Jay 選的做法）。
- **改了什麼**（只增加，原本的規則沒動；員工照預設規則讀寫）
  - `count_invites/{code}`：匿名只能用完整的碼讀一筆，不能列出
  - `count_guests/{uid}`：匿名只能寫自己的報到資料，邀請碼要有效且屬於那張點貨單；可以更新（改名字、換到別張）
  - `count_projects/{pid}`：訪客只能讀被邀請的那一張（含照片、紀錄）；只能用自己的名字新增數量、取消自己的紀錄；不能改數量、不能刪、不能改應有數量；點貨結束或邀請碼停用後不能填
- **測試**：模擬器 168 項全過（新增點貨 41 項）。
- **發布**：2026-12-24 Claude 用 `firebase deploy --only firestore:rules`（Jay 同意）。發布前用規則 API 比對線上版＝repo 12/9 版（ruleset 1723965e…），沒有別人改過；**還原點就是那一版**。發布後再讀一次線上版＝本機檔案（ruleset 9071e025…）。

## 2026-12-09 播種包材紀錄：pack_records、pack_settings

- **為什麼**：播種頁新增「📦 包材紀錄」，同仁填包材用量給登記人登記 ERP；登記後不能再被一般員工改。
- **改了什麼**
  - 預設規則排除 `pack_records`、`pack_settings`
  - `pack_records/{taskId}`：員工＋可看播種的訪客能讀；員工能新增／修改（status 必須是 open、taskId＝文件 id），已登記（registered）後只有登記人能改；**任何人都不能刪**（任務刪掉也要保留）
  - 登記人＝Hub 超級管理員，或 `pack_settings/config.registrars` 名單內的員工
  - `pack_settings/{doc}`：員工能讀，只有 Hub 超級管理員能寫
  - 臨時人員（匿名）讀不到（播種頁對臨時人員不顯示包材紀錄）
- **測試**：模擬器 127 項全過（新增包材 21 項）。
- **發布**：2026-12-09 Claude 用 `firebase deploy --only firestore:rules`（Jay 同意）。發布前用規則 API 比對線上版＝repo 12/3 版（ruleset 665de8e5…，2026-12-03 08:38 UTC），沒有別人改過；**還原點就是那一版**。發布後再讀一次線上版＝本機檔案。

## 2026-12-03 手機推播：push_subs、push_outbox、push_rate

- **為什麼**：同仁不知道有新的播種任務（Discord 訊息被洗掉）。改成 order-batcher 發布時推播到手機，設計見 `README.md`「手機推播」。
- **改了什麼**
  - 預設規則排除 `push_subs`、`push_outbox`、`push_rate`（不再讓所有員工讀寫）
  - `push_subs/{id}`：員工只能讀、刪自己的（email＝自己）；建立／更新時 email 一定是自己、欄位限定、topics 最多 10 個。同一支手機換人登入可以改成自己的
  - `push_outbox/{id}`：員工只能新增、`by` 一定是自己、欄位與長度限定；只能讀自己發的（看結果），不能改、刪
  - `push_rate`：前端完全不能讀寫（只有 Cloud Function 用 Admin SDK）
- **測試**：模擬器 106 項全過（新增推播 27 項，原有 79 項不變）。
- **發布**：2026-12-03 Claude 用 `firebase deploy --only firestore:rules`（Jay 同意）。發布前用規則 API 比對線上版＝repo 12/2 版（ruleset b70568aa…，2026-12-02 11:13），沒有別人改過；**還原點就是那一版**。
- **同時部署**：`firebase deploy --only functions:notify` → `notify:pushOutbox`（asia-east1，Node 22）。Melvin 的 onNewBooking、receiveNotification、sendDiscordNotify（預設 codebase）沒動。部署時 CLI 自動啟用了 firebaseextensions API（免費）。
- **發布後確認**：用 REST 寫一筆 topic=test、發送者是不存在帳號的 push_outbox → 約 2 秒回 `sent`（0 台），測試資料已刪。新觸發器剛建好的前 1～2 分鐘寫入的不會觸發。

## 2026-12-02 心茶 B2B 工作程式可以讀寫禮盒工具

- **症狀**：12/2 心茶第 1 段「禮盒增加數」失敗：`⚠ 讀取資料失敗：Missing or insufficient permissions`（10:32、10:53 兩次）。
- **根本原因**：12/1 那節寫「`xintea-b2b-worker` 用 Admin SDK，不受規則影響」不完整。`b2c-start.js` 還會用 `firebase-key.json` 簽**自訂登入憑證**，以 `xintea-b2b-worker` 身分登入禮盒網頁 `xintea-giftbox.html`；網頁的讀寫要過規則，而這個帳號不在 `hub_settings/users` → `isMember()` 不成立 → 被擋。
- **重現**：用同一個自訂憑證走 REST 讀 `xintea_giftbox/perm-probe-do-not-create`（不存在的文件，不碰正式資料）→ HTTP 403；模擬器 `tests/rules.test.mjs` 新增 10 項，改前 5 項失敗。
- **改了什麼**：新增 `isXinteaWorker()`（uid＝`xintea-b2b-worker` 且是自訂登入），只開放 `xintea_giftbox/**`、`xintea_giftbox_snaps/**` 讀寫；其他集合照舊擋。備份 `firestore.rules.bak_2026-12-02-1`。
- **測試**：模擬器 79 項全過。
- **發布**：2026-12-02 Claude 用 `firebase deploy --only firestore:rules`（Jay 同意）。發布前比對線上版＝repo 12/1 版（ruleset b0e6c48f…，2026-12-01 12:05），沒有別人改過；還原點就是那一版。
- **發布後確認**：同一個 worker 自訂憑證讀 `xintea_giftbox`、`xintea_giftbox_snaps` → HTTP 404（可讀）。
- **已實跑（2026-12-02）**：工作台「只重跑禮盒＋採購單」，Jay 回報重跑好了。
- **教訓**：之後要盤點「有沒有程式用非 Google 帳號登入網頁」——自訂登入、匿名登入的網頁都要過規則，Admin SDK 才不受影響。

## 2026-12-01 只有 Hub 名單內的員工能讀寫＋開通申請＋訪客唯讀

- **發布者**：Jay（內容＝本 repo 的 `firestore.rules`；發布前在模擬器跑 `tests/rules.test.mjs` 69 項全部通過）
- **還原點**：發布前的版本是「2026-11-30 下午 12:10」（上一節那一版）。發布前確認後台最新版就是它，沒有別人改過。
- **改了什麼**
  - 預設規則：`isStaff()`（任何 Google 帳號）→ `isMember()`（在 `hub_settings/users` 名單，或在 `hub_settings/global.admins`），email 大小寫兩種都比對
  - `hub_settings`：員工可讀、只有 Hub 管理員可寫；`hub_user_prefs`：只能讀寫自己的、只能選自己有的倉
  - 新集合 `hub_access_requests/{email 小寫}`：本人只能建立 pending、只能讀自己的；管理員看全部、改、刪
  - 訪客（申請 `status=='guest'`）：可讀 `hub_settings/global`、`hub_notices`，以及 `systems` 勾到的系統（目前只有播種：`seeding_tasks`＋`rounds`/`log`、`seeding_locations`、`seeding_loc_fixes`、`seeding_settings`），全部唯讀
  - `storage_units`、`storage_bookings`、播種臨時人員規則不變
- **為什麼**：上一版只擋匿名，任何 Gmail 登入就能讀寫整個資料庫（上一節「已知風險」）。設計見 `docs/hub-membership-proposal.md`、`docs/hub-visitor-design.md`。
- **前置**：Hub 已拿掉自動登記並加上開通申請（hub-2026-11-30-2）；播種頁有訪客唯讀模式（v2026-11-30-11）；Jay 確認每天用工具的同事都在名單內。
- **發布當下確認過**
  - Hub、出貨回報、播種、order-batcher、包材計算、繪馬梨：Jay 用自己的帳號點過，都正常
  - 後台「規則測試區」get `seeding_tasks/test`（google.com、已驗證 email）：`stranger@gmail.com` → 已拒絕；Jay 自己的帳號 → 已允許
- **還沒實測**：真的名單外帳號登入 Hub → 待審核 → 設為訪客 → 播種唯讀（模擬器瀏覽器測試已過：Hub 51 項、播種 25 項）。第一位新同事登入時順便確認。

### 待觀察
- 有同事說「沒有權限」→ 多半是不在名單（例如沒開過 Hub 的人）：請他登入 Hub 送出申請，管理員核准即可，不用改規則。
- 服務帳號（`xintea-b2b-worker`）、Cloud Functions 用 Admin SDK，不受規則影響。

## 2026-11-30 排除匿名身分＋播種臨時人員

- **發布者**：Jay（規則內容＝本 repo 的 `firestore.rules`，發布前用後台編輯框的實際內容在模擬器跑 50 項測試全部通過）
- **還原點**：發布前的版本是「2026-05-11 下午 5:18」（版本紀錄裡有 ⭐ 的那一版）
- **改了什麼**
  - 預設規則：`request.auth != null`（有登入就能讀寫全部）→ `isStaff()`（登入且**不是匿名**）
  - 原本的 `storage_units`（公開讀）、`storage_bookings`（公開送出預約）不變
  - 新增播種臨時人員規則：`seeding_invites`、`seeding_guests`、被邀請任務的 `seeding_tasks` / `rounds` / `log`、`seeding_locations`、`seeding_loc_fixes`
- **為什麼**：匿名登入早就是「已啟用」，舊規則下任何人不用帳號就能讀寫整個 Hub。新規則把這個洞補起來，同時讓播種臨時人員只能進被邀請的任務。
- **發布當下確認過**：常用的系統都正常（Jay 確認）。

### 發布前的調查
- Authentication 登入方式：Google、匿名都已啟用（匿名是 Jay 之前開發某個程式時開的，忘記是哪個）
- 匿名使用者只出現在 2026-07-24～08-17，每筆都只在建立當天登入過一次，之後沒有新的匿名登入 → 判斷是開發測試留下的，目前沒有系統在用
- `xintea-b2b-worker`（沒有 Google 圖示）：服務帳號，不是匿名身分，新規則下照常
- 能搜尋到的程式碼（order-batcher、seeding）只有新的臨時人員功能用匿名登入；其他 repo 沒有查到

### 待觀察（有遇到請回報）
- 少用的系統還沒全部跑過。如果某個系統出現「Missing or insufficient permissions／沒有權限」，最可能是它用了匿名登入（7～8 月那個開發中的程式）→ 告訴 Claude 是哪個系統，補上它的專用規則（先在模擬器測過再發布），或先用版本紀錄還原。

### 已知風險（2026-12-01 已處理，見上一節）
- `isStaff()` 只檢查「用 Google 帳號登入」，**沒有檢查帳號在不在 Hub 名單**。任何人用自己的 Gmail 登入任一個 Hub 頁面，就能讀寫整個資料庫。Hub 的名單檢查只在畫面上。
- 要補的話，規則要比對 `hub_settings/users`，會影響 Hub 所有系統（還有 `xintea-b2b-worker` 這類服務帳號），要先確認各系統用哪些帳號。
