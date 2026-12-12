# AEC_Line：營造業 LINE 官方帳號系統

以 LINE 官方帳號＋Google Apps Script 打造的工地管理系統，不需自架伺服器。署名：AI土建工程應用。

## 線上瀏覽
- 首頁：https://cschangtw.github.io/AEC_Line/
- 技術手冊：https://cschangtw.github.io/AEC_Line/docs/manual.html
- 技術報告：https://cschangtw.github.io/AEC_Line/docs/report.html

## 功能
- 工地日報（天氣依預報預填）、自主檢查與缺失追蹤、異常通報、工具箱簽到
- 叫料與澆置紀錄、機具預約、業主報修與客變、進度公告
- 文件查詢與 AI 文件助理（Claude API，選用）
- 中央氣象署天氣特報推播；Open-Meteo 天氣預報（早晨推播、「天氣」指令、日報預填）

## 目錄
| 路徑 | 內容 |
|---|---|
| `gas/` | Apps Script 程式（10 個 `.gs`、`Form.html`、`appsscript.json`） |
| `richmenu/` | 4 套圖文選單圖片（訪客、員工、協力廠商、業主） |
| `SYSTEM.md` | 系統設計說明：架構、資料表、指令碼屬性、限制 |
| `docs/manual.html` | 設計與部署技術手冊（單一 HTML，可離線開啟） |
| `docs/report.html` | 方法流程與作業步驟技術報告 |
| `subtitles/` | 4 支 9:16 教學影片的 SRT 字幕（影片未納入儲存庫） |

## 部署摘要
1. 建立 LINE 官方帳號並啟用 Messaging API，發行 Channel access token。
2. 建立 Google 試算表 →「擴充功能 → Apps Script」，貼上 `gas/` 全部檔案。
3. 上傳 `richmenu/` 圖片到雲端硬碟，於「指令碼屬性」填入權杖、金鑰與檔案 ID。
4. 部署為網頁應用程式（執行身分：我；存取權：所有人），設定 Webhook。
5. 試算表選單依序執行 0 → 3、檢查設定、測試天氣預報。

詳細步驟見技術手冊第 8 章與技術報告第 7 章。

## 注意
- **權杖與金鑰只放在 Apps Script 指令碼屬性，切勿提交到本儲存庫。**
- Open-Meteo 免費 API 僅限非商業使用；商業用途請訂閱並設定 `OPENMETEO_KEY`。資料採 CC BY 4.0，須保留出處標示。
- LINE 方案價格與 API 規格可能異動，請以官方公告為準。
