/** 各應用情境的處理邏輯 */

/* ===== 註冊綁定 ===== */
function onRegister_(_, d, p) {
  const site = getSite_(String(d['工地代碼']).trim());
  if (!site || site['啟用'] === false || site['啟用'] === 'N') throw new Error('工地代碼不存在或未啟用');
  const pass = d['角色'] === '業主' ? site['業主密碼'] : site['員工密碼'];
  if (String(d['註冊密碼']).trim() !== String(pass)) throw new Error('註冊密碼錯誤');
  if (d['角色'] === '業主' && !d['戶別']) throw new Error('業主請填寫戶別');
  const uid = p.u;
  const rec = { userId: uid, 'LINE名稱': profile_(uid).displayName || '', '姓名': d['姓名'], '電話': d['電話'], '公司': d['公司'],
    '角色': d['角色'], '工地代碼': site['工地代碼'], '戶別': d['戶別'] || '', '註冊時間': now_(), '狀態': '啟用' };
  const old = findOne_('使用者', 'userId', uid);
  if (old) { if (old['角色'] === '管理者') rec['角色'] = '管理者'; update_('使用者', old._row, rec); }
  else append_('使用者', rec);
  linkMenu_(uid, CFG.MENU_BY_ROLE[rec['角色']]);
  push_(uid, card_('註冊完成', [['工地', site['工地名稱']], ['身分', rec['角色']], ['姓名', rec['姓名']], '下方選單已切換為您的專屬功能。']));
  return '註冊完成！請回到 LINE 使用下方選單。';
}

/* ===== 應用一：工地日報 ===== */
function onDaily_(u, d) {
  const id = nextId_('DR');
  const site = u['工地代碼'];
  append_('日報', { '編號': id, '建立時間': now_(), '工地代碼': site, userId: u.userId, '填報人': u['姓名'], '日期': d['日期'],
    '天氣上午': d['天氣上午'], '天氣下午': d['天氣下午'], '出工': d['出工'], '機具': d['機具'], '完成項目': d['完成項目'],
    '明日預定': d['明日預定'], '備註': d['備註'], '照片': savePhotos_(d['照片'], site, '日報', id) });
  return '日報 ' + id + ' 已送出，已寫入雲端試算表。';
}

/* ===== 應用二：自主檢查與缺失追蹤 ===== */
function onInspect_(u, d) {
  const id = nextId_('QC');
  const site = u['工地代碼'];
  const res = d['結果'] || {};
  const tpl = checkTemplates_()[d['類型']] || [];
  const ng = tpl.filter(t => res[t.no] && res[t.no].r === 'ng');
  const unchecked = tpl.filter(t => !res[t.no]);
  if (unchecked.length) throw new Error('尚有 ' + unchecked.length + ' 項未勾選');
  const photos = savePhotos_(d['照片'], site, '自主檢查', id);
  append_('自主檢查', { '編號': id, '建立時間': now_(), '工地代碼': site, userId: u.userId, '檢查人': u['姓名'], '類型': d['類型'],
    '位置': d['位置'], '協力廠商': d['協力廠商'], '結果': JSON.stringify(res), '不合格數': ng.length, '照片': photos });
  const due = new Date(Date.now() + CFG.DEFECT_DAYS * 864e5);
  const cards = ng.map(t => {
    const did = nextId_('D');
    append_('缺失', { '缺失編號': did, '檢查編號': id, '工地代碼': site, '位置': d['位置'], '項目': t.item, '說明': res[t.no].note || t.std,
      '責任廠商': d['協力廠商'], '開立人userId': u.userId, '開立時間': now_(), '期限': due, '狀態': '待改善' });
    return card_('缺失通知 ' + did, [['位置', d['位置']], ['項目', t.item], ['說明', res[t.no].note || t.std], ['期限', fmt_(due, 'MM/dd')]],
      [postBtn_('回報改善', 'a=form&f=fix&id=' + did)], CFG.COLOR.red);
  });
  if (cards.length) {
    const to = idsOf_(siteUsers_(site, ['協力廠商']).filter(x => x['公司'] === d['協力廠商']));
    for (let i = 0; i < cards.length; i += 10) multicast_(to, carousel_('自主檢查缺失通知', cards.slice(i, i + 10)));
  }
  return '檢查 ' + id + ' 已送出。' + (ng.length ? '不合格 ' + ng.length + ' 項，已通知 ' + d['協力廠商'] + '。' : '全部合格。');
}

