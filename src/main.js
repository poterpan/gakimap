import './style.css';
import { loadFeed, loadPosts, cityIndex, areaIndex, km, fmtKm, esc, href, shortCity, GROUPS } from './data.js';
import { makeMap } from './map.js';

const $ = (s) => document.querySelector(s);
const SITE = '餓鬼地圖';
const SORTS = { near: '最近', crowd: '最多人推薦', fresh: '最近被提到' };
const wide = matchMedia('(min-width: 900px)');
// Room the overlays take on a phone; on a wide screen the panel sits beside the map.
const pad = () => (wide.matches ? { top: 0, bottom: 0 } : { top: 150, bottom: 330 });

let feed;
try {
  feed = await loadFeed();
} catch (e) {
  $('#rail').innerHTML = `<article class="card empty"><h2>資料暫時讀不到</h2><p>請稍後重新整理。（${esc(e.message)}）</p></article>`;
  throw e;
}
const { venues: all, meta, account, who } = feed;
const byId = new Map(all.map((v) => [v.id, v]));
const cities = cityIndex(all);
const areas = areaIndex(all);
const areaList = [...areas.values()].sort((a, b) => b.vs.length - a.vs.length);
const updated = meta.generated_at.slice(5, 10).replace('-', '/');

// pinned: the city was picked from the header, so it stays selected until the map is moved by hand
let on = new Set(['lala', 'want']), sort = 'near', rows = [], cur = null, city = cities[0].name, lock = false, pinned = false;

const tagOf = (v) => `<span class="tag ${v.avoid ? 'avoid' : v.group === 'lala' ? '' : v.group}">${esc(v.status)}</span>`;
const where = (v, withCity) => [withCity && shortCity(v.city), v.area || (!withCity && v.city), v.cat].filter(Boolean).map(esc).join('・');
const inView = (v, slack = 0) => {
  const p = map.project([v.lng, v.lat]), c = map.getContainer(), d = pad();
  return p.x >= slack && p.x <= c.clientWidth - slack && p.y >= d.top - 20 + slack && p.y <= c.clientHeight - d.bottom + 30 - slack;
};

// ---------- the list is whatever the map is showing
function refresh() {
  const c = map.getCenter();
  rows = all.filter((v) => on.has(v.group) && inView(v)).map((v) => ({ ...v, d: km({ lat: c.lat, lng: c.lng }, v) }));
  rows.sort(sort === 'crowd' ? (a, b) => b.community.recommenders - a.community.recommenders || a.d - b.d
    : sort === 'fresh' ? (a, b) => (b.last_seen || '').localeCompare(a.last_seen || '') || a.d - b.d
    : (a, b) => a.d - b.d);
  const tally = {};
  for (const v of rows) tally[v.city] = (tally[v.city] || 0) + 1;
  const top = Object.entries(tally).sort((a, b) => b[1] - a[1])[0];
  if (!pinned && top && cities.some((x) => x.name === top[0])) city = top[0];
  if (!rows.some((v) => v.id === cur)) cur = rows[0]?.id || null;
  render();
}

function render() {
  // the header keeps its scroll position; it only moves if the selected city is out of sight
  const nav = $('#cities'), x = nav.scrollLeft;
  nav.innerHTML = cities.map(({ name }) => `<button data-c="${esc(name)}" aria-selected="${name === city}">${esc(shortCity(name))}<sup>${all.filter((v) => v.city === name && on.has(v.group)).length}</sup></button>`).join('');
  nav.scrollLeft = x;
  const sel = nav.querySelector('[aria-selected=true]');
  if (sel) {
    const r = sel.getBoundingClientRect(), n = nav.getBoundingClientRect();
    if (r.left < n.left) nav.scrollLeft -= n.left - r.left + 18;
    else if (r.right > n.right) nav.scrollLeft += r.right - n.right + 18;
  }
  $('#bar').innerHTML = Object.entries(GROUPS).map(([g, t]) => `<button data-g="${g}" aria-pressed="${on.has(g)}">${t}</button>`).join('') + `<button id="list-open">清單<span>${rows.length}</span></button>`;
  $('#rail').innerHTML = rows.length ? rows.slice(0, 40).map((v) => `
    <article class="card ${v.id === cur ? 'on' : ''}" data-id="${esc(v.id)}">
      ${tagOf(v)}
      <h2>${esc(v.name)}</h2>
      <div class="meta">${where(v)}</div>
      ${v.quote ? `<p class="q">「${esc(v.quote.text)}」</p>` : v.dishes.length ? `<p class="q dish">必點　<b>${esc(v.dishes.slice(0, 4).join('、'))}</b></p>` : ''}
      <div class="go"><a href="${href(v.mapUrl)}" target="_blank" rel="noopener">${esc(v.mapName)} →</a><button class="alt" data-info="${esc(v.id)}">看原文</button></div>
    </article>`).join('')
    : `<article class="card empty"><h2>這一帶還沒有店</h2><p>把地圖縮小一點，或打開「網友推薦」。</p></article>`;
  lock = true;
  const card = cur && document.querySelector(`.card[data-id="${CSS.escape(cur)}"]`);
  $('#rail').scrollLeft = card ? card.offsetLeft - 18 : 0;
  setTimeout(() => (lock = false), 150);
  map.select(cur);
  if (wide.matches || $('#list').classList.contains('on')) renderList();
}

