/** 初始化：試算表、圖文選單、排程 */

function onOpen() {
  SpreadsheetApp.getUi().createMenu('LINE 工地系統')
    .addItem('⓪ 取得 Bot ID', 'fetchBotId')
    .addItem('① 初始化資料表（含範例）', 'setupSheets')
    .addItem('② 建立圖文選單', 'createRichMenus')
    .addItem('③ 安裝排程與觸發', 'setupTriggers')
    .addSeparator()
    .addItem('發送進度公告給業主', 'sendProgress')
    .addItem('重新套用所有人的選單', 'relinkAllMenus')
    .addItem('檢查設定', 'checkSetup')
    .addItem('測試 AI 文件助理', 'testClaude')
    .addItem('測試天氣預報', 'testWeather')
    .addToUi();
}

/** 以 Channel access token 查詢 Bot 的 userId，存入 LINE_BOT_ID（webhook destination 檢查用） */
function fetchBotId() {
  const r = lineApi_('/v2/bot/info', null, 'get');
  if (r.getResponseCode() !== 200) throw new Error('請先確認 LINE_TOKEN：' + r.getContentText());
  const info = JSON.parse(r.getContentText());
  setProp_('LINE_BOT_ID', info.userId);
  SpreadsheetApp.getUi().alert('已設定 LINE_BOT_ID = ' + info.userId + '\n帳號：' + info.displayName + '（' + info.basicId + '）');
}

function setupSheets() {
  const ss = ss_();
  Object.keys(CFG.SHEETS).forEach(name => {
    let s = ss.getSheetByName(name);
    if (!s) s = ss.insertSheet(name);
    const h = CFG.SHEETS[name];
    if (s.getLastRow() === 0) {
      s.getRange(1, 1, 1, h.length).setValues([h]).setFontWeight('bold').setBackground('#E8F5E9');
      s.setFrozenRows(1);
    } else {   // 系統更新新增欄位時：缺少的欄位補在最右邊，既有資料不動
      const cur = header_(s), miss = h.filter(k => cur.indexOf(k) < 0);
      if (miss.length) s.getRange(1, cur.length + 1, 1, miss.length).setValues([miss]).setFontWeight('bold').setBackground('#E8F5E9');
    }
  });
  const add = (name, rows) => { const s = sh_(name); if (s.getLastRow() === 1) rows.forEach(r => append_(name, r)); };
  add('工地', [{ '工地代碼': 'A01', '工地名稱': '○○新建工程', '縣市': '臺北市', '員工密碼': '2468', '業主密碼': '1357', '啟用': 'Y' }]);
  add('檢查表範本', [
    ['鋼筋', 1, '主筋號數、支數', '符合結構圖'], ['鋼筋', 2, '箍筋間距', '±1 cm 內'], ['鋼筋', 3, '搭接長度', '符合標準圖'],
    ['鋼筋', 4, '保護層厚度', '依施工規範，墊塊確實'], ['鋼筋', 5, '清潔與綁紮', '無油污、鐵鏽片，綁紮牢固'],
    ['模板', 1, '尺寸與位置', '符合圖說，誤差容許內'], ['模板', 2, '垂直度', '每 3m 誤差 ≤ 6mm'], ['模板', 3, '支撐間距與斜撐', '依模板施工計畫'],
    ['模板', 4, '接縫密合', '無漏漿之虞'], ['模板', 5, '清潔與脫模劑', '模內無雜物'],
    ['澆置前', 1, '鋼筋模板查驗已完成', '有查驗紀錄'], ['澆置前', 2, '預埋管線與套管', '位置正確並固定'], ['澆置前', 3, '施工縫處理', '打毛、清潔、濕潤'],
    ['澆置前', 4, '泵浦車與動線', '地面承載與吊臂安全'], ['澆置前', 5, '試體與坍度設備', '備妥並校正']
  ].map(r => ({ '類型': r[0], '序號': r[1], '項目': r[2], '標準': r[3] })));
  add('文件', [
    { '工地代碼': 'A01', '類別': '圖說', '編號': 'S-301', '名稱': '3F 結構平面圖', '版次': 'Rev.3', '發行日': '2026/12/01', '關鍵字': '結構圖 梁 柱 版', '連結': 'https://drive.google.com/', '摘要': '3F 梁柱版配筋，Rev.3 修正 C3 柱主筋。' },
    { '工地代碼': 'A01', '類別': '規範', '編號': '03210', '名稱': '鋼筋施工規範', '版次': '契約版', '發行日': '2026/03/01', '關鍵字': '鋼筋 保護層 搭接', '連結': 'https://drive.google.com/', '摘要': '保護層：室內版 2cm、梁柱 4cm、接土面 7.5cm；搭接長度依標準圖。' },
    { '工地代碼': 'A01', '類別': '施工計畫', '編號': 'PL-05', '名稱': '混凝土澆置施工計畫', '版次': 'v2', '發行日': '2026/10/15', '關鍵字': '混凝土 澆置 坍度 試體', '連結': 'https://drive.google.com/', '摘要': '每 100m³ 或每日至少取樣一組試體；坍度 15±3cm。' }
  ]);
  add('FAQ', [
    { '工地代碼': '共用', '問題': '豪雨時開挖作業怎麼辦？', '答案': '依施工計畫停止開挖，完成邊坡覆蓋、抽水與擋土支撐檢查，由工地主任確認後復工。', '出處': '安全衛生管理計畫 SH-02' },
    { '工地代碼': '共用', '問題': '交屋後保固期多久？', '答案': '結構體依契約約定，防水及設備依各項保固條款，詳見買賣契約附件。', '出處': '買賣契約保固條款' }
  ]);
  add('機具', [{ '機具編號': 'CR-01', '名稱': '25T 吊車', '工地代碼': 'A01', '下次保養日': '2026/12/20', '檢查到期日': '2027/03/01', '負責人userId': '' }]);
  SpreadsheetApp.getUi().alert('資料表已建立。請到「使用者」表把自己的角色改為「管理者」（先在 LINE 完成註冊）。');
}

