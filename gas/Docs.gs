/** 應用六：文件查詢與 AI 文件助理（Claude API） */

function searchDocs_(site, q) {
  const words = String(q).toLowerCase().split(/[\s,，、]+/).filter(String);
  if (!words.length) return [];
  return rows_('文件').filter(r => !r['工地代碼'] || r['工地代碼'] === site || r['工地代碼'] === '共用')
    .map(r => {
      const hay = [r['類別'], r['編號'], r['名稱'], r['關鍵字'], r['摘要']].join(' ').toLowerCase();
      return { r: r, s: words.reduce((a, w) => a + (hay.indexOf(w) >= 0 ? 1 : 0), 0) };
    })
    .filter(x => x.s === words.length)                       // 所有關鍵字都要命中
    .sort((a, b) => new Date(b.r['發行日']) - new Date(a.r['發行日']))
    .map(x => x.r).slice(0, 8);
}
function docSearchMsg_(u, q) {
  const hits = searchDocs_(u['工地代碼'], q);
  return hits.length ? docsCard_(q, hits) : '查無「' + q + '」相關文件。可改用「問 ' + q + '」請 AI 助理協助。';
}
function docsCard_(q, hits) {
  return carousel_('文件查詢：' + q, hits.map(r => card_(r['編號'] + ' ' + r['名稱'],
    [['類別', r['類別']], ['版次', r['版次']], ['發行', r['發行日'] ? fmt_(r['發行日'], 'yyyy/MM/dd') : ''], String(r['摘要'] || '').slice(0, 120)],
    r['連結'] ? [uriBtn_('開啟文件', r['連結'])] : null, CFG.COLOR.indigo)));
}

/**
 * AI 回覆：以試算表「文件」與「FAQ」為依據回答，並要求附出處。
 * 回覆 token 有時效，Claude 通常數秒內回覆；先顯示「輸入中」動畫。
 */
function aiReply_(replyToken, uid, u, question) {
  if (!prop_('ANTHROPIC_API_KEY')) return reply_(replyToken, 'AI 助理尚未啟用，請改用「查 關鍵字」查詢文件。');
  loading_(uid, 30);
  let answer;
  try { answer = askClaude_(u, question); }
  catch (err) { log_('AI_ERR', uid, err.stack || err); answer = 'AI 助理暫時無法回覆，請稍後再試，或改用「查 關鍵字」。'; }
  log_('AI', uid, 'Q: ' + question + '\nA: ' + answer);
  reply_(replyToken, answer);
}

function askClaude_(u, question) {
  const site = u['工地代碼'];
  const docs = rows_('文件').filter(r => !r['工地代碼'] || r['工地代碼'] === site || r['工地代碼'] === '共用')
    .map(r => '[' + r['編號'] + ' ' + r['名稱'] + ' ' + r['版次'] + '（' + (r['發行日'] ? fmt_(r['發行日'], 'yyyy/MM/dd') : '') + '）] ' + r['類別'] + '｜' + r['摘要']);
  const faq = rows_('FAQ').filter(r => !r['工地代碼'] || r['工地代碼'] === site || r['工地代碼'] === '共用')
    .map(r => 'Q：' + r['問題'] + '\nA：' + r['答案'] + '\n出處：' + r['出處']);
  const audience = u['角色'] === '業主' ? '提問者是建案業主（非工程專業），請用淺白用語，涉及工程判斷時請建議聯絡客服。' : '提問者是工地人員（' + u['角色'] + '）。';

  const system = [
    '你是營建工地的 LINE 文件助理，使用繁體中文（台灣用語）回答。',
    audience,
    '只能依據下方「文件清單」與「常見問答」的內容回答，每個答案最後要附上出處（文件編號、名稱與版次，或 FAQ 的出處）。',
    '資料中找不到答案時，直接說明查無資料，並建議聯絡工地工程師；不要自行推測規範數值或安全規定。',
    '涉及結構安全、勞安法規或契約責任時，提醒以正式核定文件與監造指示為準。',
    '回答控制在 200 字以內，不使用 Markdown 標題或表格（LINE 不會排版），可用「▶」條列。',
    '',
    '＜文件清單＞', docs.join('\n') || '（無）',
    '',
    '＜常見問答＞', faq.join('\n\n') || '（無）'
  ].join('\n');

  const res = UrlFetchApp.fetch('https://api.anthropic.com/v1/messages', {
    method: 'post',
    contentType: 'application/json',
    headers: {
      'x-api-key': prop_('ANTHROPIC_API_KEY'),
      'anthropic-version': CFG.ANTHROPIC_VERSION,
      'anthropic-beta': 'server-side-fallback-2026-07-01'
    },
    payload: JSON.stringify({
      model: CFG.CLAUDE_MODEL,
      max_tokens: 4000,
      output_config: { effort: 'low' },   // 文件問答屬簡單任務，低 effort 回覆較快、成本較低
      fallbacks: 'default',               // 遭安全分類器拒答時，由伺服器自動改用合適模型重試
      system: system,
      messages: [{ role: 'user', content: question }]
    }),
    muteHttpExceptions: true
  });
  const code = res.getResponseCode();
  const body = JSON.parse(res.getContentText());
  if (code !== 200) throw new Error('Claude API ' + code + ': ' + (body.error ? body.error.type + ' ' + body.error.message : res.getContentText()));
  if (body.stop_reason === 'refusal') return '這個問題無法由 AI 助理回答，請聯絡工地工程師。';
  const text = (body.content || []).filter(b => b.type === 'text').map(b => b.text).join('').trim();
  return (text || '查無資料，請聯絡工地工程師。').slice(0, 4900);
}

/** 試算表選單：測試 AI 助理 */
function testClaude() {
  const site = rows_('工地')[0];
  const ans = askClaude_({ '工地代碼': site ? site['工地代碼'] : '', '角色': '工程師' }, '版的最小保護層是多少？');
  SpreadsheetApp.getUi().alert(ans);
}
