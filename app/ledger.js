/** The expense ledger. No page code in here, so Node can test all of it. Amounts are whole paise. */
export const CATEGORIES = ['Food', 'Transport', 'Shopping', 'Bills', 'Entertainment', 'Health', 'Other'];
const KEY = 'sbets-ledger';
const MAX_PAISE = 1e11;
const HINTS = {
  Food: /swiggy|zomato|pizza|burger|cafe|coffee|restaurant|bakery|dhaba|sweets|kirana|grocer|dairy|bigbasket|blinkit/,
  Transport: /uber|ola|rapido|metro|irctc|railway|petrol|fuel|parking|fastag|redbus/,
  Bills: /electric|mseb|msedcl|jio|airtel|vodafone|\bvi\b|recharge|broadband|gas|insurance|rent/,
  Shopping: /amazon|flipkart|myntra|ajio|decathlon|mart|bazaar|store/,
  Entertainment: /netflix|spotify|hotstar|pvr|inox|bookmyshow|cinema|game/,
  Health: /pharma|medical|chemist|hospital|clinic|apollo|gym/,
};

/** "1,234.5" becomes 123450. Anything that is not a positive amount becomes null. */
export function parseAmount(text) {
  const clean = String(text ?? '').replace(/[₹,\s]/g, '');
  if (!/^\d+(\.\d{1,2})?$/.test(clean)) return null;
  const [rupees, paise = ''] = clean.split('.');
  const total = Number(rupees) * 100 + Number(paise.padEnd(2, '0'));
  return total > 0 && total <= MAX_PAISE ? total : null;
}

export const formatAmount = (paise) => `₹${(paise / 100).toLocaleString('en-IN', { minimumFractionDigits: paise % 100 ? 2 : 0, maximumFractionDigits: 2 })}`;

/** The local date as YYYY-MM-DD. toISOString() would give yesterday before 5:30 in India. */
export function isoDate(date = new Date()) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

export function isRealDate(text) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return false;
  const [year, month, day] = text.split('-').map(Number);
  const date = new Date(year, month - 1, day);
  return date.getMonth() === month - 1 && date.getDate() === day;
}

/** Check one expense from a form, a file or storage. Returns a clean copy, or null. */
function clean({ id, date, merchant, category, paise, note = '', upi = '' }) {
  const name = String(merchant ?? '').trim().slice(0, 80);
  if (!name || !isRealDate(String(date)) || !CATEGORIES.includes(category) || !Number.isInteger(paise) || paise <= 0 || paise > MAX_PAISE) return null;
  return { id: String(id || crypto.randomUUID()), date: String(date), merchant: name, category, paise, note: String(note).trim().slice(0, 200), upi: String(upi).trim().toLowerCase().slice(0, 120) };
}

const median = (numbers) => [...numbers].sort((a, b) => a - b)[Math.floor(numbers.length / 2)];
const same = (a, b) => a.date === b.date && a.paise === b.paise && a.merchant.toLowerCase() === b.merchant.toLowerCase();

export class Ledger {
  constructor(storage) {
    this.storage = storage;
    let saved = {};
    try { saved = JSON.parse(storage.getItem(KEY)) || {}; } catch { /* damaged data: start empty rather than crash */ }
    this.items = (Array.isArray(saved.items) ? saved.items : []).map(clean).filter(Boolean);
    this.budgets = Object.fromEntries(CATEGORIES.filter((name) => saved.budgets?.[name] > 0).map((name) => [name, saved.budgets[name]]));
    this.learned = saved.learned && typeof saved.learned === 'object' ? saved.learned : {};
  }

  save() {
    this.items.sort((a, b) => b.date.localeCompare(a.date));
    this.storage.setItem(KEY, JSON.stringify({ items: this.items, budgets: this.budgets, learned: this.learned }));
  }

  /** Add an expense, or replace the one with the same id. Returns it, or null when it is not valid. */
  put(expense) {
    const item = clean(expense);
    if (!item) return null;
    this.items = [item, ...this.items.filter((other) => other.id !== item.id)];
    this.learned[item.upi || item.merchant.toLowerCase()] = item.category;
    this.save();
    return item;
  }

  remove(id) {
    const removed = this.items.find((item) => item.id === id);
    this.items = this.items.filter((item) => item.id !== id);
    this.save();
    return removed;
  }

  clear() {
    this.items = []; this.budgets = {}; this.learned = {};
    this.save();
  }

  setBudget(category, paise) {
    if (paise) this.budgets[category] = paise; else delete this.budgets[category];
    this.save();
  }

