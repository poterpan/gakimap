// Runs only for /v/<id> (see wrangler.jsonc). Everything else is served as static files.
// Link previews (Threads, LINE, ...) don't run JavaScript, so the shop's name and a line
// about it are written into the page's meta tags here.
const FEED = 'https://poterpan.github.io/lala-food-feed/v1/venues.json';
const SITE = '餓鬼地圖';
// Whose word it is. One source for now; when the feed carries several, read it per venue.
const WHO = '拉拉熊';
const TTL = 15 * 60 * 1000;
let memo = { at: 0, byId: null };

async function venues() {
  if (memo.byId && Date.now() - memo.at < TTL) return memo.byId;
  const r = await fetch(FEED, { cf: { cacheTtl: 900, cacheEverything: true } });
  if (!r.ok) throw new Error(`feed ${r.status}`);
  const byId = new Map();
  for (const v of await r.json()) {
    if (v.tier === 'mentioned' && !v.author?.planned) continue;
    // same rules as src/data.js (avoidOf): 避雷 only with the account's own negative words and no positive ones
    const qs = (v.quotes || []).filter((q) => (q.text || '').replace(/\s/g, '').length >= v.name.replace(/\s/g, '').length + 3);
    const avoid = v.author?.visited && v.author?.recommends === false
      && qs.some((q) => q.stance === 'negative') && !qs.some((q) => q.stance === 'recommend');
    const what = v.author?.visited ? (avoid ? '避雷' : v.author?.recommends === true ? '推薦' : '吃過')
      : v.author?.recommends ? '推薦' : v.tier === 'author_saved' || v.author?.planned ? '想去' : '';
    const n = Number(v.community?.recommenders) || 0;
    const quote = (v.quotes || []).map((q) => q.text).find((t) => t.length >= v.name.length + 3);
    byId.set(String(v.id), {
      name: v.name,
      desc: [what && `${WHO}${what}`, n && `${n} 位網友推薦`, v.city, quote && `「${quote}」`].filter(Boolean).join('・').slice(0, 110),
    });
  }
  memo = { at: Date.now(), byId };
  return byId;
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const page = await env.ASSETS.fetch(new Request(new URL('/', url), { headers: request.headers }));
    const id = url.pathname.match(/^\/v\/([^/]+)\/?$/)?.[1];
    let v;
    try { v = id && (await venues()).get(decodeURIComponent(id)); } catch { /* preview falls back to the site's own */ }
    if (!v) return page;
    const title = `${v.name}｜${SITE}`;
    const set = (content) => ({ element: (e) => e.setAttribute('content', content) });
    return new HTMLRewriter()
      .on('title', { element: (e) => e.setInnerContent(title) })
      .on('meta[property="og:title"]', set(title))
      .on('meta[property="og:description"]', set(v.desc))
      .on('meta[name="description"]', set(v.desc))
      .on('meta[property="og:url"]', set(url.origin + url.pathname))
      .transform(page);
  },
};
