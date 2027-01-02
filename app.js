import { firebaseConfig } from './config.js';
import { createLocalStore, COLLECTIONS } from './store.js';
import { periodStart, billsDue, holdsFor, budget, payoff, strategy, parseCapture, toKey, dayNumber, nextPayday, formatKey, greeting, season, addDays, addMonths, dueDate, billRows, money, todayTasks, eventsOn, billsOn, monthGrid, weekday, shiftMinutes, estimatePay } from './dates.js';

// [id, label, icon, phase, what is coming]
const SECTIONS = [
  ['home', 'Home', '🎀', 1],
  ['calendar', 'Calendar', '📅', 2, 'Year, month, week and day views from January 2027, repeating events, time blocks, import and export.'],
  ['tasks', 'Tasks', '✓', 2, 'Quick-add, repeating tasks, subtasks, priorities, focus timer and reminders.'],
  ['money', 'Money', '💌', 3, 'Accounts, biweekly paycheck budget, safe-to-spend, bills, savings, debt, your car loan and lessons.'],
  ['house', 'Household', '🏡', 4, 'Rotating chores, 5/10/15-minute resets, shared expenses, inventory and projects.'],
  ['car', 'My Kicks', '🚗', 4, 'Maintenance, mileage, insurance, registration, warranty and GAP details.'],
  ['pets', 'Pets', '🐾', 4, 'Profiles, feeding, medication, vet records and supplies.'],
  ['meals', 'Meals', '🍓', 4, 'Weekly meals, low-energy options, grocery lists and pantry.'],
  ['work', 'Work', '💼', 4, 'Shifts, hours, pay estimates, applications and career goals.'],
  ['guard', 'Winter Guard', '🚩', 4, 'Practices, competitions, choreography notes and packing lists.'],
  ['wellness', 'Wellness', '🌿', 5, 'Routines, sleep, water, meals, mood and gentle habit tracking.'],
  ['people', 'People', '💕', 5, 'Birthdays, date and gift ideas, wish lists and memories.'],
  ['goals', 'Goals', '🌷', 5, '2027 vision board, milestones and small wins.'],
  ['resets', 'Resets', '🕯️', 5, 'Sunday, payday and monthly guided resets you can pause and resume.'],
  ['notes', 'Notes', '📖', 5, 'Notebooks, journal, tags, search and document records.'],
  ['assistant', 'Assistant', '✨', 6, 'Rule-based planning help and a privacy-conscious summary you can copy into Claude.'],
  ['settings', 'Settings', '⚙️', 1],
];
const TABS = ['home', 'calendar', 'tasks', 'money'];
const ACCENTS = { rose: '#D5AAB5', lavender: '#C5B6D8', sage: '#B4C2A8', taupe: '#B6A18F' };
const MOTIFS = { spring: '🌷', summer: '🌼', autumn: '🍂', winter: '❄️', none: '✿' };

let store, user, profile, braindump = [], bills = [], tasks = [], events = [], jobs = [], shifts = [], pets = [], care = [], carlog = [], gas = [], packing = [], guardnotes = [], people = [], goals = [], wins = [], resets = [], notes = [], captures = [], paychecks = [], spending = [], savings = [], debts = [], wants = [], chores = [], supplies = [], checkins = [], meals = [], groceries = [], favorites = [], mealWeek = '', period = null, calDay = '', calView = 'month', unsubs = [], lastDay = toKey();
const root = document.getElementById('app');

function h(tag, attrs = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'value') el.value = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...kids.flat().filter(x => x != null && x !== false));
  return el;
}
const card = (title, ...kids) => h('section', { class: 'card' }, title && h('h2', {}, title), ...kids);
const field = (label, input) => h('label', { class: 'field' }, h('span', {}, label), input);
const select = (value, options, onchange, id) => {
  const s = h('select', { onchange: e => onchange?.(e.target.value), id }, options.map(([v, l]) => h('option', { value: v }, l)));
  s.value = value; return s;
};

function toast(message, action, run) {
  document.querySelector('.toast')?.remove();
  const t = h('div', { class: 'toast', role: 'status' }, h('span', {}, message),
    action && h('button', { onclick: () => { run(); t.remove(); } }, action));
  document.body.append(t);
  setTimeout(() => t.remove(), 6000);
}
function confirmBox(text, yes, run) {
  const d = h('dialog', {}, h('p', {}, text), h('div', { class: 'row' },
    h('button', { class: 'ghost', onclick: () => d.remove() }, 'Cancel'),
    h('button', { onclick: () => { d.remove(); run(); } }, yes)));
  document.body.append(d); d.showModal();
}

