/** Starts the app: draws the open page, its sheets and the bar, and does what the phone asked for. */
import { dueSoon } from '../book/bills.js';
import { isoDate } from '../book/dates.js';
import { balances } from '../book/people.js';
import { monthPlan } from '../book/plan.js';
import { render } from '../vendor/preact.js';
import { EntrySheet } from './editor.js';
import { Entries, FilterSheet } from './entries.js';
import { Home } from './home.js';
import { Insights } from './insights.js';
import { ask, askJson, inApp } from './native.js';
import { Icon, html } from './parts.js';
import { PayingSheet, askAgain } from './pay.js';
import { BillSheet, BudgetSheet, CategorySheet, CollectSheet, LimitSheet, PersonSheet, Plan } from './plan.js';
import { LoadSheet, PasteSheet, ReviewSheet, ScanSheet, readPicture, takeText } from './scanner.js';
import { CategoriesSheet, CopiesSheet, EraseSheet, MeSheet, RestoreSheet, Settings } from './settings.js';
import { book, close, go, onDraw, open, redraw, say, set, settings, today, undoMessage, view } from './store.js';
import { applyTheme } from './theming.js';
import { NewsSheet, UpdateSheet, tellNews, watchForUpdates } from './update.js';
import { readCode } from '../book/upi.js';

const PAGES = { home: Home, entries: Entries, insights: Insights, plan: Plan, settings: Settings };
const SHEETS = { entry: EntrySheet, scan: ScanSheet, paste: PasteSheet, load: LoadSheet, review: ReviewSheet, filter: FilterSheet, limit: LimitSheet, budget: BudgetSheet, bill: BillSheet, person: PersonSheet, collect: CollectSheet, category: CategorySheet, categories: CategoriesSheet, me: MeSheet, restore: RestoreSheet, copies: CopiesSheet, erase: EraseSheet, paying: PayingSheet, update: UpdateSheet, news: NewsSheet };

const Tab = ({ name, icon, children }) => html`<button type="button" class="tab" aria-current=${view.tab === name ? 'page' : null} onClick=${() => go(name, name === 'entries' && view.tab !== 'entries' ? { filter: {}, all: false } : {})}><${Icon} name=${icon} />${children}</button>`;

function App() {
  const Page = PAGES[view.tab], waiting = balances(book.items).length;
  return html`
    <nav class="bar" aria-label="Pages">
      <${Tab} name="home" icon="book-open">Book<//><${Tab} name="entries" icon="list">Entries<//>
      <span class="middle"><button type="button" class="scan" onClick=${() => open('scan')}><${Icon} name="scan-qr-code" size=${28} /><span>Scan</span></button></span>
      <${Tab} name="insights" icon="chart-column">Insights<//><${Tab} name="plan" icon="target">Plan<//>
    </nav>
    <main id="main" key=${view.tab}><${Page} waiting=${waiting} /></main>
    ${['home', 'entries'].includes(view.tab) && html`<button type="button" class="write" onClick=${() => open('entry', { entry: {} })}><${Icon} name="plus" /><span>Write in</span></button>`}
    ${view.sheets.map(({ name, props, key }) => { const Open = SHEETS[name]; return html`<${Open} key=${key} ...${props} />`; })}
    <${Message} />`;
}

/** The message is in the top layer, so it also shows above an open sheet. */
function Message() {
  const { message } = view;
  if (!message && !book.full) return null;
  return html`<div class="message" popover="manual" ref=${(box) => { if (box && !box.matches(':popover-open')) box.showPopover?.(); }} role="status"><span>${book.full ? 'The storage of this browser is full, so the last change is not saved. Save a backup.' : message.text}</span>${message?.undo && html`<button type="button" onClick=${undoMessage}>Undo</button>`}</div>`;
}

/** The widget, the reminders and the daily copy of the Android app work with this. */
function tellPhone() {
  if (!inApp) return;
  const now = today(), plan = monthPlan(book, now.slice(0, 7), now);
  ask('publish', JSON.stringify({
    day: now, spent: plan.spent, spentToday: book.days(now.slice(0, 7))[Number(now.slice(8)) - 1], limit: plan.limit, reserved: plan.reserved, hide: settings.hide,
    bills: dueSoon(book.bills, now, 60).filter(({ bill }) => bill.kind === 'out').map(({ bill }) => ({ id: bill.id, name: bill.merchant, paise: bill.paise, date: bill.next })),
  }));
  if (book.items.length) ask('keepCopy', isoDate(), book.toBackup());
}

/** A shortcut, a shared text, a shared picture or a tap on the widget. */
async function doWhatWasAsked() {
  const wish = inApp ? askJson('wish') : Object.fromEntries(new URLSearchParams(location.search));
  if (!wish || !Object.keys(wish).length) return;
  if (!inApp) history.replaceState(history.state, '', location.pathname + location.hash);
  const text = [wish.title, wish.text, wish.url].filter(Boolean).join('\n');
  if (wish.do === 'scan') open('scan');
  else if (wish.do === 'add') open('entry', { entry: {} });
  else if (wish.do === 'plan') go('plan');
  else if (wish.picture) {
    const picture = await fetch(wish.picture).then((answer) => (answer.ok ? answer.blob() : null)).catch(() => null);
    const code = picture && await readPicture(picture).then((found) => found.map(readCode).find(Boolean)).catch(() => null);
    if (code) open('entry', { entry: code }); else say(picture ? 'I found no UPI code in this picture.' : 'I could not open this picture.');
  } else if (text && !takeText(text, open)) open('paste', { text });
}
globalThis.sbetsWish = doWhatWasAsked;
globalThis.sbetsSay = (text) => say(text);
globalThis.sbetsSettings = (changes) => set(changes);

/** The back gesture of the phone closes what is open, then goes to the first page, then leaves. */
globalThis.sbetsBack = () => { if (view.sheets.length) close(); else if (view.tab !== 'home') go('home'); };
let held = null;
function holdBack() {
  const hold = view.sheets.length > 0 || view.tab !== 'home';
  if (hold !== held) { ask('holdBack', hold); held = hold; }
}

let day = today();
/** A new day brings new dates, and payments that write themselves. */
function wake() {
  const now = today(), written = book.runAutomatic(now);
  if (written.length) say(written.length === 1 ? `${written[0].merchant} is written in by itself.` : `${written.length} regular payments are written in.`);
  if (now !== day) { if (view.month === day.slice(0, 7)) view.month = now.slice(0, 7); day = now; }
  redraw();
}

document.addEventListener('visibilitychange', () => { if (!document.hidden) { wake(); askAgain(); } });
addEventListener('keydown', (event) => {
  if (event.ctrlKey || event.metaKey || event.altKey || view.sheets.length || /^(INPUT|TEXTAREA|SELECT)$/.test(event.target.tagName)) return;
  const act = { n: () => open('entry', { entry: {} }), s: () => open('scan'), '/': async () => { await go('entries'); setTimeout(() => document.getElementById('search')?.focus(), 30); } }[event.key];
  if (act) { event.preventDefault(); act(); }
});

const root = document.getElementById('app');
if (inApp) { const { lock, remind } = askJson('info') ?? {}; set({ lock: lock === true, remind: remind === true }); }
onDraw(() => { render(html`<${App} />`, root); applyTheme(); holdBack(); });
book.listen(tellPhone);
wake();
tellPhone();
tellNews();
setTimeout(() => ask('ready'));
askAgain();
doWhatWasAsked();
watchForUpdates();
if (!inApp && book.items.length > 20) navigator.storage?.persist?.();
