// v2026-12-30-2 臨時人員回報批次問題：新規則帶 issueKey；規則還是舊版時自動改成不帶。執行：cd tests && node guest-issue.e2e.cjs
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
  const browser = await chromium.launch(), page = await open(browser, '&join=DEMO', '小美');
  await page.evaluate(() => { const b = __demo.rounds.find(r => r.id === 'b002'); b.picked = {done: {by: 'a@t', byName: 'a', at: 1}}; b.placed = {}; b.checked = {}; b.issues = {}; __demo.emit();
    window.calls = []; window.mode = 'new'; const f = api.updateRound;
    api.updateRound = async (t, r, p) => { calls.push(p); if(mode === 'old' && 'issueKey' in p) throw Object.assign(new Error('no'), {code: 'permission-denied'}); if(mode === 'off') throw Object.assign(new Error('斷線'), {code: 'unavailable'}); return f(t, r, p); }; });
  await page.locator('[data-b="b002"]').click();
  const say = async mode => { await page.evaluate(m => { mode = m; calls = []; }, mode); await page.locator('[data-bs]').nth(1).click(); if(await page.locator('#rIss').count()) await page.click('#rIss'); await page.click('#isave'); await page.waitForTimeout(80); return page.evaluate(() => ({c: calls, t: document.querySelector('#toast').innerText, i: __demo.rounds.find(r => r.id === 'b002').issues, open: !document.querySelector('#modal').hidden})); };
  let r = await say('new'), k = Object.keys(r.i)[0];
  ok('新規則：一次存好，帶 issueKey', r.c.length === 1 && r.c[0].issueKey === k && /已回報/.test(r.t), JSON.stringify(r.c));
  await page.evaluate(() => { __demo.rounds.find(r => r.id === 'b002').issues = {}; __demo.emit(); });
  r = await say('old'); ok('舊規則：自動改成不帶，照樣存到', r.c.length === 2 && !('issueKey' in r.c[1]) && Object.keys(r.i).length === 1 && /已回報/.test(r.t), JSON.stringify(r));
  await page.evaluate(() => { __demo.rounds.find(r => r.id === 'b002').issues = {}; __demo.emit(); });
  r = await say('off'); ok('斷線：不重試，顯示失敗、視窗留著', r.c.length === 1 && /儲存失敗/.test(r.t) && r.open && !Object.keys(r.i).length, JSON.stringify(r));
  ok('沒有程式錯誤', !errs.length, errs.join());
  console.log(pass + ' 通過，' + fail + ' 失敗'); await browser.close(); process.exit(fail ? 1 : 0);
})();
