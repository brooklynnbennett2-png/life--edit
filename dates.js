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
