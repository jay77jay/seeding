// v2026-12-29-1 刪除任務提示只給名單上的人。執行：cd tests && node cleanup-names.e2e.cjs
const {chromium} = require('playwright');
const fs = require('fs'), path = require('path');
const NM = process.env.LIBS || path.join(__dirname, 'node_modules'), ROOT = path.join(__dirname, '..');
const MAP = {'qrcodejs/1.0.0/qrcode.min.js': 'qrcodejs/qrcode.min.js', 'xlsx/0.18.5/xlsx.full.min.js': 'xlsx/dist/xlsx.full.min.js',
  'firebase-app-compat.js': 'firebase/firebase-app-compat.js', 'firebase-auth-compat.js': 'firebase/firebase-auth-compat.js', 'firebase-firestore-compat.js': 'firebase/firebase-firestore-compat.js'};
let pass = 0, fail = 0; const errs = [];
const ok = (name, cond, extra = '') => { if(cond){ pass++; console.log('✓', name); } else { fail++; console.log('✗', name, extra); } };
async function open(browser){
  const ctx = await browser.newContext({viewport: {width: 390, height: 844}}), page = await ctx.newPage();
  await page.route(/^https:\/\/(cdnjs|cdn\.jsdelivr|www\.gstatic)/, r => { const u = r.request().url(), k = Object.keys(MAP).find(k => u.endsWith(k));
    if(!k) return r.fulfill({status: 404, body: ''}); r.fulfill({contentType: 'application/javascript', body: fs.readFileSync(path.join(NM, MAP[k]))}); });
  await page.route('http://t.local/**', r => r.fulfill({contentType: 'text/html; charset=utf-8', body: fs.readFileSync(path.join(ROOT, new URL(r.request().url()).pathname))}));
  page.on('pageerror', e => errs.push(e.message));
  await page.goto('http://t.local/seeding.html?demo=1'); await page.locator('[data-wh="汐止倉"]').click(); await page.getByText('測試任務 1125').waitFor();
  return page;
}
(async () => {
  const browser = await chromium.launch(), page = await open(browser);
  // 名單（null＝讀不到）、發布者、是不是管理員 → 會不會跳提示
  const asks = (list, by, admin) => page.evaluate(([list, by, admin]) => {
    me.cleaners = list || undefined; me.admin = admin; S.warned = {}; $('#modal').hidden = true;
    Object.assign(__demo.task, {status: 'closed', doneDay: '20261201', createdBy: by}); __demo.emit();
    return !$('#modal').hidden && $('#sheet').innerText.includes('任務即將自動刪除');
  }, [list, by, admin]);
  ok('名單空：發布者會看到', await asks([], 'me@test', false));
  ok('名單空：超級管理員會看到', await asks([], 'boss@test', true));
  ok('名單空：其他同仁不會看到', !(await asks([], 'boss@test', false)));
  ok('有名單、不在上面：發布者＋超級管理員也不會看到', !(await asks(['a@test'], 'me@test', true)));
  ok('有名單、在上面：不是發布者也會看到', await asks(['me@test'], 'boss@test', false));
  ok('名單讀不到：先不問', !(await asks(null, 'me@test', true)));
  await page.evaluate(() => { me.cleaners = []; me.admin = true; $('#modal').hidden = true; openPacks(); });
  await page.fill('#clnList', 'A@Test.com\nb@test.com'); await page.click('#clnSave'); await page.waitForTimeout(100);
  const st = await page.evaluate(async () => [me.cleaners.join(), (await api.getPackSettings()).cleaners.join(), (await api.getPackSettings()).registrars.length]);
  ok('管理員存名單（轉小寫），不動登記人名單', st[0] === 'a@test.com,b@test.com' && st[1] === st[0] && st[2] === 0, st.join('|'));
  await page.fill('#regList', 'c@test.com'); await page.click('#regSave'); await page.waitForTimeout(100);
  ok('存登記人名單，不動刪除提示名單', await page.evaluate(async () => { const s = await api.getPackSettings(); return s.registrars.join() === 'c@test.com' && s.cleaners.length === 2; }));
  await page.fill('#clnList', '小明'); await page.click('#clnSave'); ok('不是 email 會擋下', /不是 email/.test(await page.locator('#toast').innerText()));
  await page.locator('#clnList').screenshot({path: path.join(require('os').tmpdir(), 'cln.png')});
  await page.evaluate(() => { me.admin = false; render(); }); ok('一般同仁看不到名單設定', !(await page.locator('#clnList').count()));
  await browser.close();
  console.log('頁面錯誤：', errs.length ? errs.join('\n') : '無'); console.log(`${pass} 通過，${fail} 失敗`);
  process.exit(fail || errs.length ? 1 : 0);
})().catch(e => { console.error('腳本中斷：', e.message, errs); process.exit(2); });
