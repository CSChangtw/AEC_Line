/**
 * 天氣預報（Open-Meteo）：早晨推播附天氣、「天氣」查詢指令、日報天氣預填
 *
 * ・免費 API（api.open-meteo.com）僅限非商業使用，且每日 10,000 次以內。
 *   營造公司內部營運屬商業用途，正式上線請訂閱 Open-Meteo 方案，
 *   並在指令碼屬性設定 OPENMETEO_KEY，程式會自動改用 customer-api.open-meteo.com。
 * ・資料授權 CC BY 4.0：訊息中保留「天氣資料：Open-Meteo.com」標示。
 * ・工地位置：「工地」表有「緯度」「經度」就用精確座標，否則以「縣市」的概略位置代替。
 * ・特報（豪雨、強風等）仍由 Jobs.gs 的 weatherCheck 以中央氣象署資料推播。
 */
const WX_ATTR = '天氣資料：Open-Meteo.com（CC BY 4.0）';
const WX_CACHE_SEC = 1800;   // 同一工地 30 分鐘內共用一次查詢結果

// 各縣市政府所在地概略座標（工地未填經緯度時使用）
const COUNTY_LL = {
  '臺北市': [25.0375, 121.5637], '新北市': [25.0120, 121.4657], '基隆市': [25.1276, 121.7392], '桃園市': [24.9937, 121.3010],
  '新竹市': [24.8138, 120.9675], '新竹縣': [24.8387, 121.0177], '苗栗縣': [24.5602, 120.8214], '臺中市': [24.1477, 120.6736],
  '彰化縣': [24.0518, 120.5161], '南投縣': [23.9609, 120.9719], '雲林縣': [23.7092, 120.4313], '嘉義市': [23.4801, 120.4491],
  '嘉義縣': [23.4518, 120.2555], '臺南市': [22.9999, 120.2270], '高雄市': [22.6273, 120.3014], '屏東縣': [22.6727, 120.4880],
  '宜蘭縣': [24.7021, 121.7378], '花蓮縣': [23.9872, 121.6016], '臺東縣': [22.7583, 121.1444], '澎湖縣': [23.5711, 119.5793],
  '金門縣': [24.4321, 118.3171], '連江縣': [26.1580, 119.9516]
};

/** 工地座標：{lat, lon, exact}；找不到回傳 null */
function siteLatLon_(site) {
  if (!site) return null;
  const lat = Number(site['緯度']), lon = Number(site['經度']);
  if (site['緯度'] !== '' && site['經度'] !== '' && isFinite(lat) && isFinite(lon) && lat && lon) return { lat: lat, lon: lon, exact: true };
  const ll = COUNTY_LL[String(site['縣市'] || '').trim().replace(/^台/, '臺')];
  return ll ? { lat: ll[0], lon: ll[1], exact: false } : null;
}

/** 呼叫 Open-Meteo，回傳 { days:[…], hours:[…], exact } 或 null（失敗時記錄 WX_ERR，不中斷主流程） */
function fetchForecast_(site) {
  const ll = siteLatLon_(site);
  if (!ll) return null;
  const cache = CacheService.getScriptCache();
  const ck = 'WX_' + ll.lat.toFixed(3) + '_' + ll.lon.toFixed(3);
  const hit = cache.get(ck);
  if (hit) return JSON.parse(hit);

  const key = prop_('OPENMETEO_KEY');
  const host = key ? 'https://customer-api.open-meteo.com' : 'https://api.open-meteo.com';
  const q = {
    latitude: ll.lat, longitude: ll.lon, timezone: CFG.TZ, forecast_days: 2, wind_speed_unit: 'ms',
    daily: 'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,precipitation_sum,wind_gusts_10m_max,uv_index_max',
    hourly: 'weather_code,temperature_2m,precipitation_probability,precipitation,wind_gusts_10m'
  };
  if (key) q.apikey = key;
  const url = host + '/v1/forecast?' + Object.keys(q).map(k => k + '=' + encodeURIComponent(q[k])).join('&');
  let res;
  try { res = UrlFetchApp.fetch(url, { muteHttpExceptions: true }); }
  catch (e) { log_('WX_ERR', '', e.message); return null; }
  if (res.getResponseCode() !== 200) { log_('WX_ERR', '', res.getResponseCode() + ' ' + res.getContentText().slice(0, 300)); return null; }

  const j = JSON.parse(res.getContentText());
  const d = j.daily || {}, h = j.hourly || {};
  const out = {
    exact: ll.exact,
    days: (d.time || []).map((t, i) => ({
      date: t, code: d.weather_code[i], tmax: d.temperature_2m_max[i], tmin: d.temperature_2m_min[i],
      pop: d.precipitation_probability_max[i], rain: d.precipitation_sum[i], gust: d.wind_gusts_10m_max[i], uv: d.uv_index_max[i] })),
    hours: (h.time || []).map((t, i) => ({
      time: t, code: h.weather_code[i], t: h.temperature_2m[i], pop: h.precipitation_probability[i],
      rain: h.precipitation[i], gust: h.wind_gusts_10m[i] }))
  };
  cache.put(ck, JSON.stringify(out), WX_CACHE_SEC);
  return out;
}

