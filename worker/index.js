// Runs only for the paths listed in wrangler.jsonc (run_worker_first). Everything else is served as
// static files. Link previews (Threads, LINE, ...) and most crawlers, AI ones included, don't run
// JavaScript, so this writes what a page is about into the HTML itself: meta tags, a canonical link,
// structured data, and the page's text in a layer the app replaces once it loads. It also serves
// robots.txt, sitemap.xml and llms.txt, all built from the feed.
//
// Feed text is untrusted: everything that reaches HTML goes through esc(), links through href(),
// JSON-LD through ld(). Same rules as src/data.js.
const FEED = 'https://poterpan.github.io/lala-food-feed/v1/';
const SITE = '餓鬼地圖';
const TAGLINE = '脆友幫你吃';
const ORIGIN = 'https://gakimap.com';
// Display names of the accounts we collect, as in src/data.js. One for now.
const WHO = { zeke_6973: '拉拉熊' };
const TTL = 15 * 60; // seconds
const RECHECK = 5 * 60; // a venue not in the feed: read the feed again if it is older than this
let memo = { at: 0, tried: 0, data: null };

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const href = (u) => (/^https:\/\//.test(u || '') ? esc(u) : '#');
const ld = (o) => `<script type="application/ld+json">${JSON.stringify(o).replace(/</g, '\\u003c')}</script>`;
const urlOf = (id) => `/v/${encodeURIComponent(id)}`;
const SAME_STEM = new Set(['新竹', '嘉義']);
const shortCity = (c) => { const s = String(c || '').replace(/[市縣]$/, ''); return SAME_STEM.has(s) ? c : s; };
const district = (a) => String(a || '').match(/[市縣]([^\d市縣]{1,3}?[區鄉鎮市])/)?.[1] || '';
const km = (a, b) => {
  const r = Math.PI / 180, dLat = (b.lat - a.lat) * r, dLng = (b.lng - a.lng) * r;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLng / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
};

async function get(name) {
  const r = await fetch(FEED + name, { cf: { cacheTtl: RECHECK, cacheEverything: true } });
  if (!r.ok) throw new Error(`${name} ${r.status}`);
  return r.json();
}

// The feed, from this isolate's memo while it is fresh. recheck: a request asked for a venue the memo
// doesn't have; read the feed again. Either way, once there is a copy, at most one read starts per
// RECHECK, whatever requests keep asking (a burst of unknown ids triggers one read, not one each).
// If a read fails and there is an older copy, keep serving it.
async function feed(recheck = false) {
  const now = Date.now();
  if (memo.data && now - memo.at < (recheck ? RECHECK : TTL) * 1000) return memo.data;
  if (memo.data && now - memo.tried < RECHECK * 1000) return memo.data; // a read started recently
  memo.tried = now;
  try { return await load(); } catch (e) { if (memo.data) return memo.data; throw e; }
}

// The venues the site can show, shaped the way src/data.js shapes them (loadFeed). Keep the two in step.
async function load() {
  const [raw, meta, posts] = await Promise.all([get('venues.json'), get('meta.json'), get('posts.json')]);
  const account = meta.source_account;
  const who = WHO[account] || `@${account}`;
  // the account's own posts and replies about each venue, newest first (the info card's 寫了什麼)
  const mine = new Map();
  for (const p of posts) {
    if (!String(p.url || '').includes(`@${account}/`) || !p.text) continue;
    for (const id of p.about_venue_ids || []) {
      const k = String(id), l = mine.get(k) || mine.set(k, []).get(k);
      if (!l.some((x) => x.text === p.text)) l.push({ text: String(p.text), date: String(p.date || ''), url: p.url, re: p.reply_to?.text ? String(p.reply_to.text) : '' });
    }
  }
  const list = [];
  for (const v of raw) {
    if ((v.tier === 'mentioned' && !v.author?.planned) || !Number(v.lat) || !Number(v.lng)) continue;
    const author = v.author || {};
    const group = v.tier === 'author_endorsed' || v.tier === 'author_visited' ? 'lala'
      : v.tier === 'author_saved' || author.planned ? 'want' : 'crowd';
    // a "quote" that only repeats the shop name says nothing
    const quotes = (v.quotes || []).filter((q) => String(q.text || '').replace(/\s/g, '').length >= String(v.name).replace(/\s/g, '').length + 3);
    // 避雷 only with the account's own negative words and no positive ones (src/data.js avoidOf)
    const avoid = author.visited && author.recommends === false
      && quotes.some((q) => q.stance === 'negative') && !quotes.some((q) => q.stance === 'recommend');
    const n = Number(v.community?.recommenders) || 0;
    const status = author.visited ? `${who}${avoid ? '避雷' : author.recommends === true ? '推薦' : '吃過'}`
      : author.recommends ? `${who}推薦` : group === 'want' ? `${who}想去` : `${n} 位網友推薦`;
    const mapUrl = v.place_id
      ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(v.name)}&query_place_id=${encodeURIComponent(v.place_id)}`
      : v.amap_id ? `https://uri.amap.com/poidetail?poiid=${encodeURIComponent(v.amap_id)}&src=gakimap` : v.maps_url;
    list.push({
      id: String(v.id), name: String(v.name), address: String(v.address || ''), city: String(v.city || ''),
      area: district(v.address), lat: Number(v.lat), lng: Number(v.lng), group, status, n, quotes,
      posts: (mine.get(String(v.id)) || []).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 5),
      cat: v.category && v.category !== '其他美食' ? String(v.category).split('・')[0] : '',
      dishes: [...new Set([...(v.items || []), ...(v.community?.items || [])])].slice(0, 8),
      mapUrl, mapName: v.place_id || !(v.amap_id || /amap\.com/.test(v.maps_url || '')) ? 'Google Maps' : '高德地圖',
      updated: String(v.last_seen || '').slice(0, 10),
    });
  }
  const data = { list, byId: new Map(list.map((v) => [v.id, v])), account, who, updated: String(meta.generated_at || '').slice(0, 10) };
  memo = { at: Date.now(), tried: memo.tried, data };
  return data;
}

