// Drives the built site in headless Chrome: node tools/check.mjs [baseUrl]
import puppeteer from 'puppeteer-core';
const base = process.argv[2] || 'http://localhost:8770';
const b = await puppeteer.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'] });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let fail = 0;
const ok = (name, cond, extra = '') => { console.log(cond ? 'PASS' : 'FAIL', name, extra); if (!cond) fail++; };
async function open(path, vp, ua) {
  const p = await b.newPage();
  await p.setViewport(vp);
  if (ua) await p.setUserAgent(ua);
  p.on('pageerror', (e) => { console.log('PAGEERR', e.message); fail++; });
  p.on('console', (m) => { if (m.type() === 'error' && !/favicon/.test(m.text())) console.log('CONSOLE', m.text()); });
  await p.goto(base + path, { waitUntil: 'networkidle2' });
  await p.waitForFunction('window.__gaki?.ready', { timeout: 20000 });
  await sleep(3000);
  return p;
}
const st = (p) => p.evaluate(() => ({ n: __gaki.rows().length, first: __gaki.rows()[0], cur: __gaki.cur(), city: __gaki.city() }));

// ---- phone
let p = await open('/', { width: 390, height: 844, deviceScaleFactor: 2 });
let s0 = await st(p);
ok('phone: list has shops on load', s0.n > 0, JSON.stringify(s0));
await p.screenshot({ path: 'shots/m1-home.png' });
await p.mouse.move(200, 420); await p.mouse.down(); await p.mouse.move(60, 300, { steps: 12 }); await p.mouse.up(); await sleep(2000);
let s1 = await st(p);
ok('phone: dragging the map rebuilds the list', s1.first !== s0.first, `${s0.first} -> ${s1.first}`);
const before = await p.evaluate(() => __gaki.rows().join('|'));
await p.evaluate(() => { const r = document.querySelector('#rail'); r.scrollTo({ left: r.children[2].offsetLeft - 18 }); }); await sleep(1200);
ok('phone: swiping a card keeps the list', before === await p.evaluate(() => __gaki.rows().join('|')));
await p.click('.card.on .alt'); await sleep(1500);
ok('phone: info opens with its own URL', (await p.evaluate(() => location.pathname)).startsWith('/v/') && await p.evaluate(() => document.querySelector('#info').classList.contains('on')));
await p.screenshot({ path: 'shots/m2-info.png' });
await p.goBack(); await sleep(600);
ok('phone: back closes the info card', await p.evaluate(() => location.pathname === '/' && !document.querySelector('#info').classList.contains('on')));
await p.click('#list-open'); await sleep(600); await p.screenshot({ path: 'shots/m3-list.png' });
await p.click('#list [data-close]'); await sleep(400);
await p.click('#find-open'); await sleep(600); await p.type('#q', '中山'); await sleep(400);
ok('phone: search finds districts and shops', await p.evaluate(() => document.querySelectorAll('#f-rows [data-area]').length > 0 && document.querySelectorAll('#f-rows [data-find]').length > 0));
await p.click('#f-rows [data-area]'); await sleep(2500);
ok('phone: picking a district fills the list', (await st(p)).n > 5);
const id = await p.evaluate(() => __gaki.find('富霸王'));
await p.click('#find [data-close]').catch(() => {}); await sleep(400);
await p.click('#about-open'); await sleep(800);
ok('phone: the logo opens about with its own URL', await p.evaluate(() => location.pathname === '/about' && document.querySelector('#about').classList.contains('on')));
await p.screenshot({ path: 'shots/m4-about.png' });
await p.evaluate(() => document.querySelector('#a-body').scrollTo(0, 9999)); await sleep(300);
await p.screenshot({ path: 'shots/m5-about-end.png' });
await p.goBack(); await sleep(600);
ok('phone: back closes about', await p.evaluate(() => location.pathname === '/' && !document.querySelector('#about').classList.contains('on')));
await p.close();

p = await open('/about', { width: 390, height: 844, deviceScaleFactor: 2 });
ok('deep link: /about opens about', await p.evaluate(() => document.querySelector('#about').classList.contains('on')) && (await p.title()).startsWith('關於'));
await p.close();

