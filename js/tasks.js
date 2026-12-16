'use strict';
/* Todoist-style task helpers: quick-add parsing, priorities, recurring dates, sorting. No dependencies besides U and Store. */
const T = (() => {
  const D = () => Store.get();
  const WD = { sun: 0, sunday: 0, mon: 1, monday: 1, tue: 2, tues: 2, tuesday: 2, wed: 3, wednesday: 3, thu: 4, thur: 4, thurs: 4, thursday: 4, fri: 5, friday: 5, sat: 6, saturday: 6 };
  const WD_RE = 'mon(?:day)?|tue(?:s|sday)?|wed(?:nesday)?|thu(?:r|rs|rsday)?|fri(?:day)?|sat(?:urday)?|sun(?:day)?';
  const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
  const MON_RE = 'jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?';
  const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

  const prio = t => Number(t.priority) || 4;
  const plus = (key, n) => U.dateKey(U.addDays(U.parseKey(key), n));
  const norm = s => String(s).toLowerCase().normalize('NFKD').replace(/[^a-z0-9]/g, '');

  /* ---------- recurrence ---------- */
  // recur: { every: 'day' | 'weekday' | 'week' | 'month' | 'days', days?: [0..6] }
  function recurLabel(r) {
    if (!r) return '';
    if (r.every === 'day') return 'every day';
    if (r.every === 'weekday') return 'every weekday';
    if (r.every === 'week') return 'every week';
    if (r.every === 'month') return 'every month';
    if (r.every === 'days') return 'every ' + [1, 2, 3, 4, 5, 6, 0].filter(d => r.days.includes(d)).map(d => DAY_NAMES[d]).join(', ');
    return '';
  }
  // First occurrence strictly after fromKey.
  function nextDue(r, fromKey) {
    const d = U.parseKey(fromKey);
    if (r.every === 'day') return plus(fromKey, 1);
    if (r.every === 'week') return plus(fromKey, 7);
    if (r.every === 'month') {
      const day = d.getDate(); const x = new Date(d.getFullYear(), d.getMonth() + 1, 1);
      x.setDate(Math.min(day, new Date(x.getFullYear(), x.getMonth() + 1, 0).getDate()));
      return U.dateKey(x);
    }
    const ok = r.every === 'weekday' ? [1, 2, 3, 4, 5] : (r.days && r.days.length ? r.days : [d.getDay()]);
    for (let i = 1; i <= 7; i++) { const k = plus(fromKey, i); if (ok.includes(U.parseKey(k).getDay())) return k; }
    return plus(fromKey, 7);
  }
  // First occurrence on or after fromKey.
  const firstDue = (r, fromKey) => nextDue(r, plus(fromKey, -1));

  function parseRecur(s) {
    s = s.toLowerCase();
    let m;
    if (/\b(every\s+day|daily)\b/.test(s)) return { every: 'day' };
    if (/\b(every\s+weekday|weekdays)\b/.test(s)) return { every: 'weekday' };
    if (/\b(every\s+week|weekly)\b/.test(s)) return { every: 'week' };
    if (/\b(every\s+month|monthly)\b/.test(s)) return { every: 'month' };
    if ((m = s.match(new RegExp(`\\bevery\\s+((?:${WD_RE})(?:\\s*(?:,|and|&)\\s*(?:${WD_RE}))*)\\b`)))) {
      const days = [...new Set(m[1].split(/\s*(?:,|and|&)\s*/).map(x => WD[x]).filter(x => x != null))].sort();
      if (days.length) return { every: 'days', days };
    }
    return null;
  }

  /* ---------- dates ---------- */
  function parseDate(s, today) {
    const t = U.parseKey(today);
    const withYear = (y, mo, d) => { const x = new Date(y, mo, d); return x.getMonth() === mo ? U.dateKey(x) : null; };
    const noYear = (mo, d) => { let k = withYear(t.getFullYear(), mo, d); if (k && k < today) k = withYear(t.getFullYear() + 1, mo, d); return k; };
    const rules = [
      [/\bno date\b/, () => ''],
      [/\b(today|tod|heute)\b/, () => today],
      [/\b(tomorrow|tmr|morgen)\b/, () => plus(today, 1)],
      [/\bin\s+(\d{1,3})\s+(days?|weeks?)\b/, m => plus(today, Number(m[1]) * (m[2].startsWith('w') ? 7 : 1))],
      [/\bnext\s+week\b/, () => plus(today, 7 - ((t.getDay() + 6) % 7))],
      [new RegExp(`\\b(?:next\\s+)?(${WD_RE})\\b`), m => { const wd = WD[m[1]]; let n = (wd - t.getDay() + 7) % 7; if (m[0].startsWith('next') && n === 0) n = 7; return plus(today, n); }],
      [/\b(\d{4})-(\d{1,2})-(\d{1,2})\b/, m => withYear(+m[1], +m[2] - 1, +m[3])],
      [/(?:^|\s)(\d{1,2})\.(\d{1,2})\.(\d{2,4})?(?=\s|$)/, m => (m[3] ? withYear(m[3].length === 2 ? 2000 + +m[3] : +m[3], +m[2] - 1, +m[1]) : noYear(+m[2] - 1, +m[1]))],
      [new RegExp(`\\b(\\d{1,2})\\.?\\s+(${MON_RE})\\b`), m => noYear(MONTHS.indexOf(m[2].slice(0, 3)), +m[1])],
      [new RegExp(`\\b(${MON_RE})\\s+(\\d{1,2})\\b`), m => noYear(MONTHS.indexOf(m[1].slice(0, 3)), +m[2])]
    ];
    for (const [re, fn] of rules) {
      const m = s.toLowerCase().match(re);
      if (m) { const k = fn(m); if (k != null) return { key: k, index: m.index, length: m[0].length }; }
    }
    return null;
  }

  /* ---------- quick add ---------- */
  // "BST hand trace tomorrow p1 #ADS 45m every mon !ms" → structured task fields.
  function parse(text, defaults = {}) {
    const today = U.todayKey();
    let s = ' ' + text + ' ';
    const out = { title: '', due: defaults.due ?? null, priority: 4, projectId: defaults.projectId || null, plannedMin: null, milestone: false, recur: null, found: [] };
    const cut = (idx, len) => { s = s.slice(0, idx) + ' ' + s.slice(idx + len); };
    const take = (re, fn) => { const m = s.match(re); if (m && fn(m) !== false) cut(m.index, m[0].length); };

    // recurrence (before dates, so "every mon" is not read as a date)
    take(new RegExp(`\\b(?:every\\s+(?:day|weekday|week|month|(?:${WD_RE})(?:\\s*(?:,|and|&)\\s*(?:${WD_RE}))*)|daily|weekdays|weekly|monthly)\\b`, 'i'), m => {
      out.recur = parseRecur(m[0]); if (!out.recur) return false; out.found.push(['recur', recurLabel(out.recur)]);
    });
    take(/\s[pP]([1-4])(?=\s)/, m => { out.priority = Number(m[1]); out.found.push(['prio', 'P' + m[1]]); });
    take(/\s!(?:m|ms|milestone)(?=\s)/i, () => { out.milestone = true; out.found.push(['ms', 'milestone']); });
    // #Project — also "#Mathe 1" and "#mathe1"
    const projects = D().projects.filter(p => !p.archived);
    take(/\s#([^\s#]+)(\s+\d+)?(?=\s)/, m => {
      const two = norm(m[1] + (m[2] || '')), one = norm(m[1]);
      let p = m[2] && projects.find(x => norm(x.name) === two);
      if (p) { out.projectId = p.id; out.found.push(['proj', p.name]); return; }
      p = projects.find(x => norm(x.name) === one) || projects.find(x => norm(x.name).startsWith(one));
      if (!p) return false;
      out.projectId = p.id; out.found.push(['proj', p.name]);
      if (m[2]) { const idx = s.indexOf(m[0]); cut(idx, m[0].length); s = s.slice(0, idx) + m[2] + ' ' + s.slice(idx); return false; }
    });
    take(/\s(?:(\d+(?:[.,]\d+)?)\s?h(?:rs?)?(?:\s?(\d+)\s?m(?:in)?)?|(\d+)\s?m(?:in|ins)?)(?=\s)/i, m => {
      const min = m[3] ? Number(m[3]) : Math.round(Number(m[1].replace(',', '.')) * 60 + Number(m[2] || 0));
      if (!min) return false;
      out.plannedMin = min; out.found.push(['dur', U.fmtMin(min)]);
    });
    const d = parseDate(s, today);
    if (d) { out.due = d.key || null; cut(d.index, d.length); out.found.push(['date', d.key ? dueLabel(d.key) : 'no date']); }
    if (out.recur && (!d || !d.key)) out.due = firstDue(out.recur, out.due && out.due > today ? out.due : today);
    out.title = s.replace(/\s+/g, ' ').trim();
    return out;
  }

  /* ---------- labels, sorting ---------- */
  function dueLabel(key) {
    const today = U.todayKey();
    if (key === today) return 'Today';
    if (key === plus(today, 1)) return 'Tomorrow';
    if (key === plus(today, -1)) return 'Yesterday';
    const d = U.parseKey(key), diff = Math.round((d - U.parseKey(today)) / 86400000);
    if (diff > 1 && diff < 7) return d.toLocaleDateString('en-GB', { weekday: 'long' });
    return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', ...(d.getFullYear() !== U.parseKey(today).getFullYear() ? { year: 'numeric' } : {}) });
  }
  const dueClass = key => { const t = U.todayKey(); return key < t ? 'overdue' : key === t ? 'today' : key === plus(t, 1) ? 'tomorrow' : key <= plus(t, 6) ? 'week' : ''; };
  const byPrio = (a, b) => prio(a) - prio(b) || (a.due || '9999').localeCompare(b.due || '9999') || (a.created || '').localeCompare(b.created || '');
  const byDue = (a, b) => (a.due || '9999').localeCompare(b.due || '9999') || prio(a) - prio(b);
  const open = () => D().tasks.filter(t => t.status === 'todo');

  /* ---------- completing ---------- */
  // Returns an undo function.
  function complete(t) {
    const today = U.todayKey();
    if (t.recur) {
      const copy = { ...t, id: U.uid(), recur: null, recurOf: t.id, status: 'done', doneAt: today };
      D().tasks.push(copy);
      const prevDue = t.due;
      let n = nextDue(t.recur, t.due || today);
      while (n < today) n = nextDue(t.recur, n);
      t.due = n;
      return () => { D().tasks = D().tasks.filter(x => x.id !== copy.id); t.due = prevDue; };
    }
    t.status = 'done'; t.doneAt = today;
    return () => { t.status = 'todo'; t.doneAt = null; };
  }

  return { parse, parseRecur, recurLabel, nextDue, firstDue, dueLabel, dueClass, prio, byPrio, byDue, open, complete, plus };
})();
