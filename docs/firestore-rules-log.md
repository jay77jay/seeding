# Firestore 規則變更紀錄（Firebase 專案 ezfun-warehouse-billing）

Hub 所有系統共用同一份規則。改規則前，先在 Firebase 模擬器跑 `tests/rules.test.mjs`；發布後若有異常，到 Firebase 後台 Firestore → 規則 → 左側版本紀錄還原。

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

### 已知風險（尚未處理，需要和 Melvin 討論）
- `isStaff()` 只檢查「用 Google 帳號登入」，**沒有檢查帳號在不在 Hub 名單**。任何人用自己的 Gmail 登入任一個 Hub 頁面，就能讀寫整個資料庫。Hub 的名單檢查只在畫面上。
- 要補的話，規則要比對 `hub_settings/users`，會影響 Hub 所有系統（還有 `xintea-b2b-worker` 這類服務帳號），要先確認各系統用哪些帳號。
