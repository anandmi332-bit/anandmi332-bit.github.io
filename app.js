'use strict';
/* Tracker — to-do list and calendar. Works offline; syncs through /api/sync. */
(() => {
  // ================================================================ utilities
  const $ = (s, r = document) => r.querySelector(s);

  function h(tag, props, ...kids) {
    const el = document.createElement(tag);
    if (props) {
      for (const [k, v] of Object.entries(props)) {
        if (v == null || v === false) continue;
        if (k === 'class') el.className = v;
        else if (k === 'style') el.style.cssText = v;
        else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
        else if (k in el && typeof v !== 'string') el[k] = v;
        else if (k === 'value') el.value = v;
        else el.setAttribute(k, v === true ? '' : v);
      }
    }
    for (const kid of kids.flat(Infinity)) {
      if (kid == null || kid === false) continue;
      el.append(kid instanceof Node ? kid : String(kid));
    }
    return el;
  }

  const ICONS = {
    today: '<path d="M7 3v3M17 3v3M4 9h16M5 5h14a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1Z"/><path d="M9 14l2 2 4-4"/>',
    upcoming: '<path d="M4 6h16M4 12h10M4 18h6"/><path d="M17 15l3 3-3 3"/>',
    inbox: '<path d="M4 13l2.5-7h11L20 13v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1v-5Z"/><path d="M4 13h4.5l1 2h5l1-2H20"/>',
    calendar: '<rect x="4" y="5" width="16" height="15" rx="1.5"/><path d="M4 10h16M8 3v4M16 3v4M8 14h2M14 14h2M8 17h2"/>',
    done: '<circle cx="12" cy="12" r="8.5"/><path d="M8.5 12.5l2.3 2.3 4.7-5"/>',
    search: '<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4 4"/>',
    settings: '<circle cx="12" cy="12" r="3"/><path d="M12 2.8v2.4M12 18.8v2.4M4.2 7.5l2.1 1.2M17.7 15.3l2.1 1.2M4.2 16.5l2.1-1.2M17.7 8.7l2.1-1.2"/>',
    menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    repeat: '<path d="M17 3l3 3-3 3"/><path d="M4 12V9a3 3 0 0 1 3-3h13"/><path d="M7 21l-3-3 3-3"/><path d="M20 12v3a3 3 0 0 1-3 3H4"/>',
    chevL: '<path d="M15 5l-7 7 7 7"/>',
    chevR: '<path d="M9 5l7 7-7 7"/>',
    close: '<path d="M6 6l12 12M18 6L6 18"/>',
    dots: '<circle cx="6" cy="12" r="1.3"/><circle cx="12" cy="12" r="1.3"/><circle cx="18" cy="12" r="1.3"/>',
    clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
    tag: '<path d="M3.5 12.5V4.5h8l9 9-8 8-9-9Z"/><circle cx="8" cy="9" r="1.3"/>',
    eye: '<path d="M2.5 12s3.5-6.5 9.5-6.5 9.5 6.5 9.5 6.5-3.5 6.5-9.5 6.5S2.5 12 2.5 12Z"/><circle cx="12" cy="12" r="2.8"/>',
  };
  // replaceChildren that skips null/false and flattens arrays
  function fill(el, ...kids) {
    el.replaceChildren(...kids.flat(Infinity).filter((k) => k != null && k !== false));
    return el;
  }

  function icon(name, cls = '') {
    const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    s.setAttribute('viewBox', '0 0 24 24');
    s.setAttribute('class', 'ic ' + cls);
    s.setAttribute('aria-hidden', 'true');
    s.innerHTML = ICONS[name];
    return s;
  }

  const LS = {
    get(k, d) { try { const v = localStorage.getItem('tracker:' + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
    set(k, v) { localStorage.setItem('tracker:' + k, JSON.stringify(v)); },
    del(k) { localStorage.removeItem('tracker:' + k); },
  };

  const uid = () => (crypto.randomUUID ? crypto.randomUUID()
    : 'id-' + Date.now().toString(36) + Math.random().toString(36).slice(2));

  // ---------------------------------------------------------------- dates
  const pad = (n) => String(n).padStart(2, '0');
  const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const parseYmd = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
  const todayStr = () => ymd(new Date());
  const addDays = (s, n) => { const d = parseYmd(s); d.setDate(d.getDate() + n); return ymd(d); };
  function addMonths(s, n) {
    const d = parseYmd(s); const day = d.getDate();
    d.setDate(1); d.setMonth(d.getMonth() + n);
    const last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
    d.setDate(Math.min(day, last));
    return ymd(d);
  }
  const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August',
    'September', 'October', 'November', 'December'];

  function dateLabel(s) {
    const t = todayStr();
    if (s === t) return 'Today';
    if (s === addDays(t, 1)) return 'Tomorrow';
    if (s === addDays(t, -1)) return 'Yesterday';
    const d = parseYmd(s);
    const diff = Math.round((d - parseYmd(t)) / 86400000);
    if (diff > 1 && diff < 7) return WEEKDAYS[d.getDay()];
    const base = `${d.getDate()} ${MONTHS[d.getMonth()].slice(0, 3)}`;
    return d.getFullYear() === new Date().getFullYear() ? base : `${base} ${d.getFullYear()}`;
  }
  function longDate(s) {
    const d = parseYmd(s);
    return `${WEEKDAYS[d.getDay()].slice(0, 3)}, ${d.getDate()} ${MONTHS[d.getMonth()].slice(0, 3)}`;
  }
  function timeLabel(t) {
    if (!t) return '';
    let [hh, mm] = t.split(':').map(Number);
    const ap = hh >= 12 ? 'pm' : 'am';
    hh = hh % 12 || 12;
    return mm ? `${hh}:${pad(mm)}${ap}` : `${hh}${ap}`;
  }

  const REPEAT_OPTIONS = [
    ['', 'Does not repeat'], ['daily', 'Every day'], ['weekdays', 'Every weekday (Mon–Fri)'],
    ['weekly', 'Every week'], ['monthly', 'Every month'], ['yearly', 'Every year'],
  ];
  function repeatLabel(r) {
    if (!r) return '';
    if (typeof r === 'object') return `Every ${r.every} ${r.unit}${r.every > 1 ? 's' : ''}`;
    return (REPEAT_OPTIONS.find(([v]) => v === r) || [, r])[1];
  }
  function stepRepeat(due, r) {
    if (typeof r === 'object' && r) {
      const n = Math.max(1, r.every | 0);
      if (r.unit === 'day') return addDays(due, n);
      if (r.unit === 'week') return addDays(due, 7 * n);
      if (r.unit === 'month') return addMonths(due, n);
      if (r.unit === 'year') return addMonths(due, 12 * n);
    }
    switch (r) {
      case 'daily': return addDays(due, 1);
      case 'weekly': return addDays(due, 7);
      case 'monthly': return addMonths(due, 1);
      case 'yearly': return addMonths(due, 12);
      case 'weekdays': {
        let d = addDays(due, 1);
        while ([0, 6].includes(parseYmd(d).getDay())) d = addDays(d, 1);
        return d;
      }
      default: return addDays(due, 1);
    }
  }
  function nextDue(due, r) {
    const t = todayStr();
    let d = stepRepeat(due, r);
    for (let i = 0; d < t && i < 2000; i++) d = stepRepeat(d, r);
    return d;
  }

  // ---------------------------------------------------------------- quick add parser
  const WD_RE = '(sunday|monday|mon|tuesday|tue|tues|wednesday|wed|thursday|thu|thurs|friday|fri|saturday)';
  const MON_RE = '(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)';
  const wdIndex = (w) => ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'].indexOf(w.slice(0, 3).toLowerCase());
  const monIndex = (m) => ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']
    .indexOf(m.slice(0, 3).toLowerCase());
  function nextWeekday(idx, fromStr, includeToday) {
    let d = includeToday ? fromStr : addDays(fromStr, 1);
    for (let i = 0; i < 7; i++) { if (parseYmd(d).getDay() === idx) return d; d = addDays(d, 1); }
    return d;
  }
  function validDate(y, m, d) {
    const dt = new Date(y, m, d);
    return dt.getFullYear() === y && dt.getMonth() === m && dt.getDate() === d ? ymd(dt) : null;
  }

  function parseQuick(input) {
    let s = ' ' + input + ' ';
    const out = { title: '', due: null, time: null, priority: 4, projectName: null, labels: [], repeat: null };
    const t = todayStr();
    const take = (re, fn) => {
      const m = re.exec(s);
      if (!m) return false;
      const r = fn(m);
      if (r === false) return false;
      s = s.slice(0, m.index) + ' ' + s.slice(m.index + m[0].length);
      return true;
    };

    // repeat
    take(/\bevery\s+(\d+)\s+(day|week|month|year)s?\b/i, (m) => { out.repeat = { every: +m[1], unit: m[2].toLowerCase() }; });
    if (!out.repeat) take(/\bevery\s+weekdays?\b/i, () => { out.repeat = 'weekdays'; });
    if (!out.repeat) take(/\b(every\s+day|daily)\b/i, () => { out.repeat = 'daily'; });
    if (!out.repeat) take(new RegExp('\\bevery\\s+' + WD_RE + '\\b', 'i'), (m) => {
      out.repeat = 'weekly'; out.due = nextWeekday(wdIndex(m[1]), t, true);
    });
    if (!out.repeat) take(/\b(every\s+week|weekly)\b/i, () => { out.repeat = 'weekly'; });
    if (!out.repeat) take(/\b(every\s+month|monthly)\b/i, () => { out.repeat = 'monthly'; });
    if (!out.repeat) take(/\b(every\s+year|yearly)\b/i, () => { out.repeat = 'yearly'; });

    // priority, project, labels
    take(/(^|\s)p([1-4])(?=\s)/i, (m) => { out.priority = +m[2]; });
    take(/(^|\s)#([\p{L}\p{N}_-]+)/u, (m) => { out.projectName = m[2]; });
    while (take(/(^|\s)@([\p{L}\p{N}_-]+)/u, (m) => { out.labels.push(m[2].toLowerCase()); }));

    // time
    const setTime = (hh, mm) => { if (hh > 23 || mm > 59) return false; out.time = `${pad(hh)}:${pad(mm)}`; };
    take(/\b(?:at\s+)?(\d{1,2})(?:[:.](\d{2}))?\s*(am|pm)\b/i, (m) => {
      let hh = +m[1]; const mm = +(m[2] || 0);
      if (hh < 1 || hh > 12) return false;
      if (m[3].toLowerCase() === 'pm' && hh < 12) hh += 12;
      if (m[3].toLowerCase() === 'am' && hh === 12) hh = 0;
      return setTime(hh, mm);
    }) ||
    take(/\b(?:at\s+)?([01]?\d|2[0-3]):([0-5]\d)\b/i, (m) => setTime(+m[1], +m[2])) ||
    take(/\bat\s+(\d{1,2})\b/i, (m) => { let hh = +m[1]; if (hh >= 1 && hh <= 7) hh += 12; return setTime(hh, 0); }) ||
    take(/\b(noon)\b/i, () => setTime(12, 0));

    // date
    if (!out.due) {
      take(/\b(today|tod|tonight)\b/i, () => { out.due = t; }) ||
      take(/\b(tomorrow|tmrw|tmr)\b/i, () => { out.due = addDays(t, 1); }) ||
      take(/\bin\s+(\d+)\s+(day|week|month)s?\b/i, (m) => {
        const n = +m[1]; const u = m[2].toLowerCase();
        out.due = u === 'day' ? addDays(t, n) : u === 'week' ? addDays(t, 7 * n) : addMonths(t, n);
      }) ||
      take(/\bnext\s+week\b/i, () => { out.due = nextWeekday(1, t, false); }) ||
      take(/\bnext\s+month\b/i, () => { const d = parseYmd(addMonths(t, 1)); d.setDate(1); out.due = ymd(d); }) ||
      take(/\b(\d{4})-(\d{1,2})-(\d{1,2})\b/, (m) => { const d = validDate(+m[1], +m[2] - 1, +m[3]); if (!d) return false; out.due = d; }) ||
      take(/\b(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/, (m) => {
        let y = m[3] ? +m[3] : new Date().getFullYear(); if (y < 100) y += 2000;
        let d = validDate(y, +m[2] - 1, +m[1]); if (!d) return false;
        if (!m[3] && d < t) d = validDate(y + 1, +m[2] - 1, +m[1]) || d;
        out.due = d;
      }) ||
      take(new RegExp('\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+' + MON_RE + '(?:\\s+(\\d{4}))?\\b', 'i'), (m) => {
        const y = m[3] ? +m[3] : new Date().getFullYear();
        let d = validDate(y, monIndex(m[2]), +m[1]); if (!d) return false;
        if (!m[3] && d < t) d = validDate(y + 1, monIndex(m[2]), +m[1]) || d;
        out.due = d;
      }) ||
      take(new RegExp('\\b' + MON_RE + '\\s+(\\d{1,2})(?:st|nd|rd|th)?(?:,?\\s+(\\d{4}))?\\b', 'i'), (m) => {
        const y = m[3] ? +m[3] : new Date().getFullYear();
        let d = validDate(y, monIndex(m[1]), +m[2]); if (!d) return false;
        if (!m[3] && d < t) d = validDate(y + 1, monIndex(m[1]), +m[2]) || d;
        out.due = d;
      }) ||
      take(new RegExp('\\b(?:next\\s+|on\\s+|this\\s+)?' + WD_RE + '\\b', 'i'), (m) => {
        out.due = nextWeekday(wdIndex(m[1]), t, false);
      });
    }
    if (out.repeat && !out.due) out.due = t;
    if (out.time && !out.due) out.due = t;

    out.title = s.replace(/\s+/g, ' ').replace(/\s+(on|by|at|due)$/i, '').trim();
    return out;
  }

  // ================================================================ state
  let items = LS.get('items', {});          // id -> {id, kind, data, updated_at, deleted}
  let pending = new Set(LS.get('pending', []));
  let token = LS.get('token', null);
  let user = LS.get('user', null);
  let theme = LS.get('theme', 'auto');
  let lastSync = LS.get('lastSync', 0);
  const ui = { view: LS.get('view', 'today'), projectId: LS.get('projectId', null),
    calMonth: todayStr().slice(0, 7), calDay: todayStr(), search: '', navOpen: false };

  function save() {
    LS.set('items', items); LS.set('pending', [...pending]);
  }

  function put(kind, data, deleted = false) {
    const prev = items[data.id];
    items[data.id] = { id: data.id, kind, data, deleted,
      updated_at: Math.max(Date.now(), prev ? prev.updated_at + 1 : 0) };
    pending.add(data.id);
    save();
    scheduleSync();
  }

  const live = (kind) => Object.values(items).filter((r) => r.kind === kind && !r.deleted).map((r) => r.data);
  const allTasks = () => live('task');
  const allProjects = () => live('project').sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
  const projectById = (id) => (id && items[id] && !items[id].deleted ? items[id].data : null);

  function sortTasks(list) {
    return list.sort((a, b) =>
      (a.due || '9999') .localeCompare(b.due || '9999') ||
      (a.time || '99').localeCompare(b.time || '99') ||
      a.priority - b.priority || (a.createdAt || 0) - (b.createdAt || 0));
  }

  // ================================================================ Google sign-in + Drive storage
  // Tasks are kept in one JSON file in the user's Google Drive "app data" folder:
  // a hidden folder only Tracker can see. Every device merges that file with its
  // local copy (newest change of each item wins) and writes the result back.
  const CONFIG = window.TRACKER_CONFIG || {};
  const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.appdata';
  const SCOPES = 'openid email profile ' + DRIVE_SCOPE;
  // Optional: tasks with a date and time are also put in the user's Google Calendar,
  // so Google Calendar reminds them even when Tracker is closed.
  const CAL_SCOPE = 'https://www.googleapis.com/auth/calendar.events';
  const CAL = 'https://www.googleapis.com/calendar/v3/calendars/primary/events';
  let calOn = LS.get('calOn', false);
  let calDone = LS.get('calDone', {}); // task id -> what was last written to the calendar ('' = removed)
  let calBusy = false, calAgain = false, calError = '';
  const FILE_NAME = 'tracker-data.json';
  const DRIVE = 'https://www.googleapis.com/drive/v3';
  const UPLOAD = 'https://www.googleapis.com/upload/drive/v3';
  const PRUNE_AFTER = 90 * 86400000; // forget deleted items after 90 days
  let tokenClient = null;
  let tokenWaiters = [];
  let fileId = LS.get('fileId', null);

  const tokenValid = () => !!(token && token.expires_at > Date.now() + 60000);

  function initGoogle() {
    if (tokenClient) return true;
    if (!CONFIG.googleClientId || !window.google?.accounts?.oauth2) return false;
    tokenClient = google.accounts.oauth2.initTokenClient({
      client_id: CONFIG.googleClientId,
      scope: SCOPES,
      callback: (resp) => finishToken(resp),
      error_callback: (err) => finishToken({ error: (err && err.type) || 'popup_closed' }),
    });
    return true;
  }

  function finishToken(resp) {
    const waiters = tokenWaiters;
    tokenWaiters = [];
    let error = resp.error ? String(resp.error) : null;
    if (!error && !google.accounts.oauth2.hasGrantedAllScopes(resp, DRIVE_SCOPE)) error = 'drive_denied';
    if (error) { waiters.forEach((w) => w.reject(new Error(error))); return; }
    token = { access_token: resp.access_token, expires_at: Date.now() + (Number(resp.expires_in) || 3600) * 1000,
      cal: google.accounts.oauth2.hasGrantedAllScopes(resp, CAL_SCOPE) };
    LS.set('token', token);
    waiters.forEach((w) => w.resolve(token));
  }

  // Opens Google's sign-in popup; must be called from a tap or click.
  function requestToken(prompt, withCalendar = calOn) {
    return new Promise((resolve, reject) => {
      if (!initGoogle()) { reject(new Error('google_not_ready')); return; }
      tokenWaiters.push({ resolve, reject });
      if (tokenWaiters.length === 1) {
        tokenClient.requestAccessToken({ prompt, scope: withCalendar ? SCOPES + ' ' + CAL_SCOPE : SCOPES,
          include_granted_scopes: true, ...(user && user.email ? { login_hint: user.email } : {}) });
      }
    });
  }

  async function reconnect() {
    try { await requestToken(''); setSyncState('ok'); sync(); }
    catch (e) { toast(e.message === 'drive_denied' ? 'Tracker needs Google Drive access to sync' : 'Could not connect to Google'); }
  }

  class AuthNeeded extends Error {}

  async function gfetch(url, opts = {}) {
    if (!tokenValid()) throw new AuthNeeded('auth');
    const res = await fetch(url, { ...opts,
      headers: { Authorization: 'Bearer ' + token.access_token, ...(opts.headers || {}) } });
    if (res.status === 401) { token = null; LS.del('token'); throw new AuthNeeded('auth'); }
    if (!res.ok) {
      let detail = '';
      try { const j = await res.json(); detail = (j.error && (j.error.message || j.error.status)) || ''; } catch { /* not JSON */ }
      const e = new Error(`Google error ${res.status}${detail ? ': ' + detail : ''}`); e.status = res.status; throw e;
    }
    return res;
  }

  async function driveMeta() {
    if (fileId) {
      try { return await (await gfetch(`${DRIVE}/files/${fileId}?fields=id,version,trashed`)).json(); }
      catch (e) { if (e.status !== 404) throw e; fileId = null; LS.del('fileId'); }
    }
    const q = encodeURIComponent(`name='${FILE_NAME}' and trashed=false`);
    const list = await (await gfetch(`${DRIVE}/files?spaces=appDataFolder&q=${q}&fields=files(id,version)&orderBy=createdTime`)).json();
    const f = (list.files && list.files[0]) || null;
    if (f) { fileId = f.id; LS.set('fileId', fileId); }
    return f;
  }

  async function driveDownload(id) {
    const data = await (await gfetch(`${DRIVE}/files/${id}?alt=media`)).json().catch(() => null);
    return data && data.items && typeof data.items === 'object' ? data.items : {};
  }

  async function driveCreate(body) {
    const boundary = 'tracker' + Math.random().toString(36).slice(2);
    const payload = `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n` +
      JSON.stringify({ name: FILE_NAME, parents: ['appDataFolder'], mimeType: 'application/json' }) +
      `\r\n--${boundary}\r\nContent-Type: application/json\r\n\r\n${body}\r\n--${boundary}--`;
    const f = await (await gfetch(`${UPLOAD}/files?uploadType=multipart&fields=id,version`, {
      method: 'POST', headers: { 'Content-Type': `multipart/related; boundary=${boundary}` }, body: payload })).json();
    fileId = f.id; LS.set('fileId', fileId);
  }

  async function driveUpdate(id, body) {
    await gfetch(`${UPLOAD}/files/${id}?uploadType=media&fields=id,version`, {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body });
  }

  let syncing = false, syncAgain = false, syncTimer = null, syncState = 'ok', lastSyncError = '';
  function scheduleSync(delay = 1200) { clearTimeout(syncTimer); syncTimer = setTimeout(sync, delay); }

  async function sync() {
    if (!user) return;
    if (!tokenValid()) { setSyncState(navigator.onLine ? 'auth' : 'offline'); return; }
    if (syncing) { syncAgain = true; return; }
    syncing = true; setSyncState('syncing');
    let changed = false;
    try {
      for (let attempt = 0; attempt < 3; attempt++) {
        const meta = await driveMeta();
        const remote = meta ? await driveDownload(meta.id) : {};
        for (const r of Object.values(remote)) {
          if (!r || typeof r.id !== 'string' || !Number.isFinite(r.updated_at)) continue;
          const l = items[r.id];
          if (!l || l.updated_at < r.updated_at) { items[r.id] = r; changed = true; }
        }
        const cutoff = Date.now() - PRUNE_AFTER;
        for (const [id, r] of Object.entries(items)) {
          if (r.deleted && r.updated_at < cutoff && !pending.has(id)) delete items[id];
        }
        for (const id of pending) if (!items[id]) pending.delete(id);
        const sentAt = new Map([...pending].map((id) => [id, items[id].updated_at]));
        const needUpload = !meta ||
          Object.values(items).some((l) => !remote[l.id] || remote[l.id].updated_at < l.updated_at) ||
          Object.keys(remote).some((id) => !items[id]);
        if (needUpload) {
          const body = JSON.stringify({ app: 'tracker', format: 1, savedAt: Date.now(), items });
          if (meta) {
            // If another device saved since we read the file, merge again instead of overwriting it.
            const now = await (await gfetch(`${DRIVE}/files/${meta.id}?fields=version`)).json();
            if (now.version !== meta.version) continue;
            await driveUpdate(meta.id, body);
          } else {
            await driveCreate(body);
          }
        }
        for (const [id, at] of sentAt) if (items[id] && items[id].updated_at === at) pending.delete(id);
        break;
      }
      lastSync = Date.now();
      LS.set('lastSync', lastSync); save();
      setSyncState(pending.size ? 'syncing' : 'ok');
      if (pending.size) syncAgain = true;
      if (changed) render();
      calSync();
    } catch (e) {
      if (e instanceof AuthNeeded) setSyncState('auth');
      else { lastSyncError = e.message || String(e); setSyncState(navigator.onLine ? 'error' : 'offline'); }
    } finally {
      syncing = false;
      if (syncAgain) { syncAgain = false; scheduleSync(800); }
    }
  }

  const hexId = (id) => 'trk' + Array.from(new TextEncoder().encode(id), (b) => b.toString(16).padStart(2, '0')).join('');
  const localStamp = (d) => `${ymd(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}:00`;

  async function calSync() {
    if (!calOn || !user || !tokenValid() || !token.cal) return;
    if (calBusy) { calAgain = true; return; }
    calBusy = true;
    try {
      const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
      const today = todayStr();
      for (const r of Object.values(items)) {
        if (r.kind !== 'task') continue;
        const t = r.data || {};
        const known = calDone[r.id] !== undefined;
        const want = !r.deleted && !t.done && !!t.due && !!t.time && (t.due >= today || known);
        const sig = want ? [t.title, t.due, t.time, t.notes || ''].join('\u0001') : '';
        if (!known && !want) continue;
        if (calDone[r.id] === sig) continue;
        const url = `${CAL}/${hexId(r.id)}`;
        if (want) {
          const start = new Date(`${t.due}T${t.time}:00`);
          const body = { summary: t.title, description: (t.notes ? t.notes + '\n\n' : '') + 'From Tracker',
            start: { dateTime: localStamp(start), timeZone: tz },
            end: { dateTime: localStamp(new Date(start.getTime() + 15 * 60000)), timeZone: tz },
            reminders: { useDefault: false, overrides: [{ method: 'popup', minutes: 0 }] }, status: 'confirmed' };
          const opts = (m, b) => ({ method: m, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) });
          try { await gfetch(url, opts('PUT', body)); }
          catch (e) { if (e.status !== 404) throw e; await gfetch(CAL, opts('POST', { id: hexId(r.id), ...body })); }
        } else {
          try { await gfetch(url, { method: 'DELETE' }); }
          catch (e) { if (e.status !== 404 && e.status !== 410) throw e; }
        }
        if (sig) calDone[r.id] = sig; else delete calDone[r.id];
        LS.set('calDone', calDone);
      }
      calError = '';
    } catch (e) {
      if (!(e instanceof AuthNeeded)) calError = /has not been used|is disabled|accessNotConfigured/i.test(e.message)
        ? 'Google Calendar API is off in Google Cloud. Turn it on, then tap Sync now.' : e.message;
    } finally {
      calBusy = false;
      if (calAgain) { calAgain = false; calSync(); }
    }
  }

  async function enableCalendar() {
    try { await requestToken('', true); }
    catch { toast('Could not connect to Google'); return false; }
    if (!token.cal) { toast('Google Calendar access was not allowed'); return false; }
    calOn = true; LS.set('calOn', true);
    await calSync();
    toast(calError ? 'Calendar: ' + calError : 'Reminders added to Google Calendar');
    return true;
  }

  function setSyncState(s) {
    syncState = s;
    const bar = $('#authbar');
    if (bar) bar.hidden = s !== 'auth';
    const el = $('#sync');
    if (!el) return;
    const text = { ok: 'Saved to Google Drive', syncing: 'Syncing…', offline: 'Offline · saved on this device',
      error: 'Sync failed · will retry', auth: 'Tap to reconnect Google' }[s];
    el.className = 'sync st-' + s;
    el.title = text;
    $('.sync-text', el).textContent = text;
  }

  // ================================================================ actions
  function findProjectByName(name) {
    const key = name.toLowerCase().replace(/[\s_-]/g, '');
    return allProjects().find((p) => p.name.toLowerCase().replace(/[\s_-]/g, '') === key);
  }

  function addTaskFromText(text, defaults = {}) {
    const p = parseQuick(text);
    if (!p.title) { toast('Type a task name'); return false; }
    let projectId = defaults.projectId || null;
    if (p.projectName) {
      let proj = findProjectByName(p.projectName);
      if (!proj) {
        proj = { id: uid(), name: p.projectName.replace(/[_-]/g, ' '), color: PROJECT_COLORS[allProjects().length % PROJECT_COLORS.length], createdAt: Date.now() };
        put('project', proj);
      }
      projectId = proj.id;
    }
    const task = {
      id: uid(), title: p.title, notes: '', due: p.due || defaults.due || null, time: p.time,
      priority: p.priority, projectId, labels: p.labels, repeat: p.repeat, done: false,
      doneAt: null, createdAt: Date.now(),
    };
    put('task', task);
    toast(task.due ? `Added for ${dateLabel(task.due)}${task.time ? ' ' + timeLabel(task.time) : ''}` : 'Task added');
    return true;
  }

  function toggleDone(task) {
    if (!task.done && task.repeat && task.due) {
      put('task', { ...task, id: uid(), repeat: null, done: true, doneAt: Date.now(), copyOf: task.id, createdAt: Date.now() });
      const due = nextDue(task.due, task.repeat);
      put('task', { ...task, due });
      toast(`Done · next: ${dateLabel(due)}`);
    } else {
      put('task', { ...task, done: !task.done, doneAt: task.done ? null : Date.now() });
      if (!task.done) toast('Completed', () => put('task', { ...task, done: false, doneAt: null }) || render());
    }
    render();
  }

  // ================================================================ UI: toasts and modals
  let toastTimer;
  function toast(msg, undo) {
    let el = $('#toast');
    if (!el) { el = h('div', { id: 'toast', role: 'status' }); document.body.append(el); }
    fill(el, h('span', null, msg),
      undo ? h('button', { class: 'link', onclick: () => { undo(); el.classList.remove('show'); } }, 'Undo') : null);
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), undo ? 5000 : 2200);
  }

  function modal(title, body, { wide = false } = {}) {
    const close = () => { wrap.remove(); document.removeEventListener('keydown', onKey); };
    const onKey = (e) => { if (e.key === 'Escape') close(); };
    const wrap = h('div', { class: 'modal-wrap', onclick: (e) => { if (e.target === wrap) close(); } },
      h('div', { class: 'modal' + (wide ? ' wide' : ''), role: 'dialog', 'aria-modal': 'true', 'aria-label': title },
        h('div', { class: 'modal-head' }, h('h2', null, title),
          h('button', { class: 'icon-btn', 'aria-label': 'Close', onclick: close }, icon('close'))),
        typeof body === 'function' ? body(close) : body));
    document.addEventListener('keydown', onKey);
    document.body.append(wrap);
    const first = wrap.querySelector('input, textarea, select');
    if (first && matchMedia('(pointer: fine)').matches) first.focus();
    return close;
  }

  const PROJECT_COLORS = ['#0f766e', '#2563eb', '#7c3aed', '#db2777', '#ea580c', '#ca8a04', '#16a34a', '#64748b'];

  function projectOptions(selected) {
    return [h('option', { value: '', selected: !selected }, 'Inbox'),
      ...allProjects().map((p) => h('option', { value: p.id, selected: p.id === selected }, p.name))];
  }

  function openTaskEditor(task, defaults = {}) {
    const isNew = !task;
    const t = task || { id: uid(), title: '', notes: '', due: defaults.due || null, time: null, priority: 4,
      projectId: defaults.projectId || null, labels: [], repeat: null, done: false, doneAt: null, createdAt: Date.now() };
    const repeatVal = typeof t.repeat === 'object' && t.repeat ? 'custom' : (t.repeat || '');
    modal(isNew ? 'New task' : 'Edit task', (close) => {
      const f = {
        title: h('input', { type: 'text', value: t.title, placeholder: 'Task name', maxlength: '300', required: true }),
        notes: h('textarea', { rows: '3', placeholder: 'Notes', maxlength: '4000' }, t.notes || ''),
        due: h('input', { type: 'date', value: t.due || '' }),
        time: h('input', { type: 'time', value: t.time || '' }),
        priority: h('select', null, [1, 2, 3, 4].map((p) =>
          h('option', { value: String(p), selected: t.priority === p }, p === 4 ? 'Priority 4 (none)' : `Priority ${p}`))),
        project: h('select', null, projectOptions(t.projectId)),
        labels: h('input', { type: 'text', value: (t.labels || []).join(', '), placeholder: 'e.g. home, urgent' }),
        repeat: h('select', null,
          REPEAT_OPTIONS.map(([v, l]) => h('option', { value: v, selected: repeatVal === v }, l)),
          repeatVal === 'custom' ? h('option', { value: 'custom', selected: true }, repeatLabel(t.repeat)) : null),
      };
      const err = h('p', { class: 'form-error' });
      const submit = (e) => {
        e.preventDefault();
        const title = f.title.value.trim();
        if (!title) { err.textContent = 'Task name is required'; return; }
        const rv = f.repeat.value;
        const repeat = rv === 'custom' ? t.repeat : rv || null;
        const due = f.due.value || (repeat || f.time.value ? todayStr() : null);
        put('task', { ...t, title, notes: f.notes.value.trim(), due, time: f.time.value || null,
          priority: +f.priority.value, projectId: f.project.value || null, repeat,
          labels: f.labels.value.split(',').map((x) => x.trim().toLowerCase().replace(/^@/, '')).filter(Boolean) });
        close(); render();
      };
      return h('form', { class: 'form', onsubmit: submit },
        field('Task', f.title), field('Notes', f.notes),
        h('div', { class: 'row2' }, field('Date', f.due), field('Time', f.time)),
        h('div', { class: 'row2' }, field('Priority', f.priority), field('Project', f.project)),
        h('div', { class: 'row2' }, field('Repeat', f.repeat), field('Labels', f.labels)),
        err,
        h('div', { class: 'form-actions' },
          !isNew ? h('button', { type: 'button', class: 'btn danger-ghost', onclick: () => {
            put('task', t, true); close(); render(); toast('Task deleted', () => { put('task', { ...t }); render(); });
          } }, 'Delete') : null,
          !isNew ? h('button', { type: 'button', class: 'btn ghost', onclick: () => { close(); toggleDone(t); } },
            t.done ? 'Mark not done' : 'Complete') : null,
          h('span', { class: 'spacer' }),
          h('button', { type: 'submit', class: 'btn primary' }, isNew ? 'Add task' : 'Save')));
    });
  }

  function field(label, input) {
    return h('label', { class: 'field' }, h('span', null, label), input);
  }

  function openProjectEditor(project) {
    const isNew = !project;
    const p = project || { id: uid(), name: '', color: PROJECT_COLORS[allProjects().length % PROJECT_COLORS.length], createdAt: Date.now() };
    modal(isNew ? 'New project' : 'Edit project', (close) => {
      const name = h('input', { type: 'text', value: p.name, placeholder: 'Project name', maxlength: '60' });
      let color = p.color;
      const swatches = h('div', { class: 'swatches' });
      const drawSwatches = () => fill(swatches, ...PROJECT_COLORS.map((c) =>
        h('button', { type: 'button', class: 'swatch' + (c === color ? ' on' : ''), style: `background:${c}`,
          'aria-label': 'Colour ' + c, onclick: () => { color = c; drawSwatches(); } })));
      drawSwatches();
      const submit = (e) => {
        e.preventDefault();
        const n = name.value.trim();
        if (!n) return;
        put('project', { ...p, name: n, color });
        close();
        ui.view = 'project'; ui.projectId = p.id; render();
      };
      return h('form', { class: 'form', onsubmit: submit },
        field('Name', name), h('div', { class: 'field' }, h('span', null, 'Colour'), swatches),
        h('div', { class: 'form-actions' },
          !isNew ? h('button', { type: 'button', class: 'btn danger-ghost', onclick: () => {
            const tasks = allTasks().filter((t) => t.projectId === p.id);
            if (!confirm(`Delete "${p.name}"${tasks.length ? ` and its ${tasks.length} task(s)` : ''}?`)) return;
            tasks.forEach((t) => put('task', t, true));
            put('project', p, true);
            close(); ui.view = 'inbox'; render();
          } }, 'Delete project') : null,
          h('span', { class: 'spacer' }),
          h('button', { type: 'submit', class: 'btn primary' }, isNew ? 'Add project' : 'Save')));
    });
  }

  let installPrompt = null;
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installPrompt = e; });

  function openSettings() {
    modal('Settings', (close) => {
      const themeSel = h('select', { onchange: () => { theme = themeSel.value; LS.set('theme', theme); applyTheme(); } },
        [['auto', 'Same as device'], ['light', 'Light'], ['dark', 'Dark']].map(([v, l]) =>
          h('option', { value: v, selected: theme === v }, l)));
      const backup = () => {
        const blob = new Blob([JSON.stringify({ app: 'tracker', format: 1, savedAt: Date.now(), items }, null, 1)],
          { type: 'application/json' });
        const a = h('a', { href: URL.createObjectURL(blob), download: `tracker-backup-${todayStr()}.json` });
        document.body.append(a); a.click(); a.remove();
      };
      const notifState = !('Notification' in window) ? 'unsupported' : Notification.permission;
      return h('div', { class: 'settings' },
        h('section', null, h('h3', null, 'Account'),
          h('div', { class: 'acct' },
            user?.picture ? h('img', { src: user.picture, alt: '', referrerpolicy: 'no-referrer' }) : null,
            h('div', null, h('strong', null, user?.name || ''), h('div', { class: 'muted small' }, user?.email || ''))),
          h('p', { class: 'muted small' }, 'Your tasks are saved in your Google Drive, in a hidden folder only Tracker can open.'),
          h('p', { class: 'muted small' }, lastSync ? `Last synced ${new Date(lastSync).toLocaleString()}` : 'Not synced yet'),
          syncState === 'error' && lastSyncError ? h('p', { class: 'small', style: 'color:#f59e0b' }, 'Sync error: ' + lastSyncError) : null,
          h('div', { class: 'btn-row' },
            h('button', { class: 'btn ghost', onclick: () => { if (tokenValid()) { sync(); toast('Syncing…'); } else reconnect(); } }, 'Sync now'),
            h('button', { class: 'btn ghost', onclick: backup }, 'Download backup'),
            h('button', { class: 'btn danger-ghost', onclick: () => {
              if (pending.size && !confirm('Some changes are not in Google Drive yet. Log out anyway?')) return;
              close(); logoutLocal();
            } }, 'Log out'))),
        h('section', null, h('h3', null, 'Appearance'), field('Theme', themeSel)),
        h('section', null, h('h3', null, 'Reminders'),
          h('p', { class: 'muted small' }, 'Tasks with a time show a notification at that time while Tracker is open.'),
          h('p', { class: 'muted small' }, 'To be reminded even when Tracker is closed, put them in Google Calendar. Google Calendar then notifies you on your phone and PC.'),
          calOn ? h('div', null,
            h('p', { class: 'ok small' }, 'Google Calendar reminders are on.'),
            calError ? h('p', { class: 'small', style: 'color:#f59e0b' }, 'Calendar error: ' + calError) : null,
            h('button', { class: 'btn ghost', onclick: () => { calOn = false; LS.set('calOn', false); close(); openSettings(); } }, 'Stop adding to Google Calendar'))
            : h('button', { class: 'btn primary', onclick: async () => { await enableCalendar(); close(); openSettings(); } },
              'Remind me with Google Calendar'),
          notifState === 'granted' ? h('p', { class: 'ok small' }, 'Reminders are on.')
            : notifState === 'unsupported' ? h('p', { class: 'muted small' }, 'This browser does not support notifications.')
            : h('button', { class: 'btn ghost', onclick: async () => {
              const r = await Notification.requestPermission(); toast(r === 'granted' ? 'Reminders on' : 'Reminders blocked');
              close(); openSettings();
            } }, 'Turn on reminders')),
        h('section', null, h('h3', null, 'Install app'),
          installPrompt ? h('button', { class: 'btn primary', onclick: async () => {
            installPrompt.prompt(); await installPrompt.userChoice; installPrompt = null; close();
          } }, 'Install Tracker on this device')
            : h('p', { class: 'muted small' }, 'Android (Chrome): menu ⋮ → "Install app" / "Add to Home screen". PC (Chrome/Edge): install icon in the address bar.')),
        h('section', null, h('h3', null, 'Quick add tips'),
          h('ul', { class: 'tips' },
            h('li', null, h('code', null, 'Gym tomorrow 6pm'), ' → date and time'),
            h('li', null, h('code', null, 'Pay rent every month p1'), ' → repeats, top priority'),
            h('li', null, h('code', null, 'Call Ravi friday #Work @phone'), ' → project and label'),
            h('li', null, h('code', null, 'Exam 15 jan'), ', ', h('code', null, '15/1'), ', ', h('code', null, 'in 3 days')))));
    }, { wide: true });
  }

  // ================================================================ sign-in screen
  function googleMark() {
    const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    s.setAttribute('viewBox', '0 0 48 48'); s.setAttribute('class', 'gmark'); s.setAttribute('aria-hidden', 'true');
    s.innerHTML = '<path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.6 5.4 2.6 13.3l7.9 6.1C12.4 13.6 17.7 9.5 24 9.5z"/>' +
      '<path fill="#4285F4" d="M46.5 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.7c-.6 3-2.3 5.5-4.8 7.2l7.7 6c4.5-4.2 6.9-10.3 6.9-17.7z"/>' +
      '<path fill="#FBBC05" d="M10.5 28.6c-.5-1.5-.8-3-.8-4.6s.3-3.2.8-4.6l-7.9-6.1C.9 16.6 0 20.2 0 24s.9 7.4 2.6 10.7l7.9-6.1z"/>' +
      '<path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.7-6c-2.2 1.5-5 2.3-8.2 2.3-6.3 0-11.6-4.1-13.5-9.8l-7.9 6.1C6.6 42.6 14.6 48 24 48z"/>';
    return s;
  }

  function renderAuth(message) {
    const ready = !!CONFIG.googleClientId;
    const err = h('p', { class: 'form-error', role: 'alert' }, message || '');
    const btn = h('button', { class: 'gbtn', disabled: !ready, onclick: async () => {
      err.textContent = ''; btn.disabled = true;
      try {
        await requestToken('select_account');
        const info = await (await gfetch('https://www.googleapis.com/oauth2/v3/userinfo')).json();
        loginLocal({ email: info.email, name: info.name || info.email, picture: info.picture || null });
      } catch (e) {
        const m = e.message || '';
        err.textContent = m === 'drive_denied' ? 'Please allow Google Drive access (tick the box) so Tracker can save your tasks.'
          : m === 'google_not_ready' ? 'Google sign-in is still loading. Try again in a moment.'
          : /popup/.test(m) ? 'The Google window was closed or blocked. Try again.'
          : 'Sign-in failed. Check your internet and try again.';
        btn.disabled = false;
      }
    } }, googleMark(), h('span', null, 'Continue with Google'));
    fill($('#app'), h('div', { class: 'auth' },
      h('div', { class: 'auth-card' },
        h('img', { class: 'auth-logo', src: 'icons/icon-512.png', alt: 'Tracker logo' }),
        h('h1', { class: 'auth-title' }, 'Tracker'),
        h('p', { class: 'muted center' }, 'Your tasks and calendar, on your PC and phone.'),
        btn, err,
        h('p', { class: 'muted small center' },
          'Your tasks are saved in your own Google Drive. Use the same Google account on all your devices.'),
        ready ? null : h('p', { class: 'form-error center' }, 'Setup needed: put your Google Client ID in config.js (see README).'))));
  }

  function loginLocal(newUser) {
    if (user && user.email !== newUser.email) {
      items = {}; pending = new Set(); fileId = null; LS.del('fileId'); save();
    }
    user = newUser;
    LS.set('user', user);
    buildShell(); render(); sync();
  }

  function logoutLocal() {
    try { if (token && window.google?.accounts?.oauth2) google.accounts.oauth2.revoke(token.access_token, () => {}); } catch { /* ignore */ }
    token = null; user = null; items = {}; pending = new Set(); lastSync = 0; fileId = null;
    calOn = false; calDone = {};
    ['token', 'user', 'items', 'pending', 'cursor', 'lastSync', 'view', 'projectId', 'fileId', 'calOn', 'calDone'].forEach(LS.del);
    ui.view = 'today';
    renderAuth();
  }

  // ================================================================ main shell
  let quickWrap, quickInput, quickPreview;

  function buildShell() {
    const app = $('#app');
    quickInput = h('input', { type: 'text', class: 'quick-input', enterkeyhint: 'done',
      placeholder: 'Add a task… e.g. "Gym tomorrow 6pm p1"', maxlength: '400', 'aria-label': 'Add a task',
      oninput: () => drawPreview() });
    quickPreview = h('div', { class: 'chips' });
    quickWrap = h('form', { class: 'quick', onsubmit: (e) => {
      e.preventDefault();
      if (addTaskFromText(quickInput.value, quickDefaults())) { quickInput.value = ''; drawPreview(); render(); }
    } },
    h('div', { class: 'quick-row' }, icon('plus', 'quick-plus'), quickInput,
      h('button', { type: 'button', class: 'btn ghost small', title: 'More options',
        onclick: () => openTaskEditor(null, quickDefaults()) }, 'Details'),
      h('button', { type: 'submit', class: 'btn primary small' }, 'Add')),
    quickPreview);

    fill(app, h('div', { class: 'layout' },
      h('aside', { class: 'sidebar', id: 'sidebar' }),
      h('div', { class: 'scrim', onclick: () => setNav(false) }),
      h('main', { class: 'main' },
        h('header', { class: 'topbar' },
          h('button', { class: 'icon-btn only-mobile', 'aria-label': 'Menu', onclick: () => setNav(true) }, icon('menu')),
          h('h1', { id: 'view-title' }),
          h('span', { class: 'grow' }),
          h('button', { id: 'sync', class: 'sync st-ok', onclick: () => {
            if (syncState === 'auth') return reconnect();
            if (syncState === 'error' && lastSyncError) {
              toast(/has not been used|is disabled|accessNotConfigured/i.test(lastSyncError)
                ? 'Google Drive API is off. Turn it on in Google Cloud (see README).' : lastSyncError);
            }
            sync();
          } },
            h('span', { class: 'dot' }), h('span', { class: 'sync-text' }, 'Synced')),
          h('button', { class: 'icon-btn', 'aria-label': 'Settings', onclick: openSettings }, icon('settings'))),
        h('div', { id: 'authbar', class: 'authbar', hidden: true },
          h('span', null, 'Google sign-in expired (it lasts about an hour). Your changes are safe on this device.'),
          h('button', { class: 'btn primary small', onclick: () => reconnect() }, 'Reconnect')),
        h('div', { class: 'content' }, h('div', { id: 'view-head' }), quickWrap, h('div', { id: 'view-body' }))),
      h('button', { class: 'fab', 'aria-label': 'Add task', onclick: () => openTaskEditor(null, quickDefaults()) }, icon('plus')),
      h('nav', { class: 'bottomnav', id: 'bottomnav' })));
    setSyncState(syncState);
  }

  function setNav(open) { ui.navOpen = open; document.body.classList.toggle('nav-open', open); }

  function quickDefaults() {
    if (ui.view === 'today') return { due: todayStr() };
    if (ui.view === 'calendar') return { due: ui.calDay };
    if (ui.view === 'project') return { projectId: ui.projectId };
    return {};
  }

  function drawPreview() {
    const v = quickInput.value.trim();
    if (!v) { fill(quickPreview, ); return; }
    const p = parseQuick(v);
    const d = quickDefaults();
    const due = p.due || d.due;
    const proj = p.projectName ? (findProjectByName(p.projectName)?.name || p.projectName + ' (new)')
      : d.projectId ? projectById(d.projectId)?.name : null;
    fill(quickPreview, 
      due ? h('span', { class: 'chip date' }, icon('calendar'), dateLabel(due)) : null,
      p.time ? h('span', { class: 'chip' }, icon('clock'), timeLabel(p.time)) : null,
      p.repeat ? h('span', { class: 'chip' }, icon('repeat'), repeatLabel(p.repeat)) : null,
      p.priority < 4 ? h('span', { class: `chip p${p.priority}` }, `P${p.priority}`) : null,
      proj ? h('span', { class: 'chip' }, '# ' + proj) : null,
      p.labels.map((l) => h('span', { class: 'chip' }, '@' + l)));
  }

  const NAV = [
    ['today', 'Today', 'today'], ['upcoming', 'Upcoming', 'upcoming'], ['inbox', 'Inbox', 'inbox'],
    ['calendar', 'Calendar', 'calendar'], ['completed', 'Completed', 'done'], ['search', 'Search', 'search'],
  ];

  function go(view, projectId = null) {
    ui.view = view; ui.projectId = projectId;
    LS.set('view', view); LS.set('projectId', projectId);
    setNav(false); render();
    $('.content')?.scrollTo?.(0, 0);
  }

  function counts() {
    const t = todayStr();
    const open = allTasks().filter((x) => !x.done);
    const c = { today: open.filter((x) => x.due && x.due <= t).length, inbox: open.filter((x) => !x.projectId).length };
    for (const p of allProjects()) c['p:' + p.id] = open.filter((x) => x.projectId === p.id).length;
    return c;
  }

  function renderSidebar() {
    const c = counts();
    const navBtn = (view, label, ic, count, projectId = null, color = null) =>
      h('button', { class: 'nav-item' + (ui.view === view && ui.projectId === projectId ? ' on' : ''),
        onclick: () => go(view, projectId) },
      color ? h('span', { class: 'pdot', style: `background:${color}` }) : icon(ic),
      h('span', { class: 'label' }, label), count ? h('span', { class: 'count' }, count) : null);
    fill($('#sidebar'), 
      h('div', { class: 'brand' }, h('img', { src: 'icons/icon-192.png', alt: '' }), h('span', null, 'Tracker')),
      h('nav', { class: 'nav' }, NAV.map(([v, l, i]) => navBtn(v, l, i, c[v]))),
      h('div', { class: 'nav-section' }, h('span', null, 'Projects'),
        h('button', { class: 'icon-btn small', 'aria-label': 'Add project', onclick: () => openProjectEditor() }, icon('plus'))),
      h('nav', { class: 'nav' }, allProjects().map((p) => navBtn('project', p.name, null, c['p:' + p.id], p.id, p.color)),
        allProjects().length ? null : h('button', { class: 'nav-item muted', onclick: () => openProjectEditor() },
          icon('plus'), h('span', { class: 'label' }, 'Add a project'))),
      h('div', { class: 'sidebar-foot' }, h('span', { class: 'muted small' }, user ? user.email : '')));

    fill($('#bottomnav'), ...[['today', 'Today', 'today'], ['upcoming', 'Upcoming', 'upcoming'],
      ['calendar', 'Calendar', 'calendar'], ['search', 'Search', 'search']].map(([v, l, i]) =>
      h('button', { class: ui.view === v ? 'on' : '', onclick: () => go(v) }, icon(i), h('span', null, l))),
    h('button', { class: ['inbox', 'project', 'completed'].includes(ui.view) ? 'on' : '', onclick: () => setNav(true) },
      icon('menu'), h('span', null, 'More')));
  }

  // ---------------------------------------------------------------- task rows
  function taskRow(t, { showDate = true, showProject = true } = {}) {
    const today = todayStr();
    const proj = projectById(t.projectId);
    const overdue = !t.done && t.due && t.due < today;
    const meta = [
      showDate && t.due ? h('span', { class: 'meta-date' + (overdue ? ' overdue' : t.due === today ? ' today' : '') },
        icon('calendar'), dateLabel(t.due)) : null,
      t.time ? h('span', null, icon('clock'), timeLabel(t.time)) : null,
      t.repeat ? h('span', { title: repeatLabel(t.repeat) }, icon('repeat'), repeatLabel(t.repeat)) : null,
      (t.labels || []).map((l) => h('span', { class: 'label-chip' }, '@' + l)),
      showProject && proj ? h('span', { class: 'meta-proj' }, h('span', { class: 'pdot', style: `background:${proj.color}` }), proj.name) : null,
    ].flat().filter(Boolean);
    return h('li', { class: 'task' + (t.done ? ' done' : '') },
      h('button', { class: `check p${t.priority}`, role: 'checkbox', 'aria-checked': String(!!t.done),
        'aria-label': (t.done ? 'Mark not done: ' : 'Complete: ') + t.title, onclick: () => toggleDone(t) },
      icon('done')),
      h('button', { class: 'task-main', onclick: () => openTaskEditor(t) },
        h('span', { class: 'task-title' }, t.title),
        t.notes ? h('span', { class: 'task-notes' }, t.notes) : null,
        meta.length ? h('span', { class: 'task-meta' }, meta) : null));
  }

  function taskList(list, opts) {
    return h('ul', { class: 'tasks' }, list.map((t) => taskRow(t, opts)));
  }

  function section(title, list, opts, extra) {
    if (!list.length && !extra) return null;
    return h('section', { class: 'group' },
      h('div', { class: 'group-head' }, h('h3', null, title), extra || (list.length ? h('span', { class: 'muted small' }, list.length) : null)),
      list.length ? taskList(list, opts) : null);
  }

  function empty(title, text) {
    return h('div', { class: 'empty' }, icon('done', 'big'), h('h3', null, title), h('p', { class: 'muted' }, text));
  }

  // ---------------------------------------------------------------- views
  function viewToday() {
    const t = todayStr();
    const open = allTasks().filter((x) => !x.done && x.due);
    const overdue = sortTasks(open.filter((x) => x.due < t));
    const today = sortTasks(open.filter((x) => x.due === t));
    const doneToday = allTasks().filter((x) => x.done && x.doneAt && ymd(new Date(x.doneAt)) === t);
    if (!overdue.length && !today.length) {
      return [empty(doneToday.length ? 'All done for today!' : 'Nothing due today',
        doneToday.length ? `You finished ${doneToday.length} task${doneToday.length > 1 ? 's' : ''} today.` : 'Add a task above to plan your day.')];
    }
    return [
      section('Overdue', overdue, {}, overdue.length ? h('button', { class: 'link small', onclick: () => {
        overdue.forEach((x) => put('task', { ...x, due: t })); render(); toast('Moved to today');
      } }, 'Move all to today') : null),
      section(longDate(t), today, { showDate: false }),
    ];
  }

  function viewUpcoming() {
    const t = todayStr();
    const open = allTasks().filter((x) => !x.done && x.due);
    const out = [];
    const overdue = sortTasks(open.filter((x) => x.due < t));
    if (overdue.length) out.push(section('Overdue', overdue));
    for (let i = 0; i < 14; i++) {
      const d = addDays(t, i);
      const list = sortTasks(open.filter((x) => x.due === d));
      const title = `${dateLabel(d)} · ${longDate(d)}`;
      out.push(h('section', { class: 'group day' },
        h('div', { class: 'group-head' }, h('h3', null, i < 2 ? title : longDate(d)),
          h('button', { class: 'link small', onclick: () => openTaskEditor(null, { due: d }) }, '+ Add')),
        list.length ? taskList(list, { showDate: false }) : h('p', { class: 'muted small pad' }, 'Free')));
    }
    const later = sortTasks(open.filter((x) => x.due > addDays(t, 13)));
    if (later.length) out.push(section('Later', later));
    return out;
  }

  function viewInbox() {
    const list = sortTasks(allTasks().filter((x) => !x.done && !x.projectId));
    return list.length ? [taskList(list)] : [empty('Inbox is empty', 'Tasks without a project show up here.')];
  }

  function viewProject() {
    const p = projectById(ui.projectId);
    if (!p) { ui.view = 'inbox'; return viewInbox(); }
    const list = sortTasks(allTasks().filter((x) => !x.done && x.projectId === p.id));
    const done = allTasks().filter((x) => x.done && x.projectId === p.id).length;
    return [list.length ? taskList(list, { showProject: false }) : empty('No open tasks', 'Add a task above.'),
      done ? h('p', { class: 'muted small pad' }, `${done} completed task${done > 1 ? 's' : ''} in Completed.`) : null];
  }

  function viewCompleted() {
    const list = allTasks().filter((x) => x.done).sort((a, b) => (b.doneAt || 0) - (a.doneAt || 0)).slice(0, 300);
    if (!list.length) return [empty('Nothing completed yet', 'Tick a task to see it here.')];
    const groups = new Map();
    for (const x of list) {
      const d = x.doneAt ? ymd(new Date(x.doneAt)) : 'unknown';
      if (!groups.has(d)) groups.set(d, []);
      groups.get(d).push(x);
    }
    return [...groups].map(([d, l]) => section(d === 'unknown' ? 'Earlier' : `${dateLabel(d)} · ${longDate(d)}`, l));
  }

  function viewSearch() {
    const input = h('input', { type: 'search', class: 'search-input', placeholder: 'Search tasks, notes, @labels…',
      value: ui.search, 'aria-label': 'Search',
      oninput: () => { ui.search = input.value; drawResults(); } });
    const results = h('div');
    const drawResults = () => {
      const q = ui.search.trim().toLowerCase();
      if (!q) { fill(results, h('p', { class: 'muted pad' }, 'Type to search all tasks.')); return; }
      const match = (x) => [x.title, x.notes, ...(x.labels || []).map((l) => '@' + l),
        projectById(x.projectId)?.name].some((s) => s && s.toLowerCase().includes(q));
      const open = sortTasks(allTasks().filter((x) => !x.done && match(x)));
      const done = allTasks().filter((x) => x.done && match(x)).slice(0, 50);
      fill(results, ...[section('Open', open), section('Completed', done)].filter(Boolean));
      if (!open.length && !done.length) fill(results, h('p', { class: 'muted pad' }, 'No matching tasks.'));
    };
    drawResults();
    setTimeout(() => input.focus(), 0);
    return [input, results];
  }

  function viewCalendar() {
    const [y, m] = ui.calMonth.split('-').map(Number);
    const first = new Date(y, m - 1, 1);
    const startOffset = (first.getDay() + 6) % 7; // Monday first
    const start = addDays(ymd(first), -startOffset);
    const t = todayStr();
    const byDay = new Map();
    for (const x of allTasks()) {
      if (!x.due || (x.done && !x.copyOf && x.repeat)) continue;
      if (!byDay.has(x.due)) byDay.set(x.due, []);
      byDay.get(x.due).push(x);
    }
    const shift = (n) => { const d = new Date(y, m - 1 + n, 1); ui.calMonth = ymd(d).slice(0, 7); render(); };
    const cells = [];
    for (let i = 0; i < 42; i++) {
      const d = addDays(start, i);
      if (i === 35 && d.slice(0, 7) !== ui.calMonth) break;
      const list = sortTasks(byDay.get(d) || []);
      const open = list.filter((x) => !x.done);
      cells.push(h('button', {
        class: 'cal-cell' + (d.slice(0, 7) !== ui.calMonth ? ' other' : '') + (d === t ? ' today' : '') + (d === ui.calDay ? ' sel' : ''),
        onclick: () => { ui.calDay = d; if (d.slice(0, 7) !== ui.calMonth) ui.calMonth = d.slice(0, 7); render(); },
        ondblclick: () => openTaskEditor(null, { due: d }),
        'aria-label': `${longDate(d)}, ${open.length} tasks` },
      h('span', { class: 'cal-num' }, parseYmd(d).getDate()),
      h('span', { class: 'cal-items' }, list.slice(0, 3).map((x) =>
        h('span', { class: `cal-item p${x.priority}` + (x.done ? ' done' : '') }, x.time ? timeLabel(x.time) + ' ' + x.title : x.title)),
      list.length > 3 ? h('span', { class: 'cal-more' }, `+${list.length - 3} more`) : null),
      open.length ? h('span', { class: 'cal-dots' }, open.slice(0, 4).map((x) => h('i', { class: `p${x.priority}` }))) : null));
    }
    const dayList = sortTasks(byDay.get(ui.calDay) || []);
    return [
      h('div', { class: 'cal-head' },
        h('button', { class: 'icon-btn', 'aria-label': 'Previous month', onclick: () => shift(-1) }, icon('chevL')),
        h('h2', null, `${MONTHS[m - 1]} ${y}`),
        h('button', { class: 'icon-btn', 'aria-label': 'Next month', onclick: () => shift(1) }, icon('chevR')),
        h('span', { class: 'grow' }),
        h('button', { class: 'btn ghost small', onclick: () => { ui.calMonth = t.slice(0, 7); ui.calDay = t; render(); } }, 'Today')),
      h('div', { class: 'cal-grid' },
        ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => h('span', { class: 'cal-wd' }, d)),
        cells),
      h('section', { class: 'group' },
        h('div', { class: 'group-head' }, h('h3', null, `${dateLabel(ui.calDay)} · ${longDate(ui.calDay)}`),
          h('button', { class: 'link small', onclick: () => openTaskEditor(null, { due: ui.calDay }) }, '+ Add task')),
        dayList.length ? taskList(dayList, { showDate: false }) : h('p', { class: 'muted small pad' }, 'No tasks on this day.')),
    ];
  }

  const VIEWS = {
    today: ['Today', viewToday], upcoming: ['Upcoming', viewUpcoming], inbox: ['Inbox', viewInbox],
    calendar: ['Calendar', viewCalendar], completed: ['Completed', viewCompleted], search: ['Search', viewSearch],
    project: [null, viewProject],
  };

  function render() {
    if (!user || !$('#view-body')) return;
    if (ui.view === 'search' && document.activeElement?.classList.contains('search-input')) {
      renderSidebar(); return; // don't steal focus while typing a search
    }
    const [title, fn] = VIEWS[ui.view] || VIEWS.today;
    const body = fn();
    const proj = ui.view === 'project' ? projectById(ui.projectId) : null;
    $('#view-title').textContent = proj ? proj.name : (VIEWS[ui.view] || VIEWS.today)[0] || title;
    document.title = `${$('#view-title').textContent} · Tracker`;
    fill($('#view-head'), proj ? h('div', { class: 'proj-head' },
      h('span', { class: 'pdot big', style: `background:${proj.color}` }),
      h('button', { class: 'link small', onclick: () => openProjectEditor(proj) }, 'Edit project')) : null);
    quickWrap.hidden = ['completed', 'search'].includes(ui.view);
    fill($('#view-body'), ...body.filter(Boolean));
    renderSidebar();
    drawPreview();
  }

  // ================================================================ reminders
  function checkReminders() {
    if (!user) return;
    const now = new Date();
    const t = ymd(now);
    const hm = `${pad(now.getHours())}:${pad(now.getMinutes())}`;
    const sent = LS.get('notified', {});
    let changed = false;
    for (const x of allTasks()) {
      if (x.done || x.due !== t || !x.time || x.time > hm) continue;
      const key = `${x.id}|${x.due}|${x.time}`;
      if (sent[key]) continue;
      const [hh, mm] = x.time.split(':').map(Number);
      if (now - new Date(now.getFullYear(), now.getMonth(), now.getDate(), hh, mm) > 30 * 60000) { sent[key] = 1; changed = true; continue; }
      sent[key] = Date.now(); changed = true;
      toast(`⏰ ${x.title}`);
      if ('Notification' in window && Notification.permission === 'granted') {
        navigator.serviceWorker?.ready.then((reg) => reg.showNotification('Tracker', { body: x.title, tag: key, icon: 'icons/icon-192.png' }))
          .catch(() => { try { new Notification('Tracker', { body: x.title }); } catch { /* ignore */ } });
      }
    }
    if (changed) {
      const cutoff = Date.now() - 3 * 86400000;
      for (const k of Object.keys(sent)) if (sent[k] !== 1 && sent[k] < cutoff) delete sent[k];
      LS.set('notified', sent);
    }
  }

  // ================================================================ start
  function applyTheme() { document.documentElement.dataset.theme = theme; }

  function start() {
    applyTheme();
    if (user) {
      buildShell(); render(); sync();
    } else {
      renderAuth();
    }
    setInterval(() => { if (document.visibilityState === 'visible') sync(); }, 20000);
    setInterval(checkReminders, 20000);
    setTimeout(checkReminders, 2000);
    let lastDay = todayStr();
    setInterval(() => { if (todayStr() !== lastDay) { lastDay = todayStr(); render(); } }, 60000);
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { sync(); render(); } });
    window.addEventListener('online', () => sync());
    window.addEventListener('offline', () => setSyncState('offline'));
    window.addEventListener('storage', (e) => {
      if (e.key === 'tracker:items') { items = LS.get('items', {}); pending = new Set(LS.get('pending', [])); render(); }
    });
    document.addEventListener('keydown', (e) => {
      if (!user || e.target.matches('input, textarea, select') || $('.modal-wrap')) return;
      if (e.key === 'q' || e.key === 'n') { e.preventDefault(); quickInput?.focus(); }
      if (e.key === '/') { e.preventDefault(); go('search'); }
    });
    if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
    // Google's sign-in script loads separately; set it up once it is there.
    const waitGoogle = setInterval(() => { if (initGoogle() || !CONFIG.googleClientId) clearInterval(waitGoogle); }, 250);
  }

  window.__tracker = { parseQuick, nextDue }; // exposed for tests
  start();
})();
