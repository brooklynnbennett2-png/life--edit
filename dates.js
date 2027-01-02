// Pure date helpers. Dates are 'YYYY-MM-DD' strings in the device's local time.
export const pad = n => String(n).padStart(2, '0');
export const toKey = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export function dayNumber(key) { // whole days since 1970, immune to daylight saving
  const [y, m, d] = key.split('-').map(Number);
  return Math.round(Date.UTC(y, m - 1, d) / 86400000);
}
export const fromDayNumber = n => new Date(n * 86400000).toISOString().slice(0, 10);
export const addDays = (key, n) => fromDayNumber(dayNumber(key) + n);
export function nextPayday(anchor, today = toKey(), every = 14) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(anchor || '')) return null;
  const diff = dayNumber(today) - dayNumber(anchor);
  const offset = ((-diff % every) + every) % every;
  return { date: addDays(today, offset), days: offset };
}
export const formatKey = (key, opts = { weekday: 'long', month: 'long', day: 'numeric' }) =>
  new Date(key + 'T12:00:00').toLocaleDateString(undefined, opts);
export const greeting = hour => hour < 5 ? 'Still up' : hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
export const season = month => month < 2 || month === 11 ? 'winter' : month < 5 ? 'spring' : month < 8 ? 'summer' : 'autumn';

