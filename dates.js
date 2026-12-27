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
