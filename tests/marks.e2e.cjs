// v2026-12-21-1 打勾只有本人能取消、先點的算數、檢查頁「核對收件人」。執行：cd tests && node marks.e2e.cjs
// 示範模式；加 EMU=127.0.0.1:8080 會另外用 Firestore 模擬器測真正的 transaction（專案 demo-marks、規則全開）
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
  const browser = await chromium.launch({args: ['--disable-web-security', '--disable-features=LocalNetworkAccessChecks,BlockInsecurePrivateNetworkRequests']}), page = await open(browser);
  const toast = () => page.locator('#toast').textContent(), wait = () => page.waitForTimeout(60);
  const other = {by: 'ming@test', byName: '阿明', at: Date.now() - 60000};
  await page.evaluate(() => { window.__logs = []; api.addLog = async (t, x) => { __logs.push(x); }; });
  await page.getByText('測試任務 1125').click(); await page.locator('[data-r="001"]').click();
  const pick = page.locator('[data-pi]').first(), ck = () => pick.locator('.ck').textContent();
  const setOther = v => page.evaluate(v => { const r = __demo.rounds[0], p = pickList(S.rounds.find(x => x.id === '001'))[0]; if(v) r.picked[hk(p.key)] = v; else delete r.picked[hk(p.key)]; __demo.emit(); }, v);
  const admin = v => page.evaluate(v => { me.admin = v; __demo.task.createdBy = v ? 'me@test' : 'boss@test'; __demo.emit(); }, v);

  await admin(false);
  await pick.click(); await wait(); ok('自己打勾', await ck() === '✓');
  await pick.click(); await wait(); ok('自己取消', await ck() === '');
  await setOther(other); await pick.click(); await wait();
  ok('一般同仁不能取消別人的勾', await ck() === '✓' && /阿明 已經撿好.*請找 阿明/.test(await toast()), await toast());
  ok('一般同仁不跳視窗', !(await page.locator('#modal').isVisible()));

  await admin(true);
  await pick.click(); ok('管理員先跳確認', (await page.locator('#sheet').textContent()).includes('這是 阿明 勾的'));
  await page.screenshot({path: path.join(require('os').tmpdir(), 'mark1.png')});
  await page.click('#mkNo'); await wait(); ok('按「不取消」→ 勾還在', await ck() === '✓');
  await pick.click(); await page.click('#mkYes'); await wait();
  const logs = await page.evaluate(() => __logs);
  ok('確定取消 → 取消並留紀錄', await ck() === '' && logs.length === 1 && logs[0].action === 'markUndo' && logs[0].of === 'ming@test', JSON.stringify(logs));
  await setOther(other); await pick.click();
  await setOther({...other, at: Date.now()}); await page.click('#mkYes'); await wait();
  ok('確認視窗開著時對方重新勾 → 不取消', await ck() === '✓' && (await toast()).includes('沒有取消'));
  await setOther(null);

  // 兩人同時點：資料庫已經是阿明的，畫面還沒更新
  await page.evaluate(v => { const p = pickList(S.rounds[0])[0]; __demo.rounds[0].picked[hk(p.key)] = v; }, other);
  await pick.click(); await wait();
  ok('同時點 → 保留先點的人', await page.evaluate(() => Object.values(__demo.rounds[0].picked)[0].byName) === '阿明' && (await toast()).includes('阿明 已經先撿好'), await toast());

  // 存檔失敗、慢網路
  await setOther(null);
  await page.evaluate(() => { window.__m = api.mark; api.mark = async () => { await new Promise(r => setTimeout(r, 150)); throw new Error('斷網'); }; });
  await pick.click(); ok('存檔中先顯示打勾', await ck() === '✓');
  await page.waitForTimeout(250); ok('存檔失敗 → 退回並提示', await ck() === '' && (await toast()).includes('斷網'));
  await page.evaluate(() => { window.__n = 0; api.mark = async (...a) => { __n++; await new Promise(r => setTimeout(r, 200)); return __m(...a); }; });
  const n = await page.locator('[data-pi]').count(); for(let i = 0; i < n; i++) await page.locator('[data-pi]').nth(i).click();
  await page.evaluate(() => __demo.emit()); ok('存檔中收到更新 → 勾不會閃掉', await page.locator('[data-pi].put').count() === n);
  await page.waitForTimeout(600); ok('連續點會合併存檔', await page.locator('[data-pi].put').count() === n && await page.evaluate(() => __n) < n, String(await page.evaluate(() => __n)));
  await page.evaluate(() => { api.mark = __m; });

  // 播種、檢查也一樣
  await admin(false);
  await page.evaluate(v => { const r = __demo.rounds[0]; r.orders[7].name = '王祖濱'; r.orders[7].items.forEach(it => { r.placed['8_' + it.k] = v; r.checked['8_' + it.k] = v; }); __demo.emit(); }, other);
  await page.locator('[data-m="slot"]').click(); await page.locator('.cell[data-slot="8"]').click(); await page.locator('.lines li').first().click(); await wait();
  ok('播種：不能取消別人的', (await toast()).includes('阿明 已經放好') && await page.locator('.lines li').first().getAttribute('class') === 'put');
  await page.click('#backBtn'); await page.locator('[data-m="check"]').click(); await page.locator('.cell[data-slot="8"]').click();
  await page.locator('.lines li').first().click(); await wait();
  ok('檢查：不能取消別人的', (await toast()).includes('阿明 已經核對好') && await page.getByText('核對完成，可以包裝').count() === 1);
  const nx = await page.locator('#next').innerText();
  ok('待檢按鈕：目前這籃的收件人＋下一籃', /核對收件人 8 號\s*王祖濱\s*待檢 9 號/.test(nx), nx);
  await page.locator('#next').scrollIntoViewIfNeeded(); await page.screenshot({path: path.join(require('os').tmpdir(), 'mark2.png')});
  await page.click('#next'); ok('按下去到 9 號籃', (await page.locator('.sticky .big').first().textContent()).includes('9 號籃'));
  await page.evaluate(() => { S.slot = 50; render(); });
  ok('最後一籃也顯示收件人', /核對收件人 50 號[\s\S]*沒有待檢了/.test(await page.locator('#next').innerText()));
  ok('無橫向捲動', await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));

  if(process.env.EMU){
    const pages = [page, await open(browser), await open(browser), await open(browser)];
    for(const [i, p] of pages.entries()) await p.evaluate(([i, emu]) => {
      const f = firebase.firestore, [h, port] = emu.split(':'); let set = false;
      const init = firebase.initializeApp.bind(firebase); firebase.initializeApp = c => { const a = init({...c, projectId: 'demo-marks'}); f().useEmulator(h, Number(port)); return a; };
      me = {email: `u${i}@test`, name: 'U' + i}; window.R = fireApi();
    }, [i, process.env.EMU]);
    const doc = () => page.evaluate(async () => (await firebase.firestore().doc('seeding_tasks/x/rounds/001').get({source: 'server'})).data());
    await page.evaluate(() => firebase.firestore().doc('seeding_tasks/x/rounds/001').set({picked: {}, checked: {}}));
    const rs = await Promise.all(pages.map(p => p.evaluate(() => R.mark('x', '001', [{f: 'picked', k: 'a', val: stamp()}]))));
    const d = await doc(), win = rs.filter(r => !r[0].other).length;
    ok('模擬器：4 人同時點同一項，只有 1 人算數', win === 1 && rs.filter(r => r[0].other).every(r => r[0].other.by === d.picked.a.by), JSON.stringify(rs));
    const t0 = Date.now();
    await Promise.all(pages.map((p, i) => p.evaluate(async i => { for(let n = 0; n < 8; n++) await R.mark('x', '001', [{f: 'checked', k: `${i}_${n}`, val: stamp()}]); }, i)));
    ok('模擬器：4 人各連點 8 項全部存到', Object.keys((await doc()).checked).length === 32); console.log('  花費', Date.now() - t0, 'ms');
    const w = Number(d.picked.a.by[1]), l = (w + 1) % 4;
    ok('模擬器：別人取消不掉', (await pages[l].evaluate(() => R.mark('x', '001', [{f: 'picked', k: 'a', val: null}])))[0].other && !!(await doc()).picked.a);
    await pages[w].evaluate(() => R.mark('x', '001', [{f: 'picked', k: 'a', val: null}])); ok('模擬器：本人可以取消', !(await doc()).picked.a);
    await page.context().setOffline(true);
    ok('斷網 → 明確提示', (await page.evaluate(() => R.mark('x', '001', [{f: 'picked', k: 'b', val: stamp()}]).catch(e => e.message))).includes('沒有網路'));
  }
  await browser.close();
  console.log('頁面錯誤：', errs.length ? errs.join('\n') : '無'); console.log(`${pass} 通過，${fail} 失敗`);
  process.exit(fail || errs.length ? 1 : 0);
})().catch(e => { console.error('腳本中斷：', e.message, errs); process.exit(2); });
