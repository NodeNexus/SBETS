/** The expense book. No page code in here, so Node can test all of it. Amounts are whole paise. */
import { INCOME, SPENDING, guessCategory } from './categories.js';
import { parseCsv, plainCell, toCsv } from './csv.js';
import { dayOf, daysIn, isRealDate, monthOf } from './dates.js';
import { MAX_PAISE, parseAmount } from './money.js';
import { nextAfter } from './bills.js';

const KEY = 'sbets-ledger';
export const METHODS = ['UPI', 'Cash', 'Card', 'Bank'];
const EVERY = ['week', 'month', 'quarter', 'year'];

const words = (value, most) => String(value ?? '').trim().slice(0, most);
const isAmount = (paise) => Number.isInteger(paise) && paise > 0 && paise <= MAX_PAISE;
const list = (value) => (Array.isArray(value) ? value : []);
const newId = () => crypto.randomUUID();
const sum = (numbers) => numbers.reduce((total, number) => total + number, 0);

/** Check one entry from a form, a file or storage. Returns a clean copy with every field, or null. */
export function cleanEntry(raw) {
  const entry = raw ?? {};
  const merchant = words(entry.merchant, 80), category = words(entry.category, 30) || 'Other', upi = words(entry.upi, 120).toLowerCase();
  if (!merchant || !isRealDate(String(entry.date)) || !isAmount(entry.paise)) return null;
  const kind = entry.kind === 'in' ? 'in' : 'out';
  let split = kind === 'in' ? [] : list(entry.split).map((part) => ({ name: words(part?.name, 40), paise: part?.paise, paid: isRealDate(String(part?.paid)) ? part.paid : '' })).filter((part) => part.name && isAmount(part.paise));
  if (sum(split.map((part) => part.paise)) > entry.paise) split = [];
  const owed = kind === 'in' || split.length ? '' : words(entry.owed, 40);
  return {
    id: words(entry.id, 60) || newId(), date: String(entry.date), time: /^([01]\d|2[0-3]):[0-5]\d$/.test(entry.time) ? entry.time : '',
    merchant, category, paise: entry.paise, note: words(entry.note, 200), upi, kind,
    method: METHODS.includes(entry.method) ? entry.method : upi ? 'UPI' : '', ref: words(entry.ref, 40), split,
    owed, settled: owed && isRealDate(String(entry.settled)) ? entry.settled : '', bill: words(entry.bill, 60),
  };
}

/** Leave empty fields out of storage, so a few thousand entries stay small. */
const pack = (entry) => Object.fromEntries(Object.entries(entry).filter(([name, value]) => value !== '' && !(Array.isArray(value) && !value.length) && !(name === 'kind' && value === 'out')));

export function cleanBill(raw) {
  const entry = cleanEntry({ ...raw, date: raw?.next, split: [], owed: '' });
  if (!entry || !EVERY.includes(raw.every)) return null;
  const { id, merchant, category, paise, note, upi, kind, method } = entry;
  return { id, merchant, category, paise, note, upi, kind, method, every: raw.every, anchor: isRealDate(String(raw.anchor)) ? raw.anchor : raw.next, next: raw.next, auto: raw.auto === true };
}

/** What an entry really cost you: the amount without the parts that belong to friends. */
export const ownShare = (entry) => entry.paise - sum(entry.split.map((part) => part.paise));

const same = (a, b) => (a.ref && b.ref ? a.ref === b.ref : a.date === b.date && a.paise === b.paise && a.kind === b.kind && a.merchant.toLowerCase() === b.merchant.toLowerCase());
const newestFirst = (a, b) => b.date.localeCompare(a.date) || b.time.localeCompare(a.time);

export class Ledger {
  constructor(storage) {
    this.storage = storage;
    this.listeners = new Set();
    this.load();
  }

  /** Read the book from storage. Damaged parts are left out instead of stopping the app. */
  load() {
    let saved = null;
    try { saved = JSON.parse(this.storage.getItem(KEY)); } catch { /* damaged text: start empty */ }
    this.take(saved);
  }