/* ---------- 圖文選單 ----------
 * 先把 richmenu 資料夾內的 4 張 PNG 上傳到 Google Drive，
 * 將檔案 ID 填入指令碼屬性 RM_IMG_GUEST / RM_IMG_STAFF / RM_IMG_CONTRACTOR / RM_IMG_CUSTOMER
 */
function grid6_(actions) {
  const xs = [0, 833, 1667], ws = [833, 834, 833];
  return actions.map((a, i) => ({ bounds: { x: xs[i % 3], y: i < 3 ? 0 : 843, width: ws[i % 3], height: 843 }, action: a }));
}
const PB = (label, data, text) => ({ type: 'postback', label: label, data: data, displayText: text || label });
const RICH_MENUS = {
  guest: { name: '訪客', chatBarText: '開始使用', size: { width: 2500, height: 843 }, areas: [
    { bounds: { x: 0, y: 0, width: 1250, height: 843 }, action: PB('註冊綁定', 'a=form&f=register') },
    { bounds: { x: 1250, y: 0, width: 1250, height: 843 }, action: PB('聯絡窗口', 'a=contact') }] },
  staff: { name: '員工', chatBarText: '工地選單', size: { width: 2500, height: 1686 }, areas: grid6_([
    PB('工地日報', 'a=form&f=daily'), PB('自主檢查', 'a=form&f=inspect'), PB('異常通報', 'a=form&f=incident'),
    PB('材料機具', 'a=matmenu'), PB('文件查詢', 'a=docs'), PB('我的待辦', 'a=todo')]) },
  contractor: { name: '協力廠商', chatBarText: '工地選單', size: { width: 2500, height: 1686 }, areas: grid6_([
    PB('工具箱簽到', 'a=signin', '簽到'), PB('異常通報', 'a=form&f=incident'), PB('缺失改善', 'a=myfix'),
    PB('機具預約', 'a=form&f=equip'), PB('文件查詢', 'a=docs'), PB('聯絡窗口', 'a=contact')]) },
  customer: { name: '業主', chatBarText: '客戶服務', size: { width: 2500, height: 1686 }, areas: grid6_([
    PB('工程進度', 'a=progress'), PB('客變申請', 'a=form&f=change'), PB('報修申請', 'a=form&f=repair'),
    PB('我的案件', 'a=mycases'), { type: 'message', label: '常見問題', text: '問 交屋後保固期多久？' }, PB('聯絡窗口', 'a=contact')]) }
};

