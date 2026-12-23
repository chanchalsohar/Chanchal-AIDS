// SETUP: 1) New Google Sheet > Extensions > Apps Script, paste this file.
// 2) Project Settings > Script properties:
//    - ADMIN_KEY (required): strong password for full admin panel access.
//    - CAMPUS_CODE (required unless using CAMPUS_CODES): code needed when filing a report.
//    - CAMPUS_CODES (optional): comma-separated department codes, e.g. CSE2026,ECE2026,MECH2026.
//    - ADMIN_IDS (optional): comma-separated admin BT IDs, e.g. 24BT0001,25BT0010.
//      When one of these IDs signs in, the app reveals the admin password prompt automatically.
// 3) Run setup(). 4) Deploy > Web app (Execute as: Me, Access: Anyone).
// Keep the Sheet PRIVATE: it holds student IDs.
const ITEM = ['id','type','title','category','description','location','date',
  'name','email','phone','holding','place','department','photo','status',
  'createdAt','studentId','pin','likedBy','flags'];
const COMM = ['id','itemId','name','text','createdAt','studentId'];

const prop = k => PropertiesService.getScriptProperties().getProperty(k) || '';
const json = d => ContentService.createTextOutput(JSON.stringify(d))
  .setMimeType(ContentService.MimeType.JSON);
const fail = error => json({ ok: false, error });
const safe = v => "'" + String(v || '').trim().slice(0, 500);
const tab = n => SpreadsheetApp.getActiveSpreadsheet().getSheetByName(n);

function setup() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  [['Items', ITEM], ['Comments', COMM]].forEach(([n, cols]) => {
    const s = ss.getSheetByName(n) || ss.insertSheet(n);
    s.getRange(1, 1, 1, cols.length).setValues([cols]);
  });
  DriveApp.getRootFolder();
  MailApp.getRemainingDailyQuota();
}

function read(name, cols) {
  return tab(name).getDataRange().getValues().slice(1).map((r, i) =>
    Object.assign({ row: i + 2 },
      Object.fromEntries(cols.map((c, j) => [c, r[j]]))));
}

function isAdminId(sid) {
  if (sid === 'ADMIN' || sid.startsWith('ADMIN')) return true;
  const list = prop('ADMIN_IDS')
    .split(',')
    .map(x => x.replace(/\s/g, '').toUpperCase())
    .filter(Boolean);
  return list.includes(sid);
}

function isValidCampusCode(rawCode) {
  const code = String(rawCode || '').trim();
  if (!code) return false;
  const multi = prop('CAMPUS_CODES')
    .split(',')
    .map(x => x.trim())
    .filter(Boolean);
  if (multi.length > 0) return multi.includes(code);
  const single = prop('CAMPUS_CODE').trim();
  return Boolean(single && code === single);
}

// Removes private fields. Student IDs reach only the admin.
function listItems(sid, admin) {
  const comments = read('Comments', COMM);
  return read('Items', ITEM).filter(x => admin || x.status !== 'hidden')
    .map(x => {
      const { row, pin, studentId, likedBy, flags, ...item } = x;
      const likes = String(likedBy).split(',').filter(String);
      return Object.assign(item, {
        likes: likes.length, liked: likes.includes(sid),
        comments: comments.filter(c => c.itemId === x.id).map(c =>
          Object.assign({ id: c.id, name: c.name, text: c.text,
            createdAt: c.createdAt },
            admin ? { studentId: c.studentId } : {}))
      }, admin ? { studentId, flags: Number(flags) || 0 } : {});
    }).reverse();
}

// Counts attempts for a limited time window
function limit(key, max, seconds) {
  const cache = CacheService.getScriptCache();
  const n = Number(cache.get(key)) || 0;
  if (n >= max) return false;
  cache.put(key, String(n + 1), seconds);
  return true;
}

function createItem(d, sid) {
  // Campus / Department code is verified ONLY when filing a report/complaint
  if (!isValidCampusCode(d.code)) {
    return fail('Invalid department campus code');
  }
  const txt = k => String(d[k] || '').trim();
  if (!['lost', 'found'].includes(d.type)) return fail('Choose lost or found');
  const need = ['title','category','description','location','date','name','email'];
  if (need.some(k => !txt(k))) return fail('Fill all required fields');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(txt('email')))
    return fail('Enter a valid email');
  if (txt('phone') && !/^\d{10}$/.test(txt('phone')))
    return fail('Phone must be 10 digits');
  if (!/^\d{4}$/.test(txt('pin'))) return fail('PIN must be 4 digits');
  if (d.type === 'found') {
    if (!['with_me', 'submitted'].includes(d.holding))
      return fail('Say where the item is now');
    if (d.holding === 'submitted' && (!txt('place') || !txt('department')))
      return fail('Enter the place and department');
    if (!d.image) return fail('A photo is required for found items');
  }
  if (d.image && d.image.length > 2000000) return fail('Photo is too large');
  if (!limit('post-' + sid, 5, 3600)) return fail('Post limit reached. Try later.');

  let photo = '';
  if (d.image) {
    const file = DriveApp.createFile(Utilities.newBlob(
      Utilities.base64Decode(d.image), 'image/jpeg', Date.now() + '.jpg'));
    file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
    photo = 'https://drive.google.com/thumbnail?id=' + file.getId() + '&sz=w800';
  }
  const v = Object.assign({}, d, { id: Utilities.getUuid(), photo,
    status: 'open', createdAt: new Date().toISOString(), studentId: sid,
    likedBy: '', flags: 0 });
  tab('Items').appendRow(ITEM.map(c =>
    ['id','photo','status','createdAt','flags'].includes(c) ? v[c] : safe(v[c])));
  return json({ ok: true });
}