/* ---------- 天氣代碼（WMO）轉中文 ---------- */
function wmoText_(c) {
  const T = { 0: '晴', 1: '晴時多雲', 2: '多雲', 3: '陰', 45: '霧', 48: '霧', 51: '毛毛雨', 53: '毛毛雨', 55: '毛毛雨',
    56: '凍毛雨', 57: '凍毛雨', 61: '小雨', 63: '中雨', 65: '大雨', 66: '凍雨', 67: '凍雨', 71: '降雪', 73: '降雪', 75: '降雪', 77: '降雪',
    80: '短暫陣雨', 81: '陣雨', 82: '強陣雨', 85: '陣雪', 86: '陣雪', 95: '雷雨', 96: '雷雨伴冰雹', 99: '雷雨伴冰雹' };
  return T[c] || '—';
}
function isWet_(c) { return c >= 51; }
function num_(v, d) { return v === null || v === undefined || v === '' ? '—' : Number(v).toFixed(d === undefined ? 0 : d); }

/** 半天彙整（對應日報的 天氣上午／天氣下午 選項：晴、多雲、陰、雨、豪雨） */
function halfDay_(wx, date, h0, h1) {
  const hs = (wx.hours || []).filter(x => x.time.slice(0, 10) === date && Number(x.time.slice(11, 13)) >= h0 && Number(x.time.slice(11, 13)) < h1);
  if (!hs.length) return null;
  const rain = hs.reduce((a, x) => a + (Number(x.rain) || 0), 0);
  const wetHours = hs.filter(x => isWet_(x.code)).length;
  let label;
  if (rain >= 40) label = '豪雨';
  else if (rain >= 1 || wetHours >= 2) label = '雨';
  else {
    const lv = hs.map(x => (x.code <= 1 ? 0 : x.code === 2 ? 1 : 2));
    label = ['晴', '多雲', '陰'][Math.round(lv.reduce((a, b) => a + b, 0) / lv.length)];
  }
  const worst = hs.slice().sort((a, b) => b.code - a.code)[0].code;
  return {
    label: label, text: wmoText_(worst), rain: rain,
    pop: Math.max.apply(null, hs.map(x => Number(x.pop) || 0)),
    gust: Math.max.apply(null, hs.map(x => Number(x.gust) || 0)),
    tmin: Math.min.apply(null, hs.map(x => x.t)), tmax: Math.max.apply(null, hs.map(x => x.t))
  };
}

/** 依預報給工地作業建議 */
function workAdvice_(day) {
  const a = [];
  if (day.pop >= 70 || day.rain >= 10) a.push('降雨機率高：開挖面覆蓋、抽水機待命，混凝土澆置請評估調整或備妥帆布。');
  if (day.gust >= 10) a.push('最大陣風 ' + num_(day.gust, 1) + ' m/s：瞬間風速超過每秒 10 公尺應停止起重吊掛作業，施工架帆布與輕質材料加固。');
  if (day.tmax >= 33) a.push('高溫：補水、遮蔭、調整戶外作業時段，留意熱危害。');
  if (day.uv >= 8) a.push('紫外線過量級：戶外作業請做好防曬。');
  if (day.tmin <= 10) a.push('低溫：留意混凝土養護與人員保暖。');
  return a;
}

function dayLabel_(i) { return ['今天', '明天'][i] || ''; }
function daySummary_(day, i) {
  return dayLabel_(i) + ' ' + wmoText_(day.code) + '　' + num_(day.tmin) + '–' + num_(day.tmax) + '°C　降雨 ' + num_(day.pop) + '%';
}

