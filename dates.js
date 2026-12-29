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