function admin(d) {
  const cache = CacheService.getScriptCache();
  const fails = Number(cache.get('admin-fail')) || 0;
  if (fails >= 10) return fail('Too many attempts. Wait 10 minutes.');
  if (!prop('ADMIN_KEY') || d.key !== prop('ADMIN_KEY')) {
    cache.put('admin-fail', String(fails + 1), 600);
    return fail('Wrong password');
  }
  if (d.action === 'adminList')
    return json({ ok: true, items: listItems('', true) });
  if (d.action === 'adminDeleteComment') {
    const c = read('Comments', COMM).find(x => x.id === d.id);
    if (!c) return fail('Comment not found');
    tab('Comments').deleteRow(c.row);
    return json({ ok: true });
  }
  const item = read('Items', ITEM).find(x => x.id === d.id);
  if (!item) return fail('Item not found');
  if (d.action === 'adminStatus') {
    if (!['open','returned','hidden'].includes(d.status))
      return fail('Invalid status');
    tab('Items').getRange(item.row, ITEM.indexOf('status') + 1).setValue(d.status);
  } else if (d.action === 'adminDelete') {
    removeItem(item);
  } else return fail('Unknown action');
  return json({ ok: true });
}

function handle(d) {
  const action = String(d.action || '');
  if (action.startsWith('admin')) return admin(d);

  // Every student request carries a valid BT ID (no campus code required to browse/interact)
  const sid = String(d.studentId || '').replace(/\s/g, '').toUpperCase();
  if (action === 'login' && isAdminId(sid)) {
    return json({ ok: true, isAdmin: true });
  }
  if (!/^(24|25|26)BT(?!0000)\d{4}$/.test(sid)) return fail('Invalid BT ID');
  if (action === 'login') return json({ ok: true, isAdmin: false });
  if (action === 'list') return json({ ok: true, items: listItems(sid, false) });
  if (action === 'create') return createItem(d, sid);

  const item = read('Items', ITEM).find(x => x.id === d.id);
  if (!item || item.status === 'hidden') return fail('Item not found');
  const set = (col, val) =>
    tab('Items').getRange(item.row, ITEM.indexOf(col) + 1).setValue(val);

  if (action === 'like') {
    const likes = String(item.likedBy).split(',').filter(String);
    set('likedBy', (likes.includes(sid) ? likes.filter(x => x !== sid)
      : likes.concat(sid)).join(','));
  } else if (action === 'comment') {
    if (!String(d.name || '').trim() || !String(d.text || '').trim())
      return fail('Enter your name and comment');
    if (!limit('com-' + sid, 20, 3600)) return fail('Comment limit reached');
    tab('Comments').appendRow([Utilities.getUuid(), item.id, safe(d.name),
      safe(d.text), new Date().toISOString(), sid]);
  } else if (action === 'report') {
    if (!limit('flag-' + sid + item.id, 1, 21600)) return fail('Already reported');
    set('flags', (Number(item.flags) || 0) + 1);
  } else if (action === 'resolve') {
    if (!limit('pin-' + item.id, 5, 600)) return fail('Too many PIN attempts');
    if (String(d.pin) !== String(item.pin)) return fail('Wrong PIN');
    set('status', 'returned');
  } else if (action === 'notify') {
    const email = String(d.email || '').trim();
    if (!/^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/.test(email))
      return fail('Enter your email');
    if (!limit('mail-' + sid, 3, 3600)) return fail('Notify limit reached');
    MailApp.sendEmail({ to: item.email, replyTo: email,
      subject: 'Campus Lost & Found: ' + item.title,
      body: String(d.name || 'A student').slice(0, 80) + ' (' + email + ')' +
        ' says:\n\n' + String(d.text || 'Please contact me.').slice(0, 500) });
  } else return fail('Unknown action');
  return json({ ok: true });
}

function doGet() {
  return json({ ok: true, service: 'Campus Lost & Found API' });
}

function doPost(e) {
  let lock;
  try {
    const d = JSON.parse(e.postData.contents);
    if (!['list', 'login', 'adminList'].includes(d.action)) {
      lock = LockService.getScriptLock();
      lock.waitLock(20000);
    }
    return handle(d);
  } catch (err) {
    console.error(err);
    return fail('Server error. Please try again.');
  } finally {
    if (lock) lock.releaseLock();
  }
}
// Deletes a post with its photo and comments
function removeItem(item) {
  const m = String(item.photo).match(/id=([\w-]+)/);
  if (m) {
    try { DriveApp.getFileById(m[1]).setTrashed(true); } catch (e) { console.warn(e); }
  }
  read('Comments', COMM).filter(c => c.itemId === item.id).reverse()
    .forEach(c => tab('Comments').deleteRow(c.row));
  tab('Items').deleteRow(item.row);
}

function removeExpired() {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const cutoff = Date.now() - 30 * 24 * 60 * 60 * 1000;
    read('Items', ITEM).reverse() // bottom up, so row numbers stay correct
      .filter(x => x.status === 'open' &&
        new Date(x.createdAt).getTime() < cutoff)
      .forEach(removeItem);
  } finally {
    lock.releaseLock();
  }
}

function startDailyCleanup() {
  ScriptApp.getProjectTriggers()
    .filter(t => t.getHandlerFunction() === 'removeExpired')
    .forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('removeExpired').timeBased()
    .everyDays(1).atHour(2).create();
}