function applyTheme() {
  const p = profile || {}, el = document.documentElement;
  const dark = p.mode === 'dark' || ((p.mode || 'system') === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
  el.dataset.theme = dark ? 'dark' : 'light';
  const accent = p.accent === 'custom' ? p.customAccent : ACCENTS[p.accent || 'rose'];
  el.style.setProperty('--accent', accent || ACCENTS.rose);
  el.style.setProperty('--on-accent', luminance(accent || ACCENTS.rose) > 0.2 ? '#2E251F' : '#FFFFFF');
  const s = p.season === 'auto' ? season(new Date().getMonth()) : (p.season || 'none');
  el.dataset.season = s;
}
export function luminance(hex) {
  const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map(c => c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
const motif = () => MOTIFS[document.documentElement.dataset.season] || '✿';

/* ---------- sign in ---------- */
function authScreen() {
  const email = h('input', { type: 'email', autocomplete: 'email', required: true });
  const pass = h('input', { type: 'password', autocomplete: 'current-password', minlength: 8, required: true });
  const msg = h('p', { class: 'msg', role: 'alert' });
  let creating = false;
  const submit = h('button', { type: 'submit' }, 'Sign in');
  const nice = e => ({
    'auth/invalid-credential': 'That email and password don’t match.',
    'auth/email-already-in-use': 'That email already has an account. Try signing in.',
    'auth/admin-restricted-operation': 'New accounts are turned off for this planner.',
    'auth/network-request-failed': 'No connection. Check your internet and try again.',
    'auth/weak-password': 'Please use a longer password.',
  })[e.code] || e.message;
  const toggle = h('button', { type: 'button', class: 'link', onclick: () => {
    creating = !creating; submit.textContent = creating ? 'Create account' : 'Sign in';
    toggle.textContent = creating ? 'I already have an account' : 'Create my account';
  } }, 'Create my account');
  root.replaceChildren(h('main', { class: 'gate' }, h('div', { class: 'card' }, brand(),
    h('form', { onsubmit: async e => {
      e.preventDefault(); msg.textContent = ''; submit.disabled = true;
      try { await (creating ? store.signUp : store.signIn)(email.value, pass.value); }
      catch (err) { msg.textContent = nice(err); }
      submit.disabled = false;
    } }, field('Email', email), field('Password (8+ characters)', pass), submit, msg),
    toggle,
    h('button', { type: 'button', class: 'link', onclick: async () => {
      if (!email.value) return msg.textContent = 'Type your email first.';
      try { await store.resetPassword(email.value); msg.textContent = 'If that account exists, a reset email is on its way.'; }
      catch (err) { msg.textContent = nice(err); }
    } }, 'Forgot password?'))));
}

const brand = () => h('div', { class: 'brand' }, h('span', { class: 'bow', 'aria-hidden': 'true' }, '🎀'),
  h('h1', {}, 'Brooklynn’s Life Edit'), h('p', { class: 'hand' }, 'Creating a life that feels like mine'));

/* ---------- first-time setup ---------- */
function onboarding() {
  const name = h('input', { id: 'ob-name', value: 'Brooklynn', required: true, maxlength: 40 });
  const pay = h('input', { id: 'ob-pay', type: 'date' });
  const mode = select('system', [['system', 'Match my device'], ['light', 'Light'], ['dark', 'Dark']]);
  root.replaceChildren(h('main', { class: 'gate' }, h('div', { class: 'card' }, brand(),
    h('p', {}, 'Three quick things. You can change all of them later.'),
    h('form', { onsubmit: e => {
      e.preventDefault();
      store.saveProfile({ onboarded: true, name: name.value.trim() || 'Brooklynn', payAnchor: pay.value, mode: mode.value });
    } }, field('What should I call you?', name), field('Your next payday (optional)', pay), field('Light or dark?', mode),
      h('button', { type: 'submit' }, 'Open my planner')))));
}

/* ---------- layout ---------- */
const route = () => { const r = location.hash.slice(4); return SECTIONS.some(s => s[0] === r) || r === 'more' ? r : 'home'; };
const visible = () => SECTIONS.filter(s => !(profile.hidden || []).includes(s[0]));
const navLink = ([id, label, icon]) => h('a', { href: '#go-' + id, 'aria-current': route() === id ? 'page' : null, 'aria-label': label, title: label },
  h('span', { class: 'ico', 'aria-hidden': 'true' }, icon), h('span', { class: 'lbl' }, label));

function shell() {
  const r = route();
  const side = h('nav', { class: 'side', 'aria-label': 'Sections' },
    h('button', { class: 'ghost collapse', 'aria-label': 'Collapse or expand sidebar', onclick: () => {
      store.saveProfile({ collapsed: !profile.collapsed });
      document.querySelector('.layout').classList.toggle('collapsed');
    } }, '☰'),
    h('p', { class: 'hand lbl' }, 'Life Edit'), visible().map(navLink));
  const tabs = visible().filter(s => TABS.includes(s[0]));
  const bottom = h('nav', { class: 'bottom', 'aria-label': 'Main' }, tabs.map(navLink), navLink(['more', 'More', '⋯']));
  const main = h('main', { id: 'main', tabindex: -1 });
  const banner = store.mode === 'preview' && h('p', { class: 'banner' },
    'Preview mode: saved on this device only. No sign-in or syncing until Firebase is connected.');
  root.replaceChildren(h('div', { class: 'layout' + (profile.collapsed ? ' collapsed' : '') }, side,
    h('div', {}, banner || '', h('p', { id: 'status', role: 'status' }), main)), bottom);
  paintStatus();
  if (r === 'home') homePage(main);
  else if (r === 'settings') settingsPage(main);
  else if (r === 'money') moneyPage(main);
  else if (r === 'tasks') tasksPage(main);
  else if (r === 'work') workPage(main);
  else if (r === 'pets') petsPage(main);
  else if (r === 'car') carPage(main);
  else if (r === 'guard') guardPage(main);
  else if (r === 'people') peoplePage(main);
  else if (r === 'goals') goalsPage(main);
  else if (r === 'notes') notesPage(main);
  else if (r === 'assistant') assistantPage(main);
  else if (r === 'resets') resetsPage(main);
  else if (r === 'house') housePage(main);
  else if (r === 'meals') mealsPage(main);
  else if (r === 'wellness') wellnessPage(main);
  else if (r === 'calendar') calendarPage(main);
  else if (r === 'more') main.append(h('h1', {}, 'Everything else'),
    h('div', { class: 'tiles' }, visible().filter(s => !TABS.includes(s[0])).map(navLink)));
  else {
    const [, label, icon, phase, about] = SECTIONS.find(s => s[0] === r);
    main.append(h('h1', {}, label), card(null, h('p', { class: 'big', 'aria-hidden': 'true' }, icon),
      h('p', {}, h('strong', {}, `Not built yet. Planned for Phase ${phase}.`)), h('p', {}, about),
      h('p', {}, 'Need to remember something for here? Drop it in your brain dump.'),
      h('a', { class: 'btn', href: '#go-home' }, 'Go to brain dump')));
  }
}

/* ---------- home ---------- */
function homePage(main) {
  const today = toKey(), pay = nextPayday(profile.payAnchor, today);
  const energy = profile.energy?.date === today ? profile.energy.level : null;
  const input = h('input', { id: 'dump', placeholder: 'What’s on your mind?', 'aria-label': 'Add to brain dump', maxlength: 500, autocomplete: 'off' });
  main.append(
    h('header', {}, h('p', { class: 'hand' }, formatKey(today) + ' ' + motif()),
      h('h1', {}, `${greeting(new Date().getHours())}, ${profile.name}`), h('a', { class: 'btn', href: '#go-assistant' }, '✨ Quick capture')),
    h('div', { class: 'grid' },
      card('How is your energy?', h('div', { class: 'row' }, [['low', 'Low 🌙'], ['normal', 'Normal ☁️'], ['productive', 'Productive ☀️']].map(([v, l]) =>
        h('button', { class: 'chip', 'aria-pressed': String(energy === v), onclick: () => setEnergy(v) }, l))),
        h('p', { class: 'soft' }, energy === 'low' ? 'Small counts. Water, something to eat, and one tiny thing is enough.'
          : energy ? 'Saved for today.' : 'No wrong answer.'),
        h('p', { class: 'fine' }, 'Low shows only your essentials.')),
      card('My wishlist', h('div', { id: 'homewants' }), h('div', { class: 'row' }, h('button', { onclick: () => wantForm() }, '+ Add'), h('a', { class: 'btn', href: '#go-money' }, 'Waiting room'))),
      h('section', { class: 'card wide' }, h('h2', {}, 'Today’s schedule'), h('ul', { id: 'homeagenda' }), h('a', { class: 'btn', href: '#go-calendar' }, 'Open calendar')),
      h('section', { class: 'card wide' }, h('h2', {}, 'Today'), h('div', { class: 'todaylist' })),
      card('Payday', pay
        ? [h('p', { class: 'count' }, pay.days === 0 ? 'Today!' : `${pay.days} day${pay.days === 1 ? '' : 's'}`),
          h('p', { class: 'soft' }, formatKey(pay.date) + ' · every two weeks')]
        : [h('p', {}, 'Add a payday to start the countdown.'), h('a', { class: 'btn', href: '#go-settings' }, 'Set my payday')]),
      card('Safe to spend', h('div', { id: 'homesafe' })),
      card('Bills in the next 2 weeks', h('ul', { id: 'homebills' }), h('a', { class: 'btn', href: '#go-money' }, 'All bills')),
      card('Chores due', h('ul', { id: 'homechores' }), h('a', { class: 'btn', href: '#go-house' }, 'Household')),
      card('Pet care due', h('ul', { id: 'homecare' }), h('a', { class: 'btn', href: '#go-pets' }, 'Pets')),
      card('My Kicks', h('ul', { id: 'homecar' }), h('a', { class: 'btn', href: '#go-car' }, 'My Kicks')),
      card('Birthdays and dates', h('ul', { id: 'homepeople' }), h('a', { class: 'btn', href: '#go-people' }, 'People')),
      card('Goals', h('div', { id: 'homegoals' }), h('a', { class: 'btn', href: '#go-goals' }, 'All goals')),
      card('Today’s meals', h('ul', { id: 'homemeals' }), h('a', { class: 'btn', href: '#go-meals' }, 'Plan meals')),
      h('section', { class: 'card wide' }, h('h2', {}, 'Brain dump'),
        h('form', { class: 'row', onsubmit: e => {
          e.preventDefault(); const text = input.value.trim(); if (!text) return;
          input.value = ''; store.add('braindump', { text, done: false, created: Date.now() });
        } }, input, h('button', { type: 'submit' }, 'Add')),
        h('ul', { id: 'dumplist' }))));
  paintDump(); paintBills(); paintTasks(); paintCalendar(); paintMeals(); paintHouse(); paintPets(); paintCar(); paintPeople(); paintGoals(); paintBudget(); paintWants();
}

function paintDump() {
  const ul = document.getElementById('dumplist');
  if (!ul || ul.querySelector('.editing')) return;
  const items = [...braindump].sort((a, b) => a.done - b.done || b.created - a.created);
  ul.replaceChildren(...(items.length ? items.map(dumpRow)
    : [h('li', { class: 'empty' }, 'Nothing here yet. Get it out of your head; sort it later.')]));
}
function dumpRow(item) {
  const { id, ...data } = item;
  const text = h('span', { class: 'text' }, item.text);
  const li = h('li', { class: item.done ? 'done' : '' },
    h('input', { type: 'checkbox', checked: item.done, 'aria-label': 'Done: ' + item.text,
      onchange: e => store.update('braindump', id, { done: e.target.checked }) }),
    text,
    h('button', { class: 'ghost', 'aria-label': 'Edit: ' + item.text, onclick: () => {
      const box = h('input', { class: 'editing', value: item.text, 'aria-label': 'Edit item', maxlength: 500 });
      let finished = false;
      const finish = save => {
        if (finished) return; finished = true; box.classList.remove('editing');
        const v = box.value.trim(); box.replaceWith(text);
        if (save && v && v !== item.text) store.update('braindump', id, { text: v });
        paintDump();
      };
      box.addEventListener('keydown', e => { if (e.key === 'Enter') finish(true); if (e.key === 'Escape') finish(false); });
      box.addEventListener('blur', () => finish(true));
      text.replaceWith(box); box.focus();
    } }, '✎'),
    h('button', { class: 'ghost', 'aria-label': 'Delete: ' + item.text, onclick: () => {
      store.remove('braindump', id); toast('Deleted.', 'Undo', () => store.put('braindump', id, data));
    } }, '✕'));
  return li;
}

/* ---------- bills ---------- */
const toCents = v => Math.round(Number(v) * 100);
const short = key => formatKey(key, { weekday: 'short', month: 'short', day: 'numeric' });

function moneyPage(main) {
  main.append(h('h1', {}, 'Money'), h('div', { class: 'grid' },
    h('section', { class: 'card wide' }, h('h2', {}, 'Coming up'),
      h('button', { onclick: () => billForm() }, '+ Add a bill'), h('div', { id: 'billgroups' })),
    card('All my bills', h('p', { id: 'billtotal', class: 'soft' }), h('ul', { id: 'allbills' })),
    h('section', { class: 'card wide' }, h('h2', {}, 'Spending log'), h('div', { class: 'row' }, h('button', { onclick: () => spendForm() }, '+ Spending'), h('button', { class: 'ghost', onclick: () => spendForm(null, 'in') }, '+ Money in')),
      h('p', { class: 'fine' }, 'Gas you log on My Kicks counts here automatically. Bills are already counted, so don’t add them again.'), h('ul', { id: 'spendlist' })),
    h('section', { class: 'card wide' }, h('h2', {}, 'Waiting room'), h('p', { class: 'soft' }, 'Things you want, parked until the timing is right. Not a no, just not yet.'),
      h('form', { class: 'row', onsubmit: e => {
        e.preventDefault();
        const input = e.target.querySelector('input'), url = fullLink(input.value);
        if (!url) { input.setCustomValidity('Paste a web link here, or tap “Add something”.'); input.reportValidity(); return; }
        input.value = ''; wantForm(null, url);
      } }, h('input', { 'aria-label': 'Paste a link to save', placeholder: 'Paste a link', inputmode: 'url', autocapitalize: 'none', autocorrect: 'off', maxlength: 2000, oninput: e => e.target.setCustomValidity('') }), h('button', { type: 'submit' }, 'Save link')),
      h('button', { class: 'ghost', onclick: () => wantForm() }, '+ Add something'), h('div', { id: 'wantlist' })),
    h('section', { class: 'card wide' }, h('h2', {}, 'Savings goals'), h('button', { onclick: () => savingForm() }, '+ Add a goal'), h('div', { id: 'savinglist' })),
    h('section', { class: 'card wide' }, h('h2', {}, 'Debts and car loan'), h('div', { class: 'row' }, h('button', { onclick: () => debtForm(null, true) }, '+ Car loan'), h('button', { class: 'ghost', onclick: () => debtForm() }, '+ Other debt')),
      h('div', { id: 'debtlist' }), h('p', { class: 'fine' }, 'Payoff dates and interest are estimates for learning, not financial advice. Your lender’s statement is the official number.'))));
  const main_ = main.querySelector('.grid');
  main_.prepend(h('section', { class: 'card wide' }, h('h2', {}, 'This paycheck'), h('div', { id: 'budget' })));
  paintBills(); paintBudget(); paintSavings(); paintDebts(); paintWants();
}

function billForm(bill) {
  const name = h('input', { value: bill?.name || '', required: true, maxlength: 60 });
  const amount = h('input', { type: 'number', step: '0.01', min: '0.01', max: '1000000', inputmode: 'decimal', required: true, value: bill ? (bill.cents / 100).toFixed(2) : '' });
  const due = h('input', { type: 'date', required: true, value: bill ? dueDate(bill.start, bill.day) : '' });
  const d = h('dialog', {}, h('h2', {}, bill ? 'Edit bill' : 'New bill'), h('form', { onsubmit: e => {
    e.preventDefault();
    const day = Number(due.value.slice(8));
    const data = { name: name.value.trim(), cents: toCents(amount.value), day, start: due.value.slice(0, 7), paid: bill?.paid || {} };
    if (!data.name || !data.cents) return;
    // Keep a day like the 31st if the date shown was only shortened to fit the month.
    if (bill && due.value === dueDate(bill.start, bill.day)) data.day = bill.day;
    bill ? store.put('bills', bill.id, data) : store.add('bills', data);
    d.remove();
  } }, field('Name', name), field('Amount each month ($)', amount), field(bill ? 'First month tracked, on its due date' : 'Next due date (repeats monthly)', due),
    h('div', { class: 'row' }, h('button', { type: 'button', class: 'ghost', onclick: () => d.remove() }, 'Cancel'), h('button', { type: 'submit' }, 'Save'))));
  document.body.append(d); d.showModal();
}

function setPaid(bill, month, cents) {
  const paid = { ...bill.paid, [month]: cents };
  if (!cents) delete paid[month];
  store.update('bills', bill.id, { paid });
}
function partForm(row) {
  const amount = h('input', { type: 'number', step: '0.01', min: '0.01', max: (row.left / 100).toFixed(2), inputmode: 'decimal', required: true });
  const d = h('dialog', {}, h('h2', {}, 'Paid part of ' + row.bill.name), h('form', { onsubmit: e => {
    e.preventDefault(); setPaid(row.bill, row.month, row.paid + toCents(amount.value)); d.remove();
  } }, field(`Amount paid now (${money(row.left)} left)`, amount),
    h('div', { class: 'row' }, h('button', { type: 'button', class: 'ghost', onclick: () => d.remove() }, 'Cancel'), h('button', { type: 'submit' }, 'Save'))));
  document.body.append(d); d.showModal();
}

function billRow(row, actions) {
  const { bill, month, date, paid, left } = row, today = toKey();
  const note = !left ? 'Paid · was due' : date < today ? 'Past due' : date === today ? 'Due today' : 'Due';
  return h('li', { class: 'bill' + (left ? '' : ' done') },
    h('span', { class: 'text' }, h('strong', {}, bill.name), h('br'),
      h('span', { class: 'fine' }, `${note} ${short(date)}` + (paid && left ? ` · ${money(paid)} paid` : ''))),
    h('span', {}, money(left || bill.cents)),
    actions && h('span', { class: 'row' }, left
      ? [h('button', { onclick: () => { setPaid(bill, month, bill.cents); toast(`${bill.name} marked paid.`, 'Undo', () => setPaid({ ...bill }, month, paid)); } }, 'Paid'),
        h('button', { class: 'ghost', onclick: () => partForm(row) }, 'Part')]
      : h('button', { class: 'ghost', onclick: () => setPaid(bill, month, 0) }, 'Undo')));
}

function paintBills() {
  const today = toKey(), empty = text => h('li', { class: 'empty' }, text);
  const home = document.getElementById('homebills');
  if (home) {
    const soon = billRows(bills, today, addDays(today, 14)).filter(r => r.left);
    home.replaceChildren(...(soon.length ? soon.map(r => billRow(r))
      : [empty(bills.length ? 'Nothing due in the next 2 weeks.' : 'Add your bills on the Money page.')]));
  }
  const groups = document.getElementById('billgroups');
  if (!groups) return;
  const rows = billRows(bills, today, addDays(today, 45));
  const byPay = new Map();
  for (const r of rows) {
    // Group by the payday on or before the due date; anything past due goes first.
    const next = profile.payAnchor && nextPayday(profile.payAnchor, addDays(r.date, -13));
    const key = r.date < today && r.left ? 'Past due' : next ? 'Paycheck of ' + short(next.date) : 'Next 45 days';
    if (!byPay.has(key)) byPay.set(key, []);
    byPay.get(key).push(r);
  }
  groups.replaceChildren(...(rows.length ? [...byPay].map(([title, list]) => h('div', {},
    h('h3', {}, `${title} · ${money(list.reduce((t, r) => t + r.left, 0))} to pay`), h('ul', {}, list.map(r => billRow(r, true)))))
    : [h('p', { class: 'empty' }, bills.length ? 'Nothing due soon.' : 'No bills yet. Add one, or restore your bills file in Settings.')]));
  document.getElementById('billtotal').textContent = bills.length ? money(bills.reduce((t, b) => t + b.cents, 0)) + ' every month' : '';
  const all = [...bills].sort((a, b) => a.day - b.day);
  document.getElementById('allbills').replaceChildren(...(all.length ? all.map(b => {
    const { id, ...data } = b;
    return h('li', {}, h('span', { class: 'text' }, `${b.name} · ${money(b.cents)} · day ${b.day}`),
      h('button', { class: 'ghost', 'aria-label': 'Edit ' + b.name, onclick: () => billForm(b) }, '✎'),
      h('button', { class: 'ghost', 'aria-label': 'Delete ' + b.name, onclick: () => confirmBox(`Delete ${b.name} and its payment history?`, 'Delete', () => {
        store.remove('bills', id); toast('Bill deleted.', 'Undo', () => store.put('bills', id, data));
      }) }, '✕'));
  }) : [empty('Nothing here yet.')]));
}

/* ---------- paycheck budget ---------- */
let viewPeriod = '';
const budgetData = () => ({ paychecks, bills, spending, gas });
const currentPeriod = () => periodStart(profile?.payAnchor, toKey());
const signed = cents => (cents < 0 ? '−' : '') + money(Math.abs(cents));
function savePeriod(start, patch) {
  const { id, ...doc } = paychecks.find(p => p.id === start) || {};
  store.put('paychecks', start, { pay: 0, start: 0, hold: {}, ...doc, plan: budget(start, budgetData()).plan, ...patch });
}
const dollars = (value, extra = {}) => h('input', { type: 'number', min: '0', max: '1000000', step: '0.01', inputmode: 'decimal', value: value ? (value / 100).toFixed(2) : '', ...extra });

function payForm(start) {
  const doc = paychecks.find(p => p.id === start), pay = dollars(doc?.pay, { required: true });
  const first = !paychecks.some(p => p.id < start), extra = dollars(doc?.start);
  dialogForm('Paycheck of ' + short(start), () => savePeriod(start, { pay: toCents(pay.value), start: first ? toCents(extra.value) : 0 }),
    field('Take-home pay ($)', pay), first && field('Money already in your account that you can use ($, optional)', extra));
}
function planForm(start, name, planned) {
  const amount = dollars(planned);
  dialogForm(name + ' for this paycheck', () => savePeriod(start, { plan: { ...budget(start, budgetData()).plan, [name]: toCents(amount.value) } }), field('Amount ($)', amount));
}
function categoryForm(start) {
  const name = h('input', { required: true, maxlength: 30 }), amount = dollars(0);
  dialogForm('New category', () => {
    const label = name.value.trim();
    if (!label) return false;
    savePeriod(start, { plan: { ...budget(start, budgetData()).plan, [label]: toCents(amount.value) } });
  }, field('Name', name), field('Amount ($)', amount));
}
function holdForm(start, key, label, amount) {
  const input = dollars(amount);
  dialogForm('Set aside for ' + label, () => savePeriod(start, { hold: { ...paychecks.find(p => p.id === start)?.hold, [key]: toCents(input.value) } }), field('Amount from this paycheck ($)', input));
}
// Add part of an unpaid bill from another period, such as rent split over several paychecks.
function laterForm(start) {
  const held = {};
  for (const p of paychecks) for (const [k, c] of Object.entries(p.id === start ? {} : holdsFor(p.id, paychecks, bills))) held[k] = (held[k] || 0) + c;
  const mine = holdsFor(start, paychecks, bills);
  const open = billsDue(bills, addDays(start, -62), addDays(start, 45)).map(r => ({ ...r, need: r.bill.cents - (held[r.key] || 0) - (r.bill.paid?.[r.month] || 0) })).filter(r => r.need > 0 && !(r.key in mine));
  if (!open.length) return toast('Every nearby bill is already covered.');
  const label = r => `${r.bill.name} due ${short(r.date)} (${money(r.need)} not covered)`;
  const pick = select(open[0].key, open.map(r => [r.key, label(r)])), amount = dollars(0, { required: true });
  dialogForm('Set money aside', () => savePeriod(start, { hold: { ...paychecks.find(p => p.id === start)?.hold, [pick.value]: toCents(amount.value) } }),
    field('Which bill', pick), field('Amount from this paycheck ($)', amount));
}
function spendForm(entry, kind) {
  const type = entry?.kind || kind || 'out', start = currentPeriod();
  const names = Object.keys(budget(start || toKey(), budgetData()).plan);
  const amount = dollars(entry?.cents, { required: true, min: '0.01' });
  const category = select(entry?.category || (names.includes('Groceries') ? 'Groceries' : 'Other'), [...new Set([...names, 'Other', ...(entry?.category ? [entry.category] : [])])].map(x => [x, x]));
  const date = h('input', { type: 'date', required: true, value: entry?.date || toKey() });
  const note = h('input', { value: entry?.note || '', maxlength: 80 });
  dialogForm(type === 'in' ? 'Money in' : entry ? 'Edit spending' : 'New spending', () => {
    const data = { kind: type, cents: toCents(amount.value), category: type === 'in' ? '' : category.value, date: date.value, note: note.value.trim() };
    if (!data.cents || !data.date) return false;
    entry ? store.put('spending', entry.id, data) : store.add('spending', data);
  }, field('Amount ($)', amount), type !== 'in' && field('Category', category), field('Date', date), field(type === 'in' ? 'From (refund, gift, extra shift…)' : 'Note (optional)', note));
}

function paintBudget() {
  paintWants();
  const now = currentPeriod(), home = document.getElementById('homesafe'), box = document.getElementById('budget');
  if (home) {
    const b = now && budget(now, budgetData()), days = now ? dayNumber(addDays(now, 13)) - dayNumber(toKey()) + 1 : 0;
    home.replaceChildren(...(!now ? [h('p', {}, 'Add a payday in Settings.')] : !b.entered || !b.pay && !b.available
      ? [h('p', {}, 'Enter this paycheck to see what’s safe to spend.'), h('a', { class: 'btn', href: '#go-money' }, 'Enter paycheck')]
      : [h('p', { class: 'count' }, signed(b.safe)), h('p', { class: 'soft' }, b.safe >= 0 ? `About ${money(Math.floor(b.safe / days))} a day for ${days} day${days === 1 ? '' : 's'}.` : 'This paycheck is stretched. Check the plan.'),
        h('div', { class: 'row' }, h('button', { onclick: () => spendForm() }, '+ Spending'), h('a', { class: 'btn', href: '#go-money' }, 'Budget'))]));
  }
  const list = document.getElementById('spendlist');
  if (list) {
    const entries = [...spending, ...gas.filter(g => g.cents).map(g => ({ ...g, fromCar: true, category: 'Gas', note: 'From My Kicks' }))].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 40);
    list.replaceChildren(...(entries.length ? entries.map(e => {
      const { id, ...data } = e, label = e.kind === 'in' ? e.note || 'Money in' : e.category + (e.note ? ' · ' + e.note : '');
      return h('li', {}, h('span', { class: 'text' }, label, h('br'), h('span', { class: 'fine' }, short(e.date))), h('span', {}, (e.kind === 'in' ? '+' : '') + money(e.cents)),
        !e.fromCar && h('button', { class: 'ghost', 'aria-label': 'Edit ' + label, onclick: () => spendForm(e) }, '✎'),
        !e.fromCar && h('button', { class: 'ghost', 'aria-label': 'Delete ' + label, onclick: () => { store.remove('spending', id); toast('Deleted.', 'Undo', () => store.put('spending', id, data)); } }, '✕'));
    }) : [h('li', { class: 'empty' }, 'Nothing logged yet.')]));
  }
  if (!box) return;
  if (!now) return box.replaceChildren(h('p', {}, 'Add a payday in Settings to start your budget.'), h('a', { class: 'btn', href: '#go-settings' }, 'Set my payday'));
  const start = viewPeriod ? periodStart(profile.payAnchor, viewPeriod) : now, end = addDays(start, 13), b = budget(start, budgetData());
  const move = n => { viewPeriod = addDays(start, 14 * n); if (viewPeriod === now) viewPeriod = ''; paintBudget(); };
  const row = (label, cents, extra) => h('li', {}, h('span', { class: 'text' }, label), h('span', {}, signed(cents)), extra);
  const edit = (label, run) => h('button', { class: 'ghost', 'aria-label': label, onclick: run }, '✎');
  const byKey = Object.fromEntries(billsDue(bills, addDays(start, -400), addDays(start, 400)).map(r => [r.key, r]));
  const holds = (b.entered ? b.holds : Object.entries(holdsFor(start, paychecks, bills))).filter(([k]) => byKey[k]).sort((x, y) => byKey[x[0]].date.localeCompare(byKey[y[0]].date));
  box.replaceChildren(
    h('div', { class: 'calbar title' }, h('button', { class: 'ghost', 'aria-label': 'Earlier paycheck', onclick: () => move(-1) }, '‹'),
      h('h3', {}, `${short(start)} to ${short(end)}`), h('button', { class: 'ghost', 'aria-label': 'Later paycheck', onclick: () => move(1) }, '›')),
    h('button', { onclick: () => payForm(start) }, b.pay ? 'Edit paycheck' : 'Enter take-home pay'),
    b.entered && h('div', { class: 'safe' }, h('p', { class: 'soft' }, 'Safe to spend'), h('p', { class: 'count' }, signed(b.safe)),
      b.safe < 0 && h('p', { class: 'fine' }, 'The plan is more than the money. Lower an amount or move part of a bill.')),
    h('ul', {}, row('Paycheck', b.pay), b.carry !== 0 && row('Left from before', b.carry), b.extra > 0 && row('Already in account', b.extra), b.moneyIn > 0 && row('Other money in', b.moneyIn)),
    h('h3', {}, 'Held for bills'),
    h('ul', {}, holds.length ? holds.map(([key, cents]) => {
      const r = byKey[key], paid = (r.bill.paid?.[r.month] || 0) >= r.bill.cents;
      return row(`${r.bill.name} · ${short(r.date)}` + (paid ? ' · paid' : cents < r.bill.cents ? ` · part of ${money(r.bill.cents)}` : ''), cents, edit('Change amount for ' + r.bill.name, () => holdForm(start, key, r.bill.name, cents)));
    }) : h('li', { class: 'empty' }, 'No bills in this paycheck.')),
    h('button', { class: 'ghost', onclick: () => laterForm(start) }, '+ Set aside for another bill'),
    h('h3', {}, 'My plan'),
    h('ul', {}, b.lines.map(l => h('li', {}, h('span', { class: 'text' }, l.name, h('br'), h('span', { class: 'fine' }, l.spent > l.planned ? (l.planned ? `${money(l.spent - l.planned)} over, that’s okay` : `${money(l.spent)} used`) : l.planned ? `${money(l.planned - l.spent)} left` + (l.spent ? ` · ${money(l.spent)} used` : '') : 'Not set')),
      h('span', {}, money(l.planned)), edit('Change ' + l.name, () => planForm(start, l.name, l.planned)))), b.loose > 0 && row('Spent outside the plan', b.loose)),
    h('button', { class: 'ghost', onclick: () => categoryForm(start) }, '+ New category'));
}

/* ---------- waiting room ---------- */
const WAITS = [['0', 'No waiting time'], ['2', 'Sleep on it (2 days)'], ['14', 'Until about next payday (2 weeks)'], ['30', '30 days']];
// Accepts "google.com" as well as a full address, and only ever opens web pages.
function fullLink(value) {
  const v = String(value || '').trim();
  if (!v || /\s/.test(v)) return '';
  const url = /^[a-z][a-z0-9+.-]*:/i.test(v) ? v : 'https://' + v;
  return /^https?:\/\/[^/]+\.[^/]+/i.test(url) && url.length <= 2000 ? url : '';
}

function wantForm(want, pasted) {
  const name = h('input', { value: want?.name || '', required: true, maxlength: 80 }), price = dollars(want?.cents);
  const kind = select(want?.need ? 'need' : 'want', [['want', 'Want'], ['need', 'Need soon']]);
  const wait = select(String(want?.wait ?? 14), WAITS);
  const link = h('input', { value: want?.link || pasted || '', maxlength: 2000, inputmode: 'url', autocapitalize: 'none', autocorrect: 'off', placeholder: 'Paste the link here', oninput: e => e.target.setCustomValidity('') });
  const note = h('input', { value: want?.note || '', maxlength: 200 });
  dialogForm(want ? 'Edit' : 'Add to the waiting room', () => {
    if (link.value.trim() && !fullLink(link.value)) { link.setCustomValidity('That does not look like a web link.'); link.reportValidity(); return false; }
    const data = { name: name.value.trim(), cents: toCents(price.value), need: kind.value === 'need', wait: Number(wait.value), link: fullLink(link.value), note: note.value.trim(),
      added: want?.added || toKey(), status: want?.status || '', closed: want?.closed || '' };
    if (!data.name) return false;
    want ? store.put('wants', want.id, data) : store.add('wants', data);
  }, field('What is it?', name), field('Link (optional)', link), field('About how much ($, optional)', price), field('Want or need', kind), field('Wait at least', wait), field('Why you want it (optional)', note));
}

function buyWant(w) {
  const amount = dollars(w.cents, { required: true, min: '0.01' });
  const names = Object.keys(budget(currentPeriod() || toKey(), budgetData()).plan);
  const category = select(names.includes('Personal') ? 'Personal' : 'Other', [...new Set([...names.filter(n => n !== 'Savings'), 'Other'])].map(x => [x, x]));
  const log = h('input', { type: 'checkbox', checked: true });
  dialogForm('Bought ' + w.name, () => {
    const cents = toCents(amount.value);
    if (!cents) return false;
    if (log.checked) store.add('spending', { kind: 'out', cents, category: category.value, date: toKey(), note: w.name.slice(0, 80) });
    store.update('wants', w.id, { status: 'bought', closed: toKey() });
  }, field('What you paid ($)', amount), field('Category', category), h('label', { class: 'check' }, log, 'Take it from this paycheck'));
}

const seeIt = (w, label) => h('a', { class: 'linkchip', href: fullLink(w.link), target: '_blank', rel: 'noopener noreferrer' }, label);
function paintHomeWants() {
  const box = document.getElementById('homewants');
  if (!box) return;
  const list = wants.filter(w => !w.status).sort((a, b) => b.need - a.need || b.added.localeCompare(a.added));
  box.replaceChildren(...(list.length ? [h('div', { class: 'links' }, list.slice(0, 8).map(w => fullLink(w.link) ? seeIt(w, '🔗 ' + w.name) : h('span', { class: 'linkchip plain' }, w.name))),
    list.length > 8 && h('p', { class: 'fine' }, `and ${list.length - 8} more`)].filter(Boolean) : [h('p', { class: 'empty' }, 'Save things you want, with their links, to find them again.')]));
}

function paintWants() {
  paintHomeWants();
  const box = document.getElementById('wantlist');
  if (!box) return;
  const now = currentPeriod(), b = now && budget(now, budgetData()), safe = b && b.pay ? b.safe : null;
  const waiting = wants.filter(w => !w.status).sort((a, b) => b.need - a.need || a.added.localeCompare(b.added) || a.name.localeCompare(b.name));
  const done = wants.filter(w => w.status).sort((a, b) => b.closed.localeCompare(a.closed));
  const remove = w => h('button', { class: 'ghost', 'aria-label': 'Delete ' + w.name, onclick: () => { const { id, ...data } = w; store.remove('wants', id); toast('Deleted.', 'Undo', () => store.put('wants', id, data)); } }, '✕');
  const skipped = done.filter(w => w.status === 'skipped').reduce((n, w) => n + w.cents, 0);
  box.replaceChildren(...(waiting.length ? waiting.map(w => {
    const ready = addDays(w.added, w.wait), left = dayNumber(ready) - dayNumber(toKey());
    const status = !w.cents ? (left > 0 ? `Waiting until ${short(ready)}` : 'Add a price to see if it fits.') : left > 0 ? `Waiting until ${short(ready)}` : safe === null ? 'Wait is over. Enter your paycheck to see if it fits.'
      : w.cents <= safe ? 'Wait is over, and it fits in safe to spend.' : `Not yet: ${money(w.cents - Math.max(0, safe))} more than safe to spend.`;
    return h('div', { class: 'goalrow' }, h('h3', {}, w.name, w.need && h('span', { class: 'tag' }, 'need')), h('p', {}, (w.cents ? money(w.cents) + ' · ' : '') + status),
      w.note && h('p', { class: 'fine notes' }, w.note), fullLink(w.link) && h('p', {}, seeIt(w, '🔗 Open link')),
      h('div', { class: 'row' }, h('button', { 'aria-label': 'Bought ' + w.name, onclick: () => buyWant(w) }, 'Bought it'),
        w.cents > 0 && !savings.some(g => g.name === w.name) && h('button', { class: 'ghost', 'aria-label': 'Save up for ' + w.name, onclick: () => { store.add('savings', { name: w.name, target: w.cents, date: '', entries: [] }); toast('Added to savings goals.'); paintWants(); } }, 'Save for it'),
        h('button', { class: 'ghost', 'aria-label': 'Let go of ' + w.name, onclick: () => store.update('wants', w.id, { status: 'skipped', closed: toKey() }) }, 'Let it go'),
        h('button', { class: 'ghost', 'aria-label': 'Edit ' + w.name, onclick: () => wantForm(w) }, '✎'), remove(w)));
  }) : [h('p', { class: 'empty' }, 'Nothing waiting.')]),
    ...(done.length ? [h('details', {}, h('summary', {}, `Bought or let go (${done.length})` + (skipped ? ` · ${money(skipped)} not spent 🎀` : '')),
      h('ul', {}, done.map(w => h('li', {}, h('span', { class: 'text' }, `${w.name} · ${money(w.cents)}`, h('br'), h('span', { class: 'fine' }, `${w.status === 'bought' ? 'Bought' : 'Let go'} ${short(w.closed)}`)),
        h('button', { class: 'ghost', 'aria-label': 'Move back ' + w.name, onclick: () => store.update('wants', w.id, { status: '', closed: '' }) }, 'Move back'), remove(w)))))] : []));
}

/* ---------- savings ---------- */
const savedIn = g => g.entries.reduce((n, e) => n + e.cents, 0);
function savingForm(goal) {
  const name = h('input', { value: goal?.name || '', required: true, maxlength: 60 }), target = dollars(goal?.target, { required: true, min: '0.01' });
  const date = h('input', { type: 'date', value: goal?.date || '' });
  dialogForm(goal ? 'Edit savings goal' : 'New savings goal', () => {
    const data = { name: name.value.trim(), target: toCents(target.value), date: date.value, entries: goal?.entries || [] };
    if (!data.name || !data.target) return false;
    goal ? store.put('savings', goal.id, data) : store.add('savings', data);
  }, field('Saving for', name), field('Target ($)', target), field('By (optional)', date));
}
function moveForm(goal, sign) {
  const amount = dollars(0, { required: true, min: '0.01' }), fromPay = h('input', { type: 'checkbox', checked: sign > 0 });
  dialogForm((sign > 0 ? 'Add to ' : 'Take from ') + goal.name, () => {
    const cents = toCents(amount.value);
    if (!cents) return false;
    if (sign < 0 && cents > savedIn(goal)) { amount.setCustomValidity('That is more than this goal holds.'); amount.reportValidity(); amount.addEventListener('input', () => amount.setCustomValidity(''), { once: true }); return false; }
    store.update('savings', goal.id, { entries: [...goal.entries, { date: toKey(), cents: sign * cents }] });
    if (fromPay.checked) store.add('spending', sign > 0 ? { kind: 'out', cents, category: 'Savings', date: toKey(), note: goal.name } : { kind: 'in', cents, category: '', date: toKey(), note: 'From ' + goal.name });
  }, field('Amount ($)', amount), h('label', { class: 'check' }, fromPay, sign > 0 ? 'Take it from this paycheck' : 'Add it to this paycheck’s money'));
}
function paintSavings() {
  const box = document.getElementById('savinglist');
  if (!box) return;
  box.replaceChildren(...(savings.length ? [...savings].sort((a, b) => a.name.localeCompare(b.name)).map(g => {
    const saved = savedIn(g), left = Math.max(0, g.target - saved), checks = g.date > toKey() ? Math.max(1, Math.ceil((dayNumber(g.date) - dayNumber(toKey())) / 14)) : 0;
    const { id, ...data } = g;
    return h('div', { class: 'goalrow' }, h('h3', {}, g.name), h('progress', { max: g.target, value: Math.min(saved, g.target), 'aria-label': 'Saved toward ' + g.name }),
      h('p', {}, `${money(saved)} of ${money(g.target)}`), h('p', { class: 'fine' }, !left ? '🎀 Goal reached!' : checks ? `About ${money(Math.ceil(left / checks))} per paycheck to make ${short(g.date)}.` : `${money(left)} to go.`),
      h('div', { class: 'row' }, h('button', { 'aria-label': 'Add to ' + g.name, onclick: () => moveForm(g, 1) }, '+ Add'), h('button', { class: 'ghost', 'aria-label': 'Take from ' + g.name, onclick: () => moveForm(g, -1) }, 'Take out'),
        h('button', { class: 'ghost', 'aria-label': 'Edit ' + g.name, onclick: () => savingForm(g) }, '✎'),
        h('button', { class: 'ghost', 'aria-label': 'Delete ' + g.name, onclick: () => confirmBox(`Delete the ${g.name} goal and its history?`, 'Delete', () => { store.remove('savings', id); toast('Deleted.', 'Undo', () => store.put('savings', id, data)); }) }, '✕')));
  }) : [h('p', { class: 'empty' }, 'No goals yet. A small emergency fund is a good first one.')]));
}

/* ---------- debts ---------- */
const monthsFromNow = n => formatKey(addMonths(toKey().slice(0, 7), n) + '-01', { month: 'long', year: 'numeric' });
function debtForm(debt, car) {
  const isCar = debt?.car ?? !!car;
  const name = h('input', { value: debt?.name || (isCar ? 'Nissan Kicks loan' : ''), required: true, maxlength: 60 });
  const balance = dollars(debt?.balance, { required: true }), apr = h('input', { type: 'number', min: '0', max: '100', step: '0.01', inputmode: 'decimal', required: true, value: debt?.apr ?? '' });
  const min = dollars(debt?.min, { required: true }), extra = dollars(debt?.extra);
  const term = h('input', { type: 'number', min: '0', max: '600', inputmode: 'numeric', value: debt?.term || '' });
  const day = h('input', { type: 'number', min: '1', max: '31', inputmode: 'numeric', value: debt?.day || '' });
  dialogForm(debt ? 'Edit debt' : isCar ? 'Car loan' : 'New debt', () => {
    const data = { name: name.value.trim(), car: isCar, balance: toCents(balance.value), apr: Number(apr.value), min: toCents(min.value), extra: toCents(extra.value), term: Number(term.value) || 0, day: Number(day.value) || 0, payments: debt?.payments || [] };
    if (!data.name) return false;
    debt ? store.put('debts', debt.id, data) : store.add('debts', data);
  }, field('Name', name), field('Balance owed today ($)', balance), field('Interest rate (APR %)', apr), field(isCar ? 'Monthly payment ($)' : 'Minimum monthly payment ($)', min),
    field('Extra I plan to pay each month ($, optional)', extra), isCar && field('Loan length in months (optional)', term), field('Payment day of the month (optional)', day));
}
function paymentForm(debt) {
  const amount = dollars(debt.min + debt.extra, { required: true, min: '0.01' }), left = dollars(0);
  const estimate = () => { left.value = (Math.max(0, debt.balance + Math.round(debt.balance * debt.apr / 1200) - toCents(amount.value)) / 100).toFixed(2); };
  amount.addEventListener('input', estimate); estimate();
  dialogForm('Log a payment', () => {
    const cents = toCents(amount.value);
    if (!cents) return false;
    store.update('debts', debt.id, { balance: toCents(left.value), payments: [...debt.payments, { date: toKey(), cents, before: debt.balance }] });
  }, field('Amount paid ($)', amount), field('Balance now (estimate; use your statement if you have it)', left),
    h('p', { class: 'fine' }, 'This updates the loan only. Your budget already counts it if it’s one of your bills.'));
}
function paintDebts() {
  const box = document.getElementById('debtlist');
  if (!box) return;
  const cards = [...debts].sort((a, b) => b.car - a.car || a.name.localeCompare(b.name)).map(d => {
    const base = payoff(d.balance, d.apr, d.min), plus = d.extra ? payoff(d.balance, d.apr, d.min + d.extra) : null, last = d.payments.at(-1);
    const { id, ...data } = d;
    const line = (p, label) => p ? `${label}: paid off about ${monthsFromNow(p.months)} (${p.months} months), ${money(p.interest)} interest to go.` : `${label}: this doesn’t cover the interest.`;
    return h('div', { class: 'goalrow' }, h('h3', {}, d.name), h('p', { class: 'count' }, money(d.balance)),
      h('p', { class: 'soft' }, [`${d.apr}% APR`, money(d.min) + ' a month', d.day && 'due day ' + d.day, d.term && d.term + '-month loan'].filter(Boolean).join(' · ')),
      d.balance > 0 ? [h('p', {}, line(base, 'Regular payment')), d.extra > 0 && h('p', {}, line(plus, `With ${money(d.extra)} extra`)),
        base && plus && h('p', { class: 'cheer' }, `Extra saves about ${money(base.interest - plus.interest)} and ${base.months - plus.months} months.`)] : h('p', { class: 'cheer' }, '🎀 Paid off!'),
      last && h('p', { class: 'fine' }, `${d.payments.length} payment${d.payments.length === 1 ? '' : 's'} logged · last ${money(last.cents)} on ${short(last.date)}`),
      h('div', { class: 'row' }, h('button', { 'aria-label': 'Log payment for ' + d.name, onclick: () => paymentForm(d) }, 'Log payment'),
        last && h('button', { class: 'ghost', 'aria-label': 'Undo last payment for ' + d.name, onclick: () => store.update('debts', id, { balance: last.before, payments: d.payments.slice(0, -1) }) }, 'Undo last'),
        h('button', { class: 'ghost', 'aria-label': 'Edit ' + d.name, onclick: () => debtForm(d) }, '✎'),
        h('button', { class: 'ghost', 'aria-label': 'Delete ' + d.name, onclick: () => confirmBox(`Delete ${d.name} and its history?`, 'Delete', () => { store.remove('debts', id); toast('Deleted.', 'Undo', () => store.put('debts', id, data)); }) }, '✕')));
  });
  const owing = debts.filter(d => d.balance > 0);
  if (owing.length > 1) {
    const line = (kind, title) => { const r = strategy(owing, kind); return h('p', {}, h('strong', {}, title + ': '), r ? `start with ${r.first}. Debt-free in about ${r.months} months, ${money(r.interest)} interest.` : 'payments are too low to finish.'); };
    cards.push(h('div', { class: 'goalrow' }, h('h3', {}, 'Two ways to pay off'), line('snowball', 'Snowball (smallest first)'), line('avalanche', 'Avalanche (highest rate first)'),
      h('p', { class: 'fine' }, 'Both keep your total monthly amount the same. Snowball gives quicker wins; avalanche usually costs less.')));
  }
  box.replaceChildren(...(cards.length ? cards : [h('p', { class: 'empty' }, 'Nothing added yet.')]));
}

/* ---------- tasks ---------- */
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const TIMES = [['morning', 'Morning'], ['any', 'Anytime'], ['night', 'Night']];
const howOften = t => t.every === 'day' ? 'Every day' : t.every === 'week' ? 'Every ' + DAYS[t.day] : t.every === 'month' ? 'Monthly, day ' + t.day : 'Once, ' + short(t.start);

function tasksPage(main) {
  main.append(h('h1', {}, 'Tasks'), h('div', { class: 'grid' },
    h('section', { class: 'card wide' }, h('h2', {}, 'Today'), h('button', { onclick: () => taskForm() }, '+ Add a task'), h('div', { class: 'todaylist' })),
    card('All my tasks', h('ul', { id: 'alltasks' })),
    card('Still to come', h('p', {}, 'Calendar, reminders, subtasks and the focus timer are planned for Phase 2.'))));
  paintTasks();
}

function taskForm(task) {
  const title = h('input', { value: task?.title || '', required: true, maxlength: 80 });
  const every = select(task?.every || 'day', [['day', 'Every day'], ['week', 'Every week'], ['month', 'Every month'], ['once', 'Just once']], () => show());
  const dayOfWeek = select(String(task?.every === 'week' ? task.day : new Date().getDay()), DAYS.map((d, i) => [String(i), d]));
  const date = h('input', { type: 'date', value: task?.start || toKey() });
  const time = select(task?.time || 'any', TIMES);
  const essential = h('input', { type: 'checkbox', checked: task?.essential });
  const dayField = field('Which day', dayOfWeek), dateField = field('Date', date);
  const show = () => {
    dayField.hidden = every.value !== 'week'; dateField.hidden = !['month', 'once'].includes(every.value);
    dateField.firstChild.textContent = every.value === 'once' ? 'Date' : 'First date';
  };
  const d = h('dialog', {}, h('h2', {}, task ? 'Edit task' : 'New task'), h('form', { onsubmit: e => {
    e.preventDefault();
    const kind = every.value, name = title.value.trim();
    if (!name || (['month', 'once'].includes(kind) && !date.value)) return;
    const data = { title: name, every: kind, time: time.value, essential: essential.checked, log: task?.log || {},
      day: kind === 'week' ? Number(dayOfWeek.value) : kind === 'month' ? Number(date.value.slice(8)) : 0,
      start: ['month', 'once'].includes(kind) ? date.value : task?.start || toKey() };
    if (kind === 'month' && task?.every === 'month' && date.value === task.start) data.day = task.day;
    task ? store.put('tasks', task.id, data) : store.add('tasks', data);
    d.remove();
  } }, field('Task', title), field('How often', every), dayField, dateField, field('Time of day', time),
    h('label', { class: 'check' }, essential, 'Essential (shows on low-energy days)'),
    h('div', { class: 'row' }, h('button', { type: 'button', class: 'ghost', onclick: () => d.remove() }, 'Cancel'), h('button', { type: 'submit' }, 'Save'))));
  show(); document.body.append(d); d.showModal();
}

function mark(task, date, value) {
  const log = { ...task.log, [date]: value + toKey() };
  if (!value) delete log[date];
  store.update('tasks', task.id, { log });
}

function paintTasks() {
  const boxes = document.querySelectorAll('.todaylist');
  const today = toKey(), low = profile?.energy?.date === today && profile.energy.level === 'low';
  const all = todayTasks(tasks, today), rows = all.filter(r => !low || r.task.essential);
  const resting = all.length - rows.length;
  for (const box of boxes) {
    const groups = TIMES.map(([key, label]) => {
      const list = rows.filter(r => r.task.time === key);
      return list.length && h('div', {}, h('h3', {}, label), h('ul', {}, list.map(({ task, date, state }) =>
        h('li', { class: state ? 'done' : '' },
          h('input', { type: 'checkbox', checked: state === 'done', 'aria-label': task.title + ', ' + label,
            onchange: e => mark(task, date, e.target.checked ? 'd' : '') }),
          h('span', { class: 'text' }, task.title, state === 'skip' && h('span', { class: 'fine' }, ' · skipped'),
            !state && date < today && h('span', { class: 'fine' }, ' · from ' + short(date))),
          h('button', { class: 'link', onclick: () => mark(task, date, state === 'skip' ? '' : 's') }, state === 'skip' ? 'Undo' : 'Skip')))));
    }).filter(Boolean);
    box.replaceChildren(...groups,
      ...(rows.length ? [] : [h('p', { class: 'empty' }, tasks.length ? 'Nothing on the list right now.' : 'Add a task, or restore your routines file in Settings.')]),
      ...(resting ? [h('p', { class: 'fine' }, `${resting} other ${resting === 1 ? 'task is' : 'tasks are'} resting for low-energy day.`)] : []));
  }
  const list = document.getElementById('alltasks');
  if (!list) return;
  list.replaceChildren(...(tasks.length ? [...tasks].sort((a, b) => a.title.localeCompare(b.title)).map(t => {
    const { id, ...data } = t;
    return h('li', {}, h('span', { class: 'text' }, t.title, h('br'), h('span', { class: 'fine' }, howOften(t) + ' · ' + TIMES.find(x => x[0] === t.time)?.[1])),
      h('button', { class: 'ghost', 'aria-label': 'Edit ' + t.title, onclick: () => taskForm(t) }, '✎'),
      h('button', { class: 'ghost', 'aria-label': 'Delete ' + t.title, onclick: () => { store.remove('tasks', id); toast('Task deleted.', 'Undo', () => store.put('tasks', id, data)); } }, '✕'));
  }) : [h('li', { class: 'empty' }, 'Nothing here yet.')]));
}

/* ---------- calendar ---------- */
const CATS = { work: ['Work', '#8FA383'], personal: ['Personal', '#D5788F'], people: ['People', '#9D88B8'], pets: ['Pets', '#C9973F'], car: ['Car', '#6F93A8'], guard: ['Winter Guard', '#B5533F'], appt: ['Appointment', '#5E9C94'], other: ['Other', '#9A8577'] };
const clock = t => { const [h_, m] = t.split(':').map(Number); return `${h_ % 12 || 12}:${String(m).padStart(2, '0')} ${h_ < 12 ? 'AM' : 'PM'}`; };
const dot = color => h('span', { class: 'dot', style: 'background:' + color, 'aria-hidden': 'true' });
const isPayday = date => nextPayday(profile.payAnchor, date)?.days === 0;

function calendarPage(main) {
  calDay ||= toKey();
  main.append(h('h1', {}, 'Calendar'), h('section', { class: 'card' },
    h('button', { onclick: () => eventForm() }, '+ Add an event'), h('div', { id: 'cal' })));
  paintCalendar();
}

function agenda(date, editable) {
  const rows = eventsOn(events, date).map(e => h('li', {}, dot(CATS[e.cat]?.[1] || CATS.other[1]),
    h('span', { class: 'text' }, e.title, h('br'), h('span', { class: 'fine' },
      (e.start ? clock(e.start) + (e.end ? ' – ' + clock(e.end) : '') : 'All day') + ' · ' + (CATS[e.cat]?.[0] || 'Other') + (e.where ? ' · ' + e.where : '')), e.notes && h('span', { class: 'fine notes' }, e.notes)),
    editable && h('button', { class: 'ghost', 'aria-label': 'Edit ' + e.title, onclick: () => eventForm(e, date) }, '✎')));
  for (const s of shiftsOn(date)) rows.push(h('li', {}, dot(CATS.work[1]),
    h('span', { class: 'text' }, 'Shift · ' + jobName(s.jobId), h('br'), h('span', { class: 'fine' }, `${clock(s.start)} – ${clock(s.end)}`)),
    editable && h('button', { class: 'ghost', 'aria-label': `Edit shift, ${jobName(s.jobId)}`, onclick: () => shiftForm(s) }, '✎')));
  for (const c of care.filter(x => x.due === date)) rows.push(h('li', {}, dot(CATS.pets[1]), h('span', { class: 'text' }, `${petName(c.petId)}: ${c.title}`)));
  for (const r of carReminders().filter(x => x.date === date)) rows.push(h('li', {}, dot(CATS.car[1]), h('span', { class: 'text' }, r.title)));
  for (const x of peopleDates(date)) rows.push(h('li', {}, dot(CATS.people[1]), h('span', { class: 'text' }, x)));
  for (const b of billsOn(bills, date)) {
    const paid = (b.paid?.[date.slice(0, 7)] || 0) >= b.cents;
    rows.push(h('li', { class: paid ? 'done' : '' }, h('span', { 'aria-hidden': 'true' }, '💌'),
      h('span', { class: 'text' }, `${b.name} due · ${money(b.cents)}` + (paid ? ' · paid' : ''))));
  }
  if (isPayday(date)) rows.unshift(h('li', {}, h('span', { 'aria-hidden': 'true' }, '💵'), h('span', { class: 'text' }, 'Payday')));
  return rows.length ? rows : [h('li', { class: 'empty' }, 'Nothing planned.')];
}

function paintCalendar() {
  const home = document.getElementById('homeagenda');
  if (home) home.replaceChildren(...agenda(toKey()));
  const box = document.getElementById('cal');
  if (!box) return;
  const today = toKey(), month = calDay.slice(0, 7);
  const move = n => {
    if (calView === 'week') calDay = addDays(calDay, 7 * n);
    else { const m = addMonths(month, n); calDay = m === today.slice(0, 7) ? today : m + '-01'; }
    paintCalendar();
  };
  const view = (v, label) => h('button', { class: 'chip', 'aria-pressed': String(calView === v), onclick: () => { calView = v; paintCalendar(); } }, label);
  const weekStart = addDays(calDay, -new Date(calDay + 'T12:00:00Z').getUTCDay());
  const title = calView === 'month' ? formatKey(month + '-01', { month: 'long', year: 'numeric' }) : 'Week of ' + formatKey(weekStart, { month: 'long', day: 'numeric' });
  const head = h('div', {}, h('div', { class: 'row calbar' }, view('month', 'Month'), view('week', 'Week'),
    h('button', { class: 'ghost', onclick: () => { calDay = today; paintCalendar(); } }, 'Today')),
    h('div', { class: 'calbar title' }, h('button', { class: 'ghost', 'aria-label': 'Previous', onclick: () => move(-1) }, '‹'),
      h('h2', {}, title), h('button', { class: 'ghost', 'aria-label': 'Next', onclick: () => move(1) }, '›')));
  if (calView === 'week') return box.replaceChildren(head, ...Array.from({ length: 7 }, (_, i) => {
    const d = addDays(weekStart, i);
    return h('div', {}, h('h3', {}, short(d) + (d === today ? ' · today' : '')), h('ul', {}, agenda(d, true)));
  }));
  const cells = monthGrid(month).map(d => {
    const colors = [...shiftsOn(d).map(() => CATS.work[1]), ...care.filter(c => c.due === d).map(() => CATS.pets[1]), ...carReminders().filter(r => r.date === d).map(() => CATS.car[1]), ...peopleDates(d).map(() => CATS.people[1]), ...eventsOn(events, d).map(e => CATS[e.cat]?.[1] || CATS.other[1])];
    const due = billsOn(bills, d).length, pay = isPayday(d);
    return h('button', { class: 'day' + (d.slice(0, 7) === month ? '' : ' out') + (d === today ? ' today' : ''), 'data-date': d, 'aria-pressed': String(d === calDay),
      'aria-label': `${formatKey(d)}: ${colors.length} events, ${due} bills${pay ? ', payday' : ''}`, onclick: () => { calDay = d; paintCalendar(); } },
      h('span', {}, String(Number(d.slice(8)))), h('span', { class: 'marks' }, colors.slice(0, 3).map(dot), due ? '💌' : null, pay ? '💵' : null));
  });
  let from = null;
  const grid = h('div', { class: 'month', ontouchstart: e => { from = [e.touches[0].clientX, e.touches[0].clientY]; }, ontouchend: e => {
    if (!from) return;
    const dx = e.changedTouches[0].clientX - from[0], dy = e.changedTouches[0].clientY - from[1];
    from = null;
    if (Math.abs(dx) > 60 && Math.abs(dx) > 2 * Math.abs(dy)) move(dx < 0 ? 1 : -1);
  } }, ['S', 'M', 'T', 'W', 'T', 'F', 'S'].map(x => h('b', { 'aria-hidden': 'true' }, x)), cells);
  box.replaceChildren(head, grid,
    h('h3', {}, formatKey(calDay)), h('ul', {}, agenda(calDay, true)),
    h('button', { class: 'ghost', onclick: () => eventForm() }, '+ Add on this day'));
}

function eventForm(ev, onDate, kind, name) {
  const title = h('input', { value: ev?.title || name || '', required: true, maxlength: 80 });
  const where = h('input', { value: ev?.where || '', maxlength: 100 });
  const cat = select(ev?.cat || kind || 'personal', Object.entries(CATS).map(([k, v]) => [k, v[0]]));
  const date = h('input', { type: 'date', required: true, value: ev?.date || calDay || toKey() });
  const start = h('input', { type: 'time', value: ev?.start || '' }), end = h('input', { type: 'time', value: ev?.end || '' });
  const repeat = select(ev?.repeat || '', [['', 'Does not repeat'], ['week', 'Weekly'], ['2week', 'Every two weeks'], ['month', 'Monthly on this date'], ['year', 'Every year']], () => showDays());
  const picked = ev?.days?.length ? ev.days : [weekday(date.value)];
  const boxes = DAYS.map((name, i) => h('input', { type: 'checkbox', value: String(i), checked: picked.includes(i) }));
  const dayPick = h('fieldset', { class: 'days' }, h('legend', {}, 'On these days'), boxes.map((box, i) => h('label', {}, box, DAYS[i].slice(0, 3))));
  const showDays = () => { dayPick.hidden = !['week', '2week'].includes(repeat.value); };
  const notes = h('textarea', { maxlength: 1000, rows: 3 }, ev?.notes || '');
  date.addEventListener('change', () => { if (!ev && date.value) boxes.forEach((box, i) => { box.checked = i === weekday(date.value); }); });
  const until = h('input', { type: 'date', value: ev?.until || '' });
  const d = h('dialog', {}, h('h2', {}, ev ? 'Edit event' : 'New event'), h('form', { onsubmit: e => {
    e.preventDefault();
    const data = { title: title.value.trim(), where: where.value.trim(), cat: cat.value, date: date.value, start: start.value, end: start.value ? end.value : '',
      repeat: repeat.value, until: repeat.value ? until.value : '', notes: notes.value.trim(),
      days: ['week', '2week'].includes(repeat.value) ? boxes.filter(b => b.checked).map(b => Number(b.value)) : [], skip: ev?.skip || {} };
    if (!data.title || !data.date) return;
    ev ? store.put('events', ev.id, data) : store.add('events', data);
    calDay = data.date; d.remove(); paintCalendar(); paintWellness();
  } }, field('Title', title), field('Type', cat), field('Where (optional)', where), field(ev?.repeat ? 'First date' : 'Date', date),
    field('Starts (leave empty for all day)', start), field('Ends', end), field('Repeats', repeat), dayPick, field('Repeat until (optional)', until), field('Notes', notes),
    ev && h('div', { class: 'row' },
      ev.repeat && h('button', { type: 'button', class: 'ghost', onclick: () => { store.update('events', ev.id, { skip: { ...ev.skip, [onDate]: true } }); d.remove(); paintWellness(); } }, 'Remove just ' + short(onDate)),
      h('button', { type: 'button', class: 'danger', onclick: () => {
        const { id, ...data } = ev; store.remove('events', id); d.remove();
        toast('Event deleted.', 'Undo', () => store.put('events', id, data));
      } }, ev.repeat ? 'Delete all' : 'Delete')),
    h('div', { class: 'row' }, h('button', { type: 'button', class: 'ghost', onclick: () => d.remove() }, 'Cancel'), h('button', { type: 'submit' }, 'Save'))));
  showDays(); document.body.append(d); d.showModal();
}

/* ---------- work ---------- */
const jobName = id => jobs.find(j => j.id === id)?.name || 'Job';
const shiftsOn = date => shifts.filter(s => s.date === date).sort((a, b) => a.start.localeCompare(b.start));
const hours = minutes => `${Math.round(minutes / 6) / 10} hrs`;

function workPage(main) {
  if (!period) {
    const next = nextPayday(profile.payAnchor, addDays(toKey(), 1));
    const from = next ? addDays(next.date, -14) : addDays(toKey(), -weekday(toKey()));
    period = { from, to: addDays(from, 13) };
  }
  const pick = key => h('input', { type: 'date', value: period[key], onchange: e => { if (e.target.value) { period[key] = e.target.value; paintWork(); } } });
  main.append(h('h1', {}, 'Work'), h('div', { class: 'grid' },
    h('section', { class: 'card wide' }, h('h2', {}, 'My jobs'), h('button', { onclick: () => jobForm() }, '+ Add a job'), h('div', { id: 'jobs' })),
    card('Shift log', h('button', { onclick: () => jobs.length ? shiftForm() : toast('Add a job first.') }, '+ Add a shift'), h('ul', { id: 'shiftlog' })),
    card('Paycheck estimate', field('Pay period from', pick('from')), field('to', pick('to')),
      field('Tax percentage to take out', h('input', { type: 'number', min: '0', max: '60', step: '0.5', inputmode: 'decimal', value: profile.taxPct ?? '', placeholder: '0',
        onchange: e => store.saveProfile({ taxPct: Math.min(60, Math.max(0, Number(e.target.value) || 0)) }) })),
      h('div', { id: 'estimate' }))));
  paintWork();
}

function dialogForm(heading, save, ...fields) {
  const d = h('dialog', {}, h('h2', {}, heading), h('form', { onsubmit: e => { e.preventDefault(); if (save() !== false) d.remove(); } }, ...fields,
    h('div', { class: 'row' }, h('button', { type: 'button', class: 'ghost', onclick: () => d.remove() }, 'Cancel'), h('button', { type: 'submit' }, 'Save'))));
  document.body.append(d); d.showModal();
  return d;
}

function jobForm(job) {
  const text = (value, max, extra = {}) => h('input', { value: value || '', maxlength: max, ...extra });
  const name = text(job?.name, 60, { required: true }), role = text(job?.role, 60);
  const rate = h('input', { type: 'number', step: '0.01', min: '0', max: '1000', inputmode: 'decimal', value: job ? (job.rate / 100).toFixed(2) : '' });
  const manager = text(job?.manager, 60), phone = text(job?.phone, 30, { type: 'tel' });
  const availability = h('textarea', { rows: 3, maxlength: 500, placeholder: 'Mon after 3, weekends open…' }, job?.availability || '');
  const notes = h('textarea', { rows: 3, maxlength: 1000 }, job?.notes || '');
  dialogForm(job ? 'Edit job' : 'New job', () => {
    const data = { name: name.value.trim(), role: role.value.trim(), rate: toCents(rate.value), manager: manager.value.trim(), phone: phone.value.trim(), availability: availability.value.trim(), notes: notes.value.trim() };
    if (!data.name) return false;
    job ? store.put('jobs', job.id, data) : store.add('jobs', data);
  }, field('Job name', name), field('My role', role), field('Pay per hour ($)', rate), field('My availability', availability),
    field('Manager’s name', manager), field('Work phone', phone), field('Notes', notes));
}

function shiftForm(shift) {
  const job = select(shift?.jobId || jobs.at(-1)?.id, jobs.map(j => [j.id, j.name]));
  const date = h('input', { type: 'date', required: true, value: shift?.date || toKey() });
  const start = h('input', { type: 'time', required: true, value: shift?.start || '' }), end = h('input', { type: 'time', required: true, value: shift?.end || '' });
  const rest = h('input', { type: 'number', min: '0', max: '600', step: '5', inputmode: 'numeric', value: shift?.breakMin || '' });
  dialogForm(shift ? 'Edit shift' : 'New shift', () => {
    const data = { jobId: job.value, date: date.value, start: start.value, end: end.value, breakMin: Number(rest.value) || 0 };
    if (!data.jobId || !data.date || !data.start || !data.end) return false;
    shift ? store.put('shifts', shift.id, data) : store.add('shifts', data);
  }, field('Job', job), field('Date', date), field('Start', start), field('End', end), field('Unpaid break (minutes)', rest));
}

function removeShift(shift) {
  const { id, ...data } = shift;
  store.remove('shifts', id); toast('Shift deleted.', 'Undo', () => store.put('shifts', id, data));
}

function paintWork() {
  const box = document.getElementById('jobs');
  if (!box) return;
  const line = (label, value) => value && h('p', { class: 'notes' }, h('strong', {}, label + ': '), value);
  box.replaceChildren(...(jobs.length ? jobs.map(j => h('div', { class: 'job' },
    h('h3', {}, j.name), h('p', { class: 'soft' }, [j.role, j.rate ? money(j.rate) + ' an hour' : 'Add your pay rate'].filter(Boolean).join(' · ')),
    line('Availability', j.availability), line('Manager', j.manager), line('Phone', j.phone), line('Notes', j.notes),
    h('div', { class: 'row' }, h('button', { class: 'ghost', 'aria-label': 'Edit ' + j.name, onclick: () => jobForm(j) }, 'Edit'),
      h('button', { class: 'ghost', 'aria-label': 'Delete ' + j.name, onclick: () => {
        const mine = shifts.filter(s => s.jobId === j.id);
        confirmBox(`Delete ${j.name} and its ${mine.length} logged shift(s)?`, 'Delete', () => { mine.forEach(s => store.remove('shifts', s.id)); store.remove('jobs', j.id); });
      } }, 'Delete')))) : [h('p', { class: 'empty' }, 'No jobs yet. Add one to start logging shifts.')]));
  const log = [...shifts].sort((a, b) => b.date.localeCompare(a.date) || b.start.localeCompare(a.start));
  document.getElementById('shiftlog').replaceChildren(...(log.length ? log.slice(0, 40).map(s => h('li', {},
    h('span', { class: 'text' }, `${short(s.date)} · ${jobName(s.jobId)}`, h('br'), h('span', { class: 'fine' }, `${clock(s.start)} – ${clock(s.end)} · ${hours(shiftMinutes(s))}`)),
    h('button', { class: 'ghost', 'aria-label': 'Edit shift ' + short(s.date), onclick: () => shiftForm(s) }, '✎'),
    h('button', { class: 'ghost', 'aria-label': 'Delete shift ' + short(s.date), onclick: () => removeShift(s) }, '✕'))) : [h('li', { class: 'empty' }, 'No shifts logged yet.')]));
  const est = estimatePay(shifts, jobs, period.from, period.to, profile.taxPct || 0);
  const actual = profile.actualPay?.[period.from];
  document.getElementById('estimate').replaceChildren(
    h('p', { class: 'count' }, money(est.net)), h('p', {}, h('strong', {}, 'Estimated take-home')),
    h('p', { class: 'soft' }, `${hours(est.minutes)} · ${money(est.gross)} before tax − ${money(est.tax)} tax`),
    h('p', { class: 'fine' }, 'An estimate only. It leaves out overtime, benefits and other deductions, and your employer’s pay period may differ.'),
    field('What I actually got paid ($)', h('input', { type: 'number', step: '0.01', min: '0', inputmode: 'decimal', value: actual != null ? (actual / 100).toFixed(2) : '',
      onchange: e => store.saveProfile({ actualPay: { ...profile.actualPay, [period.from]: toCents(e.target.value) } }) })));
}

/* ---------- wellness ---------- */
const ENERGY = [['low', 'Low 🌙'], ['normal', 'Normal ☁️'], ['productive', 'Productive ☀️']];
const MOODS = [['great', 'Great 😊'], ['okay', 'Okay 🙂'], ['meh', 'Meh 😐'], ['anxious', 'Anxious 😟'], ['sad', 'Sad 😔'], ['tired', 'Tired 😴']];
const checkin = date => checkins.find(c => c.id === date);

function saveCheckin(patch) {
  const today = toKey(), { id, ...old } = checkin(today) || {};
  store.put('checkins', today, { ...old, ...patch });
}
function setEnergy(level) {
  saveCheckin({ energy: level });
  store.saveProfile({ energy: { date: toKey(), level } });
}

function wellnessPage(main) {
  const note = h('textarea', { id: 'note', rows: 3, maxlength: 500, placeholder: 'Anything you want to remember about today (optional)',
    'aria-label': 'Note about today', onchange: e => saveCheckin({ note: e.target.value.trim() }) });
  main.append(h('h1', {}, 'Wellness'), h('div', { class: 'grid' },
    card('Today’s check-in', h('h3', {}, 'Energy'), h('div', { class: 'row', id: 'energypick' }), h('h3', {}, 'Mood (optional)'), h('div', { class: 'row', id: 'moodpick' }),
      h('h3', {}, 'A short note'), note),
    card('Last 14 days', h('ul', { id: 'history' })),
    h('section', { class: 'card wide' }, h('h2', {}, 'Appointments'), h('button', { onclick: () => eventForm(null, null, 'appt') }, '+ Add an appointment'),
      h('ul', { id: 'appts' }), h('p', { class: 'fine' }, 'These also show on your calendar.'))));
  paintWellness();
}

// The next date an appointment happens, or its own date if it is over.
function nextDate(e, today) {
  if (!e.repeat) return e.date;
  for (let i = 0, d = today; i < 400; i++, d = addDays(today, i)) if (eventsOn([e], d).length) return d;
  return e.date;
}

function paintWellness() {
  const box = document.getElementById('history');
  if (!box) return;
  const today = toKey(), mine = checkin(today) || {};
  const energy = profile.energy?.date === today ? profile.energy.level : mine.energy;
  const chips = (id, options, current, choose) => document.getElementById(id).replaceChildren(...options.map(([v, l]) =>
    h('button', { class: 'chip', 'aria-pressed': String(current === v), onclick: () => choose(current === v ? '' : v) }, l)));
  chips('energypick', ENERGY, energy, setEnergy);
  chips('moodpick', MOODS, mine.mood, mood => saveCheckin({ mood }));
  const note = document.getElementById('note');
  if (document.activeElement !== note) note.value = mine.note || '';
  box.replaceChildren(...Array.from({ length: 14 }, (_, i) => {
    const date = addDays(today, -i), c = checkin(date) || {};
    const words = [ENERGY.find(x => x[0] === c.energy)?.[1], MOODS.find(x => x[0] === c.mood)?.[1]].filter(Boolean).join(' · ');
    return h('li', {}, h('span', { class: 'when' }, short(date)), h('span', { class: 'text' }, words, c.note && h('span', { class: 'fine notes' }, c.note)));
  }));
  const appts = events.filter(e => e.cat === 'appt').map(e => ({ e, date: nextDate(e, today) }))
    .sort((a, b) => (a.date < today) - (b.date < today) || a.date.localeCompare(b.date));
  document.getElementById('appts').replaceChildren(...(appts.length ? appts.map(({ e, date }) => {
    const { id, ...data } = e;
    return h('li', { class: date < today ? 'past' : '' }, h('span', { class: 'text' }, h('strong', {}, e.title), h('br'),
      h('span', { class: 'fine' }, [date < today ? 'Past' : null, short(date), e.start && clock(e.start), e.where].filter(Boolean).join(' · '))),
      h('button', { class: 'ghost', 'aria-label': 'Edit ' + e.title, onclick: () => eventForm(e, date) }, '✎'),
      h('button', { class: 'ghost', 'aria-label': 'Delete ' + e.title, onclick: () => {
        store.remove('events', id); toast('Appointment deleted.', 'Undo', () => store.put('events', id, data));
      } }, '✕'));
  }) : [h('li', { class: 'empty' }, 'No appointments yet.')]));
}

/* ---------- meals ---------- */
const SLOTS = [['breakfast', 'Breakfast'], ['lunch', 'Lunch'], ['dinner', 'Dinner'], ['snack', 'Snack']];
const IDEAS = [['Peanut butter toast', 'bread, peanut butter'], ['Yogurt and banana', 'yogurt, bananas'], ['Oatmeal', 'oats'],
  ['Scrambled eggs', 'eggs'], ['Bean and cheese quesadilla', 'tortillas, refried beans, shredded cheese'], ['Ramen with egg and frozen veggies', 'ramen, eggs, frozen vegetables'],
  ['Pasta with jar sauce', 'pasta, pasta sauce'], ['Rice, beans and salsa', 'rice, canned beans, salsa']];
const lowDay = () => profile?.energy?.date === toKey() && profile.energy.level === 'low';
const mealsFor = date => meals.find(m => m.id === date) || {};
const easyFirst = () => favorites.filter(f => !lowDay() || f.easy).sort((a, b) => a.name.localeCompare(b.name));

function setMeal(date, slot, text) {
  const { id, ...old } = mealsFor(date);
  store.put('meals', date, { ...old, [slot]: text });
}

function addGroceries(names) {
  const have = new Set(groceries.filter(g => !g.done).map(g => g.name.toLowerCase()));
  let added = 0;
  for (const raw of names) {
    const name = raw.trim().slice(0, 80);
    if (!name || have.has(name.toLowerCase())) continue;
    have.add(name.toLowerCase()); added++;
    store.add('groceries', { name, done: false, created: Date.now() + added });
  }
  return added;
}
const ingredients = fav => (fav?.ingredients || '').split(',');

function slotForm(date, slot, preset) {
  const day = h('input', { type: 'date', required: true, value: date });
  const which = select(slot, SLOTS);
  const text = h('input', { value: preset ?? mealsFor(date)[slot] ?? '', maxlength: 80, placeholder: 'What are you having?' });
  const picks = easyFirst();
  dialogForm('Plan a meal', () => {
    if (!day.value) return false;
    setMeal(day.value, which.value, text.value.trim());
  }, field('Day', day), field('Meal', which), field('Food (leave empty to clear)', text),
    picks.length > 0 && h('div', { class: 'row picks' }, picks.map(f => h('button', { type: 'button', class: 'chip', onclick: () => { text.value = f.name; } }, f.name))));
}

function favForm(fav) {
  const name = h('input', { value: fav?.name || '', required: true, maxlength: 80 });
  const list = h('textarea', { rows: 2, maxlength: 500, placeholder: 'eggs, bread, cheese' }, fav?.ingredients || '');
  const easy = h('input', { type: 'checkbox', checked: fav ? fav.easy : true });
  dialogForm(fav ? 'Edit favorite' : 'New favorite', () => {
    const data = { name: name.value.trim(), ingredients: list.value.trim(), easy: easy.checked };
    if (!data.name) return false;
    fav ? store.put('favorites', fav.id, data) : store.add('favorites', data);
  }, field('Meal name', name), field('Ingredients, separated by commas', list), h('label', { class: 'check' }, easy, 'Easy (shows on low-energy days)'));
}

function mealsPage(main) {
  mealWeek ||= addDays(toKey(), -weekday(toKey()));
  const item = h('input', { id: 'groceryadd', placeholder: 'Add an item', 'aria-label': 'Add a grocery item', maxlength: 80, autocomplete: 'off' });
  main.append(h('h1', {}, 'Meals'), h('div', { class: 'grid' },
    h('section', { class: 'card wide' }, h('h2', {}, 'My week'), h('div', { id: 'week' })),
    card('Grocery list', h('form', { class: 'row', onsubmit: e => {
      e.preventDefault(); if (item.value.trim() && !addGroceries([item.value])) toast('That is already on your list.'); item.value = '';
    } }, item, h('button', { type: 'submit' }, 'Add')), h('ul', { id: 'grocerylist' }),
      h('button', { class: 'ghost', id: 'cleardone', onclick: () => {
        const done = groceries.filter(g => g.done);
        done.forEach(g => store.remove('groceries', g.id));
        toast(`Cleared ${done.length}.`, 'Undo', () => done.forEach(({ id, ...d }) => store.put('groceries', id, d)));
      } }, 'Clear checked')),
    card('Favorites', h('button', { onclick: () => favForm() }, '+ Add a favorite'), h('p', { class: 'fine', id: 'lownote' }), h('ul', { id: 'favs' }),
      h('h3', {}, 'Cheap, easy ideas'), h('div', { class: 'row', id: 'ideas' }))));
  paintMeals();
}

function paintMeals() {
  const home = document.getElementById('homemeals');
  if (home) {
    const today = mealsFor(toKey()), rows = SLOTS.filter(([k]) => today[k]);
    home.replaceChildren(...(rows.length ? rows.map(([k, label]) => h('li', {}, h('span', { class: 'when' }, label), h('span', { class: 'text' }, today[k])))
      : [h('li', { class: 'empty' }, lowDay() ? 'Nothing planned. Anything you can manage counts.' : 'Nothing planned yet.')]));
  }
  const week = document.getElementById('week');
  if (!week) return;
  const today = toKey();
  const move = n => { mealWeek = addDays(mealWeek, 7 * n); paintMeals(); };
  week.replaceChildren(h('div', { class: 'calbar title' },
    h('button', { class: 'ghost', 'aria-label': 'Previous week', onclick: () => move(-1) }, '‹'),
    h('strong', {}, 'Week of ' + formatKey(mealWeek, { month: 'long', day: 'numeric' })),
    h('button', { class: 'ghost', 'aria-label': 'Next week', onclick: () => move(1) }, '›')),
    h('button', { class: 'ghost', onclick: () => {
      const names = Array.from({ length: 7 }, (_, i) => mealsFor(addDays(mealWeek, i))).flatMap(m => SLOTS.map(([k]) => m[k]).filter(Boolean));
      const added = addGroceries(names.flatMap(n => ingredients(favorites.find(f => f.name === n))));
      toast(added ? `Added ${added} to your grocery list.` : 'Nothing new to add. Ingredients come from your favorites.');
    } }, 'Add this week’s ingredients to my list'),
    h('div', { class: 'days7' }, Array.from({ length: 7 }, (_, i) => {
      const date = addDays(mealWeek, i), m = mealsFor(date);
      return h('div', { class: 'mealday' }, h('h3', {}, short(date) + (date === today ? ' · today' : '')),
        SLOTS.map(([k, label]) => h('button', { class: 'slot', 'data-slot': `${date} ${k}`, onclick: () => slotForm(date, k) },
          h('span', { class: 'when' }, label), h('span', {}, m[k] || '+'))));
    })));
  const list = [...groceries].sort((a, b) => a.done - b.done || a.created - b.created);
  document.getElementById('grocerylist').replaceChildren(...(list.length ? list.map(g => h('li', { class: g.done ? 'done' : '' },
    h('input', { type: 'checkbox', checked: g.done, 'aria-label': 'Got ' + g.name, onchange: e => store.update('groceries', g.id, { done: e.target.checked }) }),
    h('span', { class: 'text' }, g.name),
    h('button', { class: 'ghost', 'aria-label': 'Remove ' + g.name, onclick: () => store.remove('groceries', g.id) }, '✕'))) : [h('li', { class: 'empty' }, 'Your list is empty.')]));
  document.getElementById('cleardone').hidden = !groceries.some(g => g.done);
  const favs = easyFirst();
  document.getElementById('lownote').textContent = lowDay() ? 'Low-energy day: showing only your easy meals.' : '';
  document.getElementById('favs').replaceChildren(...(favs.length ? favs.map(f => {
    const { id, ...data } = f;
    return h('li', { class: 'fav' }, h('span', { class: 'text' }, h('strong', {}, f.name), f.easy && h('span', { class: 'fine' }, ' · easy')),
      h('span', { class: 'row' }, h('button', { class: 'ghost', onclick: () => slotForm(today, 'dinner', f.name) }, 'Add to week'),
        h('button', { class: 'ghost', 'aria-label': 'Add ingredients for ' + f.name, onclick: () => toast(`Added ${addGroceries(ingredients(f))} to your list.`) }, '🛒'),
        h('button', { class: 'ghost', 'aria-label': 'Edit ' + f.name, onclick: () => favForm(f) }, '✎'),
        h('button', { class: 'ghost', 'aria-label': 'Delete ' + f.name, onclick: () => { store.remove('favorites', id); toast('Favorite deleted.', 'Undo', () => store.put('favorites', id, data)); } }, '✕')));
  }) : [h('li', { class: 'empty' }, favorites.length ? 'No favorites marked easy yet.' : 'Add your own, or tap an idea below.')]));
  const have = new Set(favorites.map(f => f.name));
  document.getElementById('ideas').replaceChildren(...IDEAS.filter(([n]) => !have.has(n)).map(([name, list]) =>
    h('button', { class: 'chip', onclick: () => store.add('favorites', { name, ingredients: list, easy: true }) }, '+ ' + name)));
}

/* ---------- household ---------- */
const EVERY = [['1', 'Daily'], ['7', 'Weekly'], ['14', 'Every two weeks'], ['30', 'Monthly']];
const ROOMS = ['Kitchen', 'Bathroom', 'Bedroom', 'Living room', 'Whole house'];
const WHO = [['me', 'Me'], ['sister', 'My sister'], ['either', 'Either of us']];
// name, room, how often, essential. Dishes and laundry are already on Tasks.
const STARTERS = [['Wipe kitchen counters', 'Kitchen', 1, true], ['Take out trash', 'Whole house', 7, true], ['Clean the toilet and sink', 'Bathroom', 7, true],
  ['Vacuum and sweep', 'Whole house', 7, false], ['Tidy the bedroom', 'Bedroom', 7, false], ['Change the sheets', 'Bedroom', 14, false],
  ['Clean out the fridge', 'Kitchen', 14, false], ['Scrub the shower', 'Bathroom', 14, false], ['Dust the living room', 'Living room', 30, false]];
const QUICK = [[5, ['Throw away obvious trash', 'Take cups and plates to the kitchen', 'Clear one surface']],
  [10, ['Trash and dishes to the kitchen', 'Put dirty clothes in the hamper', 'Wipe the bathroom sink', 'Make the bed']],
  [15, ['Load or wash a few dishes', 'Wipe kitchen counters', 'Pick up the floor in one room', 'Take out the trash']]];
const nextDue = (date, every) => every === 30 ? dueDate(addMonths(date.slice(0, 7), 1), Number(date.slice(8))) : addDays(date, every);

function choreForm(chore) {
  const name = h('input', { value: chore?.name || '', required: true, maxlength: 80 });
  const room = select(chore?.room || 'Kitchen', ROOMS.map(r => [r, r]));
  const every = select(String(chore?.every || 7), EVERY);
  const who = select(chore?.who || 'me', WHO);
  const due = h('input', { type: 'date', required: true, value: chore?.due || toKey() });
  const essential = h('input', { type: 'checkbox', checked: chore?.essential });
  dialogForm(chore ? 'Edit chore' : 'New chore', () => {
    const data = { name: name.value.trim(), room: room.value, every: Number(every.value), who: who.value, due: due.value, essential: essential.checked, last: chore?.last || '', prev: chore?.prev || '' };
    if (!data.name || !data.due) return false;
    chore ? store.put('chores', chore.id, data) : store.add('chores', data);
  }, field('Chore', name), field('Room', room), field('How often', every), field('Whose turn', who), field('Next due', due),
    h('label', { class: 'check' }, essential, 'Essential (shows on low-energy days)'));
}

function checkChore(c, done) {
  const today = toKey();
  store.update('chores', c.id, done ? { last: today, prev: c.due, due: nextDue(today, c.every) } : { last: '', due: c.prev || today, prev: '' });
}

function choreRow(c, full) {
  const today = toKey(), doneToday = c.last === today;
  const when = c.due < today ? 'Ready when you are' : c.due === today ? 'Due today' : 'Due ' + short(c.due);
  const { id, ...data } = c;
  return h('li', { class: doneToday ? 'done' : '' },
    h('input', { type: 'checkbox', checked: doneToday, 'aria-label': 'Done: ' + c.name, onchange: e => checkChore(c, e.target.checked) }),
    h('span', { class: 'text' }, c.name, h('br'), h('span', { class: 'fine' },
      [doneToday ? 'Done today, next ' + short(c.due) : when, full && EVERY.find(x => x[0] === String(c.every))?.[1], c.who !== 'me' && WHO.find(x => x[0] === c.who)?.[1], full && c.last && !doneToday && 'last ' + short(c.last)].filter(Boolean).join(' · '))),
    full && h('button', { class: 'ghost', 'aria-label': 'Edit ' + c.name, onclick: () => choreForm(c) }, '✎'),
    full && h('button', { class: 'ghost', 'aria-label': 'Delete ' + c.name, onclick: () => { store.remove('chores', id); toast('Chore deleted.', 'Undo', () => store.put('chores', id, data)); } }, '✕'));
}

function housePage(main) {
  const item = h('input', { id: 'supplyadd', placeholder: 'Running low on…', 'aria-label': 'Add a supply', maxlength: 80, autocomplete: 'off' });
  main.append(h('h1', {}, 'Household'), h('div', { class: 'grid' },
    h('section', { class: 'card wide' }, h('h2', {}, 'Chores'), h('button', { onclick: () => choreForm() }, '+ Add a chore'), h('p', { class: 'fine', id: 'chorenote' }), h('div', { id: 'rooms' }),
      h('h3', {}, 'Starter chores'), h('div', { class: 'row', id: 'starters' })),
    card('Supplies running low', h('form', { class: 'row', onsubmit: e => {
      e.preventDefault(); const name = item.value.trim(); if (name) store.add('supplies', { name, done: false, created: Date.now() }); item.value = '';
    } }, item, h('button', { type: 'submit' }, 'Add')), h('ul', { id: 'supplylist' }),
      h('button', { class: 'ghost', id: 'clearbought', onclick: () => {
        const done = supplies.filter(g => g.done);
        done.forEach(g => store.remove('supplies', g.id));
        toast(`Cleared ${done.length}.`, 'Undo', () => done.forEach(({ id, ...d }) => store.put('supplies', id, d)));
      } }, 'Clear bought')),
    card('Quick resets', QUICK.map(([mins, steps]) => h('details', {}, h('summary', {}, `${mins}-minute reset`),
      steps.map(s => h('label', { class: 'check' }, h('input', { type: 'checkbox' }), s)))), h('p', { class: 'fine' }, 'Stopping partway still counts.'))));
  paintHouse();
}

function paintHouse() {
  const today = toKey(), low = lowDay();
  const shown = chores.filter(c => !low || c.essential).sort((a, b) => a.due.localeCompare(b.due) || a.name.localeCompare(b.name));
  const home = document.getElementById('homechores');
  if (home) {
    const due = shown.filter(c => c.due <= today || c.last === today);
    home.replaceChildren(...(due.length ? due.slice(0, 5).map(c => choreRow(c)) : [h('li', { class: 'empty' }, chores.length ? 'No chores due today.' : 'Add chores on the Household page.')]),
      ...(due.length > 5 ? [h('li', { class: 'fine' }, `and ${due.length - 5} more`)] : []));
  }
  const rooms = document.getElementById('rooms');
  if (!rooms) return;
  document.getElementById('chorenote').textContent = low ? 'Low-energy day: showing essential chores only.' : '';
  rooms.replaceChildren(...(shown.length ? ROOMS.map(room => {
    const list = shown.filter(c => c.room === room);
    return list.length && h('div', {}, h('h3', {}, room), h('ul', {}, list.map(c => choreRow(c, true))));
  }).filter(Boolean) : [h('p', { class: 'empty' }, chores.length ? 'No essential chores. You can rest.' : 'No chores yet. Tap a starter below or add your own.')]));
  const have = new Set(chores.map(c => c.name));
  document.getElementById('starters').replaceChildren(...STARTERS.filter(s => !have.has(s[0])).map(([name, room, every, essential]) =>
    h('button', { class: 'chip', onclick: () => {
      // Put each new chore on the least busy of the next 7 days so they do not pile up.
      const days = Array.from({ length: 7 }, (_, i) => addDays(today, i));
      const load = d => chores.filter(c => c.due === d).length;
      const due = every === 1 ? today : days.reduce((best, d) => load(d) < load(best) ? d : best);
      store.add('chores', { name, room, every, essential, who: 'me', due, last: '', prev: '' });
    } }, '+ ' + name)));
  const list = [...supplies].sort((a, b) => a.done - b.done || a.created - b.created);
  document.getElementById('supplylist').replaceChildren(...(list.length ? list.map(g => h('li', { class: g.done ? 'done' : '' },
    h('input', { type: 'checkbox', checked: g.done, 'aria-label': 'Bought ' + g.name, onchange: e => store.update('supplies', g.id, { done: e.target.checked }) }),
    h('span', { class: 'text' }, g.name),
    h('button', { class: 'ghost', 'aria-label': 'Remove ' + g.name, onclick: () => store.remove('supplies', g.id) }, '✕'))) : [h('li', { class: 'empty' }, 'Nothing running low.')]));
  document.getElementById('clearbought').hidden = !supplies.some(g => g.done);
}

/* ---------- pets ---------- */
const CARE_EVERY = [['1', 'Daily'], ['7', 'Weekly'], ['14', 'Every two weeks'], ['30', 'Monthly'], ['90', 'Every 3 months'], ['365', 'Yearly'], ['0', 'Just once']];
const CARE_IDEAS = [['Buy food', 30], ['Clean litter box', 1], ['Flea treatment', 30], ['Vet checkup', 365], ['Shots', 365]];
const PHOTO = /^data:image\/jpeg;base64,[A-Za-z0-9+/=]{1,200000}$/;
const petName = id => pets.find(p => p.id === id)?.name || 'Pet';
function careNext(date, every) {
  const months = { 30: 1, 90: 3, 365: 12 }[every];
  return months ? dueDate(addMonths(date.slice(0, 7), months), Number(date.slice(8))) : addDays(date, every);
}
function age(born) {
  if (!born || born > toKey()) return '';
  const [y, m, d] = born.split('-').map(Number), now = new Date();
  const months = (now.getFullYear() - y) * 12 + now.getMonth() + 1 - m - (now.getDate() < d ? 1 : 0);
  return months < 12 ? `${months} month${months === 1 ? '' : 's'} old` : `${Math.floor(months / 12)} year${months < 24 ? '' : 's'} old`;
}
// Shrink a photo so it fits comfortably in the free database.
async function smallPhoto(file) {
  const img = await createImageBitmap(file, { imageOrientation: 'from-image' });
  const side = Math.min(img.width, img.height), c = h('canvas', { width: 320, height: 320 });
  c.getContext('2d').drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, 320, 320);
  return c.toDataURL('image/jpeg', 0.75);
}

function petForm(pet) {
  const text = (v, max, extra = {}) => h('input', { value: v || '', maxlength: max, ...extra });
  const name = text(pet?.name, 40, { required: true }), type = text(pet?.type, 40, { placeholder: 'Cat, dog…' });
  const born = h('input', { type: 'date', value: pet?.born || '' });
  const vet = text(pet?.vet, 60), phone = text(pet?.vetPhone, 30, { type: 'tel' }), food = text(pet?.food, 80);
  const notes = h('textarea', { rows: 3, maxlength: 1000 }, pet?.notes || '');
  let photo = pet?.photo || '';
  const file = h('input', { type: 'file', accept: 'image/*', onchange: async e => {
    try { photo = await smallPhoto(e.target.files[0]); } catch { e.target.value = ''; e.target.setCustomValidity('That photo would not open. Try a JPG or PNG.'); e.target.reportValidity(); e.target.setCustomValidity(''); }
  } });
  dialogForm(pet ? 'Edit pet' : 'New pet', () => {
    const data = { name: name.value.trim(), type: type.value.trim(), born: born.value, vet: vet.value.trim(), vetPhone: phone.value.trim(), food: food.value.trim(), notes: notes.value.trim(), photo };
    if (!data.name) return false;
    pet ? store.put('pets', pet.id, data) : store.add('pets', data);
  }, field('Name', name), field('Type', type), field('Birthday (a guess is fine)', born), field('Photo (optional)', file),
    field('Vet', vet), field('Vet phone', phone), field('Food brand', food), field('Notes', notes));
}

function careForm(petId, item) {
  const title = h('input', { value: item?.title || '', required: true, maxlength: 80, placeholder: 'Food, litter, shots…' });
  const due = h('input', { type: 'date', required: true, value: item?.due || toKey() });
  const every = select(String(item?.every ?? 30), CARE_EVERY);
  dialogForm(item ? 'Edit reminder' : 'New reminder', () => {
    const data = { petId, title: title.value.trim(), due: due.value, every: Number(every.value), last: item?.last || '', prev: item?.prev || '' };
    if (!data.title || !data.due) return false;
    item ? store.put('care', item.id, data) : store.add('care', data);
  }, field('What', title), field('Next due', due), field('How often', every),
    !item && h('div', { class: 'row picks' }, CARE_IDEAS.map(([name, n]) => h('button', { type: 'button', class: 'chip', onclick: () => { title.value = name; every.value = String(n); } }, name))));
}

function checkCare(c, done) {
  const today = toKey();
  if (done) store.update('care', c.id, { last: today, prev: c.due, due: c.every ? careNext(today, c.every) : c.due });
  else store.update('care', c.id, { last: '', due: c.prev || today, prev: '' });
}

function careRow(c, full) {
  const today = toKey(), doneToday = c.last === today, finished = !c.every && c.last, late = !finished && !doneToday && c.due < today;
  const { id, ...data } = c;
  const when = finished ? 'Done ' + short(c.last) : doneToday ? 'Done today, next ' + short(c.due) : late ? 'Waiting since ' + short(c.due) : c.due === today ? 'Due today' : 'Due ' + short(c.due);
  return h('li', { class: (doneToday || finished ? 'done' : '') + (late ? ' waiting' : '') },
    h('input', { type: 'checkbox', checked: doneToday || !!finished, 'aria-label': `Done: ${c.title} for ${petName(c.petId)}`, onchange: e => checkCare(c, e.target.checked) }),
    h('span', { class: 'text' }, full ? c.title : `${petName(c.petId)}: ${c.title}`, h('br'), h('span', { class: 'fine' }, when)),
    full && h('button', { class: 'ghost', 'aria-label': `Edit ${c.title} for ${petName(c.petId)}`, onclick: () => careForm(c.petId, c) }, '✎'),
    full && h('button', { class: 'ghost', 'aria-label': `Delete ${c.title} for ${petName(c.petId)}`, onclick: () => { store.remove('care', id); toast('Reminder deleted.', 'Undo', () => store.put('care', id, data)); } }, '✕'));
}

function petsPage(main) {
  main.append(h('h1', {}, 'Pets'), h('button', { onclick: () => petForm() }, '+ Add a pet'), h('div', { class: 'grid', id: 'petcards' }));
  paintPets();
}

function paintPets() {
  const today = toKey(), sorted = [...care].sort((a, b) => a.due.localeCompare(b.due) || a.title.localeCompare(b.title));
  const home = document.getElementById('homecare');
  if (home) {
    const due = sorted.filter(c => c.last === today || (c.due <= today && !(c.last && !c.every)));
    home.replaceChildren(...(due.length ? due.map(c => careRow(c)) : [h('li', { class: 'empty' }, pets.length ? 'Nothing due today.' : 'Add your pets on the Pets page.')]));
  }
  const box = document.getElementById('petcards');
  if (!box) return;
  const line = (label, value) => value && h('p', { class: 'notes' }, h('strong', {}, label + ': '), value);
  box.replaceChildren(...(pets.length ? [...pets].sort((a, b) => a.name.localeCompare(b.name)).map(p => {
    const mine = sorted.filter(c => c.petId === p.id);
    return card(null, h('div', { class: 'pethead' },
      PHOTO.test(p.photo) ? h('img', { src: p.photo, alt: p.name, class: 'petpic' }) : h('span', { class: 'petpic', 'aria-hidden': 'true' }, '🐾'),
      h('div', {}, h('h2', {}, p.name), h('p', { class: 'soft' }, [p.type, age(p.born)].filter(Boolean).join(' · ')))),
      line('Food', p.food), line('Vet', p.vet), line('Vet phone', p.vetPhone), line('Notes', p.notes),
      h('ul', {}, mine.length ? mine.map(c => careRow(c, true)) : h('li', { class: 'empty' }, 'No reminders yet.')),
      h('div', { class: 'row petactions' }, h('button', { onclick: () => careForm(p.id) }, '+ Reminder'),
        h('button', { class: 'ghost', 'aria-label': 'Edit ' + p.name, onclick: () => petForm(p) }, 'Edit'),
        h('button', { class: 'ghost', 'aria-label': 'Delete ' + p.name, onclick: () => confirmBox(`Delete ${p.name} and their reminders?`, 'Delete', () => {
          mine.forEach(c => store.remove('care', c.id)); store.remove('pets', p.id);
        }) }, 'Delete')));
  }) : [h('p', { class: 'empty' }, 'No pets added yet.')]));
}

/* ---------- car ---------- */
const SERVICE = ['Oil change', 'Tires', 'Inspection', 'Repair', 'Service visit', 'Other'];
const RENEW = [['registration', 'Registration renewal'], ['inspection', 'Inspection'], ['insurance', 'Insurance renewal']];
const CAR_TEXT = [['year', 'Year', 4], ['make', 'Make', 30], ['model', 'Model', 30], ['color', 'Color', 30], ['plate', 'License plate', 12],
  ['insurer', 'Insurance company', 60], ['policy', 'Policy number', 40], ['warranty', 'Warranty notes', 500], ['gap', 'GAP coverage notes', 500]];
const myCar = () => ({ year: '2024', make: 'Nissan', model: 'Kicks', ...profile?.car });
const miles = n => Math.round(n).toLocaleString('en-US') + ' mi';
const odometer = () => Math.max(0, ...[...carlog, ...gas].filter(x => x.date <= toKey()).map(x => x.miles || 0));
const newest = (a, b) => b.date.localeCompare(a.date) || (b.miles || 0) - (a.miles || 0);

// Renewal dates, booked visits, and the "next due" from the latest entry of each kind of service.
function carReminders() {
  const today = toKey(), out = [];
  for (const [key, label] of RENEW) if (profile?.car?.[key]) out.push({ title: label, date: profile.car[key] });
  for (const e of carlog.filter(x => x.date > today)) out.push({ title: e.type + ' booked', date: e.date });
  for (const type of SERVICE) {
    const last = carlog.filter(x => x.type === type && x.date <= today).sort(newest)[0];
    if (!last) continue;
    const left = last.nextMiles ? last.nextMiles - odometer() : null;
    if (last.nextDate || last.nextMiles) out.push({ title: type + ' due' + (last.nextMiles ? ' at ' + miles(last.nextMiles) : ''), date: last.nextDate || '', left });
  }
  return out.sort((a, b) => (a.date || '9').localeCompare(b.date || '9'));
}

function reminderRow(r) {
  const today = toKey(), days = r.date ? dayNumber(r.date) - dayNumber(today) : null;
  const near = (days !== null && days <= 0) || (r.left !== null && r.left !== undefined && r.left <= 0);
  const when = [r.date && (days < 0 ? 'Was ' + short(r.date) : days === 0 ? 'Today' : `${short(r.date)} · in ${days} day${days === 1 ? '' : 's'}`),
    r.left !== null && r.left !== undefined && (r.left > 0 ? miles(r.left) + ' to go' : 'Mileage reached')].filter(Boolean).join(' · ');
  return h('li', { class: near ? 'waiting' : '' }, dot(CATS.car[1]), h('span', { class: 'text' }, r.title, h('br'), h('span', { class: 'fine' }, when)));
}

function carForm() {
  const car = myCar();
  const inputs = CAR_TEXT.map(([key, label, max]) => [key, label, max > 100 ? h('textarea', { rows: 2, maxlength: max }, car[key] || '') : h('input', { value: car[key] || '', maxlength: max })]);
  const dates = RENEW.map(([key, label]) => [key, label, h('input', { type: 'date', value: car[key] || '' })]);
  dialogForm('My car', () => {
    store.saveProfile({ car: Object.fromEntries([...inputs, ...dates].map(([key, , el]) => [key, el.value.trim()])) });
  }, ...[...inputs.slice(0, 5), ...dates, ...inputs.slice(5)].map(([, label, el]) => field(label, el)));
}

const number = (value, step = '1') => h('input', { type: 'number', min: '0', step, inputmode: 'decimal', value: value || '' });

function serviceForm(entry) {
  const type = select(entry?.type || SERVICE[0], SERVICE.map(x => [x, x]));
  const date = h('input', { type: 'date', required: true, value: entry?.date || toKey() });
  const at = number(entry?.miles), cost = number(entry ? entry.cents / 100 : '', '0.01');
  const notes = h('textarea', { rows: 2, maxlength: 500 }, entry?.notes || '');
  const nextDate = h('input', { type: 'date', value: entry?.nextDate || '' }), nextMiles = number(entry?.nextMiles);
  dialogForm(entry ? 'Edit service' : 'New service', () => {
    const data = { type: type.value, date: date.value, miles: Math.round(Number(at.value)) || 0, cents: toCents(cost.value) || 0, notes: notes.value.trim(),
      nextDate: nextDate.value, nextMiles: Math.round(Number(nextMiles.value)) || 0 };
    if (!data.date) return false;
    entry ? store.put('carlog', entry.id, data) : store.add('carlog', data);
  }, field('What', type), field('Date (a future date books a visit)', date), field('Mileage', at), field('Cost', cost), field('Notes', notes),
    field('Next one due on (optional)', nextDate), field('Next one due at mileage (optional)', nextMiles));
}

function gasForm(fill) {
  const date = h('input', { type: 'date', required: true, max: toKey(), value: fill?.date || toKey() });
  const gallons = number(fill?.gallons, '0.001'), cost = number(fill ? fill.cents / 100 : '', '0.01'), at = number(fill?.miles);
  gallons.required = at.required = true;
  const full = h('input', { type: 'checkbox', checked: !!fill?.full });
  dialogForm(fill ? 'Edit gas' : 'Gas stop', () => {
    const data = { date: date.value, gallons: Number(gallons.value), cents: toCents(cost.value) || 0, miles: Math.round(Number(at.value)), full: full.checked };
    if (!data.date || !(data.gallons > 0) || !(data.miles > 0)) return false;
    fill ? store.put('gas', fill.id, data) : store.add('gas', data);
  }, field('Date', date), field('Gallons', gallons), field('Total paid', cost), field('Mileage on the dash', at),
    h('label', { class: 'check' }, full, 'I filled the tank all the way'));
}

// Full tank to full tank is exact. Without two full tanks, fall back to a rough average once there are four stops.
function mpg() {
  const list = [...gas].sort((a, b) => a.miles - b.miles);
  const fulls = list.map((g, i) => g.full ? i : -1).filter(i => i >= 0);
  const span = (from, to) => (list[to].miles - list[from].miles) / list.slice(from + 1, to + 1).reduce((n, g) => n + g.gallons, 0);
  if (fulls.length > 1) return { value: span(fulls[0], fulls.at(-1)), rough: false };
  return list.length > 3 ? { value: span(0, list.length - 1), rough: true } : null;
}

function logRow(label, detail, item, collection, edit) {
  const { id, ...data } = item;
  return h('li', {}, h('span', { class: 'text' }, label, h('br'), h('span', { class: 'fine' }, detail), item.notes && h('span', { class: 'fine notes' }, item.notes)),
    h('button', { class: 'ghost', 'aria-label': 'Edit ' + label, onclick: () => edit(item) }, '✎'),
    h('button', { class: 'ghost', 'aria-label': 'Delete ' + label, onclick: () => { store.remove(collection, id); toast('Deleted.', 'Undo', () => store.put(collection, id, data)); } }, '✕'));
}

function carPage(main) {
  main.append(h('h1', {}, 'My Kicks'), h('div', { class: 'grid' },
    card('My car', h('div', { id: 'carinfo' }), h('button', { onclick: carForm }, 'Edit car details')),
    card('Coming up', h('ul', { id: 'carnext' })),
    h('section', { class: 'card wide' }, h('h2', {}, 'Maintenance log'), h('button', { onclick: () => serviceForm() }, '+ Add service'), h('ul', { id: 'carlog' })),
    h('section', { class: 'card wide' }, h('h2', {}, 'Gas log'), h('button', { onclick: () => gasForm() }, '+ Add gas stop'), h('div', { id: 'mpg' }), h('ul', { id: 'gaslog' }))));
  paintCar();
}

function paintCar() {
  const fill = (id, rows) => document.getElementById(id)?.replaceChildren(...rows);
  const empty = text => [h('li', { class: 'empty' }, text)];
  const all = carReminders();
  const soon = all.filter(r => (r.date && dayNumber(r.date) - dayNumber(toKey()) <= 30) || (typeof r.left === 'number' && r.left <= 500));
  fill('homecar', soon.length ? soon.map(reminderRow) : empty('Nothing due soon.'));
  if (!document.getElementById('carinfo')) return;
  const car = myCar(), odo = odometer();
  fill('carinfo', [h('p', { class: 'count' }, `${car.year} ${car.make} ${car.model}`),
    ...[['Color', car.color], ['Plate', car.plate], ['Mileage', odo ? miles(odo) : ''], ['Insurance', car.insurer], ['Policy', car.policy], ['Warranty', car.warranty], ['GAP', car.gap]]
      .filter(x => x[1]).map(([k, v]) => h('p', { class: 'notes' }, h('strong', {}, k + ': '), v))]);
  fill('carnext', all.length ? all.map(reminderRow) : empty('Add renewal dates in your car details.'));
  fill('carlog', carlog.length ? [...carlog].sort(newest).map(e => logRow(e.type, [short(e.date) + ', ' + e.date.slice(0, 4), e.miles && miles(e.miles), e.cents && money(e.cents)].filter(Boolean).join(' · '), e, 'carlog', serviceForm)) : empty('No service logged yet.'));
  const avg = mpg();
  fill('mpg', avg && avg.value > 0 && avg.value < 200
    ? [h('p', { class: 'count' }, avg.value.toFixed(1) + ' MPG'), h('p', { class: 'fine' }, avg.rough ? 'Rough estimate. It gets exact after two full tanks.' : 'Measured from full tank to full tank.')]
    : [h('p', { class: 'fine' }, 'MPG shows after two full tanks, or a rough guess after four gas stops.')]);
  fill('gaslog', gas.length ? [...gas].sort(newest).map(g => logRow('Gas ' + short(g.date), [g.gallons + ' gal', g.cents && money(g.cents), g.cents && money(g.cents / g.gallons) + '/gal', miles(g.miles), g.full && 'full tank'].filter(Boolean).join(' · '), g, 'gas', gasForm)) : empty('No gas stops yet.'));
}

/* ---------- winter guard ---------- */
const NOTE_KINDS = ['Routine and counts', 'To work on', 'Practice plan', 'Choreography', 'Team confidence idea', 'Goal', 'My reflection'];
const PACK_IDEAS = ['Flags and silks', 'Rifles or sabres', 'Spare tape', 'Gloves', 'Show music and speaker', 'First aid kit', 'Water and snacks', 'Phone charger', 'Coaching shirt', 'Comfortable shoes'];
let noteFilter = '';

function addPacking(name) { store.add('packing', { name, done: false, created: Date.now() }); }

function noteForm(note) {
  const kind = select(note?.kind || noteFilter || NOTE_KINDS[0], NOTE_KINDS.map(x => [x, x]));
  const title = h('input', { value: note?.title || '', required: true, maxlength: 80 });
  const text = h('textarea', { rows: 8, maxlength: 4000 }, note?.text || '');
  dialogForm(note ? 'Edit note' : 'New note', () => {
    const data = { kind: kind.value, title: title.value.trim(), text: text.value.trim(), date: note?.date || toKey() };
    if (!data.title) return false;
    note ? store.put('guardnotes', note.id, data) : store.add('guardnotes', data);
  }, field('Kind', kind), field('Title', title), field('Notes', text),
    h('p', { class: 'fine' }, 'Keep students’ private details out of notes.'));
}

function guardPage(main) {
  const item = h('input', { id: 'packitem', placeholder: 'Add something to pack', 'aria-label': 'Add to packing list', maxlength: 80, autocomplete: 'off' });
  const filter = select(noteFilter, [['', 'All notes'], ...NOTE_KINDS.map(x => [x, x])], v => { noteFilter = v; paintGuard(); });
  filter.setAttribute('aria-label', 'Show which notes');
  main.append(h('h1', {}, 'Winter Guard'), h('div', { class: 'grid' },
    h('section', { class: 'card wide' }, h('h2', {}, 'Coming up'),
      h('div', { class: 'row' }, h('button', { onclick: () => eventForm(undefined, undefined, 'guard', 'Practice') }, '+ Practice'),
        h('button', { onclick: () => eventForm(undefined, undefined, 'guard', 'Competition') }, '+ Competition')),
      h('ul', { id: 'guardnext' }), h('p', { class: 'fine' }, 'The next 60 days. These also show on your calendar.')),
    h('section', { class: 'card wide' }, h('h2', {}, 'Packing checklist'),
      h('form', { class: 'row', onsubmit: e => { e.preventDefault(); const v = item.value.trim(); if (v) { item.value = ''; addPacking(v); } } }, item, h('button', { type: 'submit' }, 'Add')),
      h('p', { class: 'soft', id: 'packcount' }), h('ul', { id: 'packlist' }),
      h('button', { class: 'ghost', id: 'packreset', onclick: () => packing.filter(x => x.done).forEach(x => store.update('packing', x.id, { done: false })) }, 'Uncheck all for next time'),
      h('div', { class: 'row picks', id: 'packideas' })),
    h('section', { class: 'card wide' }, h('h2', {}, 'Coaching notes'), h('div', { class: 'row' }, h('button', { onclick: () => noteForm() }, '+ Add a note'), filter), h('ul', { id: 'guardnotes' }))));
  paintGuard();
}

function paintGuard() {
  const next = document.getElementById('guardnext');
  if (!next) return;
  const guard = events.filter(e => e.cat === 'guard'), rows = [];
  for (let i = 0; i < 60 && rows.length < 10; i++) {
    const d = addDays(toKey(), i);
    for (const e of eventsOn(guard, d).sort((a, b) => (a.start || '').localeCompare(b.start || ''))) rows.push(h('li', {}, dot(CATS.guard[1]),
      h('span', { class: 'text' }, e.title, h('br'), h('span', { class: 'fine' }, [i === 0 ? 'Today' : short(d), e.start ? clock(e.start) + (e.end ? ' – ' + clock(e.end) : '') : 'All day', e.where].filter(Boolean).join(' · ')), e.notes && h('span', { class: 'fine notes' }, e.notes)),
      h('button', { class: 'ghost', 'aria-label': `Edit ${e.title}, ${short(d)}`, onclick: () => eventForm(e, d) }, '✎')));
  }
  next.replaceChildren(...(rows.length ? rows.slice(0, 10) : [h('li', { class: 'empty' }, 'Nothing scheduled yet.')]));

  const list = [...packing].sort((a, b) => a.created - b.created || a.name.localeCompare(b.name));
  const packed = list.filter(x => x.done).length;
  document.getElementById('packcount').textContent = !list.length ? '' : packed === list.length ? 'All packed. You’re ready! 🎀' : `${packed} of ${list.length} packed`;
  document.getElementById('packlist').replaceChildren(...(list.length ? list.map(x => {
    const { id, ...data } = x;
    return h('li', { class: x.done ? 'done' : '' },
      h('input', { type: 'checkbox', checked: x.done, 'aria-label': 'Packed ' + x.name, onchange: e => store.update('packing', id, { done: e.target.checked }) }),
      h('span', { class: 'text' }, x.name),
      h('button', { class: 'ghost', 'aria-label': 'Remove ' + x.name, onclick: () => { store.remove('packing', id); toast('Removed.', 'Undo', () => store.put('packing', id, data)); } }, '✕'));
  }) : [h('li', { class: 'empty' }, 'Build your list once, then reuse it.')]));
  document.getElementById('packreset').hidden = !packed;
  const have = new Set(list.map(x => x.name));
  document.getElementById('packideas').replaceChildren(...PACK_IDEAS.filter(x => !have.has(x)).map(x => h('button', { class: 'chip', onclick: () => addPacking(x) }, '+ ' + x)));

  const notes = guardnotes.filter(n => !noteFilter || n.kind === noteFilter).sort((a, b) => b.date.localeCompare(a.date) || a.title.localeCompare(b.title));
  document.getElementById('guardnotes').replaceChildren(...(notes.length ? notes.map(n => {
    const { id, ...data } = n;
    return h('li', {}, h('details', { class: 'text' }, h('summary', {}, n.title, ' ', h('span', { class: 'fine' }, `${n.kind} · ${short(n.date)}`)), h('p', { class: 'notes' }, n.text || 'No details yet.')),
      h('button', { class: 'ghost', 'aria-label': 'Edit ' + n.title, onclick: () => noteForm(n) }, '✎'),
      h('button', { class: 'ghost', 'aria-label': 'Delete ' + n.title, onclick: () => { store.remove('guardnotes', id); toast('Note deleted.', 'Undo', () => store.put('guardnotes', id, data)); } }, '✕'));
  }) : [h('li', { class: 'empty' }, 'No notes yet.')]));
}

/* ---------- people ---------- */
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const pad = n => String(n).padStart(2, '0');
// The date a birthday or anniversary falls in a given year. Feb 29 is kept on Feb 28 in other years.
const inYear = (year, month, day) => dueDate(`${year}-${pad(month)}`, day);
function nextTime(month, day) {
  const today = toKey(), year = Number(today.slice(0, 4));
  const date = inYear(year, month, day) >= today ? inYear(year, month, day) : inYear(year + 1, month, day);
  return { date, days: dayNumber(date) - dayNumber(today) };
}
const turning = (p, date) => p.by && Number(date.slice(0, 4)) > p.by ? Number(date.slice(0, 4)) - p.by : 0;
function peopleDates(date) {
  const out = [], year = date.slice(0, 4);
  for (const p of people) {
    if (p.bm && inYear(year, p.bm, p.bd) === date) out.push(`🎂 ${p.name}’s birthday` + (turning(p, date) ? ` (${turning(p, date)})` : ''));
    if (p.anniv && date >= p.anniv && inYear(year, Number(p.anniv.slice(5, 7)), Number(p.anniv.slice(8))) === date) out.push(`💞 Anniversary with ${p.name}`);
  }
  return out;
}

function personForm(person) {
  const text = (v, max, extra = {}) => h('input', { value: v || '', maxlength: max, ...extra });
  const name = text(person?.name, 60, { required: true }), relation = text(person?.relation, 40, { placeholder: 'Sister, friend, partner…' });
  const phone = text(person?.phone, 30, { type: 'tel' });
  const month = select(String(person?.bm || ''), [['', 'Month'], ...MONTHS.map((m, i) => [String(i + 1), m])]);
  const day = h('input', { type: 'number', min: '1', max: '31', inputmode: 'numeric', value: person?.bd || '', oninput: e => e.target.setCustomValidity('') });
  month.addEventListener('change', () => day.setCustomValidity(''));
  const year = h('input', { type: 'number', min: '1900', max: toKey().slice(0, 4), inputmode: 'numeric', value: person?.by || '' });
  const anniv = h('input', { type: 'date', value: person?.anniv || '' });
  const budget = h('input', { type: 'number', min: '0', step: '0.01', inputmode: 'decimal', value: person?.budget ? person.budget / 100 : '' });
  const notes = h('textarea', { rows: 4, maxlength: 2000, placeholder: 'Sizes, favorites, things they mentioned wanting' }, person?.notes || '');
  dialogForm(person ? 'Edit person' : 'New person', () => {
    const bm = Number(month.value), bd = Number(day.value);
    if (!name.value.trim()) return false;
    if ((bm || bd) && !(bm && bd >= 1 && bd <= new Date(Date.UTC(2000, bm, 0)).getUTCDate())) { day.setCustomValidity('Check the birthday month and day.'); day.reportValidity(); return false; }
    const data = { name: name.value.trim(), relation: relation.value.trim(), phone: phone.value.trim(), bm, bd: bm ? bd : 0, by: bm ? Number(year.value) || 0 : 0,
      anniv: anniv.value, budget: toCents(budget.value) || 0, notes: notes.value.trim(), gifts: person?.gifts || [] };
    person ? store.put('people', person.id, data) : store.add('people', data);
  }, field('Name', name), field('Relationship', relation), field('Phone', phone), field('Birthday month', month), field('Birthday day', day),
    field('Birth year (optional)', year), field('Anniversary (optional)', anniv), field('Gift budget (optional)', budget), field('Notes', notes));
}

function personCard(p) {
  const gifts = p.gifts || [], save = next => store.update('people', p.id, { gifts: next });
  const idea = h('input', { placeholder: 'Gift idea', 'aria-label': 'Gift idea for ' + p.name, maxlength: 100, autocomplete: 'off' });
  const next = p.bm ? nextTime(p.bm, p.bd) : null;
  return card(null, h('h2', {}, p.name), h('p', { class: 'soft' }, p.relation),
    next && h('p', {}, `🎂 ${MONTHS[p.bm - 1]} ${p.bd} · ${next.days === 0 ? 'today!' : `in ${next.days} day${next.days === 1 ? '' : 's'}`}`),
    p.anniv && h('p', {}, `💞 ${formatKey(p.anniv, { month: 'long', day: 'numeric' })}`),
    p.phone && h('p', {}, h('a', { href: 'tel:' + p.phone.replace(/[^\d+]/g, '') }, p.phone)),
    p.notes && h('p', { class: 'notes' }, p.notes),
    h('h3', {}, 'Gift ideas' + (p.budget ? ` · budget ${money(p.budget)}` : '')),
    h('ul', {}, gifts.length ? gifts.map((g, i) => h('li', { class: g.got ? 'done' : '' },
      h('input', { type: 'checkbox', checked: g.got, 'aria-label': `Got ${g.text} for ${p.name}`, onchange: e => save(gifts.map((x, j) => j === i ? { ...x, got: e.target.checked } : x)) }),
      h('span', { class: 'text' }, g.text),
      h('button', { class: 'ghost', 'aria-label': `Remove ${g.text} for ${p.name}`, onclick: () => { save(gifts.filter((_, j) => j !== i)); toast('Removed.', 'Undo', () => save(gifts)); } }, '✕'))) : h('li', { class: 'empty' }, 'No ideas yet.')),
    h('form', { class: 'row', onsubmit: e => { e.preventDefault(); const v = idea.value.trim(); if (v) { idea.value = ''; save([...gifts, { text: v, got: false }]); } } }, idea, h('button', { type: 'submit', 'aria-label': 'Add gift idea for ' + p.name }, 'Add')),
    h('div', { class: 'row petactions' }, h('button', { class: 'ghost', 'aria-label': 'Edit ' + p.name, onclick: () => personForm(p) }, 'Edit'),
      h('button', { class: 'ghost', 'aria-label': 'Delete ' + p.name, onclick: () => confirmBox(`Delete ${p.name} and their gift ideas?`, 'Delete', () => store.remove('people', p.id)) }, 'Delete')));
}

function peoplePage(main) {
  main.append(h('h1', {}, 'People'), h('button', { onclick: () => personForm() }, '+ Add a person'), h('div', { class: 'grid', id: 'peoplecards' }));
  paintPeople();
}

function paintPeople() {
  const home = document.getElementById('homepeople');
  if (home) {
    const soon = people.flatMap(p => [p.bm && { ...nextTime(p.bm, p.bd), label: `🎂 ${p.name}’s birthday` },
      p.anniv && { ...nextTime(Number(p.anniv.slice(5, 7)), Number(p.anniv.slice(8))), label: `💞 Anniversary with ${p.name}` }]).filter(x => x && x.days <= 7).sort((a, b) => a.days - b.days);
    home.replaceChildren(...(soon.length ? soon.map(x => h('li', {}, h('span', { class: 'text' }, x.label, h('br'),
      h('span', { class: 'fine' }, x.days === 0 ? 'Today' : x.days === 1 ? 'Tomorrow' : `${short(x.date)} · in ${x.days} days`)))) : [h('li', { class: 'empty' }, 'Nothing in the next 7 days.')]));
  }
  const box = document.getElementById('peoplecards');
  if (!box) return;
  // Keep a half-typed gift idea when something else repaints the page.
  const typing = document.activeElement, label = typing?.getAttribute('aria-label') || '', draft = label.startsWith('Gift idea for ') ? typing.value : null;
  const when = p => p.bm ? nextTime(p.bm, p.bd).days : 999;
  box.replaceChildren(...(people.length ? [...people].sort((a, b) => when(a) - when(b) || a.name.localeCompare(b.name)).map(personCard) : [h('p', { class: 'empty' }, 'No one added yet.')]));
  if (draft !== null) { const el = [...box.querySelectorAll('input')].find(i => i.getAttribute('aria-label') === label); if (el) { el.value = draft; el.focus(); } }
}

/* ---------- goals ---------- */
const AREAS = ['Money', 'Routines', 'Work and career', 'Home', 'Personal', 'Relationships'];
let popped = '';

// Rebuild a list without losing something half-typed in it.
function repaint(box, ...kids) {
  const el = document.activeElement, label = box.contains(el) ? el.getAttribute('aria-label') : null, draft = el?.type === 'text' ? el.value : null;
  box.replaceChildren(...kids);
  if (label === null) return;
  const next = [...box.querySelectorAll('input')].find(i => i.getAttribute('aria-label') === label);
  if (next) { if (draft !== null) next.value = draft; next.focus({ preventScroll: true }); }
}

function stepList(key, steps, save, empty) {
  return h('ul', {}, steps.length ? steps.map((s, i) => h('li', { class: (s.done ? 'done' : '') + (popped === key + i ? ' pop' : '') },
    h('input', { type: 'checkbox', checked: s.done, 'aria-label': 'Done: ' + s.text, onchange: e => { popped = e.target.checked ? key + i : ''; save(steps.map((x, j) => j === i ? { ...x, done: e.target.checked } : x)); } }),
    h('span', { class: 'text' }, s.text, s.go && [' ', h('a', { href: '#go-' + s.go, 'aria-label': 'Open for: ' + s.text }, 'open ›')]),
    h('button', { class: 'ghost', 'aria-label': 'Remove step: ' + s.text, onclick: () => { save(steps.filter((_, j) => j !== i)); toast('Step removed.', 'Undo', () => save(steps)); } }, '✕'))) : h('li', { class: 'empty' }, empty));
}
function addStep(label, steps, save) {
  const input = h('input', { type: 'text', placeholder: 'Add a small step', 'aria-label': label, maxlength: 120, autocomplete: 'off' });
  return h('form', { class: 'row', onsubmit: e => { e.preventDefault(); const v = input.value.trim(); if (!v) return; input.value = ''; popped = ''; save([...steps, { text: v, done: false }]); } }, input, h('button', { type: 'submit', 'aria-label': 'Save ' + label }, 'Add'));
}
const percent = steps => steps.length ? Math.round(100 * steps.filter(s => s.done).length / steps.length) : 0;
const bar = (title, steps) => h('div', {}, h('progress', { max: 100, value: percent(steps), 'aria-label': 'Progress for ' + title }),
  h('p', { class: 'fine' }, steps.length ? `${steps.filter(s => s.done).length} of ${steps.length} steps · ${percent(steps)}%` : 'Add a step to start.'));

function goalForm(goal) {
  const title = h('input', { value: goal?.title || '', required: true, maxlength: 80 });
  const why = h('textarea', { rows: 3, maxlength: 500 }, goal?.why || '');
  const area = select(goal?.area || 'Money', AREAS.map(x => [x, x]));
  const due = h('input', { type: 'date', value: goal?.due || '' });
  dialogForm(goal ? 'Edit goal' : 'New goal', () => {
    const data = { title: title.value.trim(), why: why.value.trim(), area: area.value, due: due.value, steps: goal?.steps || [], created: goal?.created || Date.now() };
    if (!data.title) return false;
    goal ? store.put('goals', goal.id, data) : store.add('goals', data);
  }, field('Goal', title), field('Why it matters to me', why), field('Area', area), field('Target date (optional)', due));
}

function goalCard(g) {
  const save = steps => store.update('goals', g.id, { steps });
  const done = g.steps.length && percent(g.steps) === 100;
  const node = card(null, h('h2', {}, g.title), h('p', { class: 'soft' }, g.area + (g.due ? ' · by ' + formatKey(g.due, { month: 'long', day: 'numeric', year: 'numeric' }) : '')),
    g.why && h('p', { class: 'notes' }, h('strong', {}, 'Why: '), g.why), bar(g.title, g.steps),
    done && h('p', { class: 'cheer' }, '🎀 You did it. Be proud of yourself.'),
    stepList(g.id, g.steps, save, 'Break it into tiny steps.'), addStep('New step for ' + g.title, g.steps, save),
    h('div', { class: 'row petactions' }, h('button', { class: 'ghost', 'aria-label': 'Edit ' + g.title, onclick: () => goalForm(g) }, 'Edit'),
      h('button', { class: 'ghost', 'aria-label': 'Delete ' + g.title, onclick: () => confirmBox(`Delete the goal “${g.title}”?`, 'Delete', () => store.remove('goals', g.id)) }, 'Delete')));
  return node;
}

function goalsPage(main) {
  const win = h('input', { id: 'win', placeholder: 'Even something tiny counts', 'aria-label': 'Add a small win', maxlength: 200, autocomplete: 'off' });
  main.append(h('h1', {}, 'Goals'), h('button', { onclick: () => goalForm() }, '+ Add a goal'), h('div', { class: 'grid', id: 'goalcards' }),
    h('section', { class: 'card' }, h('h2', {}, 'Small wins'),
      h('form', { class: 'row', onsubmit: e => { e.preventDefault(); const v = win.value.trim(); if (v) { win.value = ''; store.add('wins', { text: v, date: toKey(), created: Date.now() }); } } }, win, h('button', { type: 'submit' }, 'Add')),
      h('ul', { id: 'winlist' })));
  paintGoals();
}

function paintGoals() {
  const sorted = [...goals].sort((a, b) => (percent(a.steps) === 100) - (percent(b.steps) === 100) || a.created - b.created);
  const home = document.getElementById('homegoals');
  if (home) {
    const open = sorted.filter(g => !g.steps.length || percent(g.steps) < 100).slice(0, 3);
    home.replaceChildren(...(open.length ? open.map(g => {
      const next = g.steps.find(s => !s.done);
      return h('div', {}, h('p', {}, h('strong', {}, g.title)), bar(g.title, g.steps), next && h('p', { class: 'fine' }, 'Next: ' + next.text));
    }) : [h('p', { class: 'empty' }, goals.length ? 'Every goal is complete. 🎀' : 'Add a goal when you’re ready.')]));
  }
  const box = document.getElementById('goalcards');
  if (!box) return;
  repaint(box, ...(sorted.length ? sorted.map(goalCard) : [h('p', { class: 'empty' }, 'No goals yet.')]));
  popped = '';
  const list = [...wins].sort((a, b) => b.created - a.created).slice(0, 30);
  document.getElementById('winlist').replaceChildren(...(list.length ? list.map(w => {
    const { id, ...data } = w;
    return h('li', {}, h('span', { class: 'text' }, w.text, h('br'), h('span', { class: 'fine' }, short(w.date))),
      h('button', { class: 'ghost', 'aria-label': 'Delete win: ' + w.text, onclick: () => { store.remove('wins', id); toast('Deleted.', 'Undo', () => store.put('wins', id, data)); } }, '✕'));
  }) : [h('li', { class: 'empty' }, 'Got out of bed? Drank water? Write it down.')]));
}

/* ---------- resets ---------- */
const RESETS = [
  ['ten', '10-minute reset', 'For when the space or your head feels messy.', ['Put trash in one bag', 'Take dishes to the sink', 'Put dirty clothes in the hamper', 'Clear one surface', 'Fill your water bottle', 'Take three slow breaths']],
  ['badday', 'Bad-day reset', 'Only the gentle basics. Any one of these is enough.', ['Drink some water', 'Eat something, even a snack', 'Take your medicine', 'Wash your face or shower', 'Change into something comfy', 'Feed the pets', 'Text someone you trust', ['Write down what’s on your mind', 'home']]],
  ['sunday', 'Sunday reset', 'Set yourself up for the week. Stop and come back any time.', [['Look at this week’s schedule', 'calendar'], ['Check unfinished tasks', 'tasks'], ['Plan meals', 'meals'], ['Make the grocery list', 'meals'], ['Check upcoming bills', 'money'], ['Get ready for work', 'work'], ['Pick cleaning for the week', 'house'], ['Set three priorities', 'tasks'], ['Write one small win from last week', 'goals']]],
  ['payday', 'Payday reset', 'A calm check-in every two weeks.', [['Check your pay', 'work'], ['Mark the bills you pay', 'money'], 'Set aside money for upcoming bills', 'Set your gas and grocery money', 'Move savings if you can']],
  ['month', 'Monthly review', 'A look back and a fresh start.', [['Update your goals', 'goals'], ['Check next month’s dates', 'calendar'], ['Look over next month’s bills', 'money'], ['Check car reminders', 'car'], ['Check pet reminders', 'pets'], 'Think about what went well', 'Choose one thing to make easier']],
];
const resetSteps = key => resets.find(r => r.id === key)?.steps
  || RESETS.find(r => r[0] === key)[3].map(s => Array.isArray(s) ? { text: s[0], go: s[1], done: false } : { text: s, done: false });
let openReset = '';
const RESET_LINKS = ['home', 'calendar', 'tasks', 'meals', 'money', 'work', 'house', 'goals', 'car', 'pets'];

function resetsPage(main) {
  main.append(h('h1', {}, 'Resets'), h('p', { class: 'soft' }, 'No timers. Your checkmarks stay until you start over.'), h('div', { class: 'grid', id: 'resetcards' }));
  paintResets();
}

function paintResets() {
  const box = document.getElementById('resetcards');
  if (!box) return;
  repaint(box, ...RESETS.map(([key, name, about]) => {
    const steps = resetSteps(key), save = next => { openReset = key; store.put('resets', key, { steps: next }); };
    const done = steps.length && percent(steps) === 100;
    return h('section', { class: 'card' }, h('details', { open: openReset === key, ontoggle: e => { if (e.target.open) openReset = key; else if (openReset === key) openReset = ''; } },
      h('summary', {}, h('strong', {}, name), ' ', h('span', { class: 'fine' }, `${steps.filter(s => s.done).length}/${steps.length}`)),
      h('p', { class: 'soft' }, about), bar(name, steps),
      done && h('p', { class: 'cheer' }, '🎀 All done. You took care of yourself today.'),
      stepList(key, steps, save, 'No steps. Add one below.'), addStep('New step for ' + name, steps, save),
      h('div', { class: 'row petactions' }, h('button', { class: 'ghost', 'aria-label': 'Start over: ' + name, onclick: () => save(steps.map(s => ({ ...s, done: false }))) }, 'Start over'))));
  }));
  popped = '';
}

/* ---------- notes ---------- */
let noteSearch = '';

function writeNote(note) {
  const title = h('input', { value: note?.title || '', required: true, maxlength: 100 });
  const text = h('textarea', { rows: 10, maxlength: 10000 }, note?.text || '');
  dialogForm(note ? 'Edit note' : 'New note', () => {
    const data = { title: title.value.trim(), text: text.value.trim(), pinned: !!note?.pinned, updated: Date.now() };
    if (!data.title) return false;
    note ? store.put('notes', note.id, data) : store.add('notes', data);
  }, field('Title', title), field('Note', text));
}

function notesPage(main) {
  const search = h('input', { type: 'search', placeholder: 'Search notes', 'aria-label': 'Search notes', value: noteSearch, oninput: e => { noteSearch = e.target.value; paintNotes(); } });
  main.append(h('h1', {}, 'Notes'), h('section', { class: 'card' }, h('button', { onclick: () => writeNote() }, '+ New note'), search, h('ul', { id: 'notelist' })));
  paintNotes();
}

function paintNotes() {
  const box = document.getElementById('notelist');
  if (!box) return;
  const q = noteSearch.trim().toLowerCase();
  const list = notes.filter(n => !q || (n.title + ' ' + n.text).toLowerCase().includes(q)).sort((a, b) => b.pinned - a.pinned || b.updated - a.updated);
  const open = new Set([...box.querySelectorAll('details[open]')].map(d => d.dataset.id));
  box.replaceChildren(...(list.length ? list.map(n => {
    const { id, ...data } = n;
    return h('li', {}, h('details', { class: 'text', 'data-id': id, open: open.has(id) }, h('summary', {}, (n.pinned ? '📌 ' : '') + n.title), h('p', { class: 'notes' }, n.text || 'No details.')),
      h('button', { class: 'ghost', 'aria-pressed': String(n.pinned), 'aria-label': (n.pinned ? 'Unpin ' : 'Pin ') + n.title, onclick: () => store.update('notes', id, { pinned: !n.pinned }) }, n.pinned ? 'Unpin' : 'Pin'),
      h('button', { class: 'ghost', 'aria-label': 'Edit ' + n.title, onclick: () => writeNote(n) }, '✎'),
      h('button', { class: 'ghost', 'aria-label': 'Delete ' + n.title, onclick: () => { store.remove('notes', id); toast('Note deleted.', 'Undo', () => store.put('notes', id, data)); } }, '✕'));
  }) : [h('li', { class: 'empty' }, q ? 'No notes match that.' : 'No notes yet.')]));
}

/* ---------- assistant ---------- */
const summaryParts = { schedule: true, tasks: true, bills: false, goals: false };
const KINDS = { task: 'Task', event: 'Calendar', grocery: 'Grocery list', note: 'Note' };

// Saves one captured line in the chosen place and returns what was created, so it can be undone or moved.
function place(guess, kind) {
  const today = toKey(), title = guess.title.slice(0, 80);
  if (kind === 'event') {
    const date = guess.date || today;
    const id = store.add('events', { title, where: '', cat: guess.cat || 'personal', date, start: guess.time || '', end: '', repeat: '', until: '', notes: '', days: [], skip: {} });
    return { items: [{ col: 'events', id }], label: `Calendar: ${title} · ${short(date)}${guess.time ? ' at ' + clock(guess.time) : ''}` };
  }
  if (kind === 'task') {
    const date = guess.date || today;
    const id = store.add('tasks', { title, every: 'once', time: 'any', essential: false, log: {}, day: 0, start: date });
    return { items: [{ col: 'tasks', id }], label: `Task: ${title} · ${date === today ? 'today' : short(date)}` };
  }
  if (kind === 'grocery') {
    const names = (guess.items || [title]).slice(0, 30).map(x => x.slice(0, 80));
    return { items: names.map((name, i) => ({ col: 'groceries', id: store.add('groceries', { name, done: false, created: Date.now() + i }) })), label: 'Grocery list: ' + names.join(', ') };
  }
  const id = store.add('notes', { title: guess.title.slice(0, 100), text: guess.title.length > 100 ? guess.title : '', pinned: false, updated: Date.now() });
  return { items: [{ col: 'notes', id }], label: 'Note: ' + guess.title.slice(0, 80) };
}
const unplace = c => c.items.forEach(x => store.remove(x.col, x.id));

function capture(text) {
  const guess = parseCapture(text, toKey());
  store.add('captures', { text, kind: guess.kind, ...place(guess, guess.kind), created: Date.now() });
}
function moveCapture(c, kind) {
  const guess = parseCapture(c.text, toKey());
  if (kind === 'grocery' && !guess.items) guess.items = [guess.title];
  unplace(c);
  store.put('captures', c.id, { text: c.text, kind, ...place(guess, kind), created: c.created });
}

function summaryText(parts) {
  const today = toKey(), out = [`My planner summary for ${formatKey(today)}. Please help me plan, gently and practically.`];
  const section = (title, lines) => out.push('', title + ':', ...(lines.length ? lines.map(x => '- ' + x) : ['- nothing listed']));
  if (parts.schedule) section('Next 7 days', Array.from({ length: 7 }, (_, i) => addDays(today, i)).flatMap(d => [
    ...eventsOn(events, d).map(e => `${short(d)} ${e.start ? clock(e.start) : ''} ${e.title}`.replace(/\s+/g, ' ')),
    ...shiftsOn(d).map(s => `${short(d)} work shift ${clock(s.start)} to ${clock(s.end)}`)]));
  if (parts.tasks) section('Tasks waiting today', todayTasks(tasks, today).filter(t => !t.state).map(t => t.task.title));
  if (parts.bills) section('Unpaid bills in the next 14 days', Array.from({ length: 14 }, (_, i) => addDays(today, i)).flatMap(d =>
    billsOn(bills, d).filter(b => (b.paid?.[d.slice(0, 7)] || 0) < b.cents).map(b => `${short(d)} ${b.name} ${money(b.cents - (b.paid?.[d.slice(0, 7)] || 0))}`)));
  if (parts.goals) section('Goals', goals.map(g => `${g.title} (${percent(g.steps)}% of steps done)`));
  return out.join('\n');
}

function assistantPage(main) {
  const input = h('input', { id: 'capture', placeholder: 'Remind me to call the vet Friday', 'aria-label': 'Quick capture', maxlength: 300, autocomplete: 'off' });
  const parts = summaryParts;
  const preview = h('textarea', { rows: 8, readonly: true, 'aria-label': 'Summary preview' });
  const choose = (key, label) => h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: parts[key], onchange: e => { parts[key] = e.target.checked; paintSummary(); } }), label);
  main.append(h('h1', {}, 'Assistant'), h('div', { class: 'grid' },
    h('section', { class: 'card wide' }, h('h2', {}, 'Quick capture'),
      h('form', { class: 'row', onsubmit: e => { e.preventDefault(); const v = input.value.trim(); if (v) { input.value = ''; capture(v); } } }, input, h('button', { type: 'submit' }, 'Sort it')),
      h('p', { class: 'fine' }, 'Try: “add milk, eggs to groceries”, “dentist Jan 12 at 3pm”, “note: gift idea”. This uses simple rules, not AI, so check where it lands.'),
      h('ul', { id: 'captures' })),
    h('section', { class: 'card wide' }, h('h2', {}, 'Ask Claude for help'),
      h('p', { class: 'soft' }, 'Choose what to include, then copy and paste it into a Claude chat. Nothing is sent on its own.'),
      choose('schedule', 'My schedule'), choose('tasks', 'Today’s tasks'), choose('bills', 'Upcoming bills (includes amounts)'), choose('goals', 'My goals'),
      preview, h('button', { onclick: async () => {
        paintSummary();
        try { await navigator.clipboard.writeText(preview.value); toast('Copied.'); } catch { preview.select(); toast('Press and hold the text to copy it.'); }
      } }, 'Copy summary'))));
  paintCaptures();
}

