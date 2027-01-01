/** Longer views over the book: months, weekdays, shops, and payments that repeat. */
import { addDays, addMonths, dayInMonth, dayOf, daysBetween, monthOf, weekday } from './dates.js';
import { ownShare } from './ledger.js';
import { median, wholeRupees } from './money.js';

const sum = (numbers) => numbers.reduce((total, number) => total + number, 0);

/** The months up to the last one, the oldest first. */
export const monthSeries = (book, last, count) => Array.from({ length: count }, (_, index) => addMonths(last, index - count + 1)).map((month) => ({ month, spent: book.month(month).spent, received: book.month(month).received }));

/** The total after each day of the month. */
export function runningTotal(book, month, until = 31) {
  let total = 0;
  return book.days(month).slice(0, until).map((paise) => (total += paise));
}

/** Entries of the last months, up to today. */
export const since = (book, today, months) => book.items.filter((entry) => entry.date > dayInMonth(addMonths(monthOf(today), -months), dayOf(today)) && entry.date <= today);

export function topPayees(items, most = 6) {
  const payees = new Map();
  for (const entry of items) {
    if (entry.kind !== 'out') continue;
    const key = entry.merchant.toLowerCase(), known = payees.get(key) ?? { merchant: entry.merchant, category: entry.category, paise: 0, times: 0 };
    known.paise += ownShare(entry);
    known.times += 1;
    payees.set(key, known);
  }
  return [...payees.values()].sort((a, b) => b.paise - a.paise).slice(0, most);
}

/** The average spending on a Monday, a Tuesday, and so on, from the first entry in the range to today. */
export function weekdayAverages(items, today) {
  const spending = items.filter((entry) => entry.kind === 'out');
  if (!spending.length) return Array(7).fill(0);
  const first = spending.reduce((date, entry) => (entry.date < date ? entry.date : date), today);
  const totals = Array(7).fill(0), days = Array(7).fill(0);
  for (let date = first, left = daysBetween(first, today) + 1; left > 0; left -= 1, date = addDays(date, 1)) days[weekday(date)] += 1;
  for (const entry of spending) totals[weekday(entry.date)] += ownShare(entry);
  return totals.map((paise, index) => (days[index] ? wholeRupees(paise / days[index]) : 0));
}

/** Categories that moved against the three months before, compared up to the same day. The largest change first. */
export function changes(book, month, today) {
  const until = month === monthOf(today) ? dayOf(today) : 31;
  const upTo = (name) => {
    const totals = {};
    for (const entry of book.month(name).items) if (entry.kind === 'out' && dayOf(entry.date) <= until) totals[entry.category] = (totals[entry.category] ?? 0) + ownShare(entry);
    return totals;
  };
  const earlier = [-1, -2, -3].map((back) => addMonths(month, back)).filter((name) => book.month(name).items.length).map(upTo);
  if (!earlier.length) return [];
  const now = upTo(month);
  return [...new Set([now, ...earlier].flatMap(Object.keys))].map((category) => {
    const usual = wholeRupees(sum(earlier.map((totals) => totals[category] ?? 0)) / earlier.length);
    return { category, spent: now[category] ?? 0, usual, difference: (now[category] ?? 0) - usual };
  }).filter((one) => Math.abs(one.difference) >= 10000).sort((a, b) => Math.abs(b.difference) - Math.abs(a.difference));
}

/** Payments that came back in three months in a row with about the same amount on about the same day. */
export function repeating(book, today) {
  const payees = new Map();
  for (const entry of book.items) {
    if (entry.kind !== 'out' || entry.bill || entry.date < addDays(today, -125)) continue;
    const key = entry.upi || entry.merchant.toLowerCase();
    payees.set(key, [...(payees.get(key) ?? []), entry]);
  }
  const found = [];
  for (const [key, entries] of payees) {
    const [latest] = entries, months = [...new Set(entries.map((entry) => monthOf(entry.date)))];
    const inARow = months.length >= 3 && months[2] === addMonths(months[0], -2);
    const middle = median(entries.map((entry) => entry.paise)), days = entries.map((entry) => dayOf(entry.date));
    if (!inARow || entries.length > months.length || entries.some((entry) => Math.abs(entry.paise - middle) > middle * 0.15)) continue;
    if (Math.max(...days) - Math.min(...days) > 6 || daysBetween(latest.date, today) > 40 || book.ignored.includes(key)) continue;
    if (book.bills.some((bill) => bill.merchant.toLowerCase() === latest.merchant.toLowerCase() || (bill.upi && bill.upi === latest.upi))) continue;
    found.push({ key, merchant: latest.merchant, category: latest.category, upi: latest.upi, method: latest.method, paise: latest.paise, kind: 'out', every: 'month', anchor: latest.date, next: dayInMonth(addMonths(monthOf(latest.date), 1), dayOf(latest.date)) });
  }
  return found;
}

/** Entries that hold every word, and fit the chosen category, kind and way of paying. */
export function search(items, { text = '', category = '', kind = '', method = '', person = '' }) {
  const words = text.toLowerCase().replace(/[₹,]/g, '').split(/\s+/).filter(Boolean);
  return items.filter((entry) => {
    if ((kind && entry.kind !== kind) || (category && entry.category !== category) || (method && entry.method !== method)) return false;
    const names = [...entry.split.map((part) => part.name), entry.owed];
    if (person && !names.some((name) => name.toLowerCase() === person.toLowerCase())) return false;
    const all = [entry.merchant, entry.note, entry.upi, entry.category, entry.method, entry.ref, entry.date, (entry.paise / 100).toFixed(2), ...names].join(' ').toLowerCase();
    return words.every((word) => all.includes(word));
  });
}