  /** What you chose last time for this payee wins over a guess from the name. */
  suggestCategory(merchant, upi = '') {
    const name = merchant.trim().toLowerCase();
    const known = this.learned[upi.toLowerCase()] || this.learned[name];
    return CATEGORIES.includes(known) ? known : Object.keys(HINTS).find((category) => HINTS[category].test(name)) || 'Other';
  }

  /** Totals for a month such as "2026-02". */
  month(yearMonth) {
    const items = this.items.filter((item) => item.date.startsWith(yearMonth));
    const byCategory = Object.fromEntries(CATEGORIES.map((name) => [name, 0]));
    for (const item of items) byCategory[item.category] += item.paise;
    return { items, byCategory, total: items.reduce((sum, item) => sum + item.paise, 0) };
  }

  /** One total per day of the month, starting with the 1st. */
  days(yearMonth) {
    const [year, month] = yearMonth.split('-').map(Number);
    const totals = Array(new Date(year, month, 0).getDate()).fill(0);
    for (const item of this.month(yearMonth).items) totals[Number(item.date.slice(8)) - 1] += item.paise;
    return totals;
  }

  alerts(yearMonth) {
    const { items, byCategory } = this.month(yearMonth);
    const budgets = Object.entries(this.budgets).filter(([name, budget]) => byCategory[name] >= budget * 0.8)
      .map(([name, budget]) => ({ kind: 'budget', over: byCategory[name] > budget, text: `${name}: ${formatAmount(byCategory[name])} of ${formatAmount(budget)} used` }));
    const spikes = items.flatMap((item) => {
      const others = this.items.filter((other) => other.category === item.category && other.id !== item.id).map((other) => other.paise);
      if (others.length < 5 || item.paise < 3 * median(others)) return [];
      return [{ kind: 'spike', over: false, text: `${formatAmount(item.paise)} at ${item.merchant} is ${Math.round(item.paise / median(others))} times your usual ${item.category} payment` }];
    });
    return [...budgets, ...spikes];
  }

  toCsv() {
    const rows = this.items.map((item) => [item.date, item.merchant, item.category, (item.paise / 100).toFixed(2), item.note, item.upi]);
    return [['Date', 'Merchant', 'Category', 'Amount', 'Note', 'UPI ID'], ...rows].map((row) => row.map(csvCell).join(',')).join('\r\n');
  }

  /** Read a file made by toCsv(). Expenses that are already here are not added twice. */
  importCsv(text) {
    const [header = [], ...rows] = parseCsv(text);
    const column = (name) => header.findIndex((cell) => cell.trim().toLowerCase() === name);
    const [date, merchant, category, amount, note, upi] = ['date', 'merchant', 'category', 'amount', 'note', 'upi id'].map(column);
    if ([date, merchant, amount].includes(-1)) throw new Error('The file needs the columns Date, Merchant and Amount.');
    let added = 0, skipped = 0;
    for (const row of rows) {
      const cell = (index) => (row[index] ?? '').replace(/^'(?=[=+\-@])/, '');
      const name = cell(merchant);
      const item = clean({ date: cell(date).trim(), merchant: name, category: CATEGORIES.includes(cell(category)) ? cell(category) : this.suggestCategory(name), paise: parseAmount(cell(amount)), note: cell(note), upi: cell(upi) });
      if (item && !this.items.some((other) => same(other, item))) { this.items.push(item); added += 1; } else skipped += 1;
    }
    this.save();
    return { added, skipped };
  }
}

/** Quote when needed, and stop spreadsheets from running a cell as a formula. */
function csvCell(value) {
  const text = /^[=+\-@]/.test(value) ? `'${value}` : String(value);
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

export function parseCsv(text) {
  const rows = [[]];
  let cell = '', quoted = false;
  const input = text.replace(/^\uFEFF/, '');
  for (let i = 0; i < input.length; i += 1) {
    const char = input[i];
    if (quoted) {
      if (char === '"' && input[i + 1] === '"') { cell += '"'; i += 1; } else if (char === '"') quoted = false; else cell += char;
    } else if (char === '"') quoted = true;
    else if (char === ',') { rows.at(-1).push(cell); cell = ''; } else if (char === '\n') { rows.at(-1).push(cell); cell = ''; rows.push([]); } else if (char !== '\r') cell += char;
  }
  rows.at(-1).push(cell);
  return rows.filter((row) => row.length > 1 || row[0] !== '');
}
