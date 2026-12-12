/** 排程與試算表觸發：推播會消耗每月則數，請依方案斟酌開啟 */

function activeSites_() { return rows_('工地').filter(s => s['啟用'] !== false && s['啟用'] !== 'N'); }
function fieldIds_(site) { return idsOf_(siteUsers_(site, ['管理者', '工程師', '工安', '材料', '協力廠商'])); }

/** 每日 07:00 工具箱會議與危害告知（ENABLE_MORNING_PUSH=1 才發送） */
function morningBriefing() {
  if (prop_('ENABLE_MORNING_PUSH') !== '1') return;
  const day = today_();
  if ([0].indexOf(new Date().getDay()) >= 0) return;     // 週日不發
  activeSites_().forEach(s => {
    const hz = rows_('危害告知').filter(r => fmt_(r['日期'], 'yyyy-MM-dd') === day && r['工地代碼'] === s['工地代碼']).map(r => '▶ ' + r['內容']);
    let wx = [];
    try { wx = weatherBrief_(s); } catch (e) { log_('WX_ERR', '', e.stack || e); }   // 天氣失敗不影響推播
    multicast_(fieldIds_(s['工地代碼']), card_('早安！' + s['工地名稱'] + ' 工具箱會議',
      (hz.length ? ['今日危害告知：'].concat(hz) : ['今日請落實個人防護具與高處作業安全帶掛勾。']).concat(['請於開工前完成簽到。'], wx),
      [postBtn_('簽到', 'a=signin', '簽到')], CFG.COLOR.orange));
  });
}

/** 每小時：中央氣象署天氣特報（豪雨、大雨、強風、低溫等），依工地縣市推播，同一特報只發一次 */
function weatherCheck() {
  const key = prop_('CWA_KEY');
  if (!key) return;
  const sites = activeSites_().filter(s => s['縣市']);
  const counties = uniq_(sites.map(s => String(s['縣市']).replace('台', '臺')));
  if (!counties.length) return;
  const url = 'https://opendata.cwa.gov.tw/api/v1/rest/datastore/W-C0033-001?Authorization=' + key +
    '&locationName=' + counties.map(encodeURIComponent).join(',');
  const res = UrlFetchApp.fetch(url, { muteHttpExceptions: true });
  if (res.getResponseCode() !== 200) return log_('CWA_ERR', '', res.getContentText().slice(0, 500));
  const locs = (((JSON.parse(res.getContentText()) || {}).records || {}).location) || [];
  const sent = JSON.parse(prop_('CWA_SENT') || '{}');
  const keep = {};
  locs.forEach(loc => {
    const hazards = ((loc.hazardConditions || {}).hazards) || [];
    hazards.forEach(h => {
      const info = h.info || {}, vt = h.validTime || {};
      const title = (info.phenomena || '') + (info.significance || '');
      const sig = loc.locationName + '|' + title + '|' + vt.startTime;
      keep[sig] = 1;
      if (sent[sig]) return;
      sites.filter(s => String(s['縣市']).replace('台', '臺') === loc.locationName).forEach(s => {
        multicast_(fieldIds_(s['工地代碼']), card_('⚠ ' + loc.locationName + ' ' + title, [
          ['工地', s['工地名稱']], ['期間', String(vt.startTime || '').slice(5, 16) + ' ~ ' + String(vt.endTime || '').slice(5, 16)],
          safetyAdvice_(info.phenomena)], null, CFG.COLOR.red));
      });
    });
  });
  setProp_('CWA_SENT', JSON.stringify(keep));
}
function safetyAdvice_(p) {
  p = String(p || '');
  if (/雨/.test(p)) return '請完成開挖面覆蓋、抽水機待命、檢查擋土支撐與排水溝，雨勢過大時停止開挖與吊掛作業。';
  if (/風/.test(p)) return '請固定施工架帆布與輕質材料，風速過大時停止高處作業與吊掛作業。';
  if (/溫|熱/.test(p)) return '請落實高氣溫戶外作業熱危害預防：補水、遮蔭、調整作業時間。';
  if (/颱/.test(p)) return '請啟動防颱檢查表：塔吊回轉、施工架加固、材料綑紮、排水與發電機備妥。';
  return '請工地主管評估是否調整作業。';
}

