/**
 * IT Dept - Task Hub  —  Google Apps Script backend
 * Dữ liệu lưu trong chính Google Sheet chứa script này (sheet "Tasks" và "Team").
 * Lần đầu: chạy hàm setup(), sau đó installTrigger() để bật nhắc việc tự động.
 * Mã nguồn: xem README.md
 */
const TZ = 'Asia/Ho_Chi_Minh';
const APP_TITLE = 'IT Dept - Task Hub';
const TCOLS = ['id','title','desc','who','co','due','prio','status','pct','by','created','done','updated','note','noteBy','noteAt','log','cmts'];
// Gửi email cho quản trị mỗi khi có ý kiến mới (đặt false nếu không muốn)
const EMAIL_ADMIN_ON_COMMENT = true;
// Chat: dung lượng tối đa mỗi file gửi kèm (byte)
const CHAT_MAX_FILE = 10 * 1024 * 1024;
const CHAT_COLS = ['id','at','who','txt','fname','furl','fid','mime','size','to'];  // to: rỗng = phòng chung, có tên = chat riêng
const TEAM_HEAD = ['Tên', 'Mã PIN', 'Email (nhận nhắc việc)', 'Quản trị (TRUE/FALSE)', 'Tên đăng nhập'];
const ST = {moi:'Mới giao', lam:'Đang làm', duyet:'Chờ duyệt', xong:'Hoàn thành'};
// Danh sách mặc định khi chạy setup() lần đầu — sửa tên trực tiếp trong sheet "Team" sau đó.
// [tên, là quản trị?]
const DEFAULT_TEAM = [
  ['Quản trị', true], ['Thành viên 1', false], ['Thành viên 2', false], ['Thành viên 3', false]
];

