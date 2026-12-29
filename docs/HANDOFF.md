# palette-extract 接手紀錄

> **狀態：本機已驗收提交，待 GH 發布員單線建倉與 Pages 發布**

## 目標與使用情境

- 產品名稱：**Palette Studio（圖片取色與配色盤產生器）**，9 人陪審團公投榜 #063（攝影設計與繪畫工藝）。
- 對標 Coolors / Adobe Color / Khroma 的 80/20 純淨核心：免註冊、零廣告、無付費牆，支援照片自動取色、空白鍵隨機生成和諧配色、無限鎖色、WCAG 對比檢測與色盲模擬、CSS/Tailwind/SCSS/JSON/SVG/PNG 匯出、本機收藏盤與 JSON 備份。
- 類別：`(C) 可泛化工具`（面向全球，公開清單不加 `data-region`）。
- 目標裝置：全裝置（桌面 `1280×800` 與手機 `390×844` RWD 雙優化）。

## 施工前查核與適用條件

- 查核日期：`2026-12-26`
- 已讀共用規範：`webApp/AGENTS.md`、`webapp-kit/AGENTS.md`、`START.md`、`publishing.md`、`docs/TASTE.md`、`languages.md`、`legal.md`（並保留 `docs/WEBAPP-RULES.md` 快照與 `.webapp-kit` 基準）。
- 授權範圍：使用者於當次對話明確授權直接完成實作、自動化測試驗收、本機 `git init`（`main`）與首次 `git commit`、填妥 `tools/directory-names.json` 與交接文件（標註待 GH 發布）、登記 Local 清單並釋放鎖；**嚴禁**本對話執行 `gh repo create`、空等 `gh-throttle` 冷卻或推送 GitHub。
- 分享動機二分（R053）：屬成果／生成器型工具，「分享連結」與「匯出」配置於主頁工具列。
- 地區例外／專案例外：無。支援完整 18 語系 UI 與 `tools/directory-names.json` 18 語系名稱。

## 預覽編號與 Beta 標記

- 版號：`v001`（`version.js` 為 `const RELEASE = 'v001';`）
- 畫面顯示：`v001 · Beta · by TaiOne`（頁首純文字、不可點擊）
- 轉正條件：後續打磨完成並通過 `webapp-kit/docs/PERSONA-QA.md` 5 角色黑盒假人驗貨後，再移除 `Beta` 標記並依流程編下一版。

## 檔案分工、資料保存與離線機制

- `index.html`：主頁面、工具列、主色盤區、圖片取色區、WCAG 對比檢測區、收藏盤、`exportDialog`、`helpDialog`、`toast`。
- `style.css`：實體色卡風格 RWD 樣式，支援 `env(safe-area-inset-top)` 頂部留白、`ar` RTL 邏輯屬性與 `prefers-reduced-motion`。無 `@import` / `url()`。
- `color.js`：純前端色彩演算法（RGB/HSL/OKLab/OKLCH、WCAG 2.1、色盲矩陣、Median-Cut + OKLab 加權 K-Means 取色、6 種和諧配色、4 組純 Canvas 預設場景繪製、CSS/Tailwind v4/SCSS/JSON/SVG 匯出）。
- `app.js`：UI 狀態管理、Undo/Redo、圖片降採樣防護（預覽 `≤ 960px`、萃取緩衝 `≤ 320px`）、拖曳取色針、剪貼簿貼上／拖放圖片、收藏盤與 JSON 備份匯入匯出、PNG 海報產生、URL `#c=` 分享、鍵盤快捷鍵（`Space`、`Ctrl/⌘+Z`）。
- `locales.js`：18 語系完整翻譯與色系名稱。
- `site.js` / `download.js` / `versions.js` / `sw.js`：共用範本離線隔離快取（已納入 `./color.js`）、手動更新防打斷、離線單檔下載、GoatCounter `/palette-extract/` 統計。
- 本機儲存鍵：`palette-extract.language`、`palette-extract.state`、`palette-extract.saved`（含 JSON 損毀自動修復）。
- 離線單檔：`offline.html` 由 `node tools/prepare-preview.mjs` 產生，保留白名單內 `#feedback` 連結與 MIT 授權全文，零外部 CDN。

## 歷史版本與正式站瀏覽統計

- 歷史版本：`history/index.json` 為首發空陣列 `[]`。
- 瀏覽統計：正式站限定 `https://peterkuo.github.io/palette-extract/`（及 `index.html`）使用 `https://taione.goatcounter.com/count`，固定路徑 `/palette-extract/`、固定標題 `palette-extract`，排除網址參數與 `#c=...` 片段；本機預覽與離線單檔不計數。
- 意見箱入口：「？」說明頁底部保留 `https://peterkuo.github.io/webApps/feedback/?app=palette-extract&v=...&lang=...`。

## GitHub 發布規格（供 GH 發布員單線執行）