function renderList() {
  $('#l-title').innerHTML = `${esc(shortCity(city))}・這一帶<sup>${rows.length} 家</sup>`;
  $('#l-sub').textContent = `地圖畫面內的店・資料 ${updated} 更新`;
  $('#sorts').innerHTML = Object.entries(SORTS).map(([k, t]) => `<button data-sort="${k}" aria-selected="${k === sort}">${t}</button>`).join('');
  const num = (v) => sort === 'crowd' ? (v.community.recommenders ? `<b>${v.community.recommenders}</b>人推` : '')
    : sort === 'fresh' ? (v.last_seen ? esc(v.last_seen.slice(5, 10).replace('-', '/')) : '') : fmtKm(v.d);
  $('#l-rows').innerHTML = (rows.length ? rows.map((v) => `
    <button class="item ${v.id === cur ? 'on' : ''}" data-id="${esc(v.id)}">
      <h2>${esc(v.name)}</h2><span class="num">${num(v)}</span>
      <span class="meta">${tagOf(v)}${where(v)}</span>
      ${v.quote ? `<span class="q">「${esc(v.quote.text)}」</span>` : ''}
    </button>`).join('') : `<p class="none">這一帶還沒有店。移動地圖，或打開更多類別。</p>`)
    + `<p class="foot">整理自 @${esc(account)} 在 Threads 的公開貼文與留言。<a href="/about" data-about>關於餓鬼地圖</a><a href="${GMAPS_LIST}" target="_blank" rel="noopener">Google Maps 清單</a><br>地圖 © OpenStreetMap contributors・OpenFreeMap</p>`;
}

// Highlight a venue; move the map only if its dot is out of sight.
function focus(id) {
  if (!id) return;
  cur = id;
  const v = byId.get(id);
  document.querySelectorAll('.card, .item').forEach((c) => c.classList.toggle('on', c.dataset.id === id));
  map.select(id);
  if (!inView(v, 24)) map.easeTo({ center: [v.lng, v.lat], duration: 450 });
}
function scrollToCard(id) {
  const card = document.querySelector(`.card[data-id="${CSS.escape(id)}"]`);
  if (!card) return;
  lock = true;
  $('#rail').scrollTo({ left: card.offsetLeft - 18, behavior: 'smooth' });
  setTimeout(() => (lock = false), 600);
}
// Jump somewhere and rebuild the list from the new view.
const jump = (fn, pin = false) => { pinned = pin; fn({ refresh: true }); };
function showVenue(v, zoom = 15.5) {
  if (!on.has(v.group)) { on.add(v.group); map.showGroups(on); }
  cur = v.id;
  jump((ev) => map.jumpTo({ center: [v.lng, v.lat], zoom: Math.max(map.getZoom(), zoom) }, ev));
}

let tm;
$('#rail').addEventListener('scroll', () => {
  if (lock) return;
  clearTimeout(tm);
  tm = setTimeout(() => {
    const rail = $('#rail'), x = rail.scrollLeft + 18;
    const card = [...rail.children].reduce((b, c) => (Math.abs(c.offsetLeft - x) < Math.abs(b.offsetLeft - x) ? c : b));
    if (card.dataset.id && card.dataset.id !== cur) focus(card.dataset.id);
  }, 90);
});