/* ================= Web app ================= */
function doGet() {
  return HtmlService.createHtmlOutputFromFile('Index')
    .setTitle(APP_TITLE)
    .addMetaTag('viewport', 'width=device-width, initial-scale=1')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

/* ================= Cài đặt lần đầu ================= */
function setup() {
  const ss = SpreadsheetApp.getActive();
  ss.setSpreadsheetTimeZone(TZ);
  let t = ss.getSheetByName('Tasks');
  if (!t) {
    t = ss.insertSheet('Tasks');
    t.getRange(1, 1, 1, TCOLS.length).setValues([TCOLS]).setFontWeight('bold');
    t.getRange('A:R').setNumberFormat('@');
    t.setFrozenRows(1);
  }
  let m = ss.getSheetByName('Team');
  if (!m) {
    m = ss.insertSheet('Team');
    m.getRange(1, 1, 1, 5).setValues([TEAM_HEAD]).setFontWeight('bold');
    m.getRange('B:B').setNumberFormat('@');
    m.getRange('E:E').setNumberFormat('@');
    const used = [];
    const rows = DEFAULT_TEAM.map(([n, a]) => [n, String(Math.floor(1000 + Math.random() * 9000)), '', a, uniqUser_(slug_(n), used)]);
    m.getRange(2, 1, rows.length, 5).setValues(rows);
    m.setFrozenRows(1);
    m.autoResizeColumns(1, 5);
  }
  const s1 = ss.getSheetByName('Sheet1') || ss.getSheetByName('Trang tính1');
  if (s1 && s1.getLastRow() === 0 && ss.getSheets().length > 2) ss.deleteSheet(s1);
  chatSheet_();
  Logger.log('Xong. Mở sheet "Team" để xem mã PIN và điền email từng người.');
}

/* Bật nhắc việc tự động 7:45 sáng mỗi ngày (thứ 7, CN tự bỏ qua) */
function installTrigger() {
  ScriptApp.getProjectTriggers()
    .filter(x => x.getHandlerFunction() === 'sendReminders')
    .forEach(x => ScriptApp.deleteTrigger(x));
  ScriptApp.newTrigger('sendReminders').timeBased().everyDays(1).atHour(7).nearMinute(45).inTimezone(TZ).create();
  Logger.log('Đã bật nhắc việc tự động lúc ~7:45 sáng.');
}

/* ================= Đọc/ghi Sheet ================= */
function sh_(n) {
  const s = SpreadsheetApp.getActive().getSheetByName(n);
  if (!s) throw new Error('Chưa cài đặt: hãy chạy hàm setup() trong Apps Script.');
  return s;
}
function slug_(name) {
  return String(name).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[đĐ]/g, 'd')
    .toLowerCase().replace(/[^a-z0-9]/g, '') || 'user';
}
function uniqUser_(base, used) {
  let u = base, i = 2;
  while (used.indexOf(u) >= 0) u = base + i++;
  used.push(u);
  return u;
}
function readTeam_() {
  const s = sh_('Team'), n = s.getLastRow();
  if (n < 2) return [];
  const rows = s.getRange(2, 1, n - 1, 5).getDisplayValues();
  const vals = s.getRange(2, 4, n - 1, 1).getValues();
  // Tự tạo tên đăng nhập cho người chưa có (vd: "Ngọc Anh" -> ngocanh)
  const used = rows.map(r => String(r[4]).trim().toLowerCase()).filter(Boolean);
  let changed = false;
  rows.forEach(r => { if (String(r[0]).trim() && !String(r[4]).trim()) { r[4] = uniqUser_(slug_(r[0]), used); changed = true; } });
  if (changed) {
    s.getRange(1, 5).setValue(TEAM_HEAD[4]).setFontWeight('bold');
    s.getRange(2, 5, rows.length, 1).setNumberFormat('@').setValues(rows.map(r => [r[4]]));
  }
  return rows.map((r, i) => ({r: r, a: vals[i][0]}))
    .filter(x => String(x.r[0]).trim())
    .map(x => ({name: String(x.r[0]).trim(), pin: String(x.r[1]).trim(), email: String(x.r[2]).trim(),
                admin: x.a === true || String(x.a).toUpperCase() === 'TRUE', user: String(x.r[4]).trim().toLowerCase()}));
}
// Bộ nhớ đệm danh sách tổ 60 giây để mỗi thao tác không phải đọc lại sheet Team
function team_() {
  const c = CacheService.getScriptCache(), v = c.get('team');
  if (v) return JSON.parse(v);
  const t = readTeam_();
  c.put('team', JSON.stringify(t), 60);
  return t;
}
function dropTeamCache_() { CacheService.getScriptCache().remove('team'); }
function teamRow_(name) {
  const s = sh_('Team'), n = s.getLastRow();
  const i = s.getRange(2, 1, n - 1, 1).getDisplayValues().map(r => String(r[0]).trim()).indexOf(name);
  if (i < 0) throw new Error('Không tìm thấy tên trong sheet Team.');
  return i + 2;
}
function ensureCols_(s) {
  if (s.getLastColumn() < TCOLS.length) s.getRange(1, 1, 1, TCOLS.length).setValues([TCOLS]).setFontWeight('bold');
}
function readTasks_() {
  const s = sh_('Tasks'), n = s.getLastRow();
  if (n < 2) return [];
  return s.getRange(2, 1, n - 1, TCOLS.length).getDisplayValues()
    .filter(r => r[0])
    .map(r => {
      const o = {};
      TCOLS.forEach((k, i) => o[k] = r[i]);
      o.co = parseJ_(o.co, []);
      o.log = parseJ_(o.log, []);
      o.cmts = parseJ_(o.cmts, []);
      o.pct = Number(o.pct) || 0;
      o.updated = Number(o.updated) || 0;
      o.noteAt = Number(o.noteAt) || 0;
      return o;
    });
}
function parseJ_(s, d) { try { return s ? JSON.parse(s) : d; } catch (e) { return d; } }
function rowOf_(t) {
  return TCOLS.map(k => {
    const v = t[k];
    if (k === 'co' || k === 'log' || k === 'cmts') return JSON.stringify(v || []);
    return v === undefined || v === null ? '' : String(v);
  });
}
function writeTask_(t) {
  const s = sh_('Tasks'); ensureCols_(s); const n = s.getLastRow();
  const ids = n > 1 ? s.getRange(2, 1, n - 1, 1).getDisplayValues().map(r => r[0]) : [];
  const i = ids.indexOf(t.id);
  const row = i >= 0 ? i + 2 : n + 1;
  s.getRange(row, 1, 1, TCOLS.length).setNumberFormat('@').setValues([rowOf_(t)]);
}
function deleteRow_(id) {
  const s = sh_('Tasks'), n = s.getLastRow();
  if (n < 2) return;
  const i = s.getRange(2, 1, n - 1, 1).getDisplayValues().map(r => r[0]).indexOf(id);
  if (i >= 0) s.deleteRow(i + 2);
}

