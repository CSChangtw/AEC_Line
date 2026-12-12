/** 手機表單：簽章連結、表單定義、送出處理 */

/* ---------- 簽章連結（避免他人偽造 userId 填表） ---------- */
function sign_(s) {
  return Utilities.computeHmacSha256Signature(s, prop_('LINK_SECRET'))
    .map(b => ('0' + (b & 0xff).toString(16)).slice(-2)).join('').slice(0, 32);
}
function formUrl_(uid, f, id) {
  const e = Math.floor(Date.now() / 1000) + CFG.LINK_TTL_MIN * 60;
  const i = id || '';
  return prop_('WEBAPP_URL') + '?f=' + f + '&u=' + uid + '&i=' + encodeURIComponent(i) + '&e=' + e + '&s=' + sign_([uid, f, i, e].join('|'));
}
function verify_(p) {
  if (!p || !p.u || !p.f || !p.e || !p.s) throw new Error('連結格式錯誤');
  if (Number(p.e) < Date.now() / 1000) throw new Error('連結已過期，請回到 LINE 重新點選選單');
  if (sign_([p.u, p.f, p.i || '', p.e].join('|')) !== p.s) throw new Error('連結驗證失敗');
}

/* ---------- 表單定義 ----------
 * type：text / textarea / number / date / datetime / select / checks / photos / info
 * opt：選項陣列，或 function(user) 回傳選項陣列
 */
