/** Webhook 入口與事件路由 */

function doPost(e) {
  try {
    // Apps Script 讀不到 X-Line-Signature 標頭，改用「網址金鑰＋destination」雙重檢查
    if (prop_('WEBHOOK_KEY') && (!e.parameter || e.parameter.key !== prop_('WEBHOOK_KEY'))) return ok_();
    const body = JSON.parse(e.postData.contents);
    if (prop_('LINE_BOT_ID') && body.destination !== prop_('LINE_BOT_ID')) return ok_();
    const cache = CacheService.getScriptCache();
    (body.events || []).forEach(ev => {
      if (ev.webhookEventId) {                       // 避免重送事件重複處理
        if (cache.get(ev.webhookEventId)) return;
        cache.put(ev.webhookEventId, '1', 600);
      }
      try { handleEvent_(ev); } catch (err) { log_('ERR', ev.source && ev.source.userId, err.stack || err); }
    });
  } catch (err) { log_('ERR', '', err.stack || err); }
  return ok_();
}
function ok_() { return ContentService.createTextOutput('OK'); }

function handleEvent_(ev) {
  if (!ev.source || ev.source.type !== 'user') return;   // 本系統以一對一聊天為主
  const uid = ev.source.userId;
  const user = getUser_(uid);
  switch (ev.type) {
    case 'follow':
      if (user) { linkMenu_(uid, CFG.MENU_BY_ROLE[user['角色']] || 'guest'); reply_(ev.replyToken, '歡迎回來，' + user['姓名'] + '！'); }
      else reply_(ev.replyToken, registerCard_(uid));
      return;
    case 'message':
      if (ev.message.type !== 'text') {
        reply_(ev.replyToken, '照片請透過選單中的表單上傳，才能自動歸檔到正確的案件喔！');
        return;
      }
      return handleText_(ev, uid, user, ev.message.text.trim());
    case 'postback':
      return handlePostback_(ev, uid, user, parseQs_(ev.postback.data));
  }
}

function parseQs_(s) {
  const o = {};
  String(s).split('&').forEach(p => { const kv = p.split('='); o[decodeURIComponent(kv[0])] = decodeURIComponent(kv[1] || ''); });
  return o;
}

/* ---------- 文字指令 ---------- */
function handleText_(ev, uid, user, text) {
  const rt = ev.replyToken;
  if (!user) return reply_(rt, registerCard_(uid));
  let m;
  if (/^(選單|功能|help|\?)$/i.test(text)) return reply_(rt, helpMsg_(user));
  if (/^(天氣|天氣預報|weather)$/i.test(text)) return reply_(rt, weatherMsg_(user));
  if ((m = text.match(/^查\s*(.+)$/))) return reply_(rt, docSearchMsg_(user, m[1]));
  if ((m = text.match(/^(問|AI)\s*(.+)$/i))) return aiReply_(rt, uid, user, m[2]);
  if ((m = text.match(/^([A-Z]{1,2}-\d{6}-\d{2,})$/i))) return reply_(rt, caseLookupMsg_(user, m[1].toUpperCase()));
  // 其他文字：員工先查文件，查不到再交給 AI；業主直接交給 AI 客服
  if (user['角色'] !== '業主') {
    const hits = searchDocs_(user['工地代碼'], text);
    if (hits.length) return reply_(rt, docsCard_(text, hits));
  }
  if (prop_('ANTHROPIC_API_KEY')) return aiReply_(rt, uid, user, text);
  return reply_(rt, helpMsg_(user));
}

/* ---------- Postback（圖文選單與按鈕） ---------- */
function handlePostback_(ev, uid, user, q) {
  const rt = ev.replyToken;
  if (q.a === 'form' && q.f === 'register') return reply_(rt, registerCard_(uid));
  if (q.a === 'contact') return reply_(rt, contactMsg_(user));
  if (!user) return reply_(rt, registerCard_(uid));

  switch (q.a) {
    case 'form':     return reply_(rt, formCard_(uid, q.f, q.id));
    case 'matmenu':  return reply_(rt, quick_('請選擇材料／機具功能', [
                        postBtn_('混凝土・材料叫料', 'a=form&f=order', '叫料'),
                        postBtn_('澆置紀錄', 'a=form&f=pour', '澆置紀錄'),
                        postBtn_('機具預約', 'a=form&f=equip', '機具預約')]));
    case 'docs':     return reply_(rt, quick_('請直接輸入關鍵字，例如：「查 結構圖」、「查 保護層」。\n想用 AI 問答請在問題前加「問」，例如：「問 版的保護層是多少？」',
                        [postBtn_('最新圖說', 'a=docq&k=圖說'), postBtn_('施工規範', 'a=docq&k=規範'), postBtn_('施工計畫', 'a=docq&k=施工計畫')]));
    case 'docq':     return reply_(rt, docSearchMsg_(user, q.k));
    case 'signin':   return reply_(rt, signIn_(user));
    case 'todo':     return reply_(rt, todoMsg_(user));
    case 'myfix':    return reply_(rt, myDefectsMsg_(user));
    case 'take':     return reply_(rt, incidentTake_(user, q.id));
    case 'iclose':   return reply_(rt, incidentClose_(user, q.id));
    case 'review':   return reply_(rt, defectReview_(user, q.id, q.ok === '1'));
    case 'progress': return reply_(rt, progressMsg_(user));
    case 'mycases':  return reply_(rt, myCasesMsg_(user));
    default:         return reply_(rt, helpMsg_(user));
  }
}

/* ---------- 共用訊息 ---------- */
function registerCard_(uid) {
  return card_('歡迎使用工地服務', ['首次使用請先完成註冊綁定，系統會依您的身分（員工、協力廠商、業主）開啟對應的選單。'],
    [uriBtn_('註冊綁定', formUrl_(uid, 'register'))]);
}
function helpMsg_(user) {
  const role = user['角色'];
  const lines = role === '業主'
    ? ['請使用下方選單：工程進度、客變申請、報修申請、我的案件。', '輸入案件編號（如 R-261208-01）可查詢進度。', '天氣：輸入「天氣」', '也可以直接輸入問題，由 AI 客服回答。']
    : ['請使用下方選單操作各項功能。', '查文件：輸入「查 關鍵字」', 'AI 問答：輸入「問 您的問題」', '查案件：直接輸入編號，如 S-261208-03', '天氣預報：輸入「天氣」'];
  return card_(user['姓名'] + '，您好', lines);
}
function contactMsg_(user) {
  const site = user ? getSite_(user['工地代碼']) : null;
  const admins = user ? siteUsers_(user['工地代碼'], ['管理者', '工程師']) : [];
  const lines = admins.slice(0, 5).map(a => [a['角色'], a['姓名'] + (a['電話'] ? '  ' + a['電話'] : '')]);
  return card_('聯絡窗口' + (site ? '｜' + site['工地名稱'] : ''), lines.length ? lines : ['請於上班時間撥打公司總機。']);
}