/* ---------- 1. 早晨推播用：精簡天氣列 ---------- */
function weatherBrief_(site) {
  const wx = fetchForecast_(site);
  if (!wx || !wx.days.length) return [];
  const d = wx.days[0], am = halfDay_(wx, d.date, 6, 12), pm = halfDay_(wx, d.date, 12, 18);
  const lines = ['今日天氣：' + wmoText_(d.code) + '　' + num_(d.tmin) + '–' + num_(d.tmax) + '°C',
    ['上午／下午', (am ? am.label : '—') + '／' + (pm ? pm.label : '—')],
    ['降雨機率', num_(d.pop) + '%（雨量 ' + num_(d.rain, 1) + ' mm）'],
    ['最大陣風', num_(d.gust, 1) + ' m/s']];
  return lines.concat(workAdvice_(d).map(s => '▶ ' + s), [WX_ATTR]);
}

/* ---------- 2.「天氣」指令：回覆卡片（回覆訊息不計則數） ---------- */
function weatherMsg_(user) {
  const site = getSite_(user['工地代碼']);
  if (!site) return '找不到您的工地資料，請聯絡管理者。';
  if (!siteLatLon_(site)) return '「工地」表尚未設定「縣市」或「緯度／經度」，請聯絡管理者。';
  const wx = fetchForecast_(site);
  if (!wx || !wx.days.length) return '天氣資料暫時無法取得，請稍後再試。';

  const d0 = wx.days[0];
  const nowH = Number(fmt_(new Date(), 'H'));
  const today = d0.date;
  // 接下來 4 個每 3 小時時段
  const slots = wx.hours.filter(x => x.time >= today + 'T' + ('0' + nowH).slice(-2) + ':00')
    .filter(x => Number(x.time.slice(11, 13)) % 3 === 0).slice(0, 4)
    .map(x => [(x.time.slice(0, 10) === today ? '' : '明 ') + x.time.slice(11, 13) + ' 時',
      wmoText_(x.code) + '　' + num_(x.t) + '°C　降雨 ' + num_(x.pop) + '%']);
  const am = halfDay_(wx, today, 6, 12), pm = halfDay_(wx, today, 12, 18);
  const lines = [daySummary_(d0, 0),
    ['上午／下午', (am ? am.label : '—') + '／' + (pm ? pm.label : '—')],
    ['雨量', num_(d0.rain, 1) + ' mm'], ['最大陣風', num_(d0.gust, 1) + ' m/s'], ['紫外線', num_(d0.uv, 1)]]
    .concat(slots.length ? ['── 逐時預報 ──'].concat(slots) : [])
    .concat(wx.days[1] ? ['── ' + daySummary_(wx.days[1], 1)] : [])
    .concat(workAdvice_(d0).map(s => '▶ ' + s))
    .concat([(wx.exact ? '' : '位置：' + site['縣市'] + '概略位置。') + WX_ATTR]);
  return card_('天氣｜' + site['工地名稱'], lines, null, CFG.COLOR.blue);
}

/* ---------- 3. 日報預填：{ am, pm, info } ---------- */
function dailyWeatherDefaults_(site) {
  const wx = fetchForecast_(site);
  if (!wx || !wx.days.length) return { am: '', pm: '', info: '天氣預報暫時無法取得，請依實際天氣選擇。' };
  const d = wx.days[0], am = halfDay_(wx, d.date, 6, 12), pm = halfDay_(wx, d.date, 12, 18);
  return {
    am: am ? am.label : '', pm: pm ? pm.label : '',
    info: '今日預報：' + wmoText_(d.code) + ' ' + num_(d.tmin) + '–' + num_(d.tmax) + '°C，降雨機率 ' + num_(d.pop) + '%，最大陣風 ' + num_(d.gust, 1) + ' m/s。\n' +
      '天氣欄已依預報預填，請依現場實際天氣修改（停工請選「停工」）。\n' + WX_ATTR
  };
}

/** 試算表選單：測試天氣預報 */
function testWeather() {
  const s = activeSites_()[0];
  if (!s) return SpreadsheetApp.getUi().alert('「工地」表沒有啟用中的工地。');
  const wx = fetchForecast_(s);
  if (!wx) return SpreadsheetApp.getUi().alert('取得失敗，請查看「紀錄」表的 WX_ERR。');
  SpreadsheetApp.getUi().alert(s['工地名稱'] + (wx.exact ? '（工地座標）' : '（' + s['縣市'] + '概略位置）') + '\n\n' +
    weatherBrief_(s).map(l => Array.isArray(l) ? l[0] + '：' + l[1] : l).join('\n') +
    '\n\n' + (prop_('OPENMETEO_KEY') ? '使用商業方案（customer-api）' : '使用免費 API（僅限非商業使用）'));
}