  take(saved) {
    const book = saved && typeof saved === 'object' ? saved : {};
    const amounts = (value) => Object.fromEntries(Object.entries(value && typeof value === 'object' ? value : {}).filter(([, paise]) => isAmount(paise)));
    this.items = list(book.items).map(cleanEntry).filter(Boolean).sort(newestFirst);
    this.budgets = amounts(book.budgets);
    this.limit = isAmount(book.limit) ? book.limit : 0;
    this.learned = book.learned && typeof book.learned === 'object' && !Array.isArray(book.learned) ? book.learned : {};
    this.own = list(book.own).map((one) => ({ name: words(one?.name, 30), icon: words(one?.icon, 30) || 'tag', kind: one?.kind === 'in' ? 'in' : 'out' })).filter((one) => one.name);
    this.hidden = list(book.hidden).filter((name) => typeof name === 'string');
    this.bills = list(book.bills).map(cleanBill).filter(Boolean);
    this.ignored = list(book.ignored).filter((name) => typeof name === 'string');
    this.me = { name: words(book.me?.name, 60), upi: words(book.me?.upi, 120) };
    this.months = null;
  }

  toJson() {
    return { version: 3, items: this.items.map(pack), budgets: this.budgets, limit: this.limit, learned: this.learned, own: this.own, hidden: this.hidden, bills: this.bills, ignored: this.ignored, me: this.me };
  }

  /** Write everything. Returns false when the browser has no room left, so the page can say so. */
  save() {
    this.items.sort(newestFirst);
    this.bills.sort((a, b) => a.next.localeCompare(b.next));
    this.months = null;
    let kept = true;
    try { this.storage.setItem(KEY, JSON.stringify(this.toJson())); } catch { kept = false; }
    this.full = !kept;
    for (const listener of this.listeners) listener();
    return kept;
  }

  listen(listener) { this.listeners.add(listener); return () => this.listeners.delete(listener); }

  // --- Entries ---------------------------------------------------------------