function paintSummary() {
  const el = document.querySelector('[aria-label="Summary preview"]');
  if (el) el.value = summaryText(summaryParts);
}

function paintCaptures() {
  paintSummary();
  const box = document.getElementById('captures');
  if (!box) return;
  const list = [...captures].sort((a, b) => b.created - a.created).slice(0, 8);
  box.replaceChildren(...(list.length ? list.map(c => {
    const pick = select(c.kind, Object.entries(KINDS), v => moveCapture(c, v));
    pick.setAttribute('aria-label', 'Move ' + c.text);
    return h('li', { class: 'capture' }, h('span', { class: 'text' }, c.label, h('br'), h('span', { class: 'fine' }, 'You typed: ' + c.text)), pick,
      h('button', { class: 'ghost', 'aria-label': 'Undo ' + c.text, onclick: () => { unplace(c); store.remove('captures', c.id); toast('Removed.'); } }, 'Undo'));
  }) : [h('li', { class: 'empty' }, 'What you capture shows here.')]));
}

/* ---------- settings ---------- */
export function cleanBackup(json) {
  if (json?.app !== 'life-edit' || !json.data) throw new Error('That is not a Life Edit backup.');
  const items = (json.data.braindump || []).filter(i => /^[\w-]{1,100}$/.test(i.id) && typeof i.text === 'string')
    .map(i => ({ id: i.id, text: i.text.slice(0, 500), done: !!i.done, created: Number(i.created) || Date.now() }));
  const bills = (json.data.bills || []).filter(b => /^[\w-]{1,100}$/.test(b.id) && typeof b.name === 'string'
      && Number.isInteger(b.cents) && b.cents > 0 && Number.isInteger(b.day) && b.day >= 1 && b.day <= 31 && /^20\d\d-(0[1-9]|1[0-2])$/.test(b.start))
    .map(b => ({ id: b.id, name: b.name.slice(0, 60), cents: b.cents, day: b.day, start: b.start,
      paid: Object.fromEntries(Object.entries(b.paid || {}).filter(([m, c]) => /^\d{4}-\d\d$/.test(m) && Number.isInteger(c))) }));
  const tasks = (json.data.tasks || []).filter(t => /^[\w-]{1,100}$/.test(t.id) && typeof t.title === 'string'
      && ['day', 'week', 'month', 'once'].includes(t.every) && /^\d{4}-\d\d-\d\d$/.test(t.start))
    .map(t => ({ id: t.id, title: t.title.slice(0, 80), every: t.every, start: t.start, day: Number(t.day) || 0,
      time: ['morning', 'any', 'night'].includes(t.time) ? t.time : 'any', essential: !!t.essential,
      log: Object.fromEntries(Object.entries(t.log || {}).filter(([k, v]) => /^\d{4}-\d\d-\d\d$/.test(k) && /^[ds]\d{4}-\d\d-\d\d$/.test(v))) }));
  const day = v => /^\d{4}-\d\d-\d\d$/.test(v || ''), time = v => /^\d\d:\d\d$/.test(v || '') ? v : '';
  const events = (json.data.events || []).filter(e => /^[\w-]{1,100}$/.test(e.id) && typeof e.title === 'string' && day(e.date))
    .map(e => ({ id: e.id, title: e.title.slice(0, 80), where: String(e.where || '').slice(0, 100), date: e.date, cat: Object.hasOwn(CATS, e.cat) ? e.cat : 'other', start: time(e.start), end: time(e.end),
      repeat: ['week', '2week', 'month', 'year'].includes(e.repeat) ? e.repeat : '', notes: String(e.notes || '').slice(0, 1000),
      days: Array.isArray(e.days) ? e.days.filter(n => Number.isInteger(n) && n >= 0 && n <= 6) : [], until: day(e.until) ? e.until : '',
      skip: Object.fromEntries(Object.keys(e.skip || {}).filter(day).map(k => [k, true])) }));
  const ok = i => /^[\w-]{1,100}$/.test(i.id), str = (v, n) => String(v || '').slice(0, n);
  const jobs = (json.data.jobs || []).filter(j => ok(j) && typeof j.name === 'string' && Number.isInteger(j.rate))
    .map(j => ({ id: j.id, name: str(j.name, 60), role: str(j.role, 60), rate: j.rate, manager: str(j.manager, 60), phone: str(j.phone, 30), availability: str(j.availability, 500), notes: str(j.notes, 1000) }));
  const shifts = (json.data.shifts || []).filter(s => ok(s) && ok({ id: s.jobId }) && day(s.date) && time(s.start) && time(s.end))
    .map(s => ({ id: s.id, jobId: s.jobId, date: s.date, start: s.start, end: s.end, breakMin: Number(s.breakMin) || 0 }));
  const checkins = (json.data.checkins || []).filter(c => day(c.id))
    .map(c => ({ id: c.id, energy: str(c.energy, 12), mood: str(c.mood, 12), note: str(c.note, 500) }));
  const meals = (json.data.meals || []).filter(m => day(m.id))
    .map(m => ({ id: m.id, breakfast: str(m.breakfast, 80), lunch: str(m.lunch, 80), dinner: str(m.dinner, 80), snack: str(m.snack, 80) }));
  const groceries = (json.data.groceries || []).filter(g => ok(g) && typeof g.name === 'string')
    .map(g => ({ id: g.id, name: str(g.name, 80), done: !!g.done, created: Number(g.created) || 0 }));
  const favorites = (json.data.favorites || []).filter(x => ok(x) && typeof x.name === 'string')
    .map(x => ({ id: x.id, name: str(x.name, 80), ingredients: str(x.ingredients, 500), easy: !!x.easy }));
  const chores = (json.data.chores || []).filter(c => ok(c) && typeof c.name === 'string' && day(c.due) && [1, 7, 14, 30].includes(c.every))
    .map(c => ({ id: c.id, name: str(c.name, 80), room: ROOMS.includes(c.room) ? c.room : 'Whole house', every: c.every, who: str(c.who, 8), essential: !!c.essential, due: c.due, last: day(c.last) ? c.last : '', prev: day(c.prev) ? c.prev : '' }));
  const supplies = (json.data.supplies || []).filter(g => ok(g) && typeof g.name === 'string')
    .map(g => ({ id: g.id, name: str(g.name, 80), done: !!g.done, created: Number(g.created) || 0 }));
  const pets = (json.data.pets || []).filter(x => ok(x) && typeof x.name === 'string')
    .map(x => ({ id: x.id, name: str(x.name, 40), type: str(x.type, 40), born: day(x.born) ? x.born : '', vet: str(x.vet, 60), vetPhone: str(x.vetPhone, 30), food: str(x.food, 80), notes: str(x.notes, 1000), photo: PHOTO.test(x.photo) ? x.photo : '' }));
  const care = (json.data.care || []).filter(c => ok(c) && ok({ id: c.petId }) && typeof c.title === 'string' && day(c.due) && [0, 1, 7, 14, 30, 90, 365].includes(c.every))
    .map(c => ({ id: c.id, petId: c.petId, title: str(c.title, 80), due: c.due, every: c.every, last: day(c.last) ? c.last : '', prev: day(c.prev) ? c.prev : '' }));
  const count = v => Number.isFinite(v) && v >= 0 && v < 1e8 ? v : 0;
  const carlog = (json.data.carlog || []).filter(e => ok(e) && SERVICE.includes(e.type) && day(e.date))
    .map(e => ({ id: e.id, type: e.type, date: e.date, miles: count(e.miles), cents: count(e.cents), notes: str(e.notes, 500), nextDate: day(e.nextDate) ? e.nextDate : '', nextMiles: count(e.nextMiles) }));
  const gas = (json.data.gas || []).filter(g => ok(g) && day(g.date) && count(g.gallons) && count(g.miles))
    .map(g => ({ id: g.id, date: g.date, gallons: g.gallons, cents: count(g.cents), miles: g.miles, full: !!g.full }));
  const packing = (json.data.packing || []).filter(x => ok(x) && typeof x.name === 'string')
    .map(x => ({ id: x.id, name: str(x.name, 80), done: !!x.done, created: Number(x.created) || 0 }));
  const guardnotes = (json.data.guardnotes || []).filter(n => ok(n) && typeof n.title === 'string' && NOTE_KINDS.includes(n.kind) && day(n.date))
    .map(n => ({ id: n.id, kind: n.kind, title: str(n.title, 80), text: str(n.text, 4000), date: n.date }));
  const int = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi ? v : 0;
  const people = (json.data.people || []).filter(x => ok(x) && typeof x.name === 'string').map(x => {
    const bm = int(x.bm, 1, 12), bd = bm ? int(x.bd, 1, 31) : 0;
    return { id: x.id, name: str(x.name, 60), relation: str(x.relation, 40), phone: str(x.phone, 30), bm: bd ? bm : 0, bd, by: bd ? int(x.by, 1900, 2200) : 0,
      anniv: day(x.anniv) ? x.anniv : '', budget: count(x.budget), notes: str(x.notes, 2000),
      gifts: (Array.isArray(x.gifts) ? x.gifts : []).slice(0, 200).map(g => ({ text: str(g?.text, 100), got: !!g?.got })).filter(g => g.text) };
  });
  const steps = list => (Array.isArray(list) ? list : []).slice(0, 100).map(s => ({ text: str(s?.text, 120), done: !!s?.done, ...(RESET_LINKS.includes(s?.go) ? { go: s.go } : {}) })).filter(s => s.text);
  const goals = (json.data.goals || []).filter(g => ok(g) && typeof g.title === 'string')
    .map(g => ({ id: g.id, title: str(g.title, 80), why: str(g.why, 500), area: AREAS.includes(g.area) ? g.area : 'Personal', due: day(g.due) ? g.due : '', steps: steps(g.steps), created: Number(g.created) || 0 }));
  const wins = (json.data.wins || []).filter(w => ok(w) && typeof w.text === 'string' && day(w.date))
    .map(w => ({ id: w.id, text: str(w.text, 200), date: w.date, created: Number(w.created) || 0 }));
  const resets = (json.data.resets || []).filter(r => RESETS.some(x => x[0] === r.id)).map(r => ({ id: r.id, steps: steps(r.steps) }));
  const notes = (json.data.notes || []).filter(n => ok(n) && typeof n.title === 'string')
    .map(n => ({ id: n.id, title: str(n.title, 100), text: str(n.text, 10000), pinned: !!n.pinned, updated: Number(n.updated) || 0 }));
  const captures = (json.data.captures || []).filter(c => ok(c) && Object.hasOwn(KINDS, c.kind) && typeof c.text === 'string')
    .map(c => ({ id: c.id, text: str(c.text, 300), kind: c.kind, label: str(c.label, 3000), created: Number(c.created) || 0,
      items: (Array.isArray(c.items) ? c.items : []).filter(x => ['events', 'tasks', 'groceries', 'notes'].includes(x?.col) && ok(x)).map(x => ({ col: x.col, id: x.id })) }));
  const cents = v => Number.isInteger(v) && v >= 0 && v <= 1e9 ? v : 0;
  const map = m => Object.fromEntries(Object.entries(m && typeof m === 'object' ? m : {}).slice(0, 200).map(([k, v]) => [str(k, 140), cents(v)]));
  const paychecks = (json.data.paychecks || []).filter(x => day(x.id)).map(x => ({ id: x.id, pay: cents(x.pay), start: cents(x.start), hold: map(x.hold), ...(x.plan ? { plan: map(x.plan) } : {}) }));
  const spending = (json.data.spending || []).filter(x => ok(x) && day(x.date) && cents(x.cents))
    .map(x => ({ id: x.id, kind: x.kind === 'in' ? 'in' : 'out', cents: x.cents, category: str(x.category, 30), date: x.date, note: str(x.note, 80) }));
  const savings = (json.data.savings || []).filter(x => ok(x) && typeof x.name === 'string' && cents(x.target))
    .map(x => ({ id: x.id, name: str(x.name, 60), target: x.target, date: day(x.date) ? x.date : '', entries: (Array.isArray(x.entries) ? x.entries : []).filter(e => day(e?.date) && Number.isInteger(e.cents)).map(e => ({ date: e.date, cents: e.cents })) }));
  const debts = (json.data.debts || []).filter(x => ok(x) && typeof x.name === 'string')
    .map(x => ({ id: x.id, name: str(x.name, 60), car: !!x.car, balance: cents(x.balance), apr: Number(x.apr) >= 0 && Number(x.apr) <= 100 ? Number(x.apr) : 0, min: cents(x.min), extra: cents(x.extra), term: cents(x.term), day: cents(x.day),
      payments: (Array.isArray(x.payments) ? x.payments : []).filter(e => day(e?.date)).map(e => ({ date: e.date, cents: cents(e.cents), before: cents(e.before) })) }));
  const wants = (json.data.wants || []).filter(x => ok(x) && typeof x.name === 'string' && day(x.added))
    .map(x => ({ id: x.id, name: str(x.name, 80), cents: cents(x.cents), need: !!x.need, wait: [0, 2, 14, 30].includes(x.wait) ? x.wait : 0, link: fullLink(x.link), note: str(x.note, 200), added: x.added, status: ['bought', 'skipped'].includes(x.status) ? x.status : '', closed: day(x.closed) ? x.closed : '' }));
  const p = json.data.profile || {}, profile = {};
  for (const k of ['onboarded', 'name', 'payAnchor', 'mode', 'accent', 'customAccent', 'season', 'hidden', 'collapsed', 'taxPct', 'actualPay'])
    if (p[k] !== undefined) profile[k] = p[k];
  if (p.car && typeof p.car === 'object') profile.car = Object.fromEntries([...CAR_TEXT.map(([k, , n]) => [k, str(p.car[k], n)]), ...RENEW.map(([k]) => [k, day(p.car[k]) ? p.car[k] : ''])]);
  if (profile.hidden && !Array.isArray(profile.hidden)) delete profile.hidden;
  if (profile.customAccent && !/^#[0-9a-f]{6}$/i.test(profile.customAccent)) delete profile.customAccent;
  return { profile, braindump: items, bills, tasks, events, jobs, shifts, checkins, meals, groceries, favorites, chores, supplies, pets, care, carlog, gas, packing, guardnotes, people, goals, wins, resets, notes, captures, paychecks, spending, savings, debts, wants };
}

function settingsPage(main) {
  const set = patch => store.saveProfile(patch);
  const name = h('input', { id: 'set-name', value: profile.name, maxlength: 40, onchange: e => set({ name: e.target.value.trim() || 'Brooklynn' }) });
  const pay = h('input', { id: 'set-pay', type: 'date', value: profile.payAnchor || '', onchange: e => set({ payAnchor: e.target.value }) });
  const backup = async () => JSON.stringify({ app: 'life-edit', version: 1, exported: new Date().toISOString(), data: await store.exportAll() }, null, 2);
  const file = h('input', { type: 'file', accept: '.json,application/json', onchange: async e => {
    try {
      const data = cleanBackup(JSON.parse(await e.target.files[0].text()));
      confirmBox('Restore this backup? Matching items are overwritten; nothing else is removed.', 'Restore', () => {
        data.braindump.forEach(({ id, ...d }) => store.put('braindump', id, d));
        data.tasks.forEach(({ id, ...t }) => store.put('tasks', id, t));
        data.events.forEach(({ id, ...e }) => store.put('events', id, e));
        data.jobs.forEach(({ id, ...j }) => store.put('jobs', id, j));
        data.shifts.forEach(({ id, ...x }) => store.put('shifts', id, x));
        data.checkins.forEach(({ id, ...c }) => store.put('checkins', id, c));
        for (const c of ['meals', 'groceries', 'favorites', 'chores', 'supplies', 'pets', 'care', 'carlog', 'gas', 'packing', 'guardnotes', 'people', 'goals', 'wins', 'resets', 'notes', 'captures', 'paychecks', 'spending', 'savings', 'debts', 'wants']) data[c].forEach(({ id, ...x }) => store.put(c, id, x));
        data.bills.forEach(({ id, ...b }) => store.put('bills', id, b));
        if (Object.keys(data.profile).length) store.saveProfile(data.profile);
        toast('Backup restored.');
      });
    } catch (err) { toast('Could not restore: ' + err.message); }
    e.target.value = '';
  } });
  main.append(h('h1', {}, 'Settings'), h('div', { class: 'grid' },
    card('About you', field('Name', name), field('A recent or upcoming payday (repeats every 2 weeks)', pay)),
    card('Look and feel',
      field('Light or dark', select(profile.mode || 'system', [['system', 'Match my device'], ['light', 'Light'], ['dark', 'Dark']], v => set({ mode: v }))),
      field('Accent', select(profile.accent || 'rose', [['rose', 'Dusty rose'], ['lavender', 'Soft lavender'], ['sage', 'Muted sage'], ['taupe', 'Warm taupe'], ['custom', 'My own color']], v => set({ accent: v }))),
      field('My own color', h('input', { type: 'color', value: profile.customAccent || ACCENTS.rose, onchange: e => set({ customAccent: e.target.value, accent: 'custom' }) })),
      field('Season', select(profile.season || 'none', [['none', 'Classic'], ['auto', 'Change with the seasons'], ['spring', 'Spring'], ['summer', 'Summer'], ['autumn', 'Autumn'], ['winter', 'Winter']], v => set({ season: v })))),
    card('Show sections', SECTIONS.filter(s => !['home', 'settings'].includes(s[0])).map(([id, label]) =>
      h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: !(profile.hidden || []).includes(id), onchange: e => {
        const hidden = new Set(profile.hidden || []);
        e.target.checked ? hidden.delete(id) : hidden.add(id); set({ hidden: [...hidden] });
      } }), label))),
    card('Backup and data',
      !window.PREVIEW_BUNDLE && h('button', { onclick: async () => {
        const a = h('a', { href: URL.createObjectURL(new Blob([await backup()], { type: 'application/json' })), download: `life-edit-backup-${toKey()}.json` });
        document.body.append(a); a.click(); a.remove();
      } }, 'Download backup'),
      h('button', { class: 'ghost', onclick: async () => {
        try { await navigator.clipboard.writeText(await backup()); toast('Backup copied.'); } catch { toast('Copying is blocked here. Use Download.'); }
      } }, 'Copy backup'),
      field('Restore from a backup file', file),
      h('button', { class: 'danger', onclick: () => confirmBox('Erase all your planner data everywhere? This cannot be undone. Download a backup first.', 'Erase everything',
        async () => { try { await store.wipe(); } catch (e) { toast('Could not erase: ' + e.message); } }) }, 'Erase my data')),
    card('Account', store.mode === 'cloud'
      ? [h('p', {}, 'Signed in as ' + user.email), h('button', { class: 'ghost', onclick: () => store.signOut() }, 'Sign out')]
      : h('p', {}, 'Preview mode. Follow SETUP.md to turn on sign-in and syncing.'))));
}