// ---------- info card: what was actually written, readable in-page; one URL per venue
const urlOf = (id) => `/v/${encodeURIComponent(id)}`;
async function openInfo(id, push = true) {
  const v = byId.get(id), c = v.community;
  const posts = await loadPosts();
  const names = [...new Set([v.name, ...Object.keys(v.names_in_threads || {})])].filter((n) => n.length > 1).sort((a, b) => b.length - a.length);
  const mark = (t) => names.reduce((h, n) => h.split(esc(n)).join(`\u0001${esc(n)}\u0002`), esc(t)).replaceAll('\u0001', '<mark>').replaceAll('\u0002', '</mark>');
  const seen = new Set();
  // A reply only counts when it or the comment it answers names the shop: "当然吃过哈哈哈" under
  // "熊有吃過摩根安娜嗎" is the account saying it ate there.
  const named = (t) => !!t && names.some((n) => t.includes(n));
  const mine = posts.filter((p) => p.venue_ids.includes(id) && p.url.includes(`@${account}/`))
    .map((p) => ({ ...p, about: p.about_venue_ids.includes(id), answer: !named(p.text) && named(p.reply_to?.text) }))
    .filter((p) => p.about || p.answer || named(p.text))
    .sort((a, b) => b.about - a.about || b.answer - a.answer || b.date.localeCompare(a.date))
    .filter((p) => { const k = `${p.reply_to?.text || ''}\u0000${p.text}`; return !seen.has(k) && seen.add(k); });
  const listed = (v.author.lists || []).find((l) => l.meaning === 'recommended') || (v.author.lists || [])[0];
  const others = [...new Set(v.sources.map((u) => u.match(/@([^/]+)\/post/)?.[1]).filter((h) => h && h !== account))];
  const link = (h) => v.sources.find((u) => u.includes(`@${h}/`));
  $('#i-body').innerHTML = `
    <div class="ihead">
      <div class="rowx">${tagOf(v)}<span class="btns"><button class="close" data-share="${esc(v.id)}">分享</button><button class="close" data-close>關閉</button></span></div>
      <h1>${esc(v.name)}</h1>
      <p class="meta">${where(v, true)}<br>${esc(v.address)}</p>
      <a class="go" href="${href(v.mapUrl)}" target="_blank" rel="noopener">${esc(v.mapName)} →</a>
      ${v.mapWeb ? `<a class="web" href="${href(v.mapWeb)}" target="_blank" rel="noopener">沒有高德 app？看網頁版 ↗</a>` : ''}
    </div>
    <div class="isec"><h3>${esc(who)}寫了什麼${mine.length ? `・${mine.length} 則` : ''}</h3>${mine.length ? mine.map((p) => `
      <div class="post ${p.about || p.answer ? '' : 'ctx'}">
        <div class="when">${esc(p.date.replaceAll('-', '/'))}・${p.type === 'post' ? '貼文' : '留言回覆'}</div>
        ${p.reply_to?.text ? `<div class="re">回覆 <a href="${href(p.reply_to.url)}" target="_blank" rel="noopener">@${esc(p.reply_to.handle)}</a>：${mark(p.reply_to.text)}</div>` : ''}
        <div class="txt ${p.text.length > 170 ? 'clip' : ''}">${mark(p.text)}</div>
        <div class="acts">${p.text.length > 170 ? '<button data-more>展開全文</button>' : ''}<a href="${href(p.url)}" target="_blank" rel="noopener">在 Threads 開啟 ↗</a></div>
      </div>`).join('')
      : `<p class="quiet">${v.group === 'want' ? (v.author.saved ? `${esc(who)}把這家存進了清單，還沒有發文提到。` : `${esc(who)}說過想去，還沒有寫到吃過。`) : v.group === 'crowd' ? `這家是留言區網友提到的，${esc(who)}還沒有寫到。` : listed ? `這家在${esc(who)}自己的 Google Maps ${listed.meaning === 'recommended' ? '推薦' : ''}清單「${esc(listed.title)}」裡。` : `${esc(who)}提過這家，但沒有留下可引用的原文。`}</p>`}</div>
    ${v.dishes.length ? `<div class="isec"><h3>被點名的品項</h3><div class="dishes">${v.dishes.slice(0, 8).map((d) => `<span>${esc(d)}</span>`).join('')}</div></div>` : ''}
    ${c.recommenders || c.negative || others.length ? `<div class="isec"><h3>留言區</h3>
      <div class="big">${c.recommenders ? `<div><b>${c.recommenders}</b>位網友推薦</div>` : ''}${c.negative ? `<div><b>${c.negative}</b>則保留意見</div>` : ''}${!c.recommenders && !c.negative ? `<div><b>${others.length}</b>位網友提到或詢問</div>` : ''}</div>
      ${others.length ? `<div class="who">${others.slice(0, 14).map((h) => `<a href="${href(link(h))}" target="_blank" rel="noopener">@${esc(h)} ↗</a>`).join('')}</div><p class="note">提到這家店的網友，不一定是推薦。點帳號到 Threads 看留言。</p>` : ''}</div>` : ''}`;
  $('#i-body').scrollTop = 0;
  $('#info').classList.add('on');
  document.title = `${v.name}｜${SITE}`;
  if (push && location.pathname !== urlOf(id)) history.pushState({ v: id }, '', urlOf(id));
}
// ---------- about: what the dots mean, where the data comes from; its own URL like a venue
const REPO = 'https://github.com/poterpan/gakimap';
// The person who runs the site: corrections and tips go here.
const MAKER = { handle: '_bbbj.18', url: 'https://www.threads.com/@_bbbj.18' };
// Our public Google Maps list of the shops the source account ate at, synced with the feed by the
// collector (config/food_rules.json gmaps_publish).
const GMAPS_LIST = 'https://maps.app.goo.gl/jfHXoBiCm2bcfG7h9';
function openAbout(push = true) {
  const n = (g) => all.filter((v) => v.group === g).length;
  const mark = $('.brand .mark').outerHTML;
  $('#a-body').innerHTML = `
    <div class="ahead">
      <div class="rowx"><button class="close" data-close>回地圖</button></div>
      ${mark}
      <h1>${SITE}</h1>
      <p class="sub">脆友幫你吃</p>
      <p class="lead">把 Threads 上有人真的吃過、推薦過的店放上地圖。每家店都附上原本的貼文，想去就一鍵開地圖。</p>
    </div>
    <div class="isec"><h3>整份存起來</h3>
      <p class="para">${esc(who)}吃過的店，也整理成一份 Google Maps 清單，跟這裡一起每天更新。在 Google Maps 按「追蹤」，整份清單就會存進你的地圖。</p>
      <a class="golist" href="${GMAPS_LIST}" target="_blank" rel="noopener">打開 Google Maps 清單 ↗</a>
    </div>
    <div class="isec"><h3>地圖上的點</h3><div class="legend">
      <div><i class="dot lala"></i><b>吃過・推薦</b><span>${esc(who)}自己吃過，或說過推薦。卡片上標「推薦」「吃過」（沒表態）或「避雷」</span></div>
      <div><i class="dot want"></i><b>想去</b><span>${esc(who)}存進清單，或說過想去，還沒吃</span></div>
      <div><i class="dot crowd"></i><b>網友推薦</b><span>留言區網友推的店。預設不顯示，按「網友推薦」打開</span></div>
    </div></div>
    <div class="isec"><h3>資料從哪來</h3>
      <div class="big"><div><b>${n('lala')}</b>吃過・推薦</div><div><b>${n('want')}</b>想去</div><div><b>${n('crowd')}</b>網友推薦</div></div>
      <p class="para">目前收錄${esc(who)}（<a href="https://www.threads.com/@${esc(account)}" target="_blank" rel="noopener">@${esc(account)}</a>）在 Threads 的公開貼文與留言回覆，每天自動更新，最近一次是 ${updated}。</p>
      <p class="para">店名是程式從貼文裡認出來、再到地圖上比對的，偶爾會認錯或漏掉。以原文為準。</p>
    </div>
    <div class="isec"><h3>店認錯了、收掉了</h3>
      <p class="para">到 Threads 找 <a href="${MAKER.url}" target="_blank" rel="noopener">@${MAKER.handle}</a>，私訊或留言都可以，附上店名和哪裡不對就好。</p>
    </div>
    <div class="isec"><h3>致謝</h3>
      <p class="para">謝謝饕餮熊（@${esc(account)}）一家一家寫下吃過的店，還有留言區每一位推店、補充的網友。</p>
      <p class="para">也謝謝 Xin，這些店最早就是 Xin 整理成<a href="https://2xin15.github.io/lala-food/" target="_blank" rel="noopener">一張地圖</a>的。</p>
      <p class="para">底圖來自 OpenStreetMap 的貢獻者與 OpenFreeMap。</p>
    </div>
    <p class="afoot">由 <a href="${MAKER.url}" target="_blank" rel="noopener">@${MAKER.handle}</a> 製作。<br>貼文的著作權屬於原作者，這裡只引用片段，並連回 Threads 原文。<br>地圖 © OpenStreetMap contributors・OpenFreeMap<br>程式碼以 MIT 授權公開在 <a href="${REPO}" target="_blank" rel="noopener">GitHub</a>。</p>`;
  $('#a-body').scrollTop = 0;
  $('#about').classList.add('on');
  document.title = `關於｜${SITE}`;
  if (push && location.pathname !== '/about') history.pushState({ about: 1 }, '', '/about');
}
function closeLayers(push = true) {
  document.querySelectorAll('.layer').forEach((l) => l.classList.remove('on'));
  document.title = `${SITE}｜脆友幫你吃`;
  if (push && location.pathname !== '/') history.pushState(null, '', '/');
}
function route() {
  if (location.pathname.replace(/\/$/, '') === '/about') { document.querySelectorAll('.layer').forEach((l) => l.id !== 'about' && l.classList.remove('on')); return openAbout(false); }
  let id = false;
  // a malformed address (/v/%E0%A4%A) must not stop the app from starting
  try { id = location.pathname.startsWith('/v/') && decodeURIComponent(location.pathname.slice(3).replace(/\/$/, '')); } catch { /* show the map */ }
  const v = id && byId.get(id);
  if (!v) return closeLayers(false);
  showVenue(v);
  openInfo(v.id, false);
}
addEventListener('popstate', route);

