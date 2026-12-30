// v2026-12-30-5 照情況帶路：框哪裡就按哪裡，每一步都走得到；不寫資料；同仁／臨時人員看到的不同。執行：cd tests && node guide.e2e.cjs
const {chromium} = require('playwright');
const fs = require('fs'), path = require('path');
const NM = process.env.LIBS || path.join(__dirname, 'node_modules'), ROOT = path.join(__dirname, '..');
const MAP = {'qrcodejs/1.0.0/qrcode.min.js': 'qrcodejs/qrcode.min.js', 'xlsx/0.18.5/xlsx.full.min.js': 'xlsx/dist/xlsx.full.min.js',
  'firebase-app-compat.js': 'firebase/firebase-app-compat.js', 'firebase-auth-compat.js': 'firebase/firebase-auth-compat.js', 'firebase-firestore-compat.js': 'firebase/firebase-firestore-compat.js'};
let pass = 0, fail = 0; const errs = [], TMP = fs.mkdtempSync(path.join(require('os').tmpdir(), 'gd-'));
const ok = (name, cond, extra = '') => { if(cond){ pass++; console.log('✓', name); } else { fail++; console.log('✗', name, extra); } };
async function open(browser, q = '', guest = '', w = 390, h = 800){
  const ctx = await browser.newContext({viewport: {width: w, height: h}}), page = await ctx.newPage(); page.setDefaultTimeout(8000);
  await page.route(/^https:\/\/(cdnjs|cdn\.jsdelivr|www\.gstatic)/, r => { const u = r.request().url(), k = Object.keys(MAP).find(k => u.endsWith(k));
    if(!k) return r.fulfill({status: 404, body: ''}); r.fulfill({contentType: 'application/javascript', body: fs.readFileSync(path.join(NM, MAP[k]))}); });
  await page.route('http://t.local/**', r => r.fulfill({contentType: 'text/html; charset=utf-8', body: fs.readFileSync(path.join(ROOT, new URL(r.request().url()).pathname))}));
  page.on('pageerror', e => errs.push(e.message)); page.on('dialog', d => d.accept());
  await page.goto('http://t.local/seeding.html?demo=1' + q);
  if(guest){ await page.fill('#gName', guest); await page.click('#gGo'); await page.locator('.stages').waitFor(); return page; }
  await page.locator('[data-wh="汐止倉"]').click(); await page.getByText('測試任務 1125').first().waitFor();
  return page;
}
const pickG = async (p, id) => { if(await p.locator('#gdBar').count()) await p.click('[data-gd="m"]'); else await p.click('#gdBtn'); await p.click(`[data-gdid="${id}"]`); };
const see = p => p.evaluate(() => { const on = [...document.querySelectorAll('.gdOn')], b = document.querySelector('#gdBar').getBoundingClientRect(), e = on[0], r = e && e.getBoundingClientRect(), g = document.querySelector('#gdBar .go');
  return {n: on.length, go: g ? g.textContent : '', none: /現在畫面上沒有/.test(document.querySelector('#gdBar').textContent), vis: !!e && r.top >= 0 && Math.min(r.top + 40, r.bottom) <= b.top + 2, at: gdAt(), i: GD.i}; });