// ---- deep link, as someone arriving from Threads
p = await open('/v/' + encodeURIComponent(id), { width: 390, height: 844, deviceScaleFactor: 2 });
ok('deep link: opens that shop', await p.evaluate(() => document.querySelector('#info').classList.contains('on') && document.querySelector('#info h1').textContent.includes('富霸王')) && (await st(p)).cur?.includes('富霸王'));
ok('deep link: page title is the shop', (await p.title()).includes('富霸王'));
await p.close();

// ---- a mainland shop (Amap): the button says so; an iPhone gets Amap's app link, other devices its URI API
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';
p = await open('/', { width: 390, height: 844, deviceScaleFactor: 2 });
const amapId = await p.evaluate(() => __gaki.find('朱富贵火锅'));
await p.close();
const goOf = (p) => p.evaluate(() => { const a = document.querySelector('#info .go'); return { text: a.textContent, href: a.href }; });
p = await open('/v/' + encodeURIComponent(amapId), { width: 390, height: 844, deviceScaleFactor: 2 }, IPHONE);
let go = await goOf(p);
const web = await p.evaluate(() => document.querySelector('#info .web')?.href);
ok('amap shop, iPhone: web page link for people without the app', /^https:\/\/uri\.amap\.com\/poidetail\?poiid=B0[^&]+&src=gakimap$/.test(web || ''), web);
await p.screenshot({ path: 'shots/m6-amap-info.png' });
ok('amap shop, iPhone: app link', go.text.includes('高德地圖') && go.href.startsWith('https://wap.amap.com/callnative/appstore.html?schema=amapuri%3A%2F%2FviewPOIDetail%3Fpoiid%3DB0'), JSON.stringify(go));
await p.close();
p = await open('/v/' + encodeURIComponent(amapId), { width: 1440, height: 900, deviceScaleFactor: 1 });
go = await goOf(p);
ok('amap shop, desktop: no extra web link', !(await p.evaluate(() => document.querySelector('#info .web'))));
ok('amap shop, desktop: URI API', go.text.includes('高德地圖') && /^https:\/\/uri\.amap\.com\/poidetail\?poiid=B0/.test(go.href), JSON.stringify(go));
await p.close();

// ---- wide screen
p = await open('/', { width: 1440, height: 900, deviceScaleFactor: 1 });
s0 = await st(p);
ok('wide: list panel is filled', await p.evaluate(() => document.querySelectorAll('#l-rows .item').length) === s0.n && s0.n > 0, `n=${s0.n}`);
ok('wide: card rail hidden', await p.evaluate(() => getComputedStyle(document.querySelector('#rail')).display === 'none'));
await p.screenshot({ path: 'shots/d1-home.png' });
await p.mouse.move(900, 450); await p.mouse.down(); await p.mouse.move(700, 300, { steps: 12 }); await p.mouse.up(); await sleep(2000);
ok('wide: dragging the map rebuilds the list', (await st(p)).first !== s0.first);
await p.click('#l-rows .item:nth-child(2)'); await sleep(1500);
ok('wide: clicking a row opens info in the panel', await p.evaluate(() => { const r = document.querySelector('#info').getBoundingClientRect(); return document.querySelector('#info').classList.contains('on') && Math.round(r.width) === 420; }));
await p.screenshot({ path: 'shots/d2-info.png' });
await p.click('#info [data-close]'); await sleep(500);
await p.click('#about-open'); await sleep(800);
ok('wide: about opens in the panel', await p.evaluate(() => { const r = document.querySelector('#about').getBoundingClientRect(); return document.querySelector('#about').classList.contains('on') && Math.round(r.width) === 420; }));
await p.screenshot({ path: 'shots/d4-about.png' });
await p.click('#about [data-close]'); await sleep(500);
await p.click('#find-open'); await sleep(600); await p.type('#q', '拉麵'); await sleep(400); await p.screenshot({ path: 'shots/d3-find.png' });
await b.close();
console.log(fail ? `${fail} FAILED` : 'ALL PASS');
process.exit(fail ? 1 : 0);