function toast(text) {
  const t = $('#toast');
  t.textContent = text; t.classList.add('on');
  clearTimeout(toast.tm); toast.tm = setTimeout(() => t.classList.remove('on'), 2200);
}
async function share(v) {
  const url = location.origin + urlOf(v.id), title = `${v.name}｜${SITE}`;
  try {
    if (navigator.share) await navigator.share({ title, url });
    else { await navigator.clipboard.writeText(url); toast('已複製連結'); }
  } catch (e) { if (e.name !== 'AbortError') toast('沒能分享，請手動複製網址'); }
}

// ---------- search: shops and districts
const norm = (s) => s.toLowerCase().replace(/\s/g, '');
function renderFind() {
  const q = norm($('#q').value);
  const areaBtn = (a) => `<button data-area="${esc(a.k)}"><b>${esc(a.area)}</b><span>${esc(a.city)}・${a.vs.length} 家</span></button>`;
  if (!q) { $('#f-rows').innerHTML = `<div class="fsec">店最多的地區</div><div class="areas">${areaList.slice(0, 12).map(areaBtn).join('')}</div>`; return; }
  const as = areaList.filter((a) => norm(a.city + a.area).includes(q)).slice(0, 6);
  const vs = all.filter((v) => norm(v.name).includes(q) || Object.keys(v.names_in_threads || {}).some((n) => norm(n).includes(q)) || v.dishes.some((d) => norm(d).includes(q)) || norm(v.category).includes(q)).slice(0, 40);
  $('#f-rows').innerHTML = (as.length ? `<div class="fsec">地區</div><div class="areas">${as.map(areaBtn).join('')}</div>` : '')
    + (vs.length ? `<div class="fsec">店家</div>${vs.map((v) => `<button class="item" data-find="${esc(v.id)}"><h2>${esc(v.name)}</h2><span class="num"></span><span class="meta">${tagOf(v)}${where(v, true)}</span></button>`).join('')}` : '')
    || `<p class="none">找不到「${esc($('#q').value)}」。試試店名的一部分，或地區名，例如「中山」。</p>`;
}
$('#q').addEventListener('input', renderFind);