/* ================= Đăng nhập bằng PIN ================= */


function login(user, pin) {
  const u = String(user || '').trim().toLowerCase();
  const team = readTeam_();
  const m = team.find(x => x.user === u) || team.find(x => x.name.toLowerCase() === u);
  if (!m || !m.pin || m.pin !== String(pin).trim()) throw new Error('Sai tên đăng nhập hoặc mã PIN.');
  const p = PropertiesService.getScriptProperties(), now = Date.now();
  // dọn phiên hết hạn
  const all = p.getProperties();
  Object.keys(all).forEach(k => { if (k.indexOf('t_') === 0) { const o = parseJ_(all[k], {}); if (!o.e || o.e < now) p.deleteProperty(k); } });
  const tok = Utilities.getUuid();
  p.setProperty('t_' + tok, JSON.stringify({n: m.name, e: now + 90 * 864e5, pin: m.pin}));
  return tok;
}
function changePin(tok, oldPin, newPin) {
  return withLock_(() => {
    const m = who_(tok);
    oldPin = String(oldPin || '').trim(); newPin = String(newPin || '').trim();
    if (oldPin !== m.pin) throw new Error('Mã PIN hiện tại không đúng.');
    if (!/^\d{4,8}$/.test(newPin)) throw new Error('PIN mới phải gồm 4–8 chữ số.');
    if (newPin === oldPin) throw new Error('PIN mới phải khác PIN cũ.');
    sh_('Team').getRange(teamRow_(m.name), 2).setNumberFormat('@').setValue(newPin);
    dropTeamCache_();
    // giữ phiên hiện tại, các thiết bị khác phải đăng nhập lại
    const p = PropertiesService.getScriptProperties(), o = JSON.parse(p.getProperty('t_' + tok));
    o.pin = newPin; p.setProperty('t_' + tok, JSON.stringify(o));
    return 'ok';
  });
}
function changeUsername(tok, newUser) {
  return withLock_(() => {
    const m = who_(tok);
    const u = String(newUser || '').trim().toLowerCase();
    if (!/^[a-z0-9._]{3,30}$/.test(u)) throw new Error('Tên đăng nhập gồm 3–30 ký tự: chữ không dấu, số, dấu chấm hoặc gạch dưới.');
    if (u === m.user) throw new Error('Tên đăng nhập mới trùng tên hiện tại.');
    if (readTeam_().some(x => x.name !== m.name && (x.user === u || x.name.toLowerCase() === u))) throw new Error('Tên đăng nhập "' + u + '" đã có người dùng.');
    sh_('Team').getRange(teamRow_(m.name), 5).setNumberFormat('@').setValue(u);
    dropTeamCache_();
    return u;
  });
}
function logout(tok) { if (tok) PropertiesService.getScriptProperties().deleteProperty('t_' + tok); }

