# 提案：Firestore 規則改成「只有 Hub 名單內的人能讀寫」

給 Melvin（Hub 負責人）。提案人：Jay。日期：2026-11-30。

## 一句話說明
現在任何人只要用**自己的 Gmail** 登入任何一個 Hub 頁面，就能讀寫整個 Firestore 資料庫（Hub 的名單檢查只做在畫面上，資料庫本身不擋）。建議把名單檢查加進 Firestore 規則。

## 現況
- Firebase 專案：`ezfun-warehouse-billing`，Hub 所有系統共用一份規則。
- 2026-11-30 已發布的規則：預設 `isStaff()` = 「登入，而且不是匿名」。
  - 匿名登入的洞已經補上（之前不用帳號就能讀寫全部）。
  - **還沒補的洞**：`isStaff()` 不看這個 Google 帳號在不在 `hub_settings/users` 裡。
- 更嚴重的一點：`hub_settings/users` 本身也是 `isStaff()` 就能寫，所以陌生人可以**把自己加進 Hub 名單**、把自己設成有全部倉庫，甚至刪掉別人。
- **2026-11-30 查程式碼發現（線上版也一樣）**：Hub 首頁 `ezfun-hub/public/index.html` 有「自動登記新帳號」——任何 Google 帳號第一次登入 Hub，就會被自動加進 `hub_settings/users`，而且給**全部 7 個倉**。所以目前的「Hub 名單」實際上是「登入過 Hub 的所有人」，不是管理員核准的名單。**這段不先拿掉，方案 A 等於沒擋。**

## 可行方案比較

| 方案 | 做法 | 優點 | 缺點 |
|---|---|---|---|
| **A. 規則比對 Hub 名單（建議）** | 規則裡讀 `hub_settings/users`，登入的 email 要在名單裡，或在 `hub_settings/global.admins` 裡 | 不用加後端；Hub 加人／刪人立刻生效 | 每次讀寫，規則會多讀一次名單文件（費用很小）；要先拿掉 Hub 自動登記、出貨回報系統的人員管理（見確認事項 2） |
| B. 自訂聲明（custom claims） | 用後端程式（Cloud Functions，需要付費方案 Blaze）在使用者登入憑證上蓋「是 Hub 成員」的章 | 規則不用額外讀文件 | 要寫、要維護後端；刪人後要等憑證過期（最多 1 小時）才失效 |
| C. 限定公司網域 | 只允許 `@公司網域` 的帳號 | 規則最簡單 | 目前有人用個人 Gmail，不適用 |
| D. App Check | 只允許從我們自己的網頁發出的請求 | 擋得住寫腳本直接打資料庫的人 | 擋不住「用自己的 Gmail 從正常 Hub 頁面登入」的人，**不能取代 A** |

建議 **A**，之後有餘力再加 D。

## 方案 A 的規則草稿（未發布，需在模擬器測過）

```
function hubUsers() {
  return get(/databases/$(database)/documents/hub_settings/users).data;
}
function hubAdmins() {
  return get(/databases/$(database)/documents/hub_settings/global).data.get('admins', []);
}
// 名單裡的 key 可能是原始大小寫（Hub 自動登記寫的）或小寫（Hub 管理頁新增的），兩種都比對
function myEmails() {
  return [request.auth.token.email, request.auth.token.email.lower()];
}
function isHubAdmin() {
  return isStaff() && hubAdmins().hasAny(myEmails());
}
function isMember() {
  return isStaff() && request.auth.token.email_verified == true
    && (hubUsers().keys().hasAny(myEmails()) || isHubAdmin());
}

// 預設：Hub 名單內的人才能讀寫
match /{document=**} {
  allow read, write: if isMember();
}
// Hub 名單與全域設定：成員可以讀，只有 Hub 管理員可以改
match /hub_settings/{doc} {
  allow read: if isMember();
  allow write: if isHubAdmin();
}
// 每個人「目前在哪個倉」（播種頁 v2026-11-30-8 開始使用，Hub 之後也讀寫這份）：
// 只能讀寫自己的，而且只能選自己 Hub 帳號有的倉庫
match /hub_user_prefs/{email} {
  allow read: if isMember() && request.auth.token.email.lower() == email;
  allow write: if isMember() && request.auth.token.email.lower() == email
    && (isHubAdmin() || request.resource.data.wh in hubUsers()[email].get('warehouses', []));
}
```

（`storage_units`、`storage_bookings`、播種臨時人員那幾段維持不變。）

注意：Firestore 規則是「任一條允許就允許」，所以實際發布時，`hub_settings`、`hub_user_prefs` 不能再被預設的 `/{document=**}` 放行寫入。要把預設那條改成排除它們，這部分由 Claude 寫好並用模擬器測過。

## 附帶：Hub 選倉別請接 `hub_user_prefs`
播種頁已經把「目前在哪個倉」存在雲端 `hub_user_prefs/{email 小寫}`，內容是 `{wh: '汐止倉', at: 時間毫秒, by: 'seeding'}`。
Hub 之後做登入選倉別時，請讀寫同一份（`by` 填 `'hub'`），這樣播種頁會自動跟著換，各系統的倉庫一致；不用另外通知播種頁。


## 確認事項（Jay 2026-11-30 回覆＋程式碼查證）