function createRichMenus() {
  Object.keys(RICH_MENUS).forEach(key => {
    const old = prop_('RICHMENU_' + key.toUpperCase());
    if (old) lineApi_('/v2/bot/richmenu/' + old, null, 'delete');
    const m = RICH_MENUS[key];
    const res = lineApi_('/v2/bot/richmenu', { size: m.size, selected: true, name: m.name, chatBarText: m.chatBarText, areas: m.areas });
    if (res.getResponseCode() !== 200) throw new Error('建立選單失敗：' + res.getContentText());
    const id = JSON.parse(res.getContentText()).richMenuId;
    const img = DriveApp.getFileById(prop_('RM_IMG_' + key.toUpperCase())).getBlob();
    UrlFetchApp.fetch('https://api-data.line.me/v2/bot/richmenu/' + id + '/content', {
      method: 'post', contentType: img.getContentType(), payload: img.getBytes(),
      headers: { Authorization: 'Bearer ' + prop_('LINE_TOKEN') } });
    setProp_('RICHMENU_' + key.toUpperCase(), id);
  });
  lineApi_('/v2/bot/user/all/richmenu/' + prop_('RICHMENU_GUEST'), null, 'post');   // 預設選單
  relinkAllMenus();
  SpreadsheetApp.getUi().alert('圖文選單建立完成。');
}
function relinkAllMenus() {
  rows_('使用者').filter(u => u['狀態'] !== '停用').forEach(u => linkMenu_(u.userId, CFG.MENU_BY_ROLE[u['角色']] || 'guest'));
}

function setupTriggers() {
  ScriptApp.getProjectTriggers().forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('morningBriefing').timeBased().atHour(7).everyDays(1).inTimezone(CFG.TZ).create();
  ScriptApp.newTrigger('dailyReminders').timeBased().atHour(8).everyDays(1).inTimezone(CFG.TZ).create();
  ScriptApp.newTrigger('dailyReportReminder').timeBased().atHour(17).everyDays(1).inTimezone(CFG.TZ).create();
  ScriptApp.newTrigger('weatherCheck').timeBased().everyHours(1).create();
  ScriptApp.newTrigger('onEditInstalled').forSpreadsheet(ss_()).onEdit().create();
  SpreadsheetApp.getUi().alert('排程已安裝：07 工具箱會議、08 到期提醒、17 日報提醒、每小時天氣特報、狀態變更通知。');
}

function checkSetup() {
  const need = ['LINE_TOKEN', 'LINE_BOT_ID', 'WEBHOOK_KEY', 'LINK_SECRET', 'WEBAPP_URL', 'PHOTO_FOLDER_ID'];
  const opt = ['CWA_KEY', 'OPENMETEO_KEY', 'ANTHROPIC_API_KEY', 'ENABLE_MORNING_PUSH', 'RICHMENU_STAFF'];
  const line = k => (prop_(k) ? '✔ ' : '✘ ') + k;
  const info = JSON.parse(lineApi_('/v2/bot/message/quota/consumption', null, 'get').getContentText() || '{}');
  SpreadsheetApp.getUi().alert(['必填：'].concat(need.map(line), ['', '選填：'], opt.map(line),
    ['', 'Webhook URL：' + prop_('WEBAPP_URL') + '?key=' + prop_('WEBHOOK_KEY'), '本月已用推播則數：' + (info.totalUsage === undefined ? '?' : info.totalUsage)]).join('\n'));
}
