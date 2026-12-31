// 批次多人分工 E2E（v2026-12-31-1）：從這一單開始做（接手／一起做）、完成前核對、忘記按的補記、多人撿貨、Excel 分給每個人
// 執行：cd tests && node split.e2e.cjs（同 checkpoint.e2e.cjs）
const {chromium} = require('playwright'), fs = require('fs'), path = require('path'), os = require('os');
const NM = process.env.LIBS || path.join(__dirname, 'node_modules'), ROOT = path.join(__dirname, '..'), XLSX = require(path.join(NM, 'xlsx'));
const MAP = {'qrcodejs/1.0.0/qrcode.min.js': 'qrcodejs/qrcode.min.js', 'xlsx/0.18.5/xlsx.full.min.js': 'xlsx/dist/xlsx.full.min.js', 'firebase-app-compat.js': 'firebase/firebase-app-compat.js', 'firebase-auth-compat.js': 'firebase/firebase-auth-compat.js', 'firebase-firestore-compat.js': 'firebase/firebase-firestore-compat.js'};
let pass = 0, fail = 0; const errs = [], SHOT = process.env.SHOT;
const ok = (n, c, x = '') => { if(c){ pass++; console.log('✓', n); } else { fail++; console.log('✗', n, x); } };
async function open(browser){
  const ctx = await browser.newContext({viewport: {width: 390, height: 844}, acceptDownloads: true, timezoneId: 'Asia/Taipei'}), p = await ctx.newPage(); p.setDefaultTimeout(8000);
  await p.route(/^https:\/\/(cdnjs|cdn\.jsdelivr|www\.gstatic)/, r => { const u = r.request().url(), k = Object.keys(MAP).find(k => u.endsWith(k)); if(!k) return r.fulfill({status: 404, body: ''}); r.fulfill({contentType: 'application/javascript', body: fs.readFileSync(path.join(NM, MAP[k]))}); });
  await p.route('http://t.local/**', r => r.fulfill({contentType: 'text/html; charset=utf-8', body: fs.readFileSync(path.join(ROOT, new URL(r.request().url()).pathname))}));
  p.on('pageerror', e => errs.push(e.message)); p.say = []; p.on('dialog', d => { p.say.push(d.message()); d.accept(); });
  await p.goto('http://t.local/seeding.html?demo=1&bonly=1'); await p.locator('[data-wh="汐止倉"]').click(); await p.getByText('測試任務 1125').click(); await p.locator('[data-b="b003"]').waitFor();
  await p.evaluate(() => { const R = Date.now.bind(Date), t0 = R(), d = new Date(); d.setHours(10, 0, 0, 0); window.__min = 0; Date.now = () => d.getTime() + (R() - t0) + window.__min * 6e4;
    // B1 改成 20 單（21–40）；其他批次清空，數字才好對
    __demo.rounds.forEach(b => { b.placed = {}; b.checked = {}; b.picked = {}; });
    const b = __demo.rounds.find(r => r.id === 'b003'); b.n = 20; b.seqTo = 40; b._l = null; b.pick[0].qty = 20; b.list = JSON.stringify(Array.from({length: 20}, (_, i) => ({seq: 21 + i, id: 'T' + i, name: '客' + (21 + i), p3: '1' + (10 + i)}))); __demo.emit(); });
  return p;
}
const as = (p, name, min, guest) => p.evaluate(([n, m, g]) => { const o = window.__me0 = window.__me0 || me; me = g ? {...o, admin: false, email: 'guest:' + g, name: n, guest: true, guestTask: 'demo'} : {...o, guest: false, admin: false, email: n + '@t', name: n}; window.__min = m; __demo.emit(); }, [name, min, guest]);
const tx = (p, s) => p.locator(s).innerText(), n = (p, s) => p.locator(s).count(), W = p => p.waitForTimeout(120), shot = (p, x) => SHOT ? p.screenshot({path: path.join(SHOT, x + '.png'), fullPage: true}) : null;
const raw = p => p.evaluate(() => JSON.parse(JSON.stringify(__demo.rounds.find(r => r.id === 'b003'))));
const picked = p => p.evaluate(() => { __demo.rounds.find(r => r.id === 'b003').picked = {start: {by: 'P@t', byName: '小P', at: Date.now()}, done: {by: 'P@t', byName: '小P', at: Date.now()}}; __demo.emit(); });
const sum = async (p, name) => { if(!(await n(p, '#taskMore'))) await p.click('#backBtn'); await p.click('#taskMore'); const [dl] = await Promise.all([p.waitForEvent('download'), p.click('#staffXls')]); const f = path.join(os.tmpdir(), `split_${process.pid}_${name}.xlsx`); await dl.saveAs(f);
  const wb = XLSX.readFile(f), J = s => wb.Sheets[s] ? XLSX.utils.sheet_to_json(wb.Sheets[s], {header: 1}) : [], cell = (s, who, c, wc = '人員') => { const a = J(s), r = a.find(r => r[a[0].indexOf(wc)] === who); return r && r[a[0].indexOf(c)]; }; return {J, cell}; };