const WEATHER = ['晴', '多雲', '陰', '雨', '豪雨', '停工'];
const FORMS = {
  register: { title: '註冊綁定', color: CFG.COLOR.main, roles: null, fields: [
    { k: '姓名', type: 'text', req: true },
    { k: '電話', type: 'text', req: true, ph: '09xx-xxx-xxx' },
    { k: '公司', type: 'text', req: true, ph: '例：○○營造／○○鋼筋行' },
    { k: '角色', type: 'select', req: true, opt: ['工程師', '工安', '材料', '協力廠商', '業主'] },
    { k: '工地代碼', type: 'text', req: true, ph: '由工地主任提供' },
    { k: '戶別', type: 'text', ph: '業主填寫，例：A棟 8F-2' },
    { k: '註冊密碼', type: 'text', req: true }] },

  daily: { title: '工地日報', color: CFG.COLOR.blue, roles: CFG.STAFF_ROLES, fields: [
    { k: '日期', type: 'date', req: true, def: 'today' },
    { k: '天氣預報', type: 'info', def: 'wxinfo' },
    { k: '天氣上午', type: 'select', req: true, opt: WEATHER, def: 'wxam' },
    { k: '天氣下午', type: 'select', req: true, opt: WEATHER, def: 'wxpm' },
    { k: '出工', type: 'textarea', req: true, ph: '模板 12、鋼筋 8、水電 4' },
    { k: '機具', type: 'textarea', ph: '吊車 1、挖土機 2' },
    { k: '完成項目', type: 'textarea', req: true, ph: '3F 柱牆鋼筋綁紮完成 80%' },
    { k: '明日預定', type: 'textarea' },
    { k: '備註', type: 'textarea', ph: '停工原因、重要事項' },
    { k: '照片', type: 'photos' }] },

  inspect: { title: '施工自主檢查', color: CFG.COLOR.purple, roles: CFG.STAFF_ROLES, fields: [
    { k: '類型', type: 'select', req: true, opt: () => uniq_(rows_('檢查表範本').map(r => r['類型'])) },
    { k: '位置', type: 'text', req: true, ph: '例：3F 版 C1~C4' },
    { k: '協力廠商', type: 'select', req: true, opt: u => contractorList_(u['工地代碼']) },
    { k: '結果', type: 'checks', src: '類型', items: () => checkTemplates_() },
    { k: '照片', type: 'photos' }] },

  fix: { title: '缺失改善回報', color: CFG.COLOR.purple, roles: ['協力廠商', '工程師', '管理者'], fields: [
    { k: '缺失', type: 'info' },
    { k: '改善說明', type: 'textarea', req: true },
    { k: '照片', type: 'photos', req: true }] },

  incident: { title: '異常通報', color: CFG.COLOR.orange, roles: null, fields: [
    { k: '類型', type: 'select', req: true, opt: ['墜落風險', '物體飛落', '感電', '倒塌崩塌', '火災', '機具異常', '環境污染', '其他'] },
    { k: '緊急度', type: 'select', req: true, opt: ['一般', '緊急（立即危害）'] },
    { k: '位置', type: 'text', req: true, ph: '例：B2 北側樓梯口' },
    { k: '描述', type: 'textarea', req: true },
    { k: '照片', type: 'photos' }] },

  order: { title: '材料叫料', color: CFG.COLOR.teal, roles: CFG.STAFF_ROLES, fields: [
    { k: '材料', type: 'select', req: true, opt: ['預拌混凝土', '鋼筋', '模板', '水泥砂漿', '其他'] },
    { k: '規格', type: 'text', req: true, ph: '例：280 kgf/cm²、坍度 15±3cm' },
    { k: '數量', type: 'number', req: true },
    { k: '單位', type: 'select', req: true, opt: ['m³', '噸', '支', '片', '包', '式'] },
    { k: '需求時間', type: 'datetime', req: true },
    { k: '位置', type: 'text', req: true, ph: '例：3F 版' },
    { k: '供應商', type: 'text' },
    { k: '備註', type: 'textarea', ph: '泵浦車、澆置順序等' }] },

  pour: { title: '混凝土澆置紀錄', color: CFG.COLOR.teal, roles: CFG.STAFF_ROLES, fields: [
    { k: '叫料單號', type: 'select', req: true, opt: u => rows_('叫料').filter(r => r['工地代碼'] === u['工地代碼'] && r['材料'] === '預拌混凝土' && r['狀態'] !== '完成').map(r => r['單號'] + '｜' + r['位置']).slice(-15) },
    { k: '車次', type: 'number', req: true },
    { k: '到場時間', type: 'datetime', req: true, def: 'now' },
    { k: '坍度cm', type: 'number', req: true },
    { k: '溫度', type: 'number', ph: '°C' },
    { k: '試體組數', type: 'number' },
    { k: '照片', type: 'photos' }] },

  equip: { title: '機具預約', color: CFG.COLOR.teal, roles: ['管理者', '工程師', '工安', '材料', '協力廠商'], fields: [
    { k: '機具', type: 'select', req: true, opt: u => rows_('機具').filter(r => r['工地代碼'] === u['工地代碼']).map(r => r['機具編號'] + ' ' + r['名稱']) },
    { k: '日期', type: 'date', req: true },
    { k: '時段', type: 'select', req: true, opt: ['上午', '下午', '全天'] },
    { k: '用途', type: 'text', req: true }] },

  repair: { title: '報修申請', color: CFG.COLOR.pink, roles: ['業主', '管理者'], fields: [
    { k: '戶別', type: 'text', req: true, def: 'unit' },
    { k: '位置', type: 'text', req: true, ph: '例：主臥浴室' },
    { k: '類別', type: 'select', req: true, opt: ['漏水滲水', '裂縫', '門窗', '水電', '磁磚地坪', '油漆', '其他'] },
    { k: '描述', type: 'textarea', req: true },
    { k: '方便時段', type: 'text', ph: '例：平日晚上、週六上午' },
    { k: '照片', type: 'photos', req: true }] },

  change: { title: '客變申請', color: CFG.COLOR.pink, roles: ['業主', '管理者'], fields: [
    { k: '戶別', type: 'text', req: true, def: 'unit' },
    { k: '內容', type: 'textarea', req: true, ph: '例：主臥增設插座 2 處、取消廚房上櫃' },
    { k: '照片', type: 'photos', ph: '可上傳手繪示意圖' }] }
};

function uniq_(a) { return Array.from(new Set(a.filter(String))); }
function contractorList_(site) { return uniq_(siteUsers_(site, ['協力廠商']).map(u => u['公司'])).concat(['（其他）']); }
function checkTemplates_() {
  const m = {};
  rows_('檢查表範本').forEach(r => { (m[r['類型']] = m[r['類型']] || []).push({ no: r['序號'], item: r['項目'], std: r['標準'] }); });
  return m;
}

