/**
 * 工地 LINE 官方帳號系統 — 全域設定
 * 機密資料一律放在「專案設定 → 指令碼屬性」，不要寫在程式碼裡。
 *
 * 必填指令碼屬性：
 *   LINE_TOKEN       Messaging API Channel access token（長期）
 *   LINE_BOT_ID      Bot 的 userId，用來核對 webhook 的 destination（試算表選單「⓪ 取得 Bot ID」會自動填入）
 *   WEBHOOK_KEY      自訂亂數字串，webhook URL 需帶 ?key=此值
 *   LINK_SECRET      自訂亂數字串（32 字以上），用來簽署表單連結
 *   WEBAPP_URL       部署後的網頁應用程式網址（…/exec）
 *   PHOTO_FOLDER_ID  Google Drive 照片根資料夾 ID
 * 選填：
 *   CWA_KEY            中央氣象署開放資料授權碼（天氣特報推播）
 *   OPENMETEO_KEY      Open-Meteo 商業方案金鑰（天氣預報；未設定則用免費 API，僅限非商業使用）
 *   ANTHROPIC_API_KEY  Claude API 金鑰（AI 文件助理）
 *   ENABLE_MORNING_PUSH  "1" 才會每天早上推播工具箱會議（會消耗推播則數）
 */
const CFG = {
  TZ: 'Asia/Taipei',
  LINK_TTL_MIN: 30,                 // 表單連結有效分鐘數
  DEFECT_DAYS: 3,                   // 缺失改善期限（天）
  CLAUDE_MODEL: 'claude-opus-5-5',
  ANTHROPIC_VERSION: '2026-10-21',
  COLOR: {
    main: '#06C755', blue: '#1565C0', purple: '#6A1B9A', orange: '#E65100',
    teal: '#00838F', pink: '#AD1457', indigo: '#283593', red: '#C62828', grey: '#546E7A'
  },
  // 角色 → 圖文選單
  MENU_BY_ROLE: {
    '管理者': 'staff', '工程師': 'staff', '工安': 'staff', '材料': 'staff',
    '協力廠商': 'contractor', '業主': 'customer'
  },
  STAFF_ROLES: ['管理者', '工程師', '工安', '材料'],
  // 試算表名稱與欄位（setupSheets 依此建立）
  SHEETS: {
    '工地':     ['工地代碼', '工地名稱', '縣市', '員工密碼', '業主密碼', '啟用', '緯度', '經度'],
    '使用者':   ['userId', 'LINE名稱', '姓名', '電話', '公司', '角色', '工地代碼', '戶別', '註冊時間', '狀態'],
    '日報':     ['編號', '建立時間', '工地代碼', 'userId', '填報人', '日期', '天氣上午', '天氣下午', '出工', '機具', '完成項目', '明日預定', '備註', '照片'],
    '檢查表範本': ['類型', '序號', '項目', '標準'],
    '自主檢查': ['編號', '建立時間', '工地代碼', 'userId', '檢查人', '類型', '位置', '協力廠商', '結果', '不合格數', '照片'],
    '缺失':     ['缺失編號', '檢查編號', '工地代碼', '位置', '項目', '說明', '責任廠商', '開立人userId', '開立時間', '期限', '狀態', '改善說明', '改善照片', '改善時間', '結案時間'],
    '通報':     ['案號', '建立時間', '工地代碼', 'userId', '通報人', '類型', '位置', '緊急度', '描述', '照片', '狀態', '處理人', '處理時間'],
    '危害告知': ['日期', '工地代碼', '內容'],
    '簽到':     ['日期', '工地代碼', 'userId', '姓名', '公司', '時間'],
    '叫料':     ['單號', '建立時間', '工地代碼', 'userId', '申請人', '材料', '規格', '數量', '單位', '需求時間', '位置', '供應商', '備註', '狀態'],
    '澆置紀錄': ['編號', '建立時間', '工地代碼', 'userId', '叫料單號', '車次', '到場時間', '坍度cm', '溫度', '試體組數', '照片'],
    '機具':     ['機具編號', '名稱', '工地代碼', '下次保養日', '檢查到期日', '負責人userId'],
    '機具預約': ['單號', '建立時間', '工地代碼', 'userId', '申請人', '機具', '日期', '時段', '用途', '狀態'],
    '報修':     ['單號', '建立時間', '工地代碼', 'userId', '姓名', '電話', '戶別', '位置', '類別', '描述', '方便時段', '照片', '狀態', '派工廠商', '完工時間'],
    '客變':     ['單號', '建立時間', '工地代碼', 'userId', '姓名', '戶別', '內容', '照片', '狀態'],
    '進度公告': ['日期', '工地代碼', '標題', '內容', '累計進度', '已發送'],
    '文件':     ['工地代碼', '類別', '編號', '名稱', '版次', '發行日', '關鍵字', '連結', '摘要'],
    'FAQ':      ['工地代碼', '問題', '答案', '出處'],
    '紀錄':     ['時間', '類型', 'userId', '內容']
  },
  // 狀態欄被人工修改時，要通知申請人的工作表
  NOTIFY_ON_STATUS: { '叫料': '單號', '通報': '案號', '報修': '單號', '客變': '單號', '機具預約': '單號' }
};

function prop_(k) { return PropertiesService.getScriptProperties().getProperty(k); }
function setProp_(k, v) { PropertiesService.getScriptProperties().setProperty(k, v); }
function now_() { return new Date(); }
function fmt_(d, f) { return Utilities.formatDate(d instanceof Date ? d : new Date(d), CFG.TZ, f || 'yyyy/MM/dd HH:mm'); }
function today_() { return fmt_(new Date(), 'yyyy-MM-dd'); }