- 本機路徑：`C:\projects\webApp\palette-extract`
- 分支：`main`（本機已驗收並首次 commit，尚無遠端 `origin`）
- 預定儲存庫：`peterkuo/palette-extract`（Public）
- Pages 來源：`main` 分支根目錄 `/`
- 預定正式網址：`https://peterkuo.github.io/palette-extract/`
- 英文 About 建議：`Extract harmonious color palettes from photos or generate fresh sets offline with WCAG contrast checks and CSS export.`
- `tools/directory-names.json`：已填妥 18 語系名稱（`en: "Palette Studio"`、`zh-TW: "圖片取色配色盤"`）。
- `webApps` 公開清單建議標記：低調 `Beta` 標籤，無 `data-region`（通用工具）。

## 本機預覽、測試與清單登記

```sh
node tools/prepare-preview.mjs
node --test tools/verify.mjs
node tools/preview.mjs
```

- Local 測試清單：透過 `webapp-kit` 執行 `node tools/catalog.mjs --add palette-extract` 與 `--refresh` 登記。
- 本輪驗收結果（2026-12-26）：
  - `node --test tools/verify.mjs`：**19/19 PASS**（含 18 語系、離線單檔與白名單、SW 隔離快取、GoatCounter 隱私隔離、歷史索引與孤兒控件檢查）
  - `node tools/stability-lint.mjs palette-extract`：**PASS（0 error, 0 warn）**
  - `node tools/stability-smoke.mjs palette-extract`：**PASS（5/5 gates）**
  - 無頭 Edge 深度核心流程與視覺檢查：**PASS**（0 `console.error` / `pageerror` / 失敗請求；桌面 `1280×800` 與手機 `390×844` 零水平溢位、主按鈕可見且 Hit-Test 通過、手機控件 ≥ 44px；鎖色生成、Undo、範例切換、7 色切換、OKLCH 格式、色盲模擬、CSS/Tailwind/SCSS/JSON/SVG 匯出、收藏盤重整還原、`de`/`ar` RTL 語系與 `file:// offline.html` 實開全綠；並透過截圖目視修復手機端下拉選單重疊與 `Share link` 按鈕裁切）
  - JS 語法檢查：`color.js`、`app.js`、`locales.js`、`site.js`、`sw.js`、`download.js`、`versions.js` 全數 `node --check` 通過。

## 待實機確認項目與已知限制

- 實機 iOS Safari / Android Chrome 上傳高解析 HEIC / 48MP 照片之記憶體與 EXIF 方向行為（目前程式碼已強制降採樣至 960px/320px）。
- 實機 PWA「加入主畫面」圖示名稱與離線啟動驗證。
- Beta 轉正式版前需補跑 5 角色黑盒假人驗貨（Persona QA），並視回饋精雕其他 16 語系色名與細微視覺。
- 尚未建倉與推送 GitHub Pages，線上 GoatCounter 入帳與 `webApps` 公開目錄待 GH 發布員單線處理。

## GitHub 發布紀錄（GH 發布員）
- **發布時間**：2026-12-26T15:12:44.683Z
- **GitHub 儲存庫**：https://github.com/peterkuo/palette-extract（Public，分支 `main`）
- **Pages 來源**：`main` 根目錄（`/`）
- **正式網址**：https://peterkuo.github.io/palette-extract/
- **發布版號**：v001
- **公關佇列**：已透過 `publish-app.mjs palette-extract --sync --queue` 投遞至 `webApps` 待合批收錄。

## Wave 2 修繕紀錄（v002，2026-12-27）
- 修復透明 `<input type="color">` 覆蓋色票微調鈕引發之 `OCC:5`（手機 3 處）：改用 `<label class="swatch-btn swatch-picker-label">` 原生綁定 visually-hidden `<input type="color">`，徹底消除雙層重疊。
- 將 `#language` 語言選單移入 `#helpDialog` 頂端（R100/R127），修正手機端頂列折行至單行。
- 補齊 R110 `#moreApps` 回主頁連結與全 18 語系 `viewMoreApps`（同步放行於 `tools/history.mjs` 與 `tools/verify.mjs`）。
- 依 R168 將 `#helpDialog` 排於 `#exportDialog` 前方，補齊 `#toast:not(:popover-open) { display: none; }` 與 `t()` fallback（R095）。
- 擴大 `.pin` 透明觸控熱區至 ≥44px（`::after inset: -7px`），手機 `.matrix-cell`／`.tab-btn` 提升至 `min-height: 44px`。
- 驗收：`tools/prepare-preview.mjs`（v002＋`offline.html`）、`tools/verify.mjs`（19/19 PASS）、`stability-lint.mjs palette-extract`（0 error / 0 warn）、`stability-smoke.mjs palette-extract`（8/8 gates PASS）。

## v003 回歸檢查

保留精簡外觀，檢查中心與四向邊緣是否命中同一按鈕。網頁與離線版都須可操作。

## v004 回歸檢查

修正窄螢幕上說明鍵與色票操作被截斷。標題和版號可分行，工具、色碼與對比選項依可用寬度排列。
