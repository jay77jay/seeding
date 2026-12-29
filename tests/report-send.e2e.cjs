// 今日回報「一鍵送出」。執行：cd tests && node report-send.e2e.cjs（沒裝 Playwright 瀏覽器時加 PW_CHANNEL=chrome）
// 測的地方跟 Jay 說好兩個：① 今日回報畫面（假資料）② 寫進資料庫那一步（report-send.db.cjs，本機模擬器）
// 正確答案都直接寫數字（Jay 講過的規則、實際例子），不要用程式算出來。
const {chromium} = require('playwright');
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0; const errs = [];
const ok = (name, cond, extra = '') => { if(cond){ pass++; console.log('✓', name); } else { fail++; console.log('✗', name, extra); } };
const same = (name, got, want) => ok(name, JSON.stringify(got) === JSON.stringify(want), `\n   得到 ${JSON.stringify(got)}\n   應該 ${JSON.stringify(want)}`);

(async () => {
  const browser = await chromium.launch(process.env.PW_CHANNEL ? {channel: process.env.PW_CHANNEL} : {});
  // 今天收、今天出完的「家物市」3 單 7-11，每單一個 M 紙箱；通路和工序都還沒有人填
  const open = async () => {
    const page = await (await browser.newContext({viewport: {width: 390, height: 844}})).newPage();
    page.setDefaultTimeout(8000);
    page.on('pageerror', e => errs.push(e.message));
    await page.route(/^https:\/\//, r => r.fulfill({status: 404, body: ''}));
    await page.route('http://t.local/**', r => r.fulfill({contentType: 'text/html; charset=utf-8', body: fs.readFileSync(path.join(ROOT, new URL(r.request().url()).pathname))}));
    await page.goto('http://t.local/seeding.html?demo=1&send=1');
    await page.locator('[data-wh="汐止倉"]').click(); await page.getByText('測試任務 1125').waitFor();
    const day = await page.evaluate(async () => {
      const day = new Intl.DateTimeFormat('en-CA', {timeZone: 'Asia/Taipei'}).format(new Date()), md = day.slice(5).replace('-', '');
      Object.assign(__demo.task, {name: '家物市' + md + '-1', project: '家物市', client: '', doneDay: day.replace(/-/g, ''), createdAt: Date.now()});
      __demo.rounds.splice(0, 99, {id: '001', no: 1, kind: 'batch', code: 'A1', ship: '7-11', items: [{sku: 'S', name: '商品', qty: 1}], list: JSON.stringify([{seq: 1}, {seq: 2}, {seq: 3}]), issues: {}, checked: {done: {by: 'x', at: 1}}, placed: {}});
      Object.assign(__demoRep, {recs: [], sets: {c3: {map: {'紙箱 M': '俬儲紙箱[M](46-60)', '寄件處理[超商](小)(<60)': '寄件處理[超商](小)(<60)'}, label: 'cust', carrier: '新竹'}}}); __demoRep.ship.data = {};
      await api.savePackEntry(__demo.task.id, {taskId: __demo.task.id, taskName: __demo.task.name, project: '家物市', wh: '汐止倉', expected: {超商: 3, 蝦皮: 0, 宅配: 0}, updatedAt: Date.now()}, 'e1', {ship: '超商', items: {boxM: 3}, by: 'me@test', byName: '測試員', at: Date.now()});
      __demo.emit(); return day;
    });
    await page.click('#repBtn'); await page.locator('#rpSum').waitFor();
    return {page, day, card: page.locator('[data-g="c:c3"]')};
  };

  // ===== 1. 數字都確定的廠商，按送出後通路和工序各多一筆正確資料 =====
  try{
    const {page, day, card} = await open();
    ok('還沒人填、數字都確定 → 顯示可以送出', /可以送出/.test(await card.innerText()), await card.innerText());
    await page.click('#rpSend');
    const box = await page.locator('#rpConfirm').innerText();
    ok('送出前先列出要寫的數字', /家物市/.test(box) && /7-11\s*3/.test(box) && /訂單處理費\s*3/.test(box) && /俬儲紙箱\[M\]\(46-60\)\s*3/.test(box), box);
    same('還沒按確定，什麼都不寫', await page.evaluate(() => [__demoRep.ship.data, __demoRep.recs]), [{}, []]);
    await page.click('#rpGo'); await card.getByText('✓ 一致').waitFor();
    same('通路：7-11 3 單', await page.evaluate(() => __demoRep.ship.data), {家物市: {'7-11': 3}});
    // 單價（示範 ERP）：訂單處理費 15、M 紙箱 12、寄件處理 5 → 45＋36＋15＝96
    same('工序：一筆，數量、單價、小計、總計都對', await page.evaluate(() => __demoRep.recs.map(({cid, cname, date, items, total, createdBy}) => ({cid, cname, date, items: items.map(i => [i.name, i.price, i.qty, i.sub, i.remark, i.isOpen]).sort((a, b) => b[1] - a[1]), total, createdBy}))),
      [{cid: 'c3', cname: '家物市', date: day, items: [['訂單處理費', 15, 3, 45, '', false], ['俬儲紙箱[M](46-60)', 12, 3, 36, '', false], ['寄件處理[超商](小)(<60)', 5, 3, 15, '', false]], total: 96, createdBy: 'me@test'}]);
    ok('送完就沒有可以送的了', await page.locator('#rpSend').count() === 0);
  }catch(e){ ok('第 1 項跑完', false, e.message.split('\n').slice(0, 3).join(' ')); }

  // ===== 2. 打開頁面之後別人先填了：說明沒送成功，並改顯示對方填的 =====
  try{
    const {page, card} = await open(); await page.click('#rpSend');
    await page.evaluate(() => { __demoRep.ship.data = {家物市: {全家: 5}}; }); await page.click('#rpGo');
    await page.getByText('沒送成功').waitFor(); const t = await page.locator('#toast').innerText();
    ok('說明哪一家、為什麼沒送', /家物市/.test(t) && /通路已經有人填了/.test(t), t);
    await card.getByText('要看', {exact: true}).waitFor();
    same('對方填的沒有被改、工序沒多出來', await page.evaluate(() => [__demoRep.ship.data, __demoRep.recs]), [{家物市: {全家: 5}}, []]);
    ok('這家不能再送', await page.locator('#rpSend').count() === 0);
  }catch(e){ ok('第 2 項跑完', false, e.message.split('\n').slice(0, 3).join(' ')); }

  // ===== 5a. 收單日還沒出完：訂單費全算、出完的填實際物流、沒出完的填「未處理」=====
  try{
    const {page, card} = await open();
    await page.evaluate(async () => { const md = __demo.task.name.slice(3, 7); __demo.newTask(); Object.assign(S.tasks.find(t => t.id === 'demo2'), {name: '家物市' + md + '-2', project: '家物市', client: '', doneDay: ''}); await openReport(); });
    await card.getByText('未完成', {exact: true}).waitFor();
    ok('還沒出完的不會混在一鍵送出裡', await page.locator('#rpSend').count() === 0);
    await card.locator('[data-tog]').click(); const b = card.locator('[data-early]');
    ok('可以單獨先送出，按鈕寫清楚幾單會填未處理', /3 單.*未處理/.test(await b.innerText()));
    await b.click(); ok('一樣要先確認數字', /未處理\s*3/.test(await page.locator('#rpConfirm').innerText()));
    await page.click('#rpGo'); await page.getByText('已送出').waitFor();
    same('通路：7-11 3、未處理 3', await page.evaluate(() => __demoRep.ship.data), {家物市: {'7-11': 3, 未處理: 3}});
    same('工序：訂單處理費 6 單全算，包材只算出完的 3 單', await page.evaluate(() => __demoRep.recs.map(r => [r.items.map(i => [i.name, i.qty]).sort((a, b) => b[1] - a[1]), r.total])), [[[['訂單處理費', 6], ['俬儲紙箱[M](46-60)', 3], ['寄件處理[超商](小)(<60)', 3]], 141]]);
    ok('送過就不能再先送出', await card.locator('[data-early]').count() === 0);
  }catch(e){ ok('第 5a 項跑完', false, e.message.split('\n').slice(0, 3).join(' ')); }

  // ===== 5b. 出貨日：昨天收的今天出完，填實際物流、不再收訂單費，並備註 =====
  try{
    const {page, card} = await open();
    const y = await page.evaluate(async () => { const y = new Date(Date.now() - 864e5), [m, d] = new Intl.DateTimeFormat('en-US', {timeZone: 'Asia/Taipei', month: '2-digit', day: '2-digit'}).format(y).split('/');
      __demo.task.name = '家物市' + m + d + '-1'; await openReport(); return +m + '/' + +d; });
    await page.getByText('可以送出', {exact: true}).waitFor(); await page.click('#rpSend');
    ok('確認畫面看得到備註', (await page.locator('#rpConfirm').innerText()).includes(`含 ${y} 收的 3 單`));
    await page.click('#rpGo'); await card.getByText('✓ 一致').waitFor();
    same('通路填實際物流，備註哪天收的幾單', await page.evaluate(() => [__demoRep.ship.data, __demoRep.notes]), [{家物市: {'7-11': 3}}, {家物市: `含 ${y} 收的 3 單`}]);
    same('工序只有包材，不再收訂單處理費', await page.evaluate(() => __demoRep.recs.map(r => [r.items.map(i => [i.name, i.qty]).sort((a, b) => a[0] < b[0] ? -1 : 1), r.total])), [[[['俬儲紙箱[M](46-60)', 3], ['寄件處理[超商](小)(<60)', 3]], 51]]);
  }catch(e){ ok('第 5b 項跑完', false, e.message.split('\n').slice(0, 3).join(' ')); }

  // ===== 6. 收回 =====
  try{
    const {page, card} = await open(); let say = '', yes = false; page.on('dialog', d => { say = d.message(); yes ? d.accept() : d.dismiss(); });
    await page.click('#rpSend'); await page.click('#rpGo'); await card.getByText('✓ 一致').waitFor(); await card.locator('[data-tog]').click();
    ok('看得到是誰送的', /測試員.*送出/.test(await card.innerText()), await card.innerText());
    await card.locator('[data-undo]').click(); await page.waitForTimeout(200);
    ok('先問一次，說清楚會拿掉什麼', /家物市/.test(say) && /通路/.test(say) && /工序/.test(say), say);
    same('按取消就不動', await page.evaluate(() => [__demoRep.ship.data, __demoRep.recs.length]), [{家物市: {'7-11': 3}}, 1]);
    yes = true; await card.locator('[data-undo]').click(); await page.getByText('已收回').waitFor(); await page.locator('#rpSend').waitFor();
    same('收回後通路、工序都清掉，可以重新送', await page.evaluate(() => [__demoRep.ship.data, __demoRep.recs]), [{}, []]);
    ok('收回後就沒有收回按鈕', await card.locator('[data-undo]').count() === 0);
    await page.click('#rpSend'); await page.click('#rpGo'); await card.getByText('✓ 一致').waitFor();
    await page.evaluate(() => { me.email = 'other@test'; me.admin = false; me.packReg = true; render(); });
    ok('別的登記人看得到誰送的，但不能收回', /送出/.test(await card.innerText()) && await card.locator('[data-undo]').count() === 0);
    await page.evaluate(() => { me.admin = true; render(); }); ok('管理員可以收回', await card.locator('[data-undo]').count() === 1);
  }catch(e){ ok('第 6 項跑完', false, e.message.split('\n').slice(0, 3).join(' ')); }

  // ===== 7. 昨天收、已送出，今天才取消：今天通路填「取消 1」、工序補 −1 並備註訂單編號 =====
  const cancelled = async sent => { const o = await open();
    o.y = await o.page.evaluate(async sent => { const day = new Intl.DateTimeFormat('en-CA', {timeZone: 'Asia/Taipei'}).format(new Date(Date.now() - 864e5)), [, m, d] = day.split('-');
      Object.assign(__demo.task, {name: '家物市' + m + d + '-1', doneDay: ''}); const r = __demo.rounds[0]; r.checked = {}; r.list = JSON.stringify([{seq: 1, id: 'A1'}, {seq: 2, id: 'A2'}, {seq: 3, id: 'A3'}]); delete r._l;
      r.issues = {2: {type: 'cancel', at: Date.now(), by: 'x'}};
      __demoRep.sends = sent ? {[day + '_c3']: {cid: 'c3', date: day, vendor: '家物市', by: 'me@test', at: Date.now() - 36e5}} : {};
      await openReport(); return +m + '/' + +d; }, sent); return o; };
  try{
    const {page, card, y} = await cancelled(true);
    await page.click('#rpSend'); const box = await page.locator('#rpConfirm').innerText();
    ok('確認畫面看得到取消 1、處理費 −1 和訂單編號', /取消\s*1/.test(box) && /訂單處理費[^\n]*A2[^\n]*-1/.test(box), box);
    await page.click('#rpGo'); await card.getByText('✓ 一致').waitFor();
    same('通路：取消 1', await page.evaluate(() => __demoRep.ship.data), {家物市: {取消: 1}});
    same('工序：−1、扣 15 元、備註訂單編號', await page.evaluate(() => __demoRep.recs.map(r => [r.items.map(i => [i.name, i.qty, i.sub, i.remark]), r.total])), [[[['訂單處理費', -1, -15, `取消：A2（${y} 收）`]], -15]]);
    await card.locator('[data-tog]').click(); ok('取消不會重複列兩次', !/另外填了/.test(await card.innerText())); await card.locator('[data-tog]').click();
    await page.click('#rpPrev'); await page.locator('#rpSum').waitFor(); await card.waitFor(); await card.locator('[data-tog]').click();
    ok('回頭看昨天，還是算 3 單（當天已經收過）', /訂單處理費\s+3\s/.test(await card.innerText()), await card.innerText());
  }catch(e){ ok('第 7 項跑完', false, e.message.split('\n').slice(0, 3).join(' ')); }
  try{
    const {page, card} = await cancelled(false); await card.locator('[data-tog]').click(); const t = await card.innerText();
    ok('昨天不是一鍵送出的：不自動扣，請人看，列出訂單編號', /要看/.test(t) && /A2/.test(t) && await page.locator('#rpSend').count() === 0, t);
  }catch(e){ ok('第 7 項（手填）跑完', false, e.message.split('\n').slice(0, 3).join(' ')); }

  // ===== 8. 不是登記人不能送出 =====
  try{
    const {page} = await open();
    await page.evaluate(() => { me.packReg = false; me.admin = false; render(); });
    ok('不是登記人：沒有送出按鈕', await page.locator('#rpSend').count() === 0);
    await page.click('#backBtn'); ok('不是登記人：任務清單沒有今日回報', await page.locator('#repBtn').count() === 0);
  }catch(e){ ok('第 8 項跑完', false, e.message.split('\n').slice(0, 3).join(' ')); }

  ok('沒有程式錯誤', !errs.length, errs.join(' / '));
  await browser.close(); console.log(`\n${pass} 通過、${fail} 失敗`); process.exit(fail ? 1 : 0);
})();
