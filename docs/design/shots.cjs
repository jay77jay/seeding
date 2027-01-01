// 拍設計對照圖（假資料測試模式，不連資料庫）
// 執行：cd tests && npm i，再 node ../docs/design/shots.cjs <輸出資料夾，例如 before 或 round-1>
const {chromium} = require('playwright');
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '../..'), NM = path.join(ROOT, 'tests/node_modules');
const out = path.join(__dirname, process.argv[2] || 'before');
const MAP = {
  'qrcode.min.js': 'qrcodejs/qrcode.min.js', 'xlsx.full.min.js': 'xlsx/dist/xlsx.full.min.js',
  'firebase-app-compat.js': 'firebase/firebase-app-compat.js', 'firebase-auth-compat.js': 'firebase/firebase-auth-compat.js',
  'firebase-firestore-compat.js': 'firebase/firebase-firestore-compat.js',
};
(async () => {
  fs.mkdirSync(out, {recursive: true});
  const browser = await chromium.launch();
  const page = await browser.newPage({viewport: {width: 390, height: 844}, deviceScaleFactor: 2});
  page.setDefaultTimeout(8000);
  await page.route(/^https:\/\/(cdnjs|cdn\.jsdelivr|www\.gstatic)/, r => {
    const k = Object.keys(MAP).find(k => r.request().url().endsWith(k));
    return k ? r.fulfill({contentType: 'application/javascript', body: fs.readFileSync(path.join(NM, MAP[k]))}) : r.fulfill({status: 404, body: ''});
  });
  await page.route('http://t.local/**', r => r.fulfill({contentType: 'text/html; charset=utf-8', body: fs.readFileSync(path.join(ROOT, new URL(r.request().url()).pathname))}));
  const shot = async n => { await page.evaluate(() => scrollTo(0, 0)); await page.waitForTimeout(150); await page.screenshot({path: path.join(out, n + '.png')}); };
  await page.goto('http://t.local/seeding.html?demo=1');
  await page.locator('[data-wh="汐止倉"]').waitFor(); await shot('1-warehouse');
  await page.locator('[data-wh="汐止倉"]').click(); await page.getByText('測試任務 1125').waitFor(); await shot('2-tasks');
  await page.getByText('測試任務 1125').click(); await page.locator('[data-r="001"]').waitFor(); await shot('3-task');
  await page.locator('[data-r="001"]').click(); await page.locator('[data-pi]').first().waitFor();
  await page.locator('[data-pi]').first().click(); await shot('4-pick');
  await page.locator('[data-m="item"]').click(); await shot('5-seed-items');
  await page.locator('[data-k]').first().click(); await page.locator('.cell.need').first().waitFor(); await shot('6-seed-one-item');
  await page.click('#toList');
  await page.locator('[data-m="check"]').click(); await shot('7-check');
  await page.locator('.cell[data-slot="1"]').click(); await page.locator('.lines li').first().waitFor(); await shot('8-check-basket');
  await browser.close();
})().catch(e => { console.error(e); process.exit(1); });
