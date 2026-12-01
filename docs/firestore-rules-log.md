# Firestore 規則變更紀錄（Firebase 專案 ezfun-warehouse-billing）

Hub 所有系統共用同一份規則。改規則前，先在 Firebase 模擬器跑 `tests/rules.test.mjs`；發布後若有異常，到 Firebase 後台 Firestore → 規則 → 左側版本紀錄還原。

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
