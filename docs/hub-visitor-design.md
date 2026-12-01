# 設計：Hub 開通申請與訪客

給改 Hub 的 session（repo `melvinliao/ezfun-warehouse`，檔案 `ezfun-hub/public/index.html`）照著做。提案人：Jay。日期：2026-11-30。
規則 `firestore.rules`（2026-12-01 已發布）、測試 `tests/rules.test.mjs`（69 項，2026-11-30 模擬器全過）都在這個 repo。前情見 `docs/hub-membership-proposal.md`。

## 要解決的問題
Hub 拿掉自動登記以後（hub-2026-11-30-1），不在名單的人登入只看到「這個帳號還沒有開通，請把 email 傳給管理員」。新人得自己找 Jay／Melvin 傳 email，管理員再手動打字新增，容易打錯，也不知道誰在等。
新進員工常常還沒決定分到哪個倉，但已經需要先看某些系統（例如播種）。

## 已決定（Jay 2026-11-30）
- 不在名單的人登入：**什麼都看不到**，畫面顯示「已通知管理員，等待開通」。
- 通知：管理員打開 Hub 時看到**鈴鐺紅點**和「**待審核 N 筆**」。不做 Email、LINE。
- 管理員三選一：
  - **員工**：勾倉庫（至少一個），加進 `hub_settings/users`。
  - **訪客**：勾系統（預設全不勾），只能**看**，不能改任何資料。
  - **拒絕**。
- 訪客 = 還沒分倉的新進員工。分倉後在管理頁**一鍵轉成員工**（勾倉庫）。

## 資料：`hub_access_requests/{email 小寫}`

| 欄位 | 誰寫 | 說明 |
|---|---|---|
| `email` | 本人建立時 | 小寫，和文件 id 相同 |
| `name` | 本人建立時 | Google 顯示名稱，**最多 50 字**（超過要截斷，規則會擋） |
| `status` | 本人建立時只能是 `pending`；之後只有管理員能改 | `pending` 待審核／`guest` 訪客／`approved` 已轉員工／`rejected` 拒絕 |
| `at` | 本人建立時 | `Date.now()` 毫秒數 |
| `systems` | 管理員 | 訪客能看的系統 id 陣列，例如 `['seeding']` |
| `decidedBy`、`decidedAt` | 管理員 | 誰、什麼時候處理的 |

規則重點（已寫在 `firestore.rules.next`）：
- 本人：只能 `get` 自己那筆；`create` 只能有 `email/name/status/at` 四個欄位，`status` 必須是 `pending`。建立後**不能自己改、不能刪**（不能把自己升成訪客）。
- 管理員（`hub_settings/global.admins`）：可以列出全部、改、刪。
- 被拒絕的人**不能再送一次**（文件已存在，create 不成立）。要讓他重新申請：管理員把那筆申請刪掉。
- 不用 `hub_notifications` 通知管理員：陌生人不能寫那個集合（規則擋，避免被灌通知）。鈴鐺數字由管理員自己查 `hub_access_requests` 算出來。

## Hub 登入流程（改 `onAuthStateChanged` 那一組，只能有一組）

```
登入
├─ 讀 hub_settings/global + hub_settings/users 成功
│   ├─ 在名單 或 是管理員 → 員工畫面（照現在）
│   │    └─ 是管理員 → 另外讀 pending 申請數，顯示鈴鐺／「待審核 N 筆」
│   └─ 不在名單 → 走「不在名單」
└─ 讀取失敗（新規則下，名單外的人讀不到）→ 走「不在名單」

不在名單：
  讀 hub_access_requests/{我的 email 小寫}
  ├─ 不存在 → 建立 {email, name, status:'pending', at}，顯示「已通知管理員，等待開通」
  ├─ pending → 顯示「已通知管理員，等待開通」（同上，不重複建立）
  ├─ rejected → 顯示「這個帳號沒有開通，有問題請聯絡管理員」（不要再建立，規則會擋）
  ├─ approved → 名單讀取卻不在名單：顯示「開通資料異常，請聯絡管理員」（管理員可能已把人刪掉）
  └─ guest → 訪客畫面
```

- **新版 Hub 要在「現行規則」和「下一版規則」下都能正常運作**（Hub 先上線、規則後發布）。現行規則下陌生人讀得到名單，所以判斷「在不在名單」不能只靠讀取失敗。
- 所有「不在名單」畫面都保留「改用其他帳號登入」按鈕（現在的 `#btn-switch-account`）。
- 讀自己的申請失敗（網路等）→ 顯示原本的「還沒有開通」文字＋錯誤訊息，不要整頁卡住。

## 訪客畫面
- 只顯示 `systems` 裡勾的系統卡片，其他系統**完全不顯示**（不是顯示鎖頭）。沒勾任何系統 → 顯示「管理員還沒開放系統給你，請稍候」。
- 公告（`hub_notices`）可以看；個人通知（`hub_notifications`）讀不到，照現在 catch 成空陣列即可。
- 不顯示 ⚙ 管理按鈕、不顯示選倉別（訪客不能存 `hub_user_prefs`）。
- 頁首標示「訪客（唯讀）」。
- `canAccess()` 現在對「不在名單的人」回傳 true（給管理員用）。訪客要另外判斷：`visitor ? systems.includes(id) : 原本邏輯`，**不能落到 true**。