// 走一條：有「先點這裡」就真的點框起來的地方，最多 6 下要到
async function walk(p, id){
  const bad = []; await pickG(p, id); const n = await p.evaluate(() => GD.g.s.length);
  for(let i = 0; i < n; i++){
    let s = await see(p), k = 0;
    while(s.go && s.n === 1 && k++ < 6){ if(!s.vis) bad.push(`${id}${i + 1} 帶路時看不到「${s.go}」`); await p.evaluate(() => document.querySelector('.gdOn').click()); await p.waitForTimeout(120); s = await see(p); }
    if(s.go) bad.push(`${id}${i + 1} 走不到：${s.go}`); else if(s.none || s.n !== 1) bad.push(`${id}${i + 1} 指不到（${s.at}）`); else if(!s.vis) bad.push(`${id}${i + 1} 被蓋住（${s.at}）`);
    await p.click('[data-gd="1"]');
  }
  if(await p.locator('#gdBar,.gdOn').count()) bad.push(id + ' 走完沒收起'); return bad;
}
const data = p => p.evaluate(() => JSON.stringify([S.rounds, S.batches]));
(async () => {
  const browser = await chromium.launch(process.env.PW_CHROME ? {executablePath: process.env.PW_CHROME} : {});
  const staff = async () => {
    const p = await open(browser, '&prob=1'), d0 = await p.evaluate(() => JSON.stringify([...(window.__demo ? __demo.rounds : [])]));
    await p.screenshot({path: path.join(TMP, 'list.png')}); await p.click('#gdBtn'); await p.waitForTimeout(100); await p.screenshot({path: path.join(TMP, 'menu.png')});
    const ids = await p.locator('[data-gdid]').evaluateAll(x => x.map(e => e.dataset.gdid)); await p.click('#mClose');
    ok('同仁看得到 12 種', ids.length === 12 && !ids.includes('gstart') && ids.includes('bpick'), ids.join());
    const bad = []; for(const id of ids) bad.push(...await walk(p, id));
    ok('同仁：照框的地方按，每一步都走得到、沒被蓋住', !bad.length, '\n   ' + bad.join('\n   '));
    const d1 = await p.evaluate(() => JSON.stringify([...(window.__demo ? __demo.rounds : [])])); ok('走完全部，播種資料沒有改變', d0 === d1 && d0.length > 1000, String(d0.length));
  };
  const guest = async () => {
    const p = await open(browser, '&prob=1&join=DEMO', '小明'); await p.click('#gdBtn'); const ids = await p.locator('[data-gdid]').evaluateAll(x => x.map(e => e.dataset.gdid)); await p.click('#mClose');
    ok('臨時人員：沒有撿批次、取消、QR Code、包材', ids.join() === 'gstart,pick,put,check,find,issue,bpack,prob', ids.join());
    await pickG(p, 'bpack'); await p.evaluate(() => { const x = document.querySelector('.gdOn'); if(x) x.click(); }); await p.waitForTimeout(150); ok('臨時人員：沒有可以包的批次會講清楚', /等同仁撿好/.test((await see(p)).go), (await see(p)).go);
    await p.evaluate(() => { const b = __demo.rounds.find(r => r.id === 'b003'); b.picked = {...(b.picked || {}), done: {by: 'x@t', byName: '小葉', at: Date.now()}}; __demo.emit(); }); await p.waitForTimeout(200); ok('同仁撿好後，導引自動換成點那一批', /點一批進去/.test((await see(p)).go) && (await see(p)).n === 1);
    const bad = []; for(const id of ids) bad.push(...await walk(p, id)); ok('臨時人員：每一步都走得到', !bad.length, '\n   ' + bad.join('\n   '));
  };
  const live = async () => {
    const p = await open(browser); await p.getByText('測試任務 1125').click(); await pickG(p, 'put'); await p.evaluate(() => document.querySelector('.gdOn').click()); await p.waitForTimeout(100);
    await p.screenshot({path: path.join(TMP, 'route.png')}); let s = await see(p); if(s.go) await p.evaluate(() => document.querySelector('.gdOn').click()); await p.click('.item[data-k]:not(.done)'); await p.click('[data-gd="1"]'); await p.click('[data-gd="1"]'); await p.waitForTimeout(100);
    await p.screenshot({path: path.join(TMP, 'put.png')}); const q0 = await p.locator('.cell.put').count(); await p.locator('.cell.need.gdOn').click(); await p.waitForTimeout(300);
    ok('導引開著照樣能放商品，框會換到下一格', await p.locator('.cell.put').count() === q0 + 1 && await p.locator('.gdOn').count() === 1);
    const y = await p.evaluate(() => { scrollTo(0, 9999); return scrollY; }); await p.evaluate(() => __demo.emit()); await p.waitForTimeout(200); ok('別人更新資料時畫面不會自己跳', Math.abs(await p.evaluate(() => scrollY) - y) < 3);
    await p.click('[data-gd="min"]'); const h = await p.locator('#gdBar').evaluate(e => e.offsetHeight); ok('縮小後只剩一條', h < 80, String(h)); await p.screenshot({path: path.join(TMP, 'min.png')}); await p.click('[data-gd="min"]');
    await p.click('[data-gd="-1"]'); ok('上一步', /2／5/.test(await p.innerText('#gdBar'))); await p.click('[data-gd="x"]'); ok('關閉乾淨', !(await p.locator('#gdBar,.gdOn').count()));
    await p.click('#backBtn'); await p.click('[data-m="check"]'); await p.click('.cell.todo'); await pickG(p, 'issue'); await p.click('#issue'); await p.waitForTimeout(100);
    ok('視窗打開時說明框不擋按鈕', await p.evaluate(() => { const r = document.querySelector('#isave').getBoundingClientRect(); return document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2).id === 'isave'; })); await p.screenshot({path: path.join(TMP, 'sheet.png')});
  };
  const other = async () => {
    const p = await open(browser, '&bonly=1'); await p.getByText('測試任務 1125').click(); await pickG(p, 'pick'); const s = await see(p); ok('只有批次的任務：說明沒有散單', /沒有散單/.test(s.go), s.go);
    const b = await open(browser, '&big=1', '', 360, 640); await b.locator('[data-lt="big"]').click(); let bad = await walk(b, 'check'); ok('大型專案、小手機也走得到', !bad.length, bad.join('；'));
    await b.screenshot({path: path.join(TMP, 'small.png')}); ok('小手機上方按鈕沒有擠出去', await b.evaluate(() => document.documentElement.scrollWidth <= innerWidth && document.querySelector('#title').clientWidth > 60), await b.evaluate(() => String(document.querySelector('#title').clientWidth)));
    await b.evaluate(() => { me = null; renderLogin(); }); await b.click('#gdBtn'); ok('沒登入：說明怎麼登入', /Google 帳號登入/.test(await b.innerText('#sheet')));
  };
  await Promise.all([staff(), guest(), live(), other()].map(x => x.catch(e => { fail++; console.log('✗ 中斷', e.stack.slice(0, 500)); })));
  ok('沒有程式錯誤', !errs.length, errs.join('\n')); console.log(TMP); await browser.close(); console.log(`\n${pass} 通過、${fail} 失敗`); process.exit(fail ? 1 : 0);
})();