// ---------- my location: only when asked
function locate() {
  if (!navigator.geolocation) return toast('這個瀏覽器不提供定位');
  $('#locate').classList.add('busy');
  navigator.geolocation.getCurrentPosition((p) => {
    $('#locate').classList.remove('busy');
    const at = [p.coords.longitude, p.coords.latitude];
    map.setUser(at);
    cur = null;
    jump((ev) => map.jumpTo({ center: at, zoom: Math.max(map.getZoom(), 14.5) }, ev));
  }, (e) => {
    $('#locate').classList.remove('busy');
    toast(e.code === 1 ? '沒有定位權限，可以到瀏覽器設定打開' : '暫時抓不到位置');
  }, { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 });
}

// ---------- map
const map = await makeMap('map', all, {
  center: cities[0].center, zoom: 13.6,
  onPick: (id) => {
    if (!rows.some((v) => v.id === id)) { cur = id; refresh(); }
    focus(id);
    if (wide.matches) openInfo(id); else scrollToCard(id);
  },
});
map.setPadding({ ...pad(), left: 0, right: 0 });
map.showGroups(on);
// A finger on the map, or an explicit jump, rebuilds the list. Swiping cards does not.
map.on('moveend', (e) => { if (e.originalEvent) { cur = null; pinned = false; } if (e.originalEvent || e.refresh) refresh(); });
wide.addEventListener('change', () => { map.setPadding({ ...pad(), left: 0, right: 0 }); map.resize(); refresh(); });
refresh();
route();

