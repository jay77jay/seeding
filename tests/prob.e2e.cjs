// v2026-12-29-5 資料不齊：籃子圖、檢查橫幅、拿出來名單、換新託運單。執行：cd tests && node prob.e2e.cjs [截圖資料夾]
const {chromium} = require('playwright');
const fs = require('fs'), path = require('path');
const NM = process.env.LIBS || path.join(__dirname, 'node_modules'), ROOT = path.join(__dirname, '..');
const MAP = {'qrcodejs/1.0.0/qrcode.min.js': 'qrcodejs/qrcode.min.js', 'xlsx/0.18.5/xlsx.full.min.js': 'xlsx/dist/xlsx.full.min.js',
  'firebase-app-compat.js': 'firebase/firebase-app-compat.js', 'firebase-auth-compat.js': 'firebase/firebase-auth-compat.js', 'firebase-firestore-compat.js': 'firebase/firebase-firestore-compat.js'};
let pass = 0, fail = 0; const errs = [];
const ok = (name, cond, extra = '') => { if(cond){ pass++; console.log('✓', name); } else { fail++; console.log('✗', name, extra); } };
async function open(browser, q = '', guest = ''){
  const ctx = await browser.newContext({viewport: {width: 390, height: 844}}), page = await ctx.newPage();
  await page.route(/^https:\/\/(cdnjs|cdn\.jsdelivr|www\.gstatic)/, r => { const u = r.request().url(), k = Object.keys(MAP).find(k => u.endsWith(k));
    if(!k) return r.fulfill({status: 404, body: ''}); r.fulfill({contentType: 'application/javascript', body: fs.readFileSync(path.join(NM, MAP[k]))}); });
  await page.route('http://t.local/**', r => r.fulfill({contentType: 'text/html; charset=utf-8', body: fs.readFileSync(path.join(ROOT, new URL(r.request().url()).pathname))}));
  page.on('pageerror', e => errs.push(e.message));
  await page.goto('http://t.local/seeding.html?demo=1' + q);
  if(guest){ await page.fill('#gName', guest); await page.click('#gGo'); await page.locator('[data-tt="batch"]').click(); return page; }
  await page.locator('[data-wh="汐止倉"]').click(); await page.getByText('測試任務 1125').waitFor();
  return page;
}
(async () => {
  const browser = await chromium.launch(), T = process.argv[2], shot = async (p, n) => T && p.screenshot({path: path.join(T, `prob_${n}.png`)});
  const p = await open(browser, '&prob=1'), say = []; p.on('dialog', d => { say.push(d.message()); d.accept(); });
  const tx = s => p.locator(s).innerText(), wave = () => p.evaluate(() => __demo.rounds[0]);
  await p.getByText('測試任務 1125').click();
  ok('任務頁：共 3 包資料不齊', /3 包資料不齊/.test(await tx('#probTask'))); ok('波次卡：2 包', /2 包資料不齊/.test(await tx('[data-r="001"]'))); await shot(p, 'task');
  await p.click('[data-r="001"]'); await p.click('[data-m="check"]');
  ok('要拿出來名單列 2 包', /要拿出來的 2 包/.test(await tx('#probCard')) && /電話待更正/.test(await tx('#probCard')));
  ok('籃子圖：3、12 號黑色不齊', await p.locator('.cell.prob').evaluateAll(x => x.map(e => e.dataset.slot).join()) === '3,12'); await shot(p, 'grid');
  await p.click('.cell[data-slot="3"]'); ok('檢查頁有黑色橫幅', /先不要寄/.test(await tx('#probBan'))); await shot(p, 'check');
  const n = await p.locator('.lines li').count(); for(let i = 0; i < n; i++){ await p.locator('.lines li').nth(i).click(); await p.waitForTimeout(150); }
  ok('核對完跳出「要拿出來」', /3 號籃要拿出來/.test(await tx('#sheet'))); await shot(p, 'done'); await p.click('#pbGot');
  ok('綠色橫幅不寫可以包裝', /包好放暫存區，先不要寄/.test(await tx('.banner.ok')));
  await p.click('#pbOk'); await p.waitForTimeout(150);
  ok('換新託運單：記名字、橫幅消失', (await wave()).probOk[3].by === 'me@test' && !await p.locator('#probBan').count() && /已換新|換了新/.test(await tx('#app')));
  await p.click('#pbNo'); await p.waitForTimeout(150); ok('按錯可以改回', await p.locator('#probBan').count() === 1);
  await p.evaluate(() => { __demo.rounds[0].flags[12] = {type: 'cancel', by: 'x', at: 1}; __demo.emit(); });
  await p.evaluate(() => { S.view = 'round'; render(); }); ok('取消的單不列', /要拿出來的 1 包/.test(await tx('#probCard')));
  await p.click('.cell[data-slot="4"]'); ok('正常的籃子沒有橫幅', !await p.locator('#probBan').count() && !await p.locator('#pbOk').count());
  await p.evaluate(() => { S.view = 'task'; render(); }); await p.click('[data-tt="batch"]');
  ok('批次卡寫出單序 15', /1 包資料不齊 單序 15/.test((await tx('[data-b="b002"]')).replace(/\s+/g, ' '))); await p.click('[data-b="b002"]');
  ok('批次：名單與清單都標出來', /缺收件地址/.test(await tx('#probCard')) && await p.locator('.blist li.pb').count() === 1); await shot(p, 'batch');
  await p.click('#pDone'); await p.locator('#sheet .btn').last().waitFor(); await p.evaluate(() => { document.querySelector('#modal').hidden = true; const b = __demo.rounds.find(r => r.id === 'b002'); b.picked = {done: {by: 'me@test', byName: '測', at: 2}}; b.placed = {start: {by: 'me@test', byName: '測', at: 3}}; __demo.emit(); });
  say.length = 0; await p.click('#bDone'); await p.waitForTimeout(200); ok('包裝完成前先問有沒有拿出來', say.some(t => /1 包資料不齊/.test(t) && /15/.test(t)), say.join('|'));
  await p.click('[data-pbok]'); await p.waitForTimeout(150); ok('批次換新託運單', await p.evaluate(() => !!__demo.rounds.find(r => r.id === 'b002').probOk[15]) && !await p.locator('.blist li.pb').count());
  const g = await open(browser, '&prob=1&join=DEMO', '小陳'); await g.evaluate(() => { const b = __demo.rounds.find(r => r.id === 'b002'); b.picked = {done: {by: 'me@test', at: 2}}; __demo.emit(); });
  await g.click('[data-b="b002"]'); ok('臨時人員看得到、不能解除', /資料不齊/.test(await g.locator('#probCard').innerText()) && !await g.locator('[data-pbok]').count());
  ok('臨時人員沒有「全部解除」', !await g.locator('#probAll').count()); await g.evaluate(() => { S.view = 'task'; render(); }); ok('臨時人員任務頁也沒有，直接呼叫也不會動', !await g.locator('#probAll').count() && await g.evaluate(async () => { await probAll(); return !__demo.rounds.some(r => r.probOk); }));
  // v2026-12-30-6 一次全部解除
  const a = await open(browser, '&prob=1'), as = []; let yes = false; a.on('dialog', d => { as.push(d.message()); yes ? d.accept() : d.dismiss(); }); await a.getByText('測試任務 1125').click();
  await a.click('#probAll'); await a.waitForTimeout(200); ok('先問張數，按取消不動', /這 3 包/.test(as[0]) && /3 張託運單都在手上/.test(as[0]) && await a.locator('#probTask').count() === 1, as.join('|'));
  yes = true; await a.click('#probAll'); await a.waitForTimeout(300);
  ok('一次解除 3 包（散單＋批次），記是誰', await a.evaluate(() => { const r = __demo.rounds, b = r.find(x => x.id === 'b002').probOk[15]; return r[0].probOk[3].by === 'me@test' && r[0].probOk[12].all === 1 && b.by === 'me@test'; }) && !await a.locator('#probTask,.pill.prob').count()); await shot(a, 'all');
  await a.click('[data-r="001"]'); await a.click('[data-m="check"]'); ok('檢查頁不再黑色，寫廠商已給', !await a.locator('.cell.prob').count() && /廠商已給託運單/.test(await a.locator('#probCard').innerText()));
  await a.click('.cell[data-slot="3"]'); await a.click('#pbNo'); await a.waitForTimeout(150); ok('單一籃按錯可以改回', await a.locator('#probBan').count() === 1);
  const o = await open(browser); await o.getByText('測試任務 1125').click(); ok('舊任務（沒有 prob）畫面照舊', !await o.locator('#probTask,.pill.prob').count());
  ok('頁面沒有錯誤', !errs.length, errs.join('|')); await browser.close(); console.log(`\n${pass} 通過、${fail} 失敗`); process.exit(fail ? 1 : 0);
})().catch(e => { console.log('✗ 中斷', e); process.exit(1); });