// Monthly bills. A month is 'YYYY-MM'. Short months use their last day.
export const addMonths = (month, n) => {
  const [y, m] = month.split('-').map(Number), t = y * 12 + m - 1 + n;
  return `${Math.floor(t / 12)}-${pad(t % 12 + 1)}`;
};
export function dueDate(month, day) {
  const [y, m] = month.split('-').map(Number);
  return `${month}-${pad(Math.min(day, new Date(Date.UTC(y, m, 0)).getUTCDate()))}`;
}
// Every unpaid or partly paid due date from the bill's first month up to `until`, plus paid ones due today or later.
export function billRows(bills, today, until) {
  const rows = [];
  for (const b of bills)
    for (let month = b.start; dueDate(month, b.day) <= until; month = addMonths(month, 1)) {
      const date = dueDate(month, b.day), paid = b.paid?.[month] || 0, left = Math.max(0, b.cents - paid);
      if (left || date >= today) rows.push({ bill: b, month, date, paid, left });
    }
  return rows.sort((a, b) => a.date.localeCompare(b.date) || a.bill.name.localeCompare(b.bill.name));
}
export const money = cents => '$' + (cents / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

// Repeating tasks. Returns the date of the turn that is current on `today`, or null if none yet.
export function occurrence(t, today) {
  let date = today;
  if (t.every === 'once') date = t.start;
  else if (t.every === 'week') date = addDays(today, -((new Date(today + 'T12:00:00Z').getUTCDay() - t.day + 7) % 7));
  else if (t.every === 'month') {
    date = dueDate(today.slice(0, 7), t.day);
    if (date > today) date = dueDate(addMonths(today.slice(0, 7), -1), t.day);
  }
  return date >= t.start && date <= today ? date : null;
}
// What belongs on today's list. A missed daily task simply starts fresh; weekly and monthly ones wait.
export function todayTasks(tasks, today) {
  return tasks.flatMap(task => {
    const date = occurrence(task, today), log = date && task.log?.[date];
    if (!date || (log && log.slice(1) !== today)) return [];
    return [{ task, date, state: log ? (log[0] === 's' ? 'skip' : 'done') : '' }];
  });
}

// Calendar events: one-off, weekly or every two weeks on chosen days, monthly, yearly. Single days are removable.
export const weekday = date => new Date(date + 'T12:00:00Z').getUTCDay();
export function eventsOn(events, date) {
  return events.filter(e => {
    if (date < e.date || (e.until && date > e.until) || e.skip?.[date]) return false;
    if (e.repeat === 'week' || e.repeat === '2week') {
      const days = e.days?.length ? e.days : [weekday(e.date)];
      const weeks = (dayNumber(date) - weekday(date) - dayNumber(e.date) + weekday(e.date)) / 7;
      return days.includes(weekday(date)) && (e.repeat === 'week' || weeks % 2 === 0);
    }
    if (e.repeat === 'month') return dueDate(date.slice(0, 7), Number(e.date.slice(8))) === date;
    if (e.repeat === 'year') return date.slice(5) === e.date.slice(5)
      || (e.date.slice(5) === '02-29' && date.slice(5) === '02-28' && dueDate(date.slice(0, 4) + '-02', 29) === date);
    return date === e.date;
  }).sort((a, b) => (a.start || '').localeCompare(b.start || '') || a.title.localeCompare(b.title));
}
export const billsOn = (bills, date) => bills.filter(b => date.slice(0, 7) >= b.start && dueDate(date.slice(0, 7), b.day) === date);
export function monthGrid(month) { // whole weeks, Sunday first
  const first = month + '-01', start = addDays(first, -new Date(first + 'T12:00:00Z').getUTCDay());
  const last = dueDate(month, 31), cells = [];
  for (let d = start; d <= last || cells.length % 7; d = addDays(d, 1)) cells.push(d);
  return cells;
}

// Work shifts. An end time at or before the start means the shift runs past midnight.
export function shiftMinutes(s) {
  const mins = t => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
  let total = mins(s.end) - mins(s.start);
  if (total <= 0) total += 1440;
  return Math.max(0, total - (s.breakMin || 0));
}
export function estimatePay(shifts, jobs, from, to, taxPct = 0) {
  let minutes = 0, gross = 0;
  for (const s of shifts) {
    const job = jobs.find(j => j.id === s.jobId);
    if (!job || s.date < from || s.date > to) continue;
    const m = shiftMinutes(s);
    minutes += m; gross += m * job.rate / 60;
  }
  gross = Math.round(gross);
  const tax = Math.round(gross * taxPct / 100);
  return { minutes, gross, tax, net: gross - tax };
}

// Quick capture: plain rules (no AI) that guess where a typed line belongs.
const WEEKDAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const MONTH_NAMES = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
function realDate(year, month, day) {
  const d = new Date(Date.UTC(year, month - 1, day));
  return d.getUTCMonth() === month - 1 && d.getUTCDate() === day ? d.toISOString().slice(0, 10) : '';
}
function comingDate(month, day, today) {
  const year = Number(today.slice(0, 4)), first = realDate(year, month, day);
  return first && first >= today ? first : realDate(year + 1, month, day);
}

export function parseCapture(input, today) {
  let text = input.trim().replace(/\s+/g, ' ').replace(/[.!]+$/, '');
  const noted = text.match(/^(?:note|idea|journal)\s*[:\-]\s*(.+)$/i);
  if (noted) return { kind: 'note', title: noted[1] };
  const listed = text.match(/^grocer(?:y|ies)\s*[:\-]\s*(.+)$/i)
    || text.match(/^(?:please )?(?:add|put|buy|get) (.+?) (?:to|on) (?:the |my )?(?:grocery|groceries|shopping)(?: list)?$/i);
  const items = s => s.split(/\s*,\s*/).map(x => x.trim()).filter(Boolean);
  if (listed) return { kind: 'grocery', items: items(listed[1]), title: listed[1] };

  let date = '', time = '';
  const take = (re, read) => {
    const m = text.match(re);
    if (!m) return false;
    const value = read(m);
    if (!value) return false;
    text = (text.slice(0, m.index) + ' ' + text.slice(m.index + m[0].length)).replace(/\s+/g, ' ').trim();
    return value;
  };
  const clockTime = (h, m, half) => {
    if (h > 23 || m > 59 || (half && (h > 12 || !h))) return '';
    if (half) h = (h % 12) + (half.toLowerCase() === 'p' ? 12 : 0);
    else if (h >= 1 && h <= 6) h += 12; // "at 3" almost always means the afternoon
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  };
  time = take(/\b(?:at )?(\d{1,2})(?::(\d{2}))? ?([ap])\.?m\b\.?/i, m => clockTime(+m[1], +(m[2] || 0), m[3]))
    || take(/\bat (\d{1,2})(?::(\d{2}))?(?![\d/])/i, m => clockTime(+m[1], +(m[2] || 0)))
    || take(/\b(?:at )?noon\b/i, () => '12:00') || '';
  date = take(/\b(?:today|tonight)\b/i, () => today)
    || take(/\btomorrow\b/i, () => addDays(today, 1))
    || take(/\bin (\d{1,3}) (day|week)s?\b/i, m => addDays(today, +m[1] * (m[2].toLowerCase() === 'week' ? 7 : 1)))
    || take(/\b(?:(?:on|by|this|next) )?(sunday|monday|tuesday|wednesday|thursday|friday|saturday)\b/i, m => {
      const ahead = (WEEKDAYS.indexOf(m[1].toLowerCase()) - weekday(today) + 7) % 7;
      return addDays(today, ahead || 7);
    })
    || take(/\b(?:(?:on|by) )?(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\.? (\d{1,2})(?:st|nd|rd|th)?\b/i,
      m => comingDate(MONTH_NAMES.indexOf(m[1].slice(0, 3).toLowerCase()) + 1, +m[2], today))
    || take(/\b(?:(?:on|by) )?(\d{1,2})\/(\d{1,2})\b/, m => comingDate(+m[1], +m[2], today)) || '';

  const asked = /^(?:please )?(?:remind me(?: to)?|i need to|need to|don'?t forget(?: to)?|remember to|todo:?|to do:?)\s+/i;
  const isTask = asked.test(text);
  const title = text.replace(asked, '').replace(/\s+(?:on|at|by)$/i, '').trim() || input.trim();
  const cap = s => s.charAt(0).toUpperCase() + s.slice(1);
  const cat = /\b(practice|competition|guard)\b/i.test(title) ? 'guard' : /\b(doctor|dentist|appointment|appt|therapy|checkup)\b/i.test(title) ? 'appt'
    : /\b(vet|groom(?:er|ing)?)\b/i.test(title) ? 'pets' : /\b(oil change|tires?|mechanic)\b/i.test(title) ? 'car'
    : /\b(shift|work|interview)\b/i.test(title) ? 'work' : /\b(party|birthday|date night|dinner with|lunch with)\b/i.test(title) ? 'people' : 'personal';
  const happening = !isTask && /\b(appointment|appt|dentist|doctor|vet|meeting|interview|party|practice|competition|shift|date night|dinner with|lunch with)\b/i.test(title);
  if (time || (date && happening)) return { kind: 'event', title: cap(title), date: date || today, time, cat };
  if (isTask || date || /^(call|text|email|pay|clean|wash|take|schedule|book|send|return|pick up|finish|make|feed|buy|get|water|drop off|fill|renew|cancel|order)\b/i.test(title)) {
    if (!isTask && !date && /^(buy|get) /i.test(title)) return { kind: 'grocery', items: items(title.replace(/^(buy|get) /i, '')), title };
    return { kind: 'task', title: cap(title), date: date || today };
  }
  return { kind: 'note', title: input.trim() };
}

// Paycheck budget. Pay periods are 14 days starting on a payday. Money is whole cents.
export function periodStart(anchor, date) {
  const next = nextPayday(anchor, date);
  return next && (next.days ? addDays(next.date, -14) : next.date);
}
// Every bill-month falling due between two dates, paid or not.
export function billsDue(bills, from, to) {
  const out = [];
  for (const b of bills)
    for (let month = b.start; dueDate(month, b.day) <= to; month = addMonths(month, 1)) {
      const date = dueDate(month, b.day);
      if (date >= from) out.push({ key: `${b.id}|${month}`, bill: b, month, date });
    }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}
// What one paycheck is holding for bills: whatever was typed, otherwise the rest of each bill due in it.
export function holdsFor(start, paychecks, bills) {
  const doc = paychecks.find(p => p.id === start), typed = doc?.hold || {}, elsewhere = {};
  for (const p of paychecks) if (p.id !== start) for (const [k, c] of Object.entries(p.hold || {})) elsewhere[k] = (elsewhere[k] || 0) + c;
  const out = { ...typed };
  for (const r of billsDue(bills, start, addDays(start, 13)))
    if (!(r.key in out)) out[r.key] = Math.max(0, r.bill.cents - (elsewhere[r.key] || 0));
  return out;
}
export function budget(start, { paychecks, bills, spending, gas }) {
  const ids = new Set(bills.map(b => b.id));
  const out = [...spending, ...gas.filter(g => g.cents).map(g => ({ date: g.date, cents: g.cents, category: 'Gas' }))];
  const within = (from, list) => list.filter(x => x.date >= from && x.date <= addDays(from, 13));
  const total = list => list.reduce((n, x) => n + x.cents, 0);
  const parts = from => {
    const doc = paychecks.find(p => p.id === from), here = within(from, out);
    const holds = doc ? Object.entries(holdsFor(from, paychecks, bills)).filter(([k]) => ids.has(k.split('|')[0])) : [];
    return { doc, here, holds, pay: doc?.pay || 0, extra: doc?.start || 0, moneyIn: total(here.filter(x => x.kind === 'in')),
      held: holds.reduce((n, [, c]) => n + c, 0), spent: total(here.filter(x => x.kind !== 'in')) };
  };
  // Whatever was not spent rolls forward, starting with the first paycheck entered.
  let carry = 0;
  const first = paychecks.map(p => p.id).sort()[0];
  for (let from = first; from && from < start; from = addDays(from, 14)) {
    const p = parts(from);
    carry += p.pay + p.extra + p.moneyIn - p.held - p.spent;
  }
  const p = parts(start);
  const earlier = paychecks.filter(x => x.id <= start).sort((a, b) => b.id.localeCompare(a.id)).find(x => x.plan);
  const plan = { Gas: 0, Groceries: 0, Pets: 0, Personal: 0, Savings: 0, 'Debt payments': 0, ...earlier?.plan };
  const used = {};
  for (const x of p.here) if (x.kind !== 'in') used[x.category] = (used[x.category] || 0) + x.cents;
  const lines = Object.entries(plan).map(([name, planned]) => ({ name, planned, spent: used[name] || 0 }));
  const loose = Object.entries(used).filter(([name]) => !(name in plan)).reduce((n, [, c]) => n + c, 0);
  const available = carry + p.extra + p.pay + p.moneyIn;
  const planned = lines.reduce((n, l) => n + l.planned, 0);
  const safe = available - p.held - lines.reduce((n, l) => n + Math.max(l.planned, l.spent), 0) - loose;
  return { ...p, carry, plan, lines, loose, available, planned, safe, entered: !!p.doc };
}
// Month-by-month payoff estimate. Returns null if the payment never gets ahead of the interest.
export function payoff(balance, apr, payment) {
  let months = 0, interest = 0;
  while (balance > 0) {
    const add = Math.round(balance * apr / 1200);
    if (payment <= add || months >= 600) return null;
    interest += add; balance += add - payment; months++;
  }
  return { months, interest };
}
// Snowball (smallest balance first) or avalanche (highest rate first). Finished minimums roll to the next debt.
export function strategy(debts, kind) {
  const list = debts.filter(d => d.balance > 0).map(d => ({ ...d }));
  const pool = list.reduce((n, d) => n + d.min + d.extra, 0);
  list.sort(kind === 'snowball' ? (a, b) => a.balance - b.balance : (a, b) => b.apr - a.apr || a.balance - b.balance);
  let months = 0, interest = 0;
  while (list.some(d => d.balance > 0)) {
    if (++months > 600) return null;
    let money = pool;
    for (const d of list) if (d.balance > 0) { const add = Math.round(d.balance * d.apr / 1200); d.balance += add; interest += add; }
    for (const d of list) { const pay = Math.min(d.min, d.balance, money); d.balance -= pay; money -= pay; }
    for (const d of list) { const pay = Math.min(d.balance, money); d.balance -= pay; money -= pay; }
  }
  return { months, interest, first: list[0]?.name };
}
