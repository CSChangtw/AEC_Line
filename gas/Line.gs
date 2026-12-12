/** LINE Messaging API 呼叫與訊息樣板 */

function lineApi_(path, payload, method, host) {
  const opt = {
    method: method || 'post',
    headers: { Authorization: 'Bearer ' + prop_('LINE_TOKEN') },
    muteHttpExceptions: true
  };
  if (payload !== undefined && payload !== null) {
    opt.contentType = 'application/json';
    opt.payload = JSON.stringify(payload);
  }
  const res = UrlFetchApp.fetch((host || 'https://api.line.me') + path, opt);
  const code = res.getResponseCode();
  if (code >= 300) log_('LINE_ERR', '', path + ' ' + code + ' ' + res.getContentText());
  return res;
}

function toMsg_(m) { return typeof m === 'string' ? { type: 'text', text: m.slice(0, 5000) } : m; }

/** 回覆訊息：不計入推播則數，優先使用 */
function reply_(token, msgs) {
  if (!token) return;
  lineApi_('/v2/bot/message/reply', { replyToken: token, messages: [].concat(msgs).slice(0, 5).map(toMsg_) });
}
/** 推播：計入每月則數 */
function push_(to, msgs) {
  if (!to) return;
  lineApi_('/v2/bot/message/push', { to: to, messages: [].concat(msgs).slice(0, 5).map(toMsg_) });
}
/** 多人推播：每位收件人各計 1 則 */
function multicast_(ids, msgs) {
  ids = Array.from(new Set(ids.filter(String)));
  for (let i = 0; i < ids.length; i += 500) {
    lineApi_('/v2/bot/message/multicast', { to: ids.slice(i, i + 500), messages: [].concat(msgs).slice(0, 5).map(toMsg_) });
  }
}
/** 顯示「輸入中」動畫（AI 回覆等待時使用） */
function loading_(userId, sec) { lineApi_('/v2/bot/chat/loading/start', { chatId: userId, loadingSeconds: sec || 20 }); }

function profile_(userId) {
  const r = lineApi_('/v2/bot/profile/' + userId, null, 'get');
  return r.getResponseCode() === 200 ? JSON.parse(r.getContentText()) : {};
}
function linkMenu_(userId, menuKey) {
  const id = prop_('RICHMENU_' + menuKey.toUpperCase());
  if (id) lineApi_('/v2/bot/user/' + userId + '/richmenu/' + id, null, 'post');
}

/* ---------- 樣板 ---------- */
function uriBtn_(label, uri) { return { type: 'uri', label: label.slice(0, 20), uri: uri }; }
function postBtn_(label, data, displayText) {
  const a = { type: 'postback', label: label.slice(0, 20), data: data };
  if (displayText) a.displayText = displayText;
  return a;
}

/**
 * 卡片訊息（Flex bubble）
 * lines：字串，或 [標籤, 值]
 */
function card_(title, lines, buttons, color) {
  color = color || CFG.COLOR.main;
  const body = (lines && lines.length ? lines : [' ']).map(l => Array.isArray(l)
    ? { type: 'box', layout: 'baseline', spacing: 'sm', contents: [
        { type: 'text', text: String(l[0]), size: 'sm', color: '#8A94A6', flex: 2 },
        { type: 'text', text: String(l[1] === '' ? '—' : l[1]), size: 'sm', color: '#1A2433', flex: 5, wrap: true }] }
    : { type: 'text', text: String(l), size: 'sm', color: '#1A2433', wrap: true });
  const bubble = {
    type: 'bubble',
    header: { type: 'box', layout: 'vertical', backgroundColor: color, paddingAll: '16px',
      contents: [{ type: 'text', text: title, color: '#FFFFFF', weight: 'bold', size: 'lg', wrap: true }] },
    body: { type: 'box', layout: 'vertical', spacing: 'sm', contents: body }
  };
  if (buttons && buttons.length) {
    bubble.footer = { type: 'box', layout: 'vertical', spacing: 'sm',
      contents: buttons.map((b, i) => ({ type: 'button', style: i === 0 ? 'primary' : 'secondary', height: 'sm', color: i === 0 ? color : undefined, action: b })) };
  }
  return { type: 'flex', altText: title, contents: bubble };
}
function carousel_(alt, cards) {
  return { type: 'flex', altText: alt, contents: { type: 'carousel', contents: cards.slice(0, 12).map(c => c.contents) } };
}
function quick_(text, items) {
  return { type: 'text', text: text, quickReply: { items: items.slice(0, 13).map(a => ({ type: 'action', action: a })) } };
}
