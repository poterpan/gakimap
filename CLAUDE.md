# CLAUDE.md — gakimap（餓鬼地圖）

https://gakimap.com 的前端。把 Threads 上有人吃過、推薦過的店放上地圖；副標「脆友幫你吃」。
純前端：瀏覽器直接讀公開的 lala-food-feed `v1/`，本 repo 不存任何店家資料。

資料從哪來、怎麼判斷店家，都在另一個 repo：`poterpan/lala-food-collector`
（本機 `~/Developer/projects/lala-food-collector`）。資料欄位有問題先去那邊查，不要在前端硬補。

## 指令

| 要做的事 | 指令 |
|---|---|
| 安裝 | `npm install`（Node 版本看 `.nvmrc`） |
| 本機開發 | `npm run dev` |
| 建置 | `npm run build` → `dist/` |
| 用和線上相同的方式跑（含 `/v/*` 的連結預覽） | `npm run worker:dev` |
| 自動檢查 | 先 `npm run build && npm run preview -- --port 8770`，再 `node tools/check.mjs` |
| 對線上跑同一套檢查 | `node tools/check.mjs https://gakimap.com` |
| 重產分享預覽圖 | `node tools/og.mjs`（讀 `tools/og.html`，寫 `public/og.png`） |

爬蟲看到的內容要用 `npm run worker:dev` 再 `curl` 檢查（`vite preview` 不跑 Worker）。

`tools/check.mjs` 用本機的 Google Chrome 無頭模式，跑手機尺寸、直接開店家網址、寬螢幕三種情況。
它測不到：真手指的手勢、定位、系統分享選單、Threads 內建瀏覽器。這些要請使用者用手機確認。

## 結構

- `index.html`　頁面骨架、meta 與分享預覽標籤
- `src/data.js`　讀 feed、整理成畫面要的形狀（分組、狀態文字、地區、Google Maps 連結）
- `src/map.js`　MapLibre 地圖、把 OpenFreeMap 底圖重新上色、店家圓點
- `src/main.js`　所有畫面與互動（清單、卡片、資訊卡、搜尋、定位、網址路由）
- `src/style.css`　樣式；`@media (min-width:900px)` 以下是寬螢幕的兩欄排法
- `worker/index.js`　只處理 `wrangler.jsonc` 的 `run_worker_first` 列的路徑（`/`、`/about`、`/v/*`、`robots.txt`、`sitemap.xml`、`llms.txt`）：
  把每頁的標題、描述、canonical、結構化資料和純文字內容寫進 HTML，給連結預覽、搜尋引擎和不跑 JavaScript 的 AI 爬蟲看。
  文字放在使用者看不到的 layer（`#i-body`、`#a-body`、`#x-body`），app 載入後會蓋掉。店家狀態的判斷照抄 `src/data.js`，改一邊要改另一邊
- `wrangler.jsonc`　Cloudflare Worker 設定（靜態檔案、網域、分支預覽）
- `brand/`　logo 原始檔；`public/` 裡的圖示都由它產生

## 硬規則

1. **不在本機部署。** Cloudflare 連著這個 repo 自動建置：合併到 `main` 就是正式站。不要跑 `wrangler deploy`。
2. **每個改動開功能分支，走 PR。** 分支推上去會得到預覽網址
   `<分支名>-gakimap.poterpan.workers.dev`（分支名的 `/` 變 `-`）。畫面有變的改動，先給使用者看預覽再合併。
3. **feed 的內容一律當成不可信的輸入。** 畫面是用 `innerHTML` 組的：文字過 `esc()`，連結過 `href()`（只放行 https），
   要當數字顯示的欄位在 `loadFeed` 先轉成數字。新增任何顯示 feed 欄位的地方都照做。
4. **地圖版權標示（© OpenStreetMap・OpenFreeMap）必須看得到**，手機和寬螢幕都是。
5. **預覽只走 workers.dev。** `gakimap.com` 只放正式站，不要打開品牌網域的分支預覽（`previews_enabled` 維持 `false`）。
6. **不要把產品綁在單一來源上。** 現在只有拉拉熊一個帳號，但之後會加別人：來源的名字只出現在
   `src/data.js` 的 `WHO` 和 `worker/index.js` 的 `WHO`，文案不要寫「拉拉熊的地圖」或「留學生」。

## 設計上已經定案的事（改之前先問）

- 視覺：黑底 `#131210`、招牌黃 `#FFD23F`、Noto Sans TC 900 的粗黑體、方角、不用漸層色塊和陰影。使用者明確不要「AI 感」。
- 地圖上的點只表達「誰背書」：實心黃＝吃過／推薦，空心黃＝想去，小白點＝網友推薦。**不要用圖示或顏色表達店家種類**；
  種類之後做成篩選（等 collector 把分類做好）。
- 手機是主要對象（流量來自 Threads）：地圖為主，下方橫滑卡片；清單是「地圖畫面內的店」，地圖動了清單跟著更新，
  滑卡片不重排清單。
- 寬螢幕：左欄 420px 放清單與資訊卡，右邊地圖。
- 預設顯示「吃過」和「想去」，「網友推薦」要手動打開。
- 主畫面圖示用黃底黑標；瀏覽器分頁圖示用去背的黃色標記。

## 環境

- Cloudflare：Worker 名稱 `gakimap`，帳號 PoterPan。`www.gakimap.com` 由網域上的轉址規則導到主網域。
- 分支建置會跑 `npx wrangler preview`，需要 `wrangler.jsonc` 裡的 `previews` 區塊和 `preview_urls`，不要刪。
- 待辦記在 GitHub issues（本 repo 與 lala-food-collector）。

---
建立：2026-12-06。