function onFix_(u, d, p) {
  const r = findOne_('缺失', '缺失編號', p.i);
  if (!r) throw new Error('找不到缺失 ' + p.i);
  if (r['狀態'] === '已結案') throw new Error('此缺失已結案');
  update_('缺失', r._row, { '狀態': '待複查', '改善說明': d['改善說明'], '改善照片': savePhotos_(d['照片'], r['工地代碼'], '缺失改善', p.i), '改善時間': now_() });
  push_(r['開立人userId'], card_('缺失待複查 ' + p.i, [['位置', r['位置']], ['項目', r['項目']], ['改善', d['改善說明']], ['回報', u['公司'] + ' ' + u['姓名']]],
    [postBtn_('確認結案', 'a=review&ok=1&id=' + p.i, '確認結案 ' + p.i), postBtn_('退回重改', 'a=review&ok=0&id=' + p.i, '退回 ' + p.i)], CFG.COLOR.purple));
  return '已回報改善，等待工程師複查。';
}

function defectReview_(u, id, ok) {
  const r = findOne_('缺失', '缺失編號', id);
  if (!r) return '找不到 ' + id;
  if (r['狀態'] !== '待複查') return id + ' 目前狀態為「' + r['狀態'] + '」，無需複查。';
  update_('缺失', r._row, ok ? { '狀態': '已結案', '結案時間': now_() } : { '狀態': '待改善' });
  const to = idsOf_(siteUsers_(r['工地代碼'], ['協力廠商']).filter(x => x['公司'] === r['責任廠商']));
  multicast_(to, ok ? '✅ 缺失 ' + id + '（' + r['項目'] + '）已複查結案，謝謝配合！'
    : card_('缺失退回 ' + id, [['項目', r['項目']], '複查未通過，請再次改善後回報。'], [postBtn_('回報改善', 'a=form&f=fix&id=' + id)], CFG.COLOR.red));
  return ok ? id + ' 已結案。' : id + ' 已退回並通知廠商。';
}

function myDefectsMsg_(u) {
  const list = rows_('缺失').filter(r => r['工地代碼'] === u['工地代碼'] && r['責任廠商'] === u['公司'] && r['狀態'] === '待改善');
  if (!list.length) return '目前沒有待改善的缺失 👍';
  return carousel_('待改善缺失', list.slice(0, 10).map(r => card_(r['缺失編號'],
    [['位置', r['位置']], ['項目', r['項目']], ['說明', r['說明']], ['期限', fmt_(r['期限'], 'MM/dd')]],
    [postBtn_('回報改善', 'a=form&f=fix&id=' + r['缺失編號'])], new Date(r['期限']) < new Date() ? CFG.COLOR.red : CFG.COLOR.purple)));
}

/* ===== 應用三：職業安全 ===== */
function onIncident_(u, d) {
  const id = nextId_('S');
  const site = u['工地代碼'];
  const urgent = String(d['緊急度']).indexOf('緊急') === 0;
  append_('通報', { '案號': id, '建立時間': now_(), '工地代碼': site, userId: u.userId, '通報人': u['公司'] + ' ' + u['姓名'], '類型': d['類型'],
    '位置': d['位置'], '緊急度': d['緊急度'], '描述': d['描述'], '照片': savePhotos_(d['照片'], site, '異常通報', id), '狀態': '待處理' });
  multicast_(idsOf_(siteUsers_(site, ['工安', '管理者'].concat(urgent ? ['工程師'] : []))),
    card_((urgent ? '🚨 緊急通報 ' : '異常通報 ') + id, [['類型', d['類型']], ['位置', d['位置']], ['描述', d['描述']], ['通報人', u['公司'] + ' ' + u['姓名']]],
      [postBtn_('我來處理', 'a=take&id=' + id, '我來處理 ' + id), postBtn_('已改善結案', 'a=iclose&id=' + id, '結案 ' + id)], urgent ? CFG.COLOR.red : CFG.COLOR.orange));
  return '通報 ' + id + ' 已送出，工安人員已收到通知。';
}
function incidentTake_(u, id) {
  const r = findOne_('通報', '案號', id);
  if (!r) return '找不到 ' + id;
  if (r['狀態'] !== '待處理') return id + ' 已由 ' + r['處理人'] + ' 處理中';
  update_('通報', r._row, { '狀態': '處理中', '處理人': u['姓名'], '處理時間': now_() });
  push_(r.userId, '您通報的 ' + id + ' 已由 ' + u['姓名'] + ' 接手處理。');
  return '已登記由您處理 ' + id;
}
function incidentClose_(u, id) {
  const r = findOne_('通報', '案號', id);
  if (!r) return '找不到 ' + id;
  update_('通報', r._row, { '狀態': '已結案', '處理人': r['處理人'] || u['姓名'], '處理時間': now_() });
  push_(r.userId, '✅ 您通報的 ' + id + '（' + r['類型'] + '）已改善結案，謝謝您的通報！');
  return id + ' 已結案';
}
function signIn_(u) {
  const day = today_();
  if (rows_('簽到').some(r => fmt_(r['日期'], 'yyyy-MM-dd') === day && r.userId === u.userId)) return '您今天已經簽到過了 👍';
  append_('簽到', { '日期': day, '工地代碼': u['工地代碼'], userId: u.userId, '姓名': u['姓名'], '公司': u['公司'], '時間': fmt_(new Date(), 'HH:mm') });
  const hz = rows_('危害告知').filter(r => fmt_(r['日期'], 'yyyy-MM-dd') === day && r['工地代碼'] === u['工地代碼']).map(r => '▶ ' + r['內容']);
  return card_('簽到完成 ' + fmt_(new Date(), 'HH:mm'), hz.length ? ['今日危害告知：'].concat(hz) : ['今日請落實個人防護具：安全帽、安全帶、安全鞋。'], null, CFG.COLOR.orange);
}

