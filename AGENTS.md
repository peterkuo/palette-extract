# palette-extract 專案規則

此為獨立的 GitHub Pages 靜態 Web App「**Palette Studio**（圖片取色與配色盤產生器，9 人陪審團公投榜 #063）」。先讀共用庫 `../webapp-kit/AGENTS.md` 及其共用章節。無法存取時讀 [完整規則快照](docs/WEBAPP-RULES.md)。本專案具體例外優先。使用繁體中文（台灣）溝通。

- 每次施工前依共用開工流程檢查規範更新（`node tools/audit.mjs changes palette-extract`），再依序讀取本專案的 `README.md`、`docs/HANDOFF.md`、`docs/KNOWLEDGE.md`、`docs/RIGHTS.md` 與 Git 工作區；預設嚴格隔離不讀其他專案。
- 命名一致：資料夾 `palette-extract`、預定儲存庫 `<owner>/palette-extract`、預定 Pages 路徑 `/palette-extract/`、GoatCounter 統計路徑 `/palette-extract/`。
- 地區分類：屬 `(C) 可泛化工具`（不標記 `data-region`），面向全球 18 語系。
- 產品顯示名稱不得含 `web` 前綴（英文 `Palette Studio`、繁中 `圖片取色配色盤` / `配色盤工坊`）。
- App 交付內容修改後執行 `node tools/prepare-preview.mjs` 準備版號與 `offline.html`，並執行 `node --test tools/verify.mjs`。
- 本專案目前處於 **`v001 · Beta` 本機驗收提交階段，待常駐「GH 發布員」單線建倉、啟用 Pages 與投遞 `directory-queue`**。未經當次授權不執行 `gh repo create` 或推送 GitHub。

## 本專案特有設計與紅線

- **100% 純前端零上傳**：圖片萃取（Modified Median-Cut + OKLab 加權 K-Means）、色盲模擬、WCAG 對比檢測與匯出皆在瀏覽器本地運算，絕不載入外部 CDN 或上傳使用者照片。
- **iOS Safari 記憶體防護**：上傳圖片立即降採樣至預覽畫布 `≤ 960px`、演算法採樣緩衝 `≤ 320px`，讀取完成立刻 `URL.revokeObjectURL`。
- **免費開放零付費牆**：3–8 色自由切換、無限制鎖定色票、CSS／Tailwind v4／SCSS／JSON／SVG／PNG 全格式匯出與 JSON 備份還原。
- **Beta 標記**：`version.js` 保持標準 `const RELEASE = 'v001';`，由 `app.js` 頁首低調呈現 `v001 · Beta · by TaiOne`（不可點擊純文字）。轉正前須通過 `webapp-kit/docs/PERSONA-QA.md` 5 角色黑盒驗貨。
- **R053 分享歸類**：屬成果／生成器型工具，「分享連結（URL `#c=...`）」與「匯出」放置於主頁工具列。