(async () => {
  const browser = await chromium.launch(process.env.PW_CHROME ? {executablePath: process.env.PW_CHROME} : {});
  // 1) 接手：A 10:00 開始，B 10:30 從 31 接手，10:50 B 按完成（A 沒有記斷點）
  const take = async () => { const p = await open(browser); await picked(p); await as(p, 'A', 0); await p.click('[data-b="b003"]'); await p.click('#bStart'); await W(p);
    ok('開始的人自己：按鈕是「換到別段」', /換到別段/.test(await tx(p, '#bJoin')));
    await as(p, 'B', 30); ok('第二個人看得到「我也來包」', /我也來包/.test(await tx(p, '#bJoin')) && await p.evaluate(() => !!(document.querySelector('#bJoin').compareDocumentPosition(document.querySelector('#bDone')) & 4))); await shot(p, 'join');
    await p.click('[data-bs="31"]'); ok('點單序：第一個選項是從這一單開始做', /從這一單開始做/.test(await p.locator('#sheet .btn:not(.small)').first().innerText())); await p.click('#rSeg');
    ok('帶入 31、說明範圍、問 A 還在不在', await p.inputValue('#sgFrom') === '31' && /31 到 40/.test(await tx(p, '#sgInfo')) && /A 還在做這一批嗎/.test(await tx(p, '#sgBtns'))); await shot(p, 'seg');
    await p.fill('#sgFrom', '99'); ok('單序不在這批：沒有按鈕', !(await n(p, '#sgBtns button'))); await p.fill('#sgFrom', '31'); await p.click('#sgTake'); await W(p);
    ok('分工顯示 A 21–30、B 31–40', /A 21–30、B 31–40/.test(await tx(p, '#packSplit')), await tx(p, '#app')); ok('清單標出起點', /B 從這一單開始/.test(await tx(p, '[data-bs="31"]'))); await shot(p, 'split');
    await p.click('#bCp'); ok('B 記斷點：起點帶 31，不會帶到 A 的', await p.inputValue('#cpFrom') === '31'); await p.click('#mClose');
    await p.click('#backBtn'); ok('批次卡：2 人包裝中＋分工', /2 人包裝中/.test(await tx(p, '[data-b="b003"]')) && /A 21–30、B 31–40/.test(await tx(p, '[data-b="b003"]'))); await p.click('[data-b="b003"]');
    await as(p, 'B', 50); await p.click('#bDone'); ok('完成前列出每人範圍與單數', /A　單序 21–30\s*10 單/.test(await tx(p, '#finList')) && /B　單序 31–40\s*10 單/.test(await tx(p, '#finList')), await tx(p, '#finList')); await shot(p, 'fin');
    ok('還沒確認前沒有完成', !(await raw(p)).checked.done); await p.click('#finOk'); await W(p); ok('確認後完成', (await raw(p)).checked.done.seg === 1 && await p.locator('#modal').isHidden());
    const x = await sum(p, 'take'); ok('Excel：A 10 單、B 10 單', x.cell('人員統計', 'A', '批次包裝（單）') === 10 && x.cell('人員統計', 'B', '批次包裝（單）') === 10);
    ok('時間：A 30 分（到被接手）、B 20 分', Math.abs(x.cell('每人每日', 'A', '批次包裝時間（分）') - 30) < .3 && Math.abs(x.cell('每人每日', 'B', '批次包裝時間（分）') - 20) < .3, JSON.stringify(x.J('每人每日')));
    ok('每小時：A 20 單、B 30 單', Math.abs(x.cell('每人每日', 'A', '批次包裝每小時（單）') - 20) < .3 && Math.abs(x.cell('每人每日', 'B', '批次包裝每小時（單）') - 30) < .3, JSON.stringify(x.J('每人每日')));
    ok('批次分工分頁', x.J('批次分工').slice(1).map(r => [r[4], r[1], r[2], r[3], r[7]].join()).join('|') === 'A,21,30,10,開始包裝|B,31,40,10,接手 A', JSON.stringify(x.J('批次分工'))); };
  // 2) 一起做：A 從 21、B 從 31 同時；C 接手 A 的 26；A 沒有結束時間 → 單數算、每小時不算
  const both = async () => { const p = await open(browser); await picked(p); await as(p, 'A', 0); await p.click('[data-b="b003"]'); await p.click('#bStart'); await as(p, 'B', 1);
    await p.click('#bJoin'); ok('沒點單序：先請他填', await p.inputValue('#sgFrom') === '' && !(await n(p, '#sgBtns button'))); await p.fill('#sgFrom', '31'); await p.click('#sgBoth'); await W(p);
    await as(p, 'A', 20); await p.click('#bCp'); ok('A 記斷點：自動帶 21 到 30', await p.inputValue('#cpFrom') === '21' && await p.inputValue('#cpTo') === '30'); await p.click('#mClose');
    await as(p, 'C', 20); await p.click('[data-bs="26"]'); await p.click('#rSeg'); ok('C 範圍只到 B 前面', /26 到 30（後面是 B）/.test(await tx(p, '#sgInfo'))); await p.click('#sgBoth'); await W(p);
    ok('三人分工', /A 21–25、C 26–30、B 31–40/.test(await tx(p, '#packSplit')));
    ok('別人的起點不能刪、自己的可以', await n(p, '[data-sgdel]') === 1); await p.click('[data-sgdel]'); await W(p); ok('刪除後回到兩人、留紀錄', /A 21–30、B 31–40/.test(await tx(p, '#packSplit')) && /已刪除 C/.test(await tx(p, '#segCard')));
    await p.click('[data-bs="26"]'); await p.click('#rSeg'); await p.click('#sgBoth'); await W(p);
    await as(p, 'B', 40); await p.click('#bDone'); await p.click('#finNo'); ok('按「不對」不會完成', !(await raw(p)).checked.done); await p.click('#bDone'); await p.click('#finOk'); await W(p);
    const x = await sum(p, 'both'); ok('單數 A5 B10 C5', ['A', 'B', 'C'].map(k => x.cell('人員統計', k, '批次包裝（單）')).join() === '5,10,5');
    ok('不知道 A 何時做完：每小時留空白、B 照算', !x.cell('每人每日', 'A', '批次包裝每小時（單）') && x.cell('每人每日', 'B', '批次包裝每小時（單）') > 0, JSON.stringify(x.J('每人每日'))); };
  // 3) 忘記按：B 直接按完成 → 補記；幫忙按 → 全部算 A；從中間開始沒有人記前段；PT
  const forgot = async () => { const p = await open(browser); await picked(p); await as(p, 'A', 0); await p.click('[data-b="b003"]'); await p.click('#bStart');
    await as(p, '小美（臨時）', 40, 'g1'); ok('PT 也能加入', await n(p, '#bJoin') === 1, await tx(p, '#app')); await p.click('#bDone'); ok('沒有紀錄的人按完成：會問', /沒有你的紀錄/.test(await tx(p, '#sheet'))); await shot(p, 'forgot');
    await p.fill('#finFrom', '36'); await p.click('#finMe'); await p.locator('#finNo').waitFor(); ok('補記後再看一次', /A　單序 21–35\s*15 單/.test(await tx(p, '#finList')) && /小美（臨時）　單序 36–40\s*5 單/.test(await tx(p, '#finList')), await tx(p, '#finList')); await p.click('#finOk'); await W(p);
    await as(p, 'A', 41); let x = await sum(p, 'late'); ok('補記：單數 15／5、每小時不算', x.cell('人員統計', 'A', '批次包裝（單）') === 15 && x.cell('人員統計', '小美（臨時）', '批次包裝（單）') === 5 && !x.cell('每人每日', '小美（臨時）', '批次包裝每小時（單）'));
    await p.evaluate(() => { const b = __demo.rounds.find(r => r.id === 'b003'); b.checked = {}; b.placed = {start: {by: 'A@t', byName: 'A', at: Date.now()}}; __demo.emit(); });
    if(await n(p, '#modal:not([hidden]) #mClose')) await p.click('#mClose'); await as(p, 'B', 60); await p.click('[data-b="b003"]'); await p.click('#bDone'); await p.click('#finOk'); await W(p);
    x = await sum(p, 'proxy'); ok('只是幫忙按：20 單算 A，B 0 單', x.cell('人員統計', 'A', '批次包裝（單）') === 20 && x.cell('人員統計', 'B', '批次包裝（單）') === 0, JSON.stringify(x.J('人員統計')));
    await p.evaluate(() => { const b = __demo.rounds.find(r => r.id === 'b003'); b.checked = {}; b.placed = {}; __demo.emit(); });
    if(await n(p, '#modal:not([hidden]) #mClose')) await p.click('#mClose'); await as(p, 'B', 70); await p.click('[data-b="b003"]'); await p.click('[data-bs="31"]'); await p.click('#rSeg'); await p.click('#sgBoth'); await W(p);
    ok('沒人開始、直接從 31 開始：前段寫沒有人記', /沒有人記 21–30、B 31–40/.test(await tx(p, '#packSplit')), await tx(p, '#packCard')); await p.click('#bDone'); ok('完成前提醒有單沒有人記', /不會算給任何人/.test(await tx(p, '#sheet')));
    await p.click('#mClose'); await as(p, 'A', 71); await p.click('[data-bs="21"]'); await p.click('#rSeg'); await p.click('#sgBoth'); await W(p); ok('A 補上前段', /A 21–30、B 31–40/.test(await tx(p, '#packSplit')));
    // 舊紀錄（沒有 seg 欄位）：照舊算給按完成的人
    await p.evaluate(() => { const b = __demo.rounds.find(r => r.id === 'b003'); b.placed = {start: {by: 'A@t', byName: 'A', at: Date.now() - 6e5}}; b.checked = {done: {by: 'B@t', byName: 'B', at: Date.now()}}; __demo.emit(); });
    x = await sum(p, 'old'); ok('舊紀錄不變：算給按完成的人', x.cell('人員統計', 'B', '批次包裝（單）') === 20); };
  // 4) 撿貨：一起撿、接手、幫忙按
  const pick = async () => { const p = await open(browser); await as(p, 'A', 0); await p.click('[data-b="b003"]'); await p.click('#pStart'); await W(p); ok('自己撿的看不到加入按鈕', !(await n(p, '#pHelp')));
    await as(p, 'B', 20); await shot(p, 'pick'); await p.click('#pTake'); await W(p); ok('接手寫在撿貨紀錄', /A 10:00 開始撿、B 10:20 接手/.test(await tx(p, '#pickCard')), await tx(p, '#pickCard'));
    ok('B 可以取消自己的加入、不能放回待撿貨', await n(p, '#pHUndo') === 1 && !(await n(p, '#pUndo'))); await p.click('#pHUndo'); await W(p); ok('取消加入', await n(p, '#pHelp') === 1); await p.click('#pTake'); await W(p);
    await p.click('#backBtn'); ok('卡片：2 人撿貨中', /2 人撿貨中/.test(await tx(p, '[data-b="b003"]'))); await p.click('[data-b="b003"]');
    await as(p, 'B', 45); await p.click('#pDone'); ok('有加入的人按撿好：不問', !(await n(p, '#plAlt'))); await p.click('#plSave'); await W(p); ok('撿好寫兩個人', /✓ A、B .* 撿好/.test(await tx(p, '#pickCard')));
    let x = await sum(p, 'pick'); ok('多人撿：不分件數、只記參與', ['A', 'B'].every(k => x.cell('人員統計', k, '多人批次撿貨（批）') === 1 && x.cell('人員統計', k, '批次撿貨（件）') === 0), JSON.stringify(x.J('人員統計')));
    ok('撿貨時間：A 20 分、B 25 分', Math.abs(x.cell('每人每日', 'A', '多人批次撿貨時間（分）') - 20) < .3 && Math.abs(x.cell('每人每日', 'B', '多人批次撿貨時間（分）') - 25) < .3, JSON.stringify(x.J('每人每日')));
    ok('批次分頁撿貨人兩位', x.cell('批次', 'B1', '撿貨人', '批次') === 'A、B');
    await p.evaluate(() => { __demo.rounds.find(r => r.id === 'b003').picked = {start: {by: 'A@t', byName: 'A', at: Date.now()}}; __demo.emit(); }); if(await n(p, '#modal:not([hidden]) #mClose')) await p.click('#mClose');
    await as(p, 'C', 70); await p.click('[data-b="b003"]'); await p.click('#pDone'); ok('沒加入的人按撿好：問有沒有撿', /只是幫 A 按/.test(await tx(p, '#plAlt'))); await p.click('#plAlt'); await W(p);
    x = await sum(p, 'pproxy'); ok('幫忙按：20 件算 A，C 沒有', x.cell('人員統計', 'A', '批次撿貨（件）') === 20 && !x.cell('人員統計', 'C', '批次撿貨（件）'), JSON.stringify(x.J('人員統計'))); };
  await Promise.all([take, both, forgot, pick].map(f => f().catch(e => ok(f.name, false, e.message.slice(0, 600)))));
  ok('沒有程式錯誤', !errs.length, errs.join()); console.log(pass + ' 通過，' + fail + ' 失敗'); await browser.close(); process.exit(fail ? 1 : 0);
})();
