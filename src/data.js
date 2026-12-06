// Reads the public lala-food-feed (v1) and shapes it for the UI.
const FEED = 'https://poterpan.github.io/lala-food-feed/v1/';

// Display names of the accounts we collect. One for now; the UI is written for several.
const WHO = { zeke_6973: '拉拉熊' };

export const GROUPS = { lala: '吃過', want: '想去', crowd: '網友推薦' };

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// Only https links from the feed ever reach an href.
export const href = (u) => (/^https:\/\//.test(u || '') ? esc(u) : '#');

const get = async (name) => {
  const r = await fetch(FEED + name);
  if (!r.ok) throw new Error(`${name}: HTTP ${r.status}`);
  return r.json();
};

// Where the main button goes. Google by place_id. Amap (mainland China) by its POI id:
// - iPhone/iPad: the https link Amap registers with Apple (wap.amap.com/callnative/*), wrapping the
//   amapuri://viewPOIDetail scheme Amap's own mobile site uses. It opens the app straight away
//   (tested from Safari and the Threads in-app browser, app cold-started), or the App Store if the app
//   is missing, so the info card also offers the web page (mapWeb). Avoid wb.amap.com: in Safari it first fires the legacy iosamap://poiid? scheme, on which
//   a cold-started app hangs; and m.amap.com pages can stop at a captcha.
// - elsewhere: Amap's documented URI API (callnative=1 tries the app on Android; desktop gets the web map).
// Anything else: the feed's own link.
const IOS = typeof navigator !== 'undefined'
  && (/iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1));
// encodeURIComponent leaves !'()* alone; encode them too, as in the link tested on a phone
const enc = (x) => encodeURIComponent(x).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
// Web page for a POI: the documented URI API. Tested on an iPhone without the app: the shop shows,
// with a button into the app.
const amapWeb = (id) => `https://uri.amap.com/poidetail?poiid=${encodeURIComponent(id)}&src=gakimap`;
const amapLink = (id, name) => {
  if (!IOS) return `https://uri.amap.com/poidetail?poiid=${encodeURIComponent(id)}&callnative=1&src=gakimap`;
  const scheme = `amapuri://viewPOIDetail?poiid=${enc(id)}&poiname=${enc(name)}&sourceApplication=gakimap`;
  return `https://wap.amap.com/callnative/appstore.html?schema=${enc(scheme)}`;
};
const mapLink = (v) => v.place_id
  ? { mapUrl: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(v.name)}&query_place_id=${encodeURIComponent(v.place_id)}`, mapName: 'GOOGLE MAPS' }
  : v.amap_id
    ? { mapUrl: amapLink(v.amap_id, v.name), mapName: '高德地圖', mapWeb: IOS ? amapWeb(v.amap_id) : null }
    : { mapUrl: v.maps_url, mapName: /amap\.com/.test(v.maps_url || '') ? '高德地圖' : 'GOOGLE MAPS' };

// 新竹市/新竹縣 and 嘉義市/嘉義縣 would both shorten to the same two characters.
const SAME_STEM = new Set(['新竹', '嘉義']);
export const shortCity = (c) => { const s = String(c || '').replace(/[市縣]$/, ''); return SAME_STEM.has(s) ? c : s; };

const district = (address) => address.match(/[市縣]([^\d市縣]{1,3}?[區鄉鎮市])/)?.[1] || '';

// 避雷 says something public about a business, so it needs the account's own words: it ate there, its
// stance came out negative, a negative quote is there to read, and nothing it said was positive. (A tie
// also makes recommends false; a negative read off a post about another dish can be misattributed.)
const avoidOf = (v, quotes) => v.author.visited && v.author.recommends === false
  && quotes.some((q) => q.stance === 'negative') && !quotes.some((q) => q.stance === 'recommend');

export async function loadFeed() {
  const [raw, meta] = await Promise.all([get('venues.json'), get('meta.json')]);
  const account = meta.source_account;
  const who = WHO[account] || `@${account}`;
  const venues = raw
    // "mentioned" is not shown, unless the account said it wants to go (author.planned)
    .filter((v) => (v.tier !== 'mentioned' || v.author.planned) && v.lat && v.lng)
    .map((v) => {
      // 想去: in the account's lists, or it said it wants to go (「好！我要吃」 under a tip)
      const group = v.tier === 'author_endorsed' || v.tier === 'author_visited' ? 'lala'
        : v.tier === 'author_saved' || v.author.planned ? 'want' : 'crowd';
      // a "quote" that only repeats the shop name says nothing
      const quotes = v.quotes.filter((q) => q.text.replace(/\s/g, '').length >= v.name.replace(/\s/g, '').length + 3);
      // counts are rendered as HTML: make sure they are numbers whatever the feed says
      const num = (x) => Number(x) || 0;
      const community = { ...v.community, recommenders: num(v.community?.recommenders), recommendations: num(v.community?.recommendations), negative: num(v.community?.negative), items: v.community?.items || [] };
      return {
        ...v, community, group, quotes,
        avoid: avoidOf(v, quotes),
        status: v.author.visited
          ? (avoidOf(v, quotes) ? `${who}避雷` : v.author.recommends === true ? `${who}推薦` : `${who}吃過`)
          : v.author.recommends ? `${who}推薦` : group === 'want' ? `${who}想去` : `${community.recommenders} 位網友推薦`,
        area: district(v.address),
        cat: v.category === '其他美食' ? '' : v.category.split('・')[0],
        dishes: [...new Set([...(v.items || []), ...community.items])],
        quote: quotes[0] || null,
        ...mapLink(v),
      };
    });
  return { venues, meta, account, who };
}

let posts;
export const loadPosts = () => (posts ||= get('posts.json'));

export function km(a, b) {
  const R = 6371, r = Math.PI / 180;
  const dLat = (b.lat - a.lat) * r, dLng = (b.lng - a.lng) * r;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
export const fmtKm = (d) => (d < 1 ? `${Math.max(1, Math.round(d * 100)) * 10} 公尺` : `${d.toFixed(d < 10 ? 1 : 0)} 公里`);

const median = (xs) => xs.sort((a, b) => a - b)[xs.length >> 1];

// The cities worth a spot in the header: enough shops, and a centre where that city's shops are the
// majority of what is around. (A plain median puts 新北 next to 台北, where the view fills with 台北 shops.)
export function cityIndex(venues, max = 8) {
  const by = {};
  for (const v of venues) if (v.city && v.city !== '其他') (by[v.city] ||= []).push(v);
  return Object.entries(by).sort((a, b) => b[1].length - a[1].length).slice(0, max).map(([name, vs]) => {
    const near = (c) => venues.filter((v) => km(c, v) < 2);
    let best = vs[0], score = -Infinity;
    for (const c of vs) {
      const around = near(c), own = around.filter((v) => v.city === name).length;
      const s = own - 2 * (around.length - own);
      if (s > score) { score = s; best = c; }
    }
    const cluster = near(best).filter((v) => v.city === name);
    return { name, center: [median(cluster.map((v) => v.lng)), median(cluster.map((v) => v.lat))] };
  });
}

// Districts, for search: 中山區 / 台北市 / 51 家
export function areaIndex(venues) {
  const m = new Map();
  for (const v of venues) {
    if (!v.area) continue;
    const k = v.city + v.area;
    (m.get(k) || m.set(k, { k, city: v.city, area: v.area, vs: [] }).get(k)).vs.push(v);
  }
  return m;
}