/** 回覆一張「開啟表單」卡片 */
function formCard_(uid, f, id) {
  const F = FORMS[f];
  if (!F) return '找不到此功能';
  const user = getUser_(uid);
  if (F.roles && user && F.roles.indexOf(user['角色']) < 0) return '此功能僅開放給：' + F.roles.join('、');
  return card_(F.title, [id ? '案件：' + id : '請點下方按鈕開啟表單填寫。', '連結 ' + CFG.LINK_TTL_MIN + ' 分鐘內有效。'],
    [uriBtn_('開啟' + F.title, formUrl_(uid, f, id))], F.color);
}

/* ---------- 網頁 ---------- */
function doGet(e) {
  const p = e.parameter || {};
  try {
    verify_(p);
    const F = FORMS[p.f];
    if (!F) throw new Error('找不到表單');
    const user = getUser_(p.u);
    if (p.f !== 'register' && !user) throw new Error('請先完成註冊');
    const u = user || {};
    let wx = null;   // 日報才查天氣，且只查一次
    const wxd = () => {
      if (!wx) { try { wx = dailyWeatherDefaults_(getSite_(u['工地代碼'])); } catch (e) { log_('WX_ERR', p.u, e.stack || e); wx = { am: '', pm: '', info: '天氣預報暫時無法取得。' }; } }
      return wx;
    };
    const fields = F.fields.map(fd => {
      const o = Object.assign({}, fd);
      if (typeof fd.opt === 'function') o.opt = fd.opt(u);
      if (typeof fd.items === 'function') o.items = fd.items(u);
      if (fd.def === 'today') o.def = today_();
      if (fd.def === 'now') o.def = fmt_(new Date(), "yyyy-MM-dd'T'HH:mm");
      if (fd.def === 'unit') o.def = u['戶別'] || '';
      if (fd.def === 'wxam') o.def = wxd().am;
      if (fd.def === 'wxpm') o.def = wxd().pm;
      if (fd.type === 'info') o.def = fd.def === 'wxinfo' ? wxd().info : infoText_(p.f, p.i);
      return o;
    });
    const t = HtmlService.createTemplateFromFile('Form');
    t.data = JSON.stringify({ p: p, title: F.title, color: F.color, fields: fields, who: u['姓名'] || '' });
    return t.evaluate().setTitle(F.title).addMetaTag('viewport', 'width=device-width, initial-scale=1');
  } catch (err) {
    return HtmlService.createHtmlOutput('<meta name="viewport" content="width=device-width,initial-scale=1"><div style="font:18px sans-serif;padding:32px">⚠ ' + err.message + '</div>');
  }
}
function infoText_(f, id) {
  if (f === 'fix') {
    const d = findOne_('缺失', '缺失編號', id);
    if (d) return id + '\n位置：' + d['位置'] + '\n項目：' + d['項目'] + '\n說明：' + d['說明'] + '\n期限：' + fmt_(d['期限'], 'MM/dd');
  }
  return id || '';
}

/** 前端 google.script.run 呼叫 */
function submitForm(p, data) {
  try {
    verify_(p);
    const user = getUser_(p.u);
    if (p.f !== 'register' && !user) throw new Error('請先完成註冊');
    const F = FORMS[p.f];
    if (F.roles && user && F.roles.indexOf(user['角色']) < 0) throw new Error('沒有權限');
    F.fields.forEach(fd => { if (fd.req && fd.type !== 'info' && fd.type !== 'checks' && (data[fd.k] === undefined || data[fd.k] === '' || (Array.isArray(data[fd.k]) && !data[fd.k].length))) throw new Error('請填寫：' + fd.k); });
    const handler = { register: onRegister_, daily: onDaily_, inspect: onInspect_, fix: onFix_, incident: onIncident_,
      order: onOrder_, pour: onPour_, equip: onEquip_, repair: onRepair_, change: onChange_ }[p.f];
    const msg = handler(user, data, p);
    return { ok: true, msg: msg };
  } catch (err) {
    log_('FORM_ERR', p && p.u, err.stack || err);
    return { ok: false, msg: err.message };
  }
}