### 1. 名單 key 大小寫
- 程式碼現況：Hub 管理頁新增人員、新增管理員都會**轉小寫**；Hub 自動登記用 Google 給的**原始 email**（Gmail 幾乎都是小寫）；出貨回報系統的管理頁新增人員**沒有轉小寫**。
- 做法：規則改成「原始 email 或小寫 email 其中一個在名單裡就算」（見上方草稿 `myEmails()`），**現有名單不用搬資料就能通行**。
- 唯一會卡住的情況：有人在出貨回報系統用大寫字母打了 email（例如 `Abc@gmail.com`），但 Google 登入給的是 `abc@gmail.com`。這種 key 要改成小寫：在 Hub 管理頁用小寫重新新增、再刪掉舊的（倉庫／封鎖設定要重新勾）。發布前要先把名單看一遍，找出這種 key。

### 2. 誰會改 Hub 名單
- Jay 回覆：應該只有 Jay 和 Melvin。
- 程式碼實際上還有兩個地方會寫：
  1. **Hub 首頁自動登記**（任何人第一次登入就寫入，見「現況」）。規則一改成只有管理員能寫，新帳號第一次登入 Hub 時這段會寫入失敗，Hub 首頁可能整個卡住。
  2. ~~出貨回報系統的管理頁~~：實測線上版**沒有人員管理畫面**（早就拿掉了，只剩用不到的函式），不用改。
- **已處理（2026-11-30，Jay，`melvinliao/ezfun-warehouse` commit f7917da，Hub 版本 `hub-2026-11-30-1`，已推上 GitHub、待部署）**：
  - Hub 首頁拿掉自動登記，不在名單 → 顯示「這個帳號還沒有開通，請聯絡管理員」；拿掉重複的第二組登入處理。
  - 管理後台新增帳號必須勾倉庫；寫名單只改那一個人，不再整份覆蓋（兩人同時操作會互相蓋掉）。
  - `ezfun-hub`、`ezfun-shipping` 加部署前檢查：本機比 GitHub 舊就停止部署，避免舊版蓋掉新版。
  - `EZFUN_子系統開發規範.md` 加「Hub 名單與登入」規則（給 Claude 讀），避免之後改版加回自動登記。
  - 測試：本機模擬器開瀏覽器跑 Hub，現行規則與提案規則各 13 項全過；舊版 Hub 跑同一份測試會失敗。
- 改完以後，名單只會由 `hub_settings/global.admins`（Jay、Melvin）在 Hub 管理頁異動，規則也就這樣寫。

### 3. 有沒有人用「不在名單裡」的帳號
- 因為 Hub 會自動登記，**登入過 Hub 的人都已經在名單裡**。會被擋的是「從來沒開過 Hub、只直接用某個工具」的人。
- 以下工具用同一個專案、Google 登入，但**登入時沒檢查 Hub 名單**，使用者最可能不在名單裡：
  - 心茶工作台：`xintea-b2b.html`、`xintea-ship.html`、`xintea-giftbox.html`
  - 繪馬梨入出庫：`huimali-inbound.html`、`huimali-outbound.html`
  - Hub 子系統 `accounting`、`convert`、`storage`，工序計費 `warehouse-billing`
- 查法：Firebase 後台 → Authentication → 使用者，列出所有登入過的 Google 帳號，和 Hub 管理頁的人員清單比對；不在 Hub 名單、而且最近有登入的，先由管理員加進名單。
- 附帶：`ops-tower-test` 用匿名登入，11-30 的規則已經會擋它（測試工具，要用時再處理）。

### 4. `blockedSystems` 做進規則
- 先把 1～3 弄順、上線穩定後再決定，這一階段不做。

## 執行步驟（順序不能顛倒）
1. ~~改 Hub 首頁：拿掉自動登記~~（程式已改好推上 GitHub，見確認事項 2）→ ~~部署 Hub~~（2026-11-30 Claude 查線上 https://ezfun-hub.web.app/ 已是 `hub-2026-11-30-1`：沒有自動登記、不在名單顯示「還沒有開通」、新增帳號必須勾倉庫、只改單一個人）→ **待 Jay 實測**：名單內帳號、名單外 Gmail 各登入一次確認。版本號不顯示在畫面上，按 F12 → Console 會印出 `EZFUN Hub hub-2026-11-30-1`。
2. **整理名單**：Jay／Melvin 在 Hub 管理頁看一遍名單——刪掉不認識的帳號（自動登記進來的陌生人）、把含大寫字母的 key 改成小寫；再依 Firebase Authentication 使用者清單，把該有權限但不在名單的人加進去。
3. Claude 依上面寫好正式規則，在 Firebase 模擬器跑測試：名單內的人（原始／小寫 key 都要測）可以讀寫、名單外的 Gmail 被擋、非管理員不能改名單、臨時人員照常。
4. Jay 在 Firebase 後台記下目前版本（還原點），貼上新規則、發布。
5. 發布後馬上用名單內的帳號把常用系統各點一次（包含心茶工作台、繪馬梨、播種）；再用一個**不在名單裡**的 Gmail 確認會被擋。
6. 有任何系統異常 → 後台規則版本紀錄立刻還原，再回報 Claude。
7. 結果記到 `docs/firestore-rules-log.md`。
