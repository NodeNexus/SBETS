/** The state of the page: the book, the settings, and what is open. Every change draws the page again. */
import { isoDate, monthOf } from '../book/dates.js';
import { Ledger } from '../book/ledger.js';
import { compactAmount, formatAmount } from '../book/money.js';
import { storage } from './native.js';

export const book = new Ledger(storage);
export const today = () => isoDate();

let draw = () => {}, waiting = false;
export const onDraw = (next) => { draw = next; };
export function redraw() {
  if (waiting) return;
  waiting = true;
  queueMicrotask(() => { waiting = false; draw(); });
}
book.listen(redraw);

// --- Settings of this device. They are not part of the book or its backups. -----

const SETTINGS = 'sbets-settings';
const read = (key) => { try { return JSON.parse(storage.getItem(key)) ?? {}; } catch { return {}; } };
export const settings = { theme: 'auto', hide: false, seen: '', lock: false, remind: false, backedUp: '', ...read(SETTINGS) };
export function set(changes) {
  Object.assign(settings, changes);
  try { storage.setItem(SETTINGS, JSON.stringify(settings)); } catch { /* the book tells when the storage is full */ }
  redraw();
}

/** Amounts on the page. The eye on the cover hides them from people who look over your shoulder. */
export const money = (paise) => (settings.hide ? `${paise < 0 ? '−' : ''}₹•••` : formatAmount(paise));
export const shortMoney = (paise) => (settings.hide ? '₹••' : compactAmount(paise));

// --- Where you are. The back button closes a sheet first, then returns to the first page. -----

export const TABS = ['home', 'entries', 'insights', 'plan', 'settings'];
const fromAddress = () => { const name = location.hash.slice(1); return TABS.includes(name) ? name : 'home'; };
export const view = { tab: fromAddress(), month: monthOf(today()), filter: {}, all: false, sheets: [], message: null, update: null };
history.replaceState({ tab: view.tab, depth: 0 }, '');

let keys = 0, closing = [];

export async function go(tab, changes = {}) {
  await closeAll();
  Object.assign(view, changes);
  if (tab !== view.tab) {
    if (tab === 'home' && history.state?.from === 'home') { await step(-1); } else {
      const state = { tab, depth: 0, from: view.tab === 'home' ? 'home' : history.state?.from };
      history[view.tab === 'home' ? 'pushState' : 'replaceState'](state, '', `#${tab}`);
      view.tab = tab;
    }
  }
  scrollTo(0, 0);
  redraw();
}

export function open(name, props = {}) {
  keys += 1;
  view.sheets = [...view.sheets, { name, props, key: keys }];
  history.pushState({ ...history.state, tab: view.tab, depth: view.sheets.length }, '');
  redraw();
}

/** Put another sheet in place of the top one, such as the entry after a scan. */
export function swap(name, props = {}) {
  keys += 1;
  view.sheets = [...view.sheets.slice(0, -1), { name, props, key: keys }];
  redraw();
}

const step = (count) => new Promise((resolve) => { closing.push(resolve); history.go(count); });
export const close = (count = 1) => (view.sheets.length ? step(-Math.min(count, view.sheets.length)) : Promise.resolve());
export const closeAll = () => close(view.sheets.length);

addEventListener('popstate', (event) => {
  const { tab = fromAddress(), depth = 0 } = event.state ?? {};
  view.tab = tab;
  view.sheets = view.sheets.slice(0, depth);
  redraw();
  for (const done of closing.splice(0)) done();
});

/** Another tab wrote into the same book. */
addEventListener('storage', (event) => { if (event.key === 'sbets-ledger') { book.load(); redraw(); } });

let timer;
/** A line at the bottom of the page, with an undo when there is something to take back. */
export function say(text, undo = null) {
  view.message = { text, undo };
  clearTimeout(timer);
  timer = setTimeout(() => { view.message = null; redraw(); }, undo ? 7000 : 4500);
  redraw();
}
export function undoMessage() {
  const undo = view.message?.undo;
  view.message = null;
  clearTimeout(timer);
  undo?.();
  redraw();
}
