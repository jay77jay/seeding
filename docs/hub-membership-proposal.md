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

## 可行方案比較

| 方案 | 做法 | 優點 | 缺點 |
|---|---|---|---|
| **A. 規則比對 Hub 名單（建議）** | 規則裡讀 `hub_settings/users`，登入的 email 要在名單裡，或在 `hub_settings/global.admins` 裡 | 不用加後端、不用改各系統程式；Hub 加人／刪人立刻生效 | 每次讀寫，規則會多讀一次名單文件（費用很小）；名單的 key 大小寫要統一 |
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
function isHubAdmin() {
  return isStaff() && request.auth.token.email.lower() in hubAdmins();
}
function isMember() {
  return isStaff() && request.auth.token.email_verified == true
    && (request.auth.token.email.lower() in hubUsers() || isHubAdmin());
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
```

// 每個人「目前在哪個倉」（播種頁 v2026-11-30-8 開始使用，Hub 之後也讀寫這份）：
// 只能讀寫自己的，而且只能選自己 Hub 帳號有的倉庫
match /hub_user_prefs/{email} {
  allow read: if isMember() && request.auth.token.email.lower() == email;
  allow write: if isMember() && request.auth.token.email.lower() == email
    && (isHubAdmin() || request.resource.data.wh in hubUsers()[email].get('warehouses', []));
}
```

（`storage_units`、`storage_bookings`、播種臨時人員那幾段維持不變。）

## 附帶：Hub 選倉別請接 `hub_user_prefs`
播種頁已經把「目前在哪個倉」存在雲端 `hub_user_prefs/{email 小寫}`，內容是 `{wh: '汐止倉', at: 時間毫秒, by: 'seeding'}`。
Hub 之後做登入選倉別時，請讀寫同一份（`by` 填 `'hub'`），這樣播種頁會自動跟著換，各系統的倉庫一致；不用另外通知播種頁。

```

注意：Firestore 規則是「任一條允許就允許」，所以實際發布時，`hub_settings` 不能再被預設的 `/{document=**}` 放行寫入。要把預設那條改成排除 `hub_settings`，這部分由 Claude 寫好並用模擬器測過。

## 需要 Melvin 確認的事
1. **`hub_settings/users` 的 key 是不是一律小寫 email？** 規則只能比對完全相同的字串，有大寫字母的 key 要先改成小寫。
2. **誰會改 Hub 名單？** 是不是只有 `hub_settings/global.admins` 裡的人？還有沒有別的系統或頁面會寫 `hub_settings`？
3. **有沒有系統用「不在名單裡」的帳號登入？** 例如共用帳號、測試帳號。
4. **`xintea-b2b-worker` 這類服務帳號（service account）怎麼連資料庫？** 如果是用 Firebase Admin SDK 或 Google 官方伺服器程式庫，會**跳過規則**，不受影響；如果是用一般網頁登入方式，就要另外處理。
5. **`blockedSystems`（某人不能用某系統）要不要也做進規則？** 這比較複雜（要知道每個集合屬於哪個系統），建議第一階段先不做。

## 執行步驟（順序不能顛倒）
1. Melvin 回覆上面 5 點。
2. Claude 依回覆寫好正式規則，在 Firebase 模擬器跑測試：名單內的人可以讀寫、名單外的 Gmail 被擋、非管理員不能改名單、臨時人員照常。
3. Jay 在 Firebase 後台記下目前版本（還原點），貼上新規則、發布。
4. 發布後馬上用名單內的帳號把常用系統各點一次；再用一個**不在名單裡**的 Gmail 確認會被擋。
5. 有任何系統異常 → 後台規則版本紀錄立刻還原，再回報 Claude。
6. 結果記到 `docs/firestore-rules-log.md`。