function who_(tok) {
  const v = tok && PropertiesService.getScriptProperties().getProperty('t_' + tok);
  if (!v) throw new Error('AUTH');
  const o = JSON.parse(v);
  const m = team_().find(x => x.name === o.n);
  // hết hạn, bị xóa khỏi tổ, hoặc anh đổi PIN -> phải đăng nhập lại
  if (o.e < Date.now() || !m || m.pin !== o.pin) throw new Error('AUTH');
  return m;
}
function mine_(t, n) { return t.who === n || t.by === n || (t.co || []).indexOf(n) >= 0; }
function payload_(m) {
  const all = readTasks_();
  const chat = readChat_(400).filter(x => visible_(x, m.name)).slice(-120)
    .map(x => ({at: x.at, who: x.who, to: x.to || '', txt: x.txt ? x.txt.slice(0, 120) : (x.fname ? '📎 ' + x.fname : '')}));
  return JSON.stringify({me: {name: m.name, admin: m.admin, user: m.user}, team: team_().map(x => x.name),
    tasks: all, chat: chat});  // ai cũng xem được việc của cả tổ; quyền sửa kiểm tra ở find_()
}
function getData(tok) { return payload_(who_(tok)); }

/* ================= Chat cả tổ ================= */
function chatSheet_() {
  const ss = SpreadsheetApp.getActive();
  let s = ss.getSheetByName('Chat');
  if (!s) {
    s = ss.insertSheet('Chat');
    s.getRange(1, 1, 1, CHAT_COLS.length).setValues([CHAT_COLS]).setFontWeight('bold');
    s.getRange('A:J').setNumberFormat('@');
    s.setFrozenRows(1);
  } else if (!CacheService.getScriptCache().get('chatcols') && s.getLastColumn() < CHAT_COLS.length) {
    s.getRange(1, 1, 1, CHAT_COLS.length).setValues([CHAT_COLS]).setFontWeight('bold');
  }
  CacheService.getScriptCache().put('chatcols', '1', 21600);
  return s;
}
function readChat_(limit) {
  const s = chatSheet_(), n = s.getLastRow();
  if (n < 2) return [];
  const k = Math.min(limit, n - 1);
  return s.getRange(n - k + 1, 1, k, CHAT_COLS.length).getDisplayValues().map(r => {
    const o = {};
    CHAT_COLS.forEach((c, i) => o[c] = r[i]);
    o.at = Number(o.at) || 0; o.size = Number(o.size) || 0;
    return o;
  });
}
// Tin nhắn người dùng được xem: phòng chung + tin riêng mình gửi/nhận
function visible_(m, name) { return !m.to || m.to === name || m.who === name; }
function getChat(tok, since) {
  const me = who_(tok);
  since = Number(since) || 0;
  return JSON.stringify(readChat_(1500).filter(m => m.at > since && visible_(m, me.name)).slice(-400));
}
function chatFolder_() {
  const p = PropertiesService.getScriptProperties();
  const id = p.getProperty('chatFolder');
  if (id) { try { return DriveApp.getFolderById(id); } catch (e) {} }
  const f = DriveApp.createFolder('IT Dept - Task Hub - Tệp chat');
  p.setProperty('chatFolder', f.getId());
  return f;
}
function sendChat(tok, txt, file, to) {
  const m = who_(tok);
  txt = String(txt || '').trim();
  to = String(to || '').trim();
  if (to && (to === m.name || !team_().some(x => x.name === to))) throw new Error('Người nhận không hợp lệ.');
  if (!txt && !file) throw new Error('Nhập nội dung hoặc chọn file.');
  if (txt.length > 4000) throw new Error('Tin nhắn quá dài (tối đa 4000 ký tự).');
  let f = {};
  if (file) {
    const bytes = Utilities.base64Decode(String(file.data || ''));
    if (!bytes.length) throw new Error('File rỗng.');
    if (bytes.length > CHAT_MAX_FILE) throw new Error('File quá lớn (tối đa ' + Math.round(CHAT_MAX_FILE / 1048576) + ' MB).');
    const name = String(file.name || 'tep').replace(/[\\/:*?"<>|]/g, '_').slice(0, 200);
    const blob = Utilities.newBlob(bytes, file.mime || 'application/octet-stream', name);
    const df = chatFolder_().createFile(blob);
    df.setDescription('Gửi bởi ' + m.name + ' qua IT Dept - Task Hub');
    // Ai có link mới xem được — để thành viên không cần tài khoản Google vẫn mở được file
    try { df.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW); } catch (e) {}
    f = {fname: name, furl: df.getUrl(), fid: df.getId(), mime: blob.getContentType(), size: bytes.length};
  }
  // appendRow tự đảm bảo không ghi đè khi nhiều người gửi cùng lúc, không cần khóa bảng tính
  const msg = Object.assign({id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), at: Date.now(), who: m.name, txt: txt, to: to}, f);
  chatSheet_().appendRow(CHAT_COLS.map(c => msg[c] === undefined ? '' : String(msg[c])));
  return JSON.stringify(msg);
}

