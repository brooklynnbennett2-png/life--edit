// Preview storage: this device only. Same interface as cloud.js.
export const COLLECTIONS = ['braindump', 'bills', 'tasks', 'events', 'jobs', 'shifts', 'checkins', 'meals', 'groceries', 'favorites', 'chores', 'supplies', 'pets', 'care', 'carlog', 'gas', 'packing', 'guardnotes', 'people', 'goals', 'wins', 'resets', 'notes', 'captures', 'paychecks', 'spending', 'savings', 'debts', 'wants']; // later phases add their collections here
const KEY = 'life-edit-preview-v1';

export function createLocalStore() {
  let memory = { profile: null, braindump: {} };
  let persistent = true;
  try { const raw = localStorage.getItem(KEY); if (raw) memory = { ...memory, ...JSON.parse(raw) }; }
  catch { persistent = false; }
  const subs = {};
  let statusCb = () => {};
  const list = c => Object.entries(memory[c] || {}).map(([id, v]) => ({ id, ...v }));
  const emit = c => (subs[c] || []).forEach(fn => fn(c === 'profile' ? memory.profile : list(c)));
  const commit = c => {
    try { localStorage.setItem(KEY, JSON.stringify(memory)); persistent = true; } catch { persistent = false; }
    statusCb(persistent ? 'device' : 'error', persistent ? '' : 'This browser is blocking storage, so changes will be lost when you close it.');
    emit(c);
  };
  const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  return {
    mode: 'preview',
    onAuth(cb) { cb({ preview: true }); },
    onStatus(cb) { statusCb = cb; cb(persistent ? 'device' : 'error'); },
    subscribe(c, fn) {
      (subs[c] ||= []).push(fn);
      fn(c === 'profile' ? memory.profile : list(c));
      return () => { subs[c] = subs[c].filter(f => f !== fn); };
    },
    saveProfile(patch) { memory.profile = { ...memory.profile, ...patch }; commit('profile'); },
    add(c, data) { const id = newId(); (memory[c] ||= {})[id] = data; commit(c); return id; },
    put(c, id, data) { (memory[c] ||= {})[id] = data; commit(c); },
    update(c, id, patch) { if (memory[c]?.[id]) { Object.assign(memory[c][id], patch); commit(c); } },
    remove(c, id) { delete memory[c]?.[id]; commit(c); },
    async exportAll() { return { profile: memory.profile, ...Object.fromEntries(COLLECTIONS.map(c => [c, list(c)])) }; },
    async wipe() { memory = { profile: null }; COLLECTIONS.forEach(c => memory[c] = {}); commit('profile'); COLLECTIONS.forEach(emit); },
  };
}