/* ===== 應用四：材料與機具 ===== */
function onOrder_(u, d) {
  const id = nextId_('M');
  const site = u['工地代碼'];
  const need = fmt_(new Date(d['需求時間']), 'yyyy/MM/dd HH:mm');
  append_('叫料', { '單號': id, '建立時間': now_(), '工地代碼': site, userId: u.userId, '申請人': u['姓名'], '材料': d['材料'], '規格': d['規格'],
    '數量': d['數量'], '單位': d['單位'], '需求時間': need, '位置': d['位置'], '供應商': d['供應商'], '備註': d['備註'], '狀態': '待確認' });
  multicast_(idsOf_(siteUsers_(site, ['材料', '管理者'])), card_('叫料申請 ' + id,
    [['材料', d['材料'] + ' ' + d['規格']], ['數量', d['數量'] + ' ' + d['單位']], ['需求', need], ['位置', d['位置']], ['申請', u['姓名']],
      '請於試算表「叫料」更新狀態（已訂料／出車／到場／完成），系統會自動通知申請人。'], null, CFG.COLOR.teal));
  return '叫料單 ' + id + ' 已送出。';
}
function onPour_(u, d) {
  const id = nextId_('P');
  const site = u['工地代碼'];
  append_('澆置紀錄', { '編號': id, '建立時間': now_(), '工地代碼': site, userId: u.userId, '叫料單號': String(d['叫料單號']).split('｜')[0], '車次': d['車次'],
    '到場時間': d['到場時間'], '坍度cm': d['坍度cm'], '溫度': d['溫度'], '試體組數': d['試體組數'], '照片': savePhotos_(d['照片'], site, '澆置', id) });
  return '第 ' + d['車次'] + ' 車澆置紀錄已存檔（' + id + '）。';
}
function onEquip_(u, d) {
  const id = nextId_('E');
  const site = u['工地代碼'];
  const day = d['日期'];
  const clash = rows_('機具預約').filter(r => r['工地代碼'] === site && r['機具'] === d['機具'] && fmt_(r['日期'], 'yyyy-MM-dd') === day && r['狀態'] !== '取消'
    && (r['時段'] === '全天' || d['時段'] === '全天' || r['時段'] === d['時段']));
  if (clash.length) throw new Error('該時段已被 ' + clash[0]['申請人'] + ' 預約（' + clash[0]['單號'] + '）');
  append_('機具預約', { '單號': id, '建立時間': now_(), '工地代碼': site, userId: u.userId, '申請人': u['公司'] + ' ' + u['姓名'], '機具': d['機具'], '日期': day, '時段': d['時段'], '用途': d['用途'], '狀態': '已預約' });
  multicast_(idsOf_(siteUsers_(site, ['材料'])), '機具預約 ' + id + '：' + d['機具'] + ' ' + day + ' ' + d['時段'] + '（' + u['公司'] + ' ' + u['姓名'] + '）');
  return '機具預約 ' + id + ' 完成：' + d['機具'] + ' ' + day + ' ' + d['時段'];
}