/* ================= Thao tác công việc ================= */
function withLock_(fn) {
  const l = LockService.getScriptLock();
  l.waitLock(20000);
  try { return fn(); } finally { l.releaseLock(); }
}
function today_() { return Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd'); }
function vn_(s) { return s ? s.slice(8, 10) + '/' + s.slice(5, 7) : ''; }
function addLog_(t, who, txt) { t.log = (t.log || []).concat({at: Date.now(), who: who, txt: txt}).slice(-60); }
function find_(id, m) { const t = readTasks_().find(x => x.id === id); if (!t || (m && !m.admin && !mine_(t, m.name))) throw new Error('Không tìm thấy việc (có thể đã bị xóa hoặc không thuộc về bạn).'); return t; }

function saveTask(tok, d) {
  let newTask = null;
  const res = withLock_(() => {
    const m = who_(tok), now = Date.now();
    d = d || {};
    const title = String(d.title || '').trim();
    if (!title) throw new Error('Nhập tên công việc.');
    const co = (d.co || []).filter(n => n && n !== d.who);
    const prio = ['cao', 'tb', 'thap'].indexOf(d.prio) >= 0 ? d.prio : 'tb';
    const due = /^\d{4}-\d{2}-\d{2}$/.test(d.due || '') ? d.due : '';
    if (d.id) {
      const t = find_(d.id, m);
      if (!m.admin && t.by !== m.name) throw new Error('Chỉ người giao việc hoặc quản trị mới sửa được.');
      let txt = 'Sửa thông tin việc';
      if (t.who !== d.who) txt += ' (chủ trì ' + (t.who || '—') + ' → ' + (d.who || '—') + ')';
      if ((t.co || []).join() !== co.join()) txt += ' (phối hợp: ' + (co.join(', ') || 'không') + ')';
      if (t.due !== due) txt += ' (hạn → ' + (vn_(due) || 'bỏ hạn') + ')';
      Object.assign(t, {title: title, desc: d.desc || '', who: d.who || '', co: co, due: due, prio: prio, updated: now});
      addLog_(t, m.name, txt);
      writeTask_(t);
    } else {
      const t = {id: now.toString(36) + Math.random().toString(36).slice(2, 7), title: title, desc: d.desc || '',
        who: d.who || '', co: co, due: due, prio: prio, status: 'moi', pct: 0, by: m.name, created: today_(),
        done: '', updated: now, note: '', noteBy: '', noteAt: '', log: [], cmts: []};
      addLog_(t, m.name, 'Giao việc: chủ trì ' + (t.who || '—') + (co.length ? ', phối hợp ' + co.join(', ') : '') + (due ? ', hạn ' + vn_(due) : ''));
      writeTask_(t);
      newTask = t;
    }
    return payload_(m);
  });
  if (newTask && ZALO_ON_NEW_TASK) {
    try {
      const t = newTask, P = {cao: 'GẤP', tb: 'Bình thường', thap: 'Thấp'};
      zaloSend_('📌 VIỆC MỚI: ' + t.title + '\n• Chủ trì: ' + (t.who || '—') + (t.co.length ? '\n• Phối hợp: ' + t.co.join(', ') : '') +
        (t.due ? '\n• Hạn: ' + vn_(t.due) + '/' + t.due.slice(0, 4) : '') + '\n• Mức độ: ' + P[t.prio] + '\n• Giao bởi: ' + t.by +
        (t.desc ? '\n\n' + t.desc.slice(0, 600) : '') + '\n\nXem chi tiết: ' + (ScriptApp.getService().getUrl() || ''));
    } catch (e) { Logger.log('Không gửi được Zalo: ' + e.message); }
  }
  return res;
}

function updateTask(tok, id, st, pct, txt) {
  return withLock_(() => {
    const m = who_(tok), t = find_(id, m);
    if (!ST[st]) st = t.status;
    pct = st === 'xong' ? 100 : Math.max(0, Math.min(100, Number(pct) || 0));
    txt = String(txt || '').trim();
    const parts = [];
    if (st !== t.status) parts.push('Trạng thái: ' + ST[st]);
    if (pct !== t.pct) parts.push('Tiến độ ' + pct + '%');
    if (txt) parts.push(txt);
    if (!parts.length) return payload_(m);
    t.status = st; t.pct = pct; t.done = st === 'xong' ? (t.done || today_()) : ''; t.updated = Date.now();
    addLog_(t, m.name, parts.join(' · '));
    writeTask_(t);
    return payload_(m);
  });
}

function saveNote(tok, id, note) {
  return withLock_(() => {
    const m = who_(tok), t = find_(id, m);
    note = String(note || '');
    if (note === (t.note || '')) return payload_(m);
    t.note = note; t.noteBy = m.name; t.noteAt = Date.now(); t.updated = t.noteAt;
    addLog_(t, m.name, 'Cập nhật ghi chú công việc');
    writeTask_(t);
    return payload_(m);
  });
}

function addComment(tok, id, txt) {
  const res = withLock_(() => {
    const m = who_(tok), t = find_(id);   // ai cũng góp ý được, kể cả việc của người khác
    txt = String(txt || '').trim();
    if (!txt) throw new Error('Nhập nội dung ý kiến.');
    if (txt.length > 2000) throw new Error('Ý kiến quá dài (tối đa 2000 ký tự).');
    t.cmts = (t.cmts || []).concat({at: Date.now(), who: m.name, txt: txt}).slice(-200);
    writeTask_(t);
    return {m: m, t: t, txt: txt};
  });
  if (EMAIL_ADMIN_ON_COMMENT) {
    try {
      const url = ScriptApp.getService().getUrl() || '';
      readTeam_().filter(a => a.admin && a.email && a.name !== res.m.name).forEach(a => MailApp.sendEmail({
        to: a.email,
        subject: '[Task Hub] ' + res.m.name + ' góp ý: ' + res.t.title,
        body: res.m.name + ' vừa cho ý kiến vào công việc "' + res.t.title + '" (chủ trì: ' + (res.t.who || '—') + '):\n\n' +
              res.txt + '\n\nMở app để xem và trả lời: ' + url
      }));
    } catch (e) { /* hết hạn mức email thì bỏ qua, ý kiến vẫn được lưu */ }
  }
  return payload_(res.m);
}

function deleteTask(tok, id) {
  return withLock_(() => {
    const m = who_(tok);
    if (!m.admin) throw new Error('Chỉ quản trị mới xóa được việc.');
    deleteRow_(id);
    return payload_(m);
  });
}

/* ================= Nhắc việc tự động qua email ================= */
function sendReminders() {
  const now = new Date();
  const wd = Number(Utilities.formatDate(now, TZ, 'u')); // 1=Thứ 2 ... 7=CN
  if (wd > 5) return;
  const today = today_();
  const left = d => d ? Math.round((Date.parse(d + 'T00:00:00Z') - Date.parse(today + 'T00:00:00Z')) / 864e5) : null;
  const lab = d => { const x = left(d); return x === null ? 'chưa có hạn' : x < 0 ? 'QUÁ HẠN ' + (-x) + ' ngày' : x === 0 ? 'HẠN HÔM NAY' : 'còn ' + x + ' ngày (hạn ' + vn_(d) + ')'; };
  const open = readTasks_().filter(t => t.status !== 'xong');
  const hot = open.filter(t => t.due && left(t.due) <= 2)
                  .sort((a, b) => a.due < b.due ? -1 : 1);
  const team = readTeam_();
  const url = ScriptApp.getService().getUrl() || '';
  const line = (t, i, n) => (i + 1) + '. ' + t.title +
      (n && t.who !== n ? ' [phối hợp, chủ trì: ' + (t.who || '—') + ']' : (t.co && t.co.length ? ' [phối hợp: ' + t.co.join(', ') + ']' : '')) +
      ' — ' + lab(t.due) + ' (' + ST[t.status] + (t.pct ? ', ' + t.pct + '%' : '') + ')';
  const dstr = Utilities.formatDate(now, TZ, 'dd/MM/yyyy');

  team.forEach(m => {
    if (!m.email) return;
    const mine = hot.filter(t => t.who === m.name || (t.co || []).indexOf(m.name) >= 0);
    if (!mine.length) return;
    const late = mine.filter(t => left(t.due) < 0).length;
    MailApp.sendEmail({
      to: m.email,
      subject: '[Task Hub] Nhắc việc ' + dstr + ' — ' + mine.length + ' việc cần xử lý' + (late ? ' (' + late + ' quá hạn)' : ''),
      body: 'Chào ' + m.name + ',\n\nCác việc quá hạn hoặc sắp đến hạn của bạn:\n\n' +
            mine.map((t, i) => line(t, i, m.name)).join('\n') +
            '\n\nĐề nghị khẩn trương xử lý và cập nhật tiến độ trên app:\n' + url +
            '\n\n— ' + APP_TITLE + ' (email tự động)'
    });
  });

  // Bản tổng hợp cho quản trị
  const admins = team.filter(m => m.admin && m.email);
  if (admins.length && open.length) {
    const blocks = team.map(m => {
      const o = open.filter(t => t.who === m.name).sort((a, b) => (a.due || '9999') < (b.due || '9999') ? -1 : 1);
      if (!o.length) return null;
      const l = o.filter(t => t.due && left(t.due) < 0).length;
      return '▸ ' + m.name + ': ' + o.length + ' việc mở' + (l ? ', ' + l + ' QUÁ HẠN' : '') + '\n' + o.map((t, i) => line(t, i)).join('\n');
    }).filter(Boolean);
    const late = open.filter(t => t.due && left(t.due) < 0).length;
    admins.forEach(a => MailApp.sendEmail({
      to: a.email,
      subject: '[Task Hub] Tổng hợp Tổ Tin học ' + dstr + ' — ' + open.length + ' việc mở' + (late ? ', ' + late + ' quá hạn' : ''),
      body: 'TỔ TIN HỌC — TÌNH HÌNH CÔNG VIỆC ngày ' + dstr + '\n\n' + blocks.join('\n\n') + '\n\nMở app: ' + url
    }));
  }

  // Nhắc việc vào nhóm Zalo (nếu đã khai báo bot)
  if (zaloCfg_().tok && zaloCfg_().chat && open.length) {
    const blocks = team.map(m => {
      const mine = hot.filter(t => t.who === m.name || (t.co || []).indexOf(m.name) >= 0);
      if (!mine.length) return null;
      return '👤 ' + m.name + ':\n' + mine.map((t, i) => line(t, i, m.name)).join('\n');
    }).filter(Boolean);
    const late = open.filter(t => t.due && left(t.due) < 0).length;
    const head = '⏰ NHẮC VIỆC TỔ TIN HỌC — ' + dstr + '\nĐang mở: ' + open.length + ' việc' + (late ? ' · QUÁ HẠN: ' + late : '') + '\n';
    try {
      zaloSend_(head + (blocks.length ? '\nViệc quá hạn hoặc sắp đến hạn (≤ 2 ngày):\n\n' + blocks.join('\n\n') : '\nKhông có việc nào quá hạn hoặc sắp đến hạn. 👍') + '\n\nCập nhật tiến độ tại: ' + url);
    } catch (e) { Logger.log('Không gửi được Zalo: ' + e.message); }
  }
}

/* ================= Zalo Bot: nhắc việc vào nhóm Zalo =================
 * 1. Tạo bot tại https://bot.zaloplatforms.com, chép Bot Token.
 * 2. Apps Script → ⚙ Cài đặt dự án → Thuộc tính tập lệnh: thêm ZALO_BOT_TOKEN = <token>.
 * 3. Thêm bot vào nhóm Zalo, nhắn 1 câu trong nhóm có nhắc tên bot, rồi chạy zaloTimNhom() để lấy ID nhóm.
 * 4. Thêm thuộc tính ZALO_GROUP_ID = <ID nhóm>. Chạy zaloGuiThu() để thử.
 */
const ZALO_ON_NEW_TASK = true;   // báo lên nhóm mỗi khi có việc mới được giao
function zaloCfg_() {
  const p = PropertiesService.getScriptProperties();
  return {tok: (p.getProperty('ZALO_BOT_TOKEN') || '').trim(), chat: (p.getProperty('ZALO_GROUP_ID') || '').trim()};
}
function zaloApi_(method, payload) {
  const c = zaloCfg_();
  if (!c.tok) throw new Error('Chưa khai báo ZALO_BOT_TOKEN trong Thuộc tính tập lệnh.');
  const r = UrlFetchApp.fetch('https://bot-api.zaloplatforms.com/bot' + c.tok + '/' + method, {
    method: 'post', contentType: 'application/json', payload: JSON.stringify(payload || {}), muteHttpExceptions: true});
  let j = {};
  try { j = JSON.parse(r.getContentText() || '{}'); } catch (e) {}
  if (r.getResponseCode() >= 300 || j.ok === false) throw new Error('Zalo trả lỗi ' + r.getResponseCode() + ': ' + (j.description || r.getContentText()).slice(0, 300));
  return j.result;
}
function zaloSend_(text, chatId) {
  const chat = chatId || zaloCfg_().chat;
  if (!chat || !zaloCfg_().tok) return;   // chưa cấu hình thì bỏ qua
  for (let i = 0; i < text.length; i += 1900) zaloApi_('sendMessage', {chat_id: chat, text: text.slice(i, i + 1900)});
}
/* Chạy hàm này để tìm ID nhóm Zalo (sau khi đã thêm bot vào nhóm và nhắn 1 câu nhắc tên bot) */
function zaloTimNhom() {
  const res = zaloApi_('getUpdates', {timeout: 30});
  const list = Array.isArray(res) ? res : (res ? [res] : []);
  if (!list.length) { Logger.log('Chưa thấy tin nhắn nào. Hãy nhắn 1 câu trong nhóm có nhắc tên bot (@tên bot) rồi chạy lại.'); return; }
  list.forEach(u => {
    const msg = u.message || u, chat = msg.chat || {};
    Logger.log('ID: ' + chat.id + ' | loại: ' + (chat.chat_type || chat.type || '?') + ' | tên: ' + (chat.display_name || chat.title || chat.name || '') + ' | tin: ' + (msg.text || ''));
  });
  Logger.log('Dữ liệu gốc: ' + JSON.stringify(res).slice(0, 1500));
}
/* Gửi thử 1 tin vào nhóm */
function zaloGuiThu() {
  if (!zaloCfg_().chat) throw new Error('Chưa khai báo ZALO_GROUP_ID.');
  zaloSend_('✅ IT Dept - Task Hub đã kết nối Zalo. Từ nay nhắc việc sẽ được gửi vào nhóm này lúc 7:45 sáng thứ 2–6.');
  Logger.log('Đã gửi thử. Kiểm tra nhóm Zalo.');
}

/* Chạy thử gửi email ngay (chỉ gửi vào ngày làm việc, thứ 2–6) */
function testReminders() { sendReminders(); }
