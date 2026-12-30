// v2026-12-30-3 對個別臨時人員開放批次撿貨。執行：cd tests && node guest-pick.e2e.cjs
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
  const browser = await chromium.launch(), TMP = require('os').tmpdir(), shot = (p, n) => p.screenshot({path: path.join(TMP, `gp_${n}.png`), fullPage: true});
  const wait = p => p.waitForTimeout(120), seg = async p => (await p.locator('#bSeg').innerText()).replace(/\s+/g, ' '), n = (p, s) => p.locator(s).count();
  const by = x => ({by: x + '@t', byName: x, at: Date.now()});
  const allow = (p, on) => p.evaluate(on => { Object.values(__demo.guests)[0].canPick = on; __demo.emit(); }, on);
  const pt = async () => {
    const p = await open(browser, '&join=DEMO', '小美'); p.on('dialog', d => d.accept());
    await p.evaluate(x => { ['b001', 'b002', 'b003'].forEach(id => Object.assign(__demo.rounds.find(r => r.id === id), {picked: {}, placed: {}, checked: {}, issues: {}})); __demo.rounds.find(r => r.id === 'b003').picked = {start: x}; __demo.emit(); }, by('小明'));
    ok('沒開放：沒有待撿貨', !/待撿貨/.test(await seg(p)), await seg(p));
    await allow(p, true); await wait(p);
    ok('開放：馬上多出待撿貨、有提示、標示可以撿貨', /待撿貨 3/.test(await seg(p)) && /主管已開放/.test(await p.locator('#toast').innerText()) && /可以撿貨/.test(await p.locator('#app').innerText()), await seg(p));
    await shot(p, 'list'); await p.click('[data-b="b003"]');
    ok('別人在撿的批次：看得到誰在撿，不能代按', /小明/.test(await p.locator('#pickCard').innerText()) && !(await n(p, '#pDone')) && !(await n(p, '#pUndo')) && !(await n(p, '#pPlace')));
    await p.click('#backBtn'); await p.click('[data-b="b002"]'); await p.click('#pStart'); await wait(p); await shot(p, 'picking');
    ok('自己撿：有撿好了、先開放、放回', await n(p, '#pDone') && await n(p, '#pOpen') && await n(p, '#pUndo'));
    await p.click('#pDone'); await p.fill('#plText', '3 號棧板'); await p.click('#plSave'); await wait(p);
    const b = await p.evaluate(() => __demo.rounds.find(r => r.id === 'b002').picked);
    ok('撿好：記自己的名字和位置', b.done && b.done.byName === '小美（臨時）' && b.place.text === '3 號棧板', JSON.stringify(b));
    await p.click('#bStart'); await wait(p); ok('撿好後可以接著包', await n(p, '#bDone') === 1);
    await p.locator('[data-bs]').first().click(); if(await n(p, '#rIss')) await p.click('#rIss'); ok('還是不能標取消', !(await n(p, '#itype [data-t="cancel"]')));
    await p.click('#isave'); await wait(p); ok('還是不能按已處理', !(await n(p, '[data-solve]')) && await n(p, '#packBlock') === 1);
    await allow(p, false); await wait(p); ok('關閉：撿貨區馬上消失', !(await n(p, '#pickCard')) && await n(p, '#packCard') === 1);
    await p.click('#backBtn'); ok('關閉後清單只剩待包裝、完成', !/待撿貨/.test(await seg(p)), await seg(p));
  };
  const staff = async () => {
    const p = await open(browser); await p.evaluate(() => { __demo.guests.g1 = {taskId: 'demo', code: 'DEMO', name: '小美', at: Date.now()}; __demo.guests.g2 = {taskId: 'demo', code: 'DEMO', name: '<b>阿華', at: Date.now()}; __demo.task.guestCode = 'DEMO'; __demo.emit(); });
    await p.getByText('測試任務 1125').click(); await p.click('#taskMore'); await p.click('#guestQr'); await p.locator('#gList').waitFor();
    ok('名單每人一個按鈕', await n(p, '[data-gp]') === 2 && /<b>阿華/.test(await p.locator('#gList').innerText())); await shot(p, 'qr');
    await p.click('[data-gp="0"]'); await wait(p); const s = await p.locator('#gList').innerText();
    ok('只開放那一位', await p.evaluate(() => __demo.guests.g1.canPick === true && !__demo.guests.g2.canPick) && /關閉撿貨/.test(s) && /開放撿貨/.test(s), s); await shot(p, 'qr_on');
    await p.click('[data-gp="0"]'); await wait(p); ok('可以關掉', await p.evaluate(() => __demo.guests.g1.canPick === false));
  };
  await Promise.all([pt(), staff()]); ok('沒有程式錯誤', !errs.length, errs.join());
  console.log(pass + ' 通過，' + fail + ' 失敗'); await browser.close(); process.exit(fail ? 1 : 0);
})();