/* ===== 應用五：業主與住戶 ===== */
function onRepair_(u, d) {
  const id = nextId_('R');
  const site = u['工地代碼'];
  append_('報修', { '單號': id, '建立時間': now_(), '工地代碼': site, userId: u.userId, '姓名': u['姓名'], '電話': u['電話'], '戶別': d['戶別'],
    '位置': d['位置'], '類別': d['類別'], '描述': d['描述'], '方便時段': d['方便時段'], '照片': savePhotos_(d['照片'], site, '報修', id), '狀態': '已受理' });
  multicast_(idsOf_(siteUsers_(site, ['管理者'])), card_('報修 ' + id, [['戶別', d['戶別']], ['位置', d['位置']], ['類別', d['類別']], ['描述', d['描述']], ['聯絡', u['姓名'] + ' ' + u['電話']]], null, CFG.COLOR.pink));
  return '報修單 ' + id + ' 已受理，專人將與您聯繫。可在 LINE 輸入單號查詢進度。';
}
function onChange_(u, d) {
  const id = nextId_('C');
  const site = u['工地代碼'];
  append_('客變', { '單號': id, '建立時間': now_(), '工地代碼': site, userId: u.userId, '姓名': u['姓名'], '戶別': d['戶別'], '內容': d['內容'],
    '照片': savePhotos_(d['照片'], site, '客變', id), '狀態': '已受理' });
  multicast_(idsOf_(siteUsers_(site, ['管理者'])), '客變申請 ' + id + '：' + d['戶別'] + '\n' + d['內容']);
  return '客變申請 ' + id + ' 已受理，將由客服人員評估後回覆報價。';
}
function progressMsg_(u) {
  const list = rows_('進度公告').filter(r => r['工地代碼'] === u['工地代碼']);
  if (!list.length) return '目前尚無進度公告。';
  const r = list[list.length - 1];
  return card_('【工程進度】' + r['標題'], [['日期', fmt_(r['日期'], 'yyyy/MM/dd')], ['累計', r['累計進度'] + '%'], String(r['內容'])], null, CFG.COLOR.pink);
}
function myCasesMsg_(u) {
  const list = rows_('報修').filter(r => r.userId === u.userId).map(r => [r['單號'], r['類別'] + '｜' + r['狀態']])
    .concat(rows_('客變').filter(r => r.userId === u.userId).map(r => [r['單號'], '客變｜' + r['狀態']]));
  return card_('我的案件', list.length ? list.slice(-10) : ['目前沒有申請中的案件。'], null, CFG.COLOR.pink);
}

/* ===== 查詢與待辦 ===== */
function caseLookupMsg_(u, id) {
  const map = { S: ['通報', '案號'], M: ['叫料', '單號'], E: ['機具預約', '單號'], R: ['報修', '單號'], C: ['客變', '單號'], D: ['缺失', '缺失編號'], DR: ['日報', '編號'], QC: ['自主檢查', '編號'] };
  const m = map[id.split('-')[0]];
  if (!m) return '無法辨識編號 ' + id;
  const r = findOne_(m[0], m[1], id);
  if (!r || (r['工地代碼'] !== u['工地代碼'])) return '找不到 ' + id;
  if (u['角色'] === '業主' && r.userId !== u.userId) return '找不到 ' + id;
  const show = Object.keys(r).filter(k => ['_row', 'userId', '開立人userId', '照片', '改善照片', '結果'].indexOf(k) < 0 && r[k] !== '')
    .map(k => [k, r[k] instanceof Date ? fmt_(r[k]) : r[k]]);
  return card_(m[0] + ' ' + id, show.slice(0, 12));
}
function todoMsg_(u) {
  const site = u['工地代碼'];
  const dRev = rows_('缺失').filter(r => r['工地代碼'] === site && r['狀態'] === '待複查' && r['開立人userId'] === u.userId);
  const dOpen = rows_('缺失').filter(r => r['工地代碼'] === site && r['狀態'] === '待改善');
  const inc = rows_('通報').filter(r => r['工地代碼'] === site && r['狀態'] !== '已結案');
  const ord = rows_('叫料').filter(r => r['工地代碼'] === site && r['狀態'] !== '完成');
  const daily = rows_('日報').some(r => r['工地代碼'] === site && fmt_(r['日期'], 'yyyy-MM-dd') === today_());
  const btns = dRev.slice(0, 2).map(r => postBtn_('複查 ' + r['缺失編號'], 'a=review&ok=1&id=' + r['缺失編號'], '確認結案 ' + r['缺失編號']));
  return card_('我的待辦', [['待複查', dRev.length + ' 件'], ['待改善', dOpen.length + ' 件（全工地）'], ['未結通報', inc.length + ' 件'], ['叫料進行中', ord.length + ' 件'], ['今日日報', daily ? '已填' : '尚未填寫']],
    btns.concat(daily ? [] : [postBtn_('填寫日報', 'a=form&f=daily')]), CFG.COLOR.blue);
}
