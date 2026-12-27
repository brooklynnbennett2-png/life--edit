# Brooklynn’s Life Edit: blueprint

## Free stack
| Need | Choice | Why |
|---|---|---|
| App | Plain HTML, CSS, JavaScript | No installs or build step; editable in the GitHub website |
| Hosting | GitHub Pages | Free, HTTPS, works from a browser |
| Sign-in | Firebase Authentication (email + password) | Free, reliable in home-screen apps |
| Data and sync | Cloud Firestore (Spark plan) | Free daily allowance of 50,000 reads and 20,000 writes; offline cache |
| Offline / install | Service worker + web app manifest | Home screen icon |

Considered: Supabase (good, but free projects pause after a quiet week).
Limits: Firebase file storage needs the paid plan, so documents are links or references; pet and memory photos will be shrunk and stored in the database in small sizes. Dependable background notifications need a server, so reminders will also export to your calendar app (Phase 6). Bank syncing is skipped (not free); CSV import instead.

## Privacy
Each account reads only its own data (firestore.rules). Data is encrypted in transit and at rest, but not end-to-end: whoever controls the Firebase project (you) can see it. Do not store SSNs, full account numbers or bank passwords.

## Navigation
Phone: Home, Calendar, Tasks, Money, More. Computer/iPad: collapsible sidebar.
More: Household, My Kicks, Pets, Meals, Work, Winter Guard, Wellness, People, Goals, Resets, Notes, Assistant, Settings.

## Database (users/{you}/...)
One record, many views, so nothing is typed twice. A bill is stored once and shows on Calendar, Home and Money.
- meta/profile: name, pay schedule, theme, hidden sections, energy, widget order
- braindump (built)
- Phase 2: events, tasks, taskExceptions (skip/move one repeat), routines, routineLogs, categories
- Phase 3: accounts, transactions (splits, transfer link), payPeriods, budgetCategories, allocations, bills, goals, debts, lessonsProgress
- Phase 4: chores, inventory, projects, vehicle, serviceLogs, pets, petLogs, recipes, mealPlans, groceryItems, jobs, shifts, applications, practices, packingLists
- Phase 5: habits, habitLogs, dailyLogs (sleep, water, mood), people, giftIdeas, milestones, wins, resets, notes, documents
Money is stored in whole cents. Dates are stored as YYYY-MM-DD.

## Roadmap and checklist
Phase 1: foundation
- [x] Design system, light/dark, accent colors, seasons
- [x] Sidebar, bottom navigation, More menu, hide sections
- [x] First-time setup, brain dump (add, edit, check, delete, undo)
- [x] Payday countdown, energy choice (saved; filtering comes in Phase 2)
- [x] Backup, restore, erase
- [x] Sign-in and cloud sync code, security rules, offline support
- [ ] Connect your Firebase and test sync on real devices (needs you)

Phase 2 (planned): command center widgets (rearrange/hide), calendar, tasks, recurrence, reminders, routines, focus timer, overwhelm button
Phase 3 (planned): all of money, including learning center
Phase 4 (planned): household, car, pets, meals and groceries, work, winter guard
Phase 5 (planned): wellness, relationships, goals, notes and journal, resets
Phase 6 (planned): rule-based assistant, copy-to-Claude summary, calendar export, notifications
Phase 7 (planned): full accessibility and security review, sync testing, annual rollover, backup drill

Suggested order tweak: a simple bills list and recurring tasks early, so January is covered.