/* ---------- status, start ---------- */
let status = ['connecting', ''];
function paintStatus() {
  const el = document.getElementById('status'); if (!el) return;
  const [s, message] = status;
  el.className = s;
  el.textContent = message || { synced: '✓ Saved and synced', saving: 'Saving…', offline: 'Offline: changes will sync later',
    device: '✓ Saved on this device', connecting: 'Connecting…', error: 'Something went wrong saving.' }[s];
}

let drawn = '';
function refresh(force) {
  if (!profile?.onboarded) return onboarding();
  applyTheme();
  // Redraw only when something visible changed, and never under someone's typing.
  const sig = JSON.stringify([route(), profile, toKey()]);
  const typing = document.activeElement?.matches('input:not([type=checkbox]):not([type=color]):not([type=file]):not([type=date])');
  if (!force && (sig === drawn || (typing && document.activeElement.value))) return;
  const focusId = document.activeElement?.id;
  drawn = sig; shell();
  if (focusId) document.getElementById(focusId)?.focus();
}

async function start() {
  applyTheme();
  try {
    store = firebaseConfig ? await (await import('./cloud.js')).createCloudStore(firebaseConfig) : createLocalStore();
  } catch (e) {
    root.replaceChildren(h('main', { class: 'gate' }, card('Couldn’t connect', h('p', {}, 'Check your internet and the values in config.js, then try again.'),
      h('p', { class: 'fine' }, String(e.message)), h('button', { onclick: () => location.reload() }, 'Try again'))));
    return;
  }
  store.onStatus((s, m = '') => { if (status[0] === 'error' && s !== 'error' && s !== 'saving') return; status = [s, m]; paintStatus(); });
  store.onAuth(u => {
    unsubs.forEach(f => f()); unsubs = []; user = u; profile = undefined; braindump = []; bills = []; tasks = []; events = []; jobs = []; shifts = []; checkins = []; pets = []; care = []; carlog = []; gas = []; packing = []; guardnotes = []; people = []; goals = []; wins = []; resets = []; notes = []; captures = []; paychecks = []; spending = []; savings = []; debts = []; wants = []; chores = []; supplies = []; meals = []; groceries = []; favorites = []; period = null; drawn = '';
    if (!u) { applyTheme(); return authScreen(); }
    root.replaceChildren(h('main', { class: 'gate' }, h('p', {}, 'Opening your planner… (the first time needs internet)')));
    unsubs.push(store.subscribe('profile', p => { profile = p; refresh(); }));
    for (const c of COLLECTIONS) unsubs.push(store.subscribe(c, items => {
      if (c === 'bills') { bills = items; paintBills(); paintBudget(); paintCalendar(); } else if (c === 'events') { events = items; paintCalendar(); paintWellness(); paintGuard(); } else if (c === 'jobs') { jobs = items; paintWork(); paintCalendar(); } else if (c === 'shifts') { shifts = items; paintWork(); paintCalendar(); } else if (c === 'checkins') { checkins = items; paintWellness(); } else if (c === 'meals') { meals = items; paintMeals(); } else if (c === 'groceries') { groceries = items; paintMeals(); } else if (c === 'favorites') { favorites = items; paintMeals(); } else if (c === 'chores') { chores = items; paintHouse(); } else if (c === 'supplies') { supplies = items; paintHouse(); } else if (c === 'paychecks') { paychecks = items; paintBudget(); } else if (c === 'spending') { spending = items; paintBudget(); } else if (c === 'savings') { savings = items; paintSavings(); } else if (c === 'debts') { debts = items; paintDebts(); } else if (c === 'wants') { wants = items; paintWants(); } else if (c === 'notes') { notes = items; paintNotes(); } else if (c === 'captures') { captures = items; paintCaptures(); } else if (c === 'goals') { goals = items; paintGoals(); } else if (c === 'wins') { wins = items; paintGoals(); } else if (c === 'resets') { resets = items; paintResets(); } else if (c === 'people') { people = items; paintPeople(); paintCalendar(); } else if (c === 'packing') { packing = items; paintGuard(); } else if (c === 'guardnotes') { guardnotes = items; paintGuard(); } else if (c === 'carlog') { carlog = items; paintCar(); paintCalendar(); } else if (c === 'gas') { gas = items; paintCar(); paintBudget(); } else if (c === 'pets') { pets = items; paintPets(); paintCalendar(); } else if (c === 'care') { care = items; paintPets(); paintCalendar(); } else if (c === 'tasks') { tasks = items; paintTasks(); } else { braindump = items; paintDump(); }
      paintSummary();
    }));
  });
  addEventListener('hashchange', () => { if (user && profile?.onboarded) { refresh(true); scrollTo(0, 0); } });
  const newDay = () => { if (user && profile?.onboarded && toKey() !== lastDay) { lastDay = toKey(); refresh(true); } };
  document.addEventListener('visibilitychange', newDay); setInterval(newDay, 60000);
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', applyTheme);
  addEventListener('offline', () => { status = [store.mode === 'cloud' ? 'offline' : 'device', '']; paintStatus(); });
  if ('serviceWorker' in navigator && location.protocol === 'https:' && !window.PREVIEW_BUNDLE)
    navigator.serviceWorker.register('./sw.js').catch(() => {});
}
start();
