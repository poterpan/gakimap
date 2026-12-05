# 餓鬼地圖

把 Threads 上留學生吃過、推薦過的店放上地圖。看他們原本怎麼說，一鍵開 Google Maps。

- 資料：只讀公開的 [lala-food-feed](https://poterpan.github.io/lala-food-feed/) `v1/`，瀏覽器直接抓，網站本身不存資料。
- 地圖：MapLibre GL JS，底圖 OpenFreeMap（© OpenStreetMap contributors）。
- 手機優先；寬螢幕（900px 以上）改為左側清單、右側地圖。
- 每家店有自己的網址：`/v/<店家 id>`。

## 開發

```sh
npm install
npm run dev        # 本機開發
npm run build      # 產出 dist/
npm run preview -- --port 8770
node tools/check.mjs   # 用無頭 Chrome 跑手機、深連結、寬螢幕的檢查（需要先 preview）
```

## 結構

- `src/data.js`　讀 feed、整理成畫面要的形狀
- `src/map.js`　地圖與底圖配色
- `src/main.js`　畫面與互動
- `src/style.css`　樣式
- `public/_redirects`　讓 `/v/*` 在靜態主機上回到同一頁