document.addEventListener('click', (e) => {
  if (e.target.closest('a[data-about]')) { e.preventDefault(); return openAbout(); }
  const t = e.target.closest('button');
  if (!t) {
    const card = !e.target.closest('a') && e.target.closest('.card[data-id]');
    if (card) openInfo(card.dataset.id);
    return;
  }
  const d = t.dataset;
  if (d.info) openInfo(d.info);
  else if (d.share) share(byId.get(d.share));
  else if ('more' in d) { t.closest('.post').querySelector('.txt').classList.remove('clip'); t.remove(); }
  else if (d.c) { city = d.c; cur = null; jump((ev) => map.jumpTo({ center: cities.find((x) => x.name === city).center, zoom: 13 }, ev), true); }
  else if (d.g) { on.has(d.g) && on.size > 1 ? on.delete(d.g) : on.add(d.g); map.showGroups(on); refresh(); }
  else if (t.id === 'about-open') openAbout();
  else if (t.id === 'locate') locate();
  else if (t.id === 'list-open') { renderList(); $('#l-rows').scrollTop = 0; $('#list').classList.add('on'); }
  else if (t.id === 'find-open') { $('#q').value = ''; renderFind(); $('#find').classList.add('on'); setTimeout(() => $('#q').focus(), 320); }
  else if ('close' in d) closeLayers();
  else if (d.sort) { sort = d.sort; cur = null; refresh(); $('#l-rows').scrollTop = 0; }
  else if (d.area) {
    const a = areas.get(d.area);
    if (!a.vs.some((v) => on.has(v.group))) { on = new Set(Object.keys(GROUPS)); map.showGroups(on); }
    const vs = a.vs.filter((v) => on.has(v.group));
    const b = vs.reduce((b, v) => [Math.min(b[0], v.lng), Math.min(b[1], v.lat), Math.max(b[2], v.lng), Math.max(b[3], v.lat)], [180, 90, -180, -90]);
    closeLayers(); cur = null;
    jump((ev) => map.fitBounds([[b[0], b[1]], [b[2], b[3]]], { padding: 36, maxZoom: 15.5, duration: 0 }, ev));
  }
  else if (d.find) { closeLayers(); showVenue(byId.get(d.find)); if (wide.matches) openInfo(d.find); }
  else if (d.id && t.classList.contains('item')) {
    if (wide.matches) { focus(d.id); openInfo(d.id); }
    else { closeLayers(); focus(d.id); scrollToCard(d.id); }
  }
});
// wide screens: pointing at a row shows where it is
$('#l-rows').addEventListener('mouseover', (e) => { const it = e.target.closest('.item'); if (it) map.select(it.dataset.id); });
$('#l-rows').addEventListener('mouseleave', () => map.select(cur));

window.__gaki = { ready: true, rows: () => rows.map((v) => v.name), cur: () => byId.get(cur)?.name, city: () => city, find: (n) => all.find((v) => v.name.includes(n))?.id };
