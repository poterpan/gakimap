# 餓鬼地圖

把脆友真的吃過、推薦過的店放上地圖。看他們原本怎麼說，一鍵開 Google Maps。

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

## 部署

Cloudflare Workers（靜態檔案 + 一支小 Worker），由 Cloudflare 連到這個 repo 自動建置，不從本機部署：

- 合併到 `main` → 正式站（gakimap.com）
- 其他分支 → 各自的預覽網址（`<分支名>-gakimap.poterpan.workers.dev`，分支名裡的 `/` 會變成 `-`）

每個改動開自己的功能分支（例如 `feat/logo`），在預覽網址看過後開 PR 合併。

Cloudflare 上的建置設定：建置指令 `npm run build`，部署指令 `npx wrangler deploy`。Node 版本看 `.nvmrc`。
要在本機用和線上相同的方式跑（含 `/v/*` 的連結預覽）：`npm run worker:dev`。

## 結構

- `src/data.js`　讀 feed、整理成畫面要的形狀
- `src/map.js`　地圖與底圖配色
- `src/main.js`　畫面與互動
- `src/style.css`　樣式
- `worker/index.js`　只處理 `/v/*`：店家網址被分享時，把店名寫進預覽用的標籤
- `wrangler.jsonc`　Worker 設定（靜態檔案目錄、網域）