const descOf = (v) => [v.status, v.group !== 'crowd' && v.n && `${v.n} 位網友推薦`, v.city, v.quotes[0] && `「${v.quotes[0].text}」`]
  .filter(Boolean).join('・').slice(0, 110);
const count = (d, g) => d.list.filter((v) => v.group === g).length;
const intro = (d) => `把 Threads 上有人真的吃過、推薦過的店放上地圖。目前收錄 ${d.list.length} 家：`
  + `${d.who}吃過或推薦 ${count(d, 'lala')} 家、想去 ${count(d, 'want')} 家、留言區網友推薦 ${count(d, 'crowd')} 家。`
  + '每家店附上 Threads 原文與地圖連結，資料每天更新。';
const byCity = (vs) => {
  const m = new Map();
  for (const v of vs) (m.get(v.city) || m.set(v.city, []).get(v.city)).push(v);
  return [...m].sort((a, b) => b[1].length - a[1].length);
};

// ---------- pages. Each says what goes into index.html: title and description (null keeps the
// site's own), the canonical path, extra <head> markup, and the text for one layer.
function venuePage(d, v) {
  const handle = (u) => String(u || '').match(/@([^/]+)\/post/)?.[1];
  const said = (q) => (handle(q.url) === d.account ? d.who : handle(q.url) ? `@${handle(q.url)}` : '');
  const quotes = v.quotes.filter((q) => !v.posts.some((p) => p.url === q.url));
  const near = d.list.filter((x) => x.id !== v.id).map((x) => [km(v, x), x]).sort((a, b) => a[0] - b[0]).slice(0, 8);
  const body = `<article>
<h1>${esc(v.name)}</h1>
<p>${esc(v.status)}${v.cat ? `・${esc(v.cat)}` : ''}・${esc(shortCity(v.city))}${esc(v.area)}</p>
<p>${esc(v.address)}</p>
<p><a href="${href(v.mapUrl)}">在 ${esc(v.mapName)} 開啟</a></p>
${v.posts.length ? `<h2>${esc(d.who)}寫了什麼</h2>${v.posts.map((p) => `<blockquote>${p.re ? `<p>回覆：${esc(p.re.slice(0, 120))}</p>` : ''}<p>${esc(p.text.slice(0, 400))}</p><footer>${esc(d.who)}・${esc(p.date)}・<a href="${href(p.url)}">Threads 原文</a></footer></blockquote>`).join('')}` : ''}
${quotes.length ? `<h2>Threads 上怎麼說</h2><ul>${quotes.slice(0, 6).map((q) => `<li><blockquote>${esc(q.text)}</blockquote>${esc(said(q))}${q.date ? `・${esc(q.date)}` : ''}・<a href="${href(q.url)}">Threads 原文</a></li>`).join('')}</ul>` : ''}
${v.n ? `<p>${v.n} 位網友推薦</p>` : ''}
${v.dishes.length ? `<h2>被點名的品項</h2><p>${v.dishes.map(esc).join('、')}</p>` : ''}
<h2>附近的店</h2><ul>${near.map(([k, x]) => `<li><a href="${urlOf(x.id)}">${esc(x.name)}</a>・${esc(x.status)}・${k < 1 ? `${Math.max(1, Math.round(k * 10)) * 100} 公尺` : `${k.toFixed(1)} 公里`}</li>`).join('')}</ul>
<p><a href="/">回到地圖</a></p>
</article>`;
  const place = {
    '@type': 'FoodEstablishment', name: v.name,
    address: { '@type': 'PostalAddress', streetAddress: v.address, addressLocality: v.city },
    geo: { '@type': 'GeoCoordinates', latitude: v.lat, longitude: v.lng },
    ...(/^https:\/\//.test(v.mapUrl || '') && { hasMap: v.mapUrl }),
    ...(v.cat && { servesCuisine: v.cat }),
  };
  return {
    title: `${v.name}｜${SITE}`, desc: descOf(v), path: urlOf(v.id), layer: '#i-body', body,
    head: ld({
      '@context': 'https://schema.org', '@type': 'WebPage', name: `${v.name}｜${SITE}`, url: ORIGIN + urlOf(v.id),
      inLanguage: 'zh-Hant', ...(v.updated && { dateModified: v.updated }), isPartOf: { '@id': `${ORIGIN}/#website` }, about: place,
    }),
  };
}

function aboutPage(d) {
  const body = `<article><h1>關於${SITE}</h1><p>${TAGLINE}。${esc(intro(d))}</p>
<h2>地圖上的點</h2><ul><li>吃過・推薦：${esc(d.who)}自己吃過，或說過推薦。</li><li>想去：${esc(d.who)}存進清單，或說過想去，還沒吃。</li><li>網友推薦：留言區網友推的店。</li></ul>
<h2>資料從哪來</h2><p>收錄${esc(d.who)}（<a href="https://www.threads.com/@${esc(d.account)}">@${esc(d.account)}</a>）在 Threads 的公開貼文與留言回覆，每天自動更新，最近一次是 ${esc(d.updated)}。店名是程式從貼文裡認出來、再到地圖上比對的，偶爾會認錯或漏掉，以原文為準。</p>
<p><a href="/">回到地圖</a></p></article>`;
  return { title: `關於｜${SITE}`, desc: `${SITE}是什麼、地圖上的點代表什麼、資料從哪來。${intro(d)}`.slice(0, 150), path: '/about', layer: '#a-body', body, head: '' };
}

// The home page lists what the account itself ate or wants to try; the rest are linked from
// each venue's 附近的店 and from the sitemap.
function homePage(d) {
  const body = `<article><h2>${SITE}收錄的店</h2><p>${esc(intro(d))}</p>
${byCity(d.list.filter((v) => v.group !== 'crowd')).map(([city, vs]) => `<h3>${esc(city || '其他')}・${vs.length} 家</h3><ul>${vs.map((v) => `<li><a href="${urlOf(v.id)}">${esc(v.name)}</a>・${esc(v.status)}${v.area ? `・${esc(v.area)}` : ''}</li>`).join('')}</ul>`).join('\n')}
<p><a href="/about">關於${SITE}</a></p></article>`;
  return { title: null, desc: null, path: '/', layer: '#x-body', body, head: '' };
}

// ---------- text files
const robots = (prod) => (prod
  ? `User-agent: *\nAllow: /\n\nSitemap: ${ORIGIN}/sitemap.xml\n`
  // branch previews on workers.dev stay out of search
  : 'User-agent: *\nDisallow: /\n');

const sitemap = (d) => `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
<url><loc>${ORIGIN}/</loc><lastmod>${esc(d.updated)}</lastmod></url>
<url><loc>${ORIGIN}/about</loc><lastmod>${esc(d.updated)}</lastmod></url>
${d.list.map((v) => `<url><loc>${ORIGIN}${urlOf(v.id)}</loc>${/^\d{4}-\d\d-\d\d$/.test(v.updated) ? `<lastmod>${v.updated}</lastmod>` : ''}</url>`).join('\n')}
</urlset>
`;

// markdown: feed text must not turn into links or headings
const md = (s) => String(s).replace(/[\s[\]()*_`#<>|]+/g, ' ').trim();
const llms = (d) => `# ${SITE}（${TAGLINE}）

> ${intro(d)}

${ORIGIN} 是一張地圖：每個點是一家在 Threads 上被吃過、推薦過或想去的店。每家店有自己的網址 ${ORIGIN}/v/<id>，頁面上有店名、地址、${d.who}的狀態（推薦／吃過／避雷／想去）、網友推薦數、Threads 原文連結與附近的店。

- 店名是程式從貼文認出來的，偶爾會認錯，以 Threads 原文為準。
- 資料最近更新：${d.updated}
- 全部店家：${ORIGIN}/sitemap.xml
- 關於：${ORIGIN}/about

${byCity(d.list.filter((v) => v.group === 'lala')).map(([city, vs]) => `## ${md(city || '其他')}：${d.who}吃過・推薦\n\n${vs.map((v) => `- [${md(v.name)}](${ORIGIN}${urlOf(v.id)})：${md(v.status)}${v.area ? `，${md(v.area)}` : ''}${v.cat ? `，${md(v.cat)}` : ''}`).join('\n')}`).join('\n\n')}
`;

// ---------- the feed is ~1.7 MB of JSON and parsing it is most of the CPU this Worker uses, so the
// finished pieces are kept in the edge cache for TTL, keyed by the deployed version (a new deploy never
// serves pieces built by the old code). The Cache API does nothing on workers.dev; there only the
// isolate's memo helps.
const keyOf = (env, path) => new Request(`${ORIGIN}/__gen/${encodeURIComponent(env.VERSION?.id || 'dev')}${path}`);

// The piece for this path, or null when it isn't ready. lazy: on a miss with no feed in memory, don't
// parse in this request; serve the plain page and build in the background. Used for / and /about, which
// people open directly; /v/ pages build inline because link previews need them on the first request.
async function piece(env, ctx, path, make, lazy) {
  const k = keyOf(env, path);
  const hit = await caches.default.match(k).catch(() => null);
  if (hit) return hit.json();
  const run = async () => {
    const val = await make(await feed());
    // a venue not found is not kept: it may be one the feed has just added
    if (!val.missing) await caches.default.put(k, new Response(JSON.stringify(val), { headers: { 'cache-control': `max-age=${TTL}` } })).catch(() => {});
    return val;
  };
  if (lazy && !(memo.data && Date.now() - memo.at < TTL * 1000)) { ctx.waitUntil(run().catch(() => {})); return null; }
  return run();
}

async function pageFor(path, d) {
  if (path === '/') return homePage(d);
  if (path === '/about') return aboutPage(d);
  let id; try { id = decodeURIComponent(path.match(/^\/v\/([^/]+)$/)?.[1] || ''); } catch { /* malformed */ }
  if (!id) return { missing: true };
  if (!d.byId.has(id)) d = await feed(true);
  const v = d.byId.get(id);
  return v ? venuePage(d, v) : { missing: true };
}

const file = (body, type) => new Response(body, { headers: { 'content-type': `${type}; charset=utf-8`, 'cache-control': `public, max-age=${TTL}` } });

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const path = url.pathname.replace(/(.)\/$/, '$1');
    if (path === '/robots.txt') return file(robots(url.hostname === 'gakimap.com'), 'text/plain');
    const text = { '/sitemap.xml': [sitemap, 'application/xml'], '/llms.txt': [llms, 'text/plain'] }[path];
    if (text) {
      try { return file((await piece(env, ctx, path, (d) => ({ s: text[0](d) }))).s, text[1]); }
      catch { return new Response('feed unavailable, try again later\n', { status: 503, headers: { 'retry-after': '300' } }); }
    }

    // no conditional headers: a 304 would have no body to write into
    const page = await env.ASSETS.fetch(new Request(new URL('/', url)));
    const headers = new Headers(page.headers);
    headers.delete('etag');
    const html = (status) => new Response(page.body, { status, headers });
    const set = (content) => ({ element: (e) => e.setAttribute('content', content) });
    const canonical = (r, p) => r.on('link[rel="canonical"]', { element: (e) => e.setAttribute('href', ORIGIN + p) }).on('meta[property="og:url"]', set(ORIGIN + p));
    let p = null;
    try { p = await piece(env, ctx, path, (d) => pageFor(path, d), path === '/' || path === '/about'); } catch { /* feed unreachable */ }
    // not ready or feed down: the plain app still works; keep the canonical on this page, not on /
    if (!p) return canonical(new HTMLRewriter(), path).transform(html(page.status));
    if (p.missing) {
      // gone or never was: people still get the map, search engines drop the URL
      return new HTMLRewriter().on('head', { element: (e) => e.append('<meta name="robots" content="noindex">', { html: true }) }).transform(html(404));
    }
    let r = canonical(new HTMLRewriter(), p.path).on(p.layer, { element: (e) => e.setInnerContent(p.body, { html: true }) });
    if (p.head) r = r.on('head', { element: (e) => e.append(p.head, { html: true }) });
    if (p.title) r = r.on('title', { element: (e) => e.setInnerContent(p.title) }).on('meta[property="og:title"]', set(p.title));
    if (p.desc) r = r.on('meta[property="og:description"]', set(p.desc)).on('meta[name="description"]', set(p.desc));
    return r.transform(html(page.status));
  },
};