/** 每日 08:00：機具保養／檢查到期、逾期缺失提醒 */
function dailyReminders() {
  const soon = new Date(Date.now() + 3 * 864e5);
  rows_('機具').forEach(r => {
    ['下次保養日', '檢查到期日'].forEach(k => {
      if (r[k] && new Date(r[k]) <= soon) push_(r['負責人userId'], '🔧 ' + r['機具編號'] + ' ' + r['名稱'] + ' ' + k + '：' + fmt_(r[k], 'MM/dd') + '，請安排辦理。');
    });
  });
  const overdue = rows_('缺失').filter(r => r['狀態'] === '待改善' && r['期限'] && new Date(r['期限']) < new Date());
  const byKey = {};
  overdue.forEach(r => { const k = r['工地代碼'] + '|' + r['責任廠商']; (byKey[k] = byKey[k] || []).push(r); });
  Object.keys(byKey).forEach(k => {
    const [site, co] = k.split('|');
    const list = byKey[k];
    multicast_(idsOf_(siteUsers_(site, ['協力廠商']).filter(u => u['公司'] === co)),
      card_('逾期缺失 ' + list.length + ' 件', list.slice(0, 8).map(r => [r['缺失編號'], r['位置'] + ' ' + r['項目']]), [postBtn_('查看並回報', 'a=myfix')], CFG.COLOR.red));
  });
}

/** 每日 17:00：工程師尚未填日報提醒 */
function dailyReportReminder() {
  const day = today_();
  activeSites_().forEach(s => {
    const done = rows_('日報').some(r => r['工地代碼'] === s['工地代碼'] && fmt_(r['日期'], 'yyyy-MM-dd') === day);
    if (!done) multicast_(idsOf_(siteUsers_(s['工地代碼'], ['工程師'])), card_('今日日報尚未填寫', [s['工地名稱']], [postBtn_('填寫日報', 'a=form&f=daily')], CFG.COLOR.blue));
  });
}

/** 可安裝的「編輯時」觸發：管理人員在試算表改「狀態」欄，自動通知申請人 */
function onEditInstalled(e) {
  const s = e.range.getSheet();
  const name = s.getName();
  const idCol = CFG.NOTIFY_ON_STATUS[name];
  if (!idCol || e.range.getRow() < 2 || e.range.getNumRows() > 1) return;
  const h = header_(s);
  if (h[e.range.getColumn() - 1] !== '狀態') return;
  const row = s.getRange(e.range.getRow(), 1, 1, h.length).getValues()[0];
  const rec = {}; h.forEach((k, i) => { rec[k] = row[i]; });
  if (!rec.userId) return;
  const extra = name === '叫料' && String(e.value) === '到場' && rec['材料'] === '預拌混凝土'
    ? [card_('預拌車已到場', ['請記錄坍度與試體取樣。'], [postBtn_('填寫澆置紀錄', 'a=form&f=pour')], CFG.COLOR.teal)] : [];
  push_(rec.userId, ['您的' + name + ' ' + rec[idCol] + ' 狀態更新為：「' + e.value + '」'].concat(extra));
}

/** 試算表選單：發送尚未發送的進度公告給該工地業主 */
function sendProgress() {
  let n = 0;
  rows_('進度公告').filter(r => !r['已發送']).forEach(r => {
    const ids = idsOf_(siteUsers_(r['工地代碼'], ['業主']));
    multicast_(ids, card_('【工程進度】' + r['標題'], [['日期', fmt_(r['日期'], 'yyyy/MM/dd')], ['累計', r['累計進度'] + '%'], String(r['內容'])], null, CFG.COLOR.pink));
    update_('進度公告', r._row, { '已發送': fmt_(new Date()) + '（' + ids.length + '人）' });
    n += ids.length;
  });
  SpreadsheetApp.getUi().alert('已發送，共 ' + n + ' 則推播。');
}
