/** 試算表存取工具：每個工作表第 1 列為欄位名稱 */

function ss_() {
  const id = prop_('SHEET_ID');
  return id ? SpreadsheetApp.openById(id) : SpreadsheetApp.getActive();
}
function sh_(name) {
  const s = ss_().getSheetByName(name);
  if (!s) throw new Error('找不到工作表：' + name + '（請先執行「初始化資料表」）');
  return s;
}
function header_(s) { return s.getRange(1, 1, 1, s.getLastColumn()).getValues()[0]; }

/** 讀取整張表為物件陣列，_row 為實際列號 */
function rows_(name) {
  const s = sh_(name);
  if (s.getLastRow() < 2) return [];
  const v = s.getRange(1, 1, s.getLastRow(), s.getLastColumn()).getValues();
  const h = v.shift();
  return v.map((r, i) => {
    const o = { _row: i + 2 };
    h.forEach((k, j) => { o[k] = r[j]; });
    return o;
  });
}
function find_(name, key, val) { return rows_(name).filter(r => String(r[key]) === String(val)); }
function findOne_(name, key, val) { return find_(name, key, val)[0] || null; }

function append_(name, obj) {
  const s = sh_(name);
  s.appendRow(header_(s).map(k => (obj[k] === undefined || obj[k] === null) ? '' : obj[k]));
}

/** 依列號更新部分欄位 */
function update_(name, row, obj) {
  const s = sh_(name);
  const h = header_(s);
  Object.keys(obj).forEach(k => {
    const c = h.indexOf(k);
    if (c >= 0) s.getRange(row, c + 1).setValue(obj[k]);
  });
}

/** 產生流水號：前綴-yyMMdd-序號，例如 S-261208-03 */
function nextId_(prefix) {
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const day = fmt_(new Date(), 'yyMMdd');
    const key = 'SEQ_' + prefix + '_' + day;
    const n = Number(prop_(key) || 0) + 1;
    setProp_(key, String(n));
    return prefix + '-' + day + '-' + ('0' + n).slice(-2);
  } finally { lock.releaseLock(); }
}

function log_(type, userId, content) {
  try { append_('紀錄', { '時間': now_(), '類型': type, 'userId': userId || '', '內容': String(content).slice(0, 4000) }); }
  catch (e) { console.error(type, content); }
}

/** 使用者與工地 */
function getUser_(userId) {
  const u = findOne_('使用者', 'userId', userId);
  return (u && u['狀態'] !== '停用') ? u : null;
}
function getSite_(code) { return findOne_('工地', '工地代碼', code); }
function siteUsers_(code, roles) {
  return rows_('使用者').filter(u => u['工地代碼'] === code && u['狀態'] !== '停用' && (!roles || roles.indexOf(u['角色']) >= 0));
}
function idsOf_(users) { return users.map(u => u.userId); }

/** 照片：dataURL 陣列 → Drive 檔案連結（以逗號分隔） */
function savePhotos_(photos, site, kind, id) {
  if (!photos || !photos.length) return '';
  const root = DriveApp.getFolderById(prop_('PHOTO_FOLDER_ID'));
  const folder = subFolder_(subFolder_(subFolder_(root, site), kind), fmt_(new Date(), 'yyyy-MM'));
  return photos.slice(0, 10).map((d, i) => {
    const m = String(d).match(/^data:(image\/\w+);base64,(.+)$/);
    if (!m) return '';
    const blob = Utilities.newBlob(Utilities.base64Decode(m[2]), m[1], id + '_' + (i + 1) + '.jpg');
    const f = folder.createFile(blob);
    f.setDescription(id + ' ' + fmt_(new Date()));
    return f.getUrl();
  }).filter(String).join(',');
}
function subFolder_(parent, name) {
  const it = parent.getFoldersByName(name);
  return it.hasNext() ? it.next() : parent.createFolder(name);
}