### 訪客能勾哪些系統
只能勾**規則有開放的系統**。Hub 裡放一個常數，和規則同步：

```js
// 訪客可看的系統：每一個都要在 firestore.rules 的「訪客能看的系統」段落有對應規則並經模擬器測過，才能加進來
const VISITOR_SYSTEMS = ['seeding'];
```

- 目前只有播種（`seeding`）。Hub 的 `SYSTEMS` 陣列**現在沒有播種**，要新增一張卡片：`id:'seeding'`、`name:'播種配貨'`、`url:'https://jay77jay.github.io/seeding/'`、**不要 `embed:true`**（另開分頁，手機用）。
- 內嵌（`embed:true`）的子系統自己會讀 `hub_settings/users` 判斷權限，訪客讀不到會出錯，所以不能直接開放給訪客；要開放某個系統，先改那個系統＋規則＋測試。

## 管理頁
- 「帳號管理」分頁最上面新增「**待審核**」區塊（只有 pending 時顯示），每筆：名稱、email、申請時間，三個按鈕：
  - **設為員工** → 展開倉庫勾選（沿用 `renderNewUserWh` 的倉庫 chips，至少勾一個）→ 確定：
    1. `saveHubUser(email, {name, warehouses, blockedSystems: []})`
    2. 申請改成 `{status:'approved', decidedBy, decidedAt}`
    （順序不能反：先進名單才有權限；第 2 步失敗也不影響使用，只是申請還留著）
  - **設為訪客** → 展開系統勾選（只列 `VISITOR_SYSTEMS`，預設全不勾）→ 確定：`{status:'guest', systems, decidedBy, decidedAt}`
  - **拒絕** → confirm 後 `{status:'rejected', decidedBy, decidedAt}`
- 「**訪客**」區塊：列出 `status=='guest'` 的人，可以改勾系統、**轉成員工**（同「設為員工」）、**撤銷**（改 `rejected`，立刻失去權限）。
- 「已拒絕」可以收合顯示，每筆有「刪除申請」（刪掉後對方下次登入會重新送申請）。
- 鈴鐺：管理員登入後查 `where('status','==','pending')` 的數量，顯示在頁首（紅點＋數字）和 ⚙ 按鈕上；點了直接打開管理頁帳號分頁。打開 Hub 時查一次即可，不需要即時監聽。
- 全部用 index（數字）傳給 onclick，不要拼 email 字串（CLAUDE.md 規則）。寫入都是單筆 `updateDoc`／`saveHubUser`，不要整份覆蓋。

## 播種頁要跟著改（第 6 項，Hub 做完再做）
下一版規則下，訪客讀不到 `hub_settings/users`，播種頁現在的 `profile()` 會失敗。要改成：
- 讀名單失敗 → 讀 `hub_access_requests/{email}`，`status=='guest'` 且 `systems` 含 `seeding` → **唯讀模式**。
- 唯讀模式：不能加入任務（`join` 會寫任務，規則擋）、不能撿貨／播種／檢查／回報位置、不能發布或切換到存雲端的倉庫。
- 倉庫：訪客不能存 `hub_user_prefs`，選倉只存在手機本機（`seedWh`），任務清單照選的倉庫查。

## 上線順序
1. 改 Hub（這份設計）→ 本機模擬器跑瀏覽器測試（現行規則、下一版規則各一次）→ 部署 Hub。
2. 播種頁唯讀模式（有訪客被勾播種時才急）。
3. 規則：`firestore.rules.next` 改名成 `firestore.rules` 發布（Jay 在後台：記還原點 → 貼上 → 發布 → 各系統點一次）。

## Hub 要通過的測試（擴充 scratchpad 的 `hub-e2e.mjs`，兩套規則都跑）
1. 陌生 Gmail 登入 → 顯示「已通知管理員」、自動建立 pending 申請、看不到任何系統。
2. 同一人再登入 → 不重複建立、仍顯示等待。
3. 管理員登入 → 鈴鐺顯示 1、「待審核 1 筆」。
4. 設為員工（沒勾倉庫要擋）→ 名單多一人、申請 approved → 那人登入看到員工畫面。
5. 設為訪客、勾播種 → 那人登入只看到播種卡片、標示訪客、沒有 ⚙、沒有選倉別。
6. 訪客沒勾任何系統 → 顯示「管理員還沒開放系統」。
7. 訪客轉員工 → 登入變員工畫面。
8. 撤銷訪客／拒絕 → 那人登入顯示沒有開通，不會再建立申請。
9. 刪除被拒絕的申請 → 那人登入重新變 pending。
10. 名單內員工、管理員照常（沿用現有 27 項）。
11. 全程沒有 JS 錯誤。