  /** Add an entry, or replace the one with the same id. Returns it, or null when it is not valid. */
  put(raw) {
    const entry = cleanEntry(raw);
    if (!entry) return null;
    this.items = [entry, ...this.items.filter((other) => other.id !== entry.id)];
    this.learned[this.#learnKey(entry.merchant, entry.upi, entry.kind)] = entry.category;
    this.save();
    return entry;
  }

  /** Add many at once. Entries that are already here are not added twice. */
  putMany(raws) {
    let added = 0, skipped = 0;
    for (const raw of raws) {
      const entry = cleanEntry(raw);
      if (entry && !this.has(entry)) { this.items.push(entry); added += 1; } else skipped += 1;
    }
    this.save();
    return { added, skipped };
  }

  has(entry) { return this.items.some((other) => same(other, entry)); }
  get(id) { return this.items.find((entry) => entry.id === id); }

  remove(id) {
    const removed = this.get(id);
    this.items = this.items.filter((entry) => entry.id !== id);
    this.save();
    return removed;
  }

  clear() { this.take({ me: this.me }); this.save(); }

  // --- Categories ------------------------------------------------------------

  /** All categories of that kind, yours after the standard ones. Hidden ones are left out. */
  categories(kind = 'out', withHidden = false) {
    const standard = kind === 'in' ? INCOME : SPENDING;
    const mine = this.own.filter((one) => one.kind === kind);
    const last = standard.at(-1);
    return [...standard.slice(0, -1), ...mine, last].filter((one) => withHidden || one === last || !this.hidden.includes(one.name));
  }

  iconOf(name) { return [...SPENDING, ...INCOME, ...this.own].find((one) => one.name === name)?.icon ?? 'tag'; }

  addCategory(name, icon, kind = 'out') {
    const clean = words(name, 30);
    if (!clean || this.categories(kind, true).some((one) => one.name.toLowerCase() === clean.toLowerCase())) return false;
    this.own.push({ name: clean, icon, kind });
    return this.save();
  }

  /** A standard category is hidden, your own one is removed. Entries keep the name they have. */
  dropCategory(name) {
    if (this.own.some((one) => one.name === name)) this.own = this.own.filter((one) => one.name !== name); else this.hidden.push(name);
    delete this.budgets[name];
    this.save();
  }

  showCategory(name) { this.hidden = this.hidden.filter((other) => other !== name); this.save(); }

  #learnKey(merchant, upi, kind) { return `${kind === 'in' ? 'in ' : ''}${(upi || merchant).trim().toLowerCase()}`; }

  /** What you chose last time for this payee wins over a guess from the name. */
  suggestCategory(merchant, upi = '', kind = 'out') {
    for (const key of [this.#learnKey(upi, '', kind), this.#learnKey(merchant, '', kind)]) {
      if (key.trim() && Object.hasOwn(this.learned, key) && typeof this.learned[key] === 'string') return this.learned[key];
    }
    const guess = guessCategory(merchant, kind);
    return this.hidden.includes(guess) ? this.categories(kind).at(-1).name : guess;
  }

  /** People and shops you paid before whose name contains the text, the most frequent first. */
  suggestPayees(text, kind = 'out', most = 5) {
    const wanted = text.trim().toLowerCase();
    const found = new Map();
    for (const entry of this.items) {
      if (entry.kind !== kind || !entry.merchant.toLowerCase().includes(wanted)) continue;
      const key = entry.merchant.toLowerCase();
      const known = found.get(key);
      if (known) known.times += 1; else found.set(key, { merchant: entry.merchant, category: entry.category, upi: entry.upi, method: entry.method, paise: entry.paise, times: 1 });
    }
    return [...found.values()].filter((one) => one.merchant.toLowerCase() !== wanted).sort((a, b) => b.times - a.times).slice(0, most);
  }

  // --- Totals ----------------------------------------------------------------

  /** Totals for a month such as "2026-02". "spent" counts your own share of split payments. */
  month(month) {
    this.months ??= new Map();
    if (this.months.has(month)) return this.months.get(month);
    const items = this.items.filter((entry) => entry.date.startsWith(month));
    const byCategory = {}, incomeByCategory = {};
    let spent = 0, received = 0;
    for (const entry of items) {
      const paise = ownShare(entry);
      if (entry.kind === 'in') { received += paise; incomeByCategory[entry.category] = (incomeByCategory[entry.category] ?? 0) + paise; } else { spent += paise; byCategory[entry.category] = (byCategory[entry.category] ?? 0) + paise; }
    }
    const totals = { items, byCategory, incomeByCategory, spent, received };
    this.months.set(month, totals);
    return totals;
  }

  /** What was spent on each day of the month, starting with the 1st. */
  days(month) {
    const totals = Array(daysIn(month)).fill(0);
    for (const entry of this.month(month).items) if (entry.kind === 'out') totals[dayOf(entry.date) - 1] += ownShare(entry);
    return totals;
  }

  firstMonth() { return this.items.length ? monthOf(this.items.at(-1).date) : null; }

  setLimit(paise) { this.limit = isAmount(paise) ? paise : 0; this.save(); }
  setBudget(category, paise) { if (isAmount(paise)) this.budgets[category] = paise; else delete this.budgets[category]; this.save(); }
  setMe(me) { this.me = { name: words(me.name, 60), upi: words(me.upi, 120) }; this.save(); }

  // --- Bills and other payments that come back ---------------------------------

  putBill(raw) {
    const bill = cleanBill(raw);
    if (!bill) return null;
    this.bills = [...this.bills.filter((other) => other.id !== bill.id), bill];
    this.save();
    return bill;
  }

  removeBill(id) {
    const removed = this.bills.find((bill) => bill.id === id);
    this.bills = this.bills.filter((bill) => bill.id !== id);
    this.save();
    return removed;
  }

  /** Write the payment into the book and move the bill to its next date. */
  payBill(id, { date, paise, time = '' } = {}) {
    const bill = this.bills.find((one) => one.id === id);
    if (!bill) return null;
    const { merchant, category, note, upi, kind, method } = bill;
    const entry = this.put({ merchant, category, note, upi, kind, method, bill: id, date: date ?? bill.next, time, paise: paise ?? bill.paise });
    if (entry) this.skipBill(id);
    return entry;
  }

  skipBill(id) { this.bills = this.bills.map((bill) => (bill.id === id ? { ...bill, next: nextAfter(bill, bill.next) } : bill)); this.save(); }

  /** Write in the payments that happen on their own, such as a salary or an EMI, up to today. */
  runAutomatic(today) {
    const done = [];
    for (const { id, auto } of [...this.bills]) {
      for (let times = 0; auto && times < 60; times += 1) {
        if (this.bills.find((bill) => bill.id === id).next > today) break;
        done.push(this.payBill(id));
      }
    }
    return done;
  }

  // --- Files -----------------------------------------------------------------

  toCsv(items = this.items) {
    const rows = items.map((entry) => [entry.date, entry.merchant, entry.category, (entry.paise / 100).toFixed(2), entry.note, entry.upi, entry.kind === 'in' ? 'Received' : 'Spent', entry.method, entry.time, entry.ref, [...entry.split.map((part) => `${part.name} ${(part.paise / 100).toFixed(2)}${part.paid ? ` paid ${part.paid}` : ''}`), ...(entry.owed ? [`owed to ${entry.owed}${entry.settled ? ` paid ${entry.settled}` : ''}`] : [])].join('; ')]);
    return toCsv([['Date', 'Merchant', 'Category', 'Amount', 'Note', 'UPI ID', 'Type', 'Method', 'Time', 'Reference', 'Split'], ...rows]);
  }

  /** Read a file made by toCsv(), by an older SBETS, or any file with Date, Merchant and Amount. */
  importCsv(text) {
    const [header = [], ...rows] = parseCsv(text);
    const column = (name) => header.findIndex((cell) => cell.trim().toLowerCase() === name);
    const at = Object.fromEntries(['date', 'merchant', 'category', 'amount', 'note', 'upi id', 'type', 'method', 'time', 'reference', 'split'].map((name) => [name, column(name)]));
    if ([at.date, at.merchant, at.amount].includes(-1)) throw new Error('The file needs the columns Date, Merchant and Amount.');
    return this.putMany(rows.map((row) => {
      const cell = (name) => plainCell(row[at[name]]);
      const merchant = cell('merchant'), upi = cell('upi id'), kind = /^(received|in|income|credit)$/i.test(cell('type').trim()) ? 'in' : 'out';
      return { date: cell('date').trim(), merchant, category: cell('category').trim() || this.suggestCategory(merchant, upi, kind), paise: parseAmount(cell('amount')), note: cell('note'), upi, kind, method: cell('method'), time: cell('time'), ref: cell('reference'), ...readSplit(cell('split')) };
    }));
  }

  toBackup(now = new Date()) { return JSON.stringify({ app: 'SBETS', saved: now.toISOString(), book: this.toJson() }); }

  /** Put a backup back. "merge" adds what is missing, otherwise the backup replaces the book. */
  restore(text, merge = false) {
    let file;
    try { file = JSON.parse(text); } catch { throw new Error('This is not an SBETS backup.'); }
    if (file?.app !== 'SBETS' || !file.book || !Array.isArray(file.book.items)) throw new Error('This is not an SBETS backup.');
    if (!merge) { this.take(file.book); this.save(); return { added: this.items.length, skipped: 0 }; }
    const other = new Ledger({ getItem: () => JSON.stringify(file.book), setItem() {} });
    const ids = new Set(this.items.map((entry) => entry.id));
    for (const one of other.own) if (!this.categories(one.kind, true).some((mine) => mine.name.toLowerCase() === one.name.toLowerCase())) this.own.push(one);
    for (const bill of other.bills) if (!this.bills.some((mine) => mine.id === bill.id)) this.bills.push(bill);
    this.budgets = { ...other.budgets, ...this.budgets };
    this.learned = { ...other.learned, ...this.learned };
    this.limit ||= other.limit;
    this.me = { name: this.me.name || other.me.name, upi: this.me.upi || other.me.upi };
    const fresh = other.items.filter((entry) => !ids.has(entry.id));
    const { added, skipped } = this.putMany(fresh);
    return { added, skipped: skipped + other.items.length - fresh.length };
  }
}

/** "Asha 300.00; Ravi 300.00 paid 2026-02-04" or "owed to Asha", as toCsv() writes them. */
function readSplit(text) {
  const split = [];
  for (const part of text.split(';').map((one) => one.trim()).filter(Boolean)) {
    const owed = part.match(/^owed to (.+?)(?: paid (\d{4}-\d{2}-\d{2}))?$/);
    if (owed) return { owed: owed[1], settled: owed[2] ?? '' };
    const friend = part.match(/^(.+) (\d+\.\d{2})(?: paid (\d{4}-\d{2}-\d{2}))?$/);
    if (friend) split.push({ name: friend[1], paise: parseAmount(friend[2]), paid: friend[3] ?? '' });
  }
  return { split };
}
