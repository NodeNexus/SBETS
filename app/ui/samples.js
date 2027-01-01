/** Entries to look around with. They carry their own ids, so one tap takes them all out again. */
import { addDays, addMonths, dayInMonth, dayOf, monthOf } from '../book/dates.js';
import { cleanBill, cleanEntry } from '../book/ledger.js';
import { storage } from './native.js';
import { book, say, today, view } from './store.js';

const MARK = 'sample-';
export const hasSamples = () => book.items.some((entry) => entry.id.startsWith(MARK));

/** merchant, category, rupees, method, every how many days, how much the amount moves */
const HABITS = [
  ['Anand Tea Stall', 'Food', 30, 'UPI', 2, 0.3], ['City Bus', 'Transport', 25, 'UPI', 2, 0.2], ['Hostel Mess', 'Food', 90, 'UPI', 3, 0.15], ['Shree Kirana', 'Groceries', 340, 'UPI', 5, 0.5],
  ['Auto', 'Transport', 80, 'Cash', 6, 0.4], ['Vegetable Market', 'Groceries', 160, 'Cash', 7, 0.4], ['Corner Cafe', 'Food', 220, 'UPI', 8, 0.5], ['HP Petrol Pump', 'Fuel', 500, 'UPI', 11, 0.1],
  ['City Chemist', 'Health', 185, 'UPI', 23, 0.6], ['Book World', 'Education', 420, 'Card', 27, 0.5], ['Star Cinema', 'Entertainment', 360, 'Card', 19, 0.3], ['Metro Mart', 'Shopping', 890, 'Card', 17, 0.6],
];

export function addSamples() {
  const now = today(), entries = [], start = `${addMonths(monthOf(now), -6)}-01`;
  let seed = 7, count = 0;
  const chance = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const add = (entry) => { count += 1; entries.push(cleanEntry({ id: `${MARK}${count}`, kind: 'out', ...entry })); };
  for (let date = start, day = 0; date <= now; date = addDays(date, 1), day += 1) {
    for (const [index, [merchant, category, rupees, method, every, moves]] of HABITS.entries()) {
      if ((day + index * 3) % every || chance() < 0.12) continue;
      add({ date, time: `${String(8 + ((index * 5 + day) % 13)).padStart(2, '0')}:${String(Math.floor(chance() * 60)).padStart(2, '0')}`, merchant, category, method, paise: Math.max(10, Math.round((rupees * (1 + (chance() - 0.5) * 2 * moves)) / 5) * 5) * 100 });
    }
  }
  for (let back = 6; back >= 0; back -= 1) {
    const month = addMonths(monthOf(now), -back), at = (day) => dayInMonth(month, day);
    for (const [day, merchant, category, rupees, method, kind] of [[1, 'Monthly stipend', 'Salary', 22000, 'Bank', 'in'], [3, 'Room rent', 'Rent', 5500, 'UPI', 'out'], [12, 'Mobile recharge', 'Bills', 299, 'UPI', 'out'], [18, 'Music app', 'Entertainment', 119, 'UPI', 'out']]) {
      if (at(day) <= now) add({ date: at(day), time: '10:05', merchant, category, paise: rupees * 100, method, kind });
    }
  }
  const recent = (days) => addDays(now, -Math.min(days, Math.max(0, dayOf(now) - 1)));
  add({ date: recent(1), time: '21:10', merchant: 'Dinner at Spice Route', category: 'Food', paise: 124000, method: 'UPI', note: 'Birthday', split: [{ name: 'Asha', paise: 31000 }, { name: 'Ravi', paise: 31000 }, { name: 'Meera', paise: 31000, paid: now }] });
  add({ date: recent(2), time: '19:40', merchant: 'Cab to the station', category: 'Transport', paise: 18000, owed: 'Ravi' });

  const before = { limit: book.limit, budgets: { ...book.budgets } };
  book.items = [...entries, ...book.items];
  const next = (day) => (dayInMonth(monthOf(now), day) >= now ? dayInMonth(monthOf(now), day) : dayInMonth(addMonths(monthOf(now), 1), day));
  const soon = addDays(now, 2);
  book.bills = [...book.bills, ...[
    { merchant: 'Room rent', category: 'Rent', paise: 550000, upi: 'rent@example', every: 'month', next: next(3) }, { merchant: 'Electricity', category: 'Bills', paise: 64000, every: 'month', next: soon },
    { merchant: 'Monthly stipend', category: 'Salary', paise: 2200000, kind: 'in', every: 'month', next: dayInMonth(addMonths(monthOf(now), 1), 1), auto: true },
  ].map((bill, index) => cleanBill({ id: `${MARK}bill-${index}`, kind: 'out', anchor: bill.next, ...bill }))];
  if (!before.limit) book.limit = 1800000;
  book.budgets = { Food: 350000, Groceries: 250000, Transport: 120000, ...before.budgets };
  try { storage.setItem('sbets-before-samples', JSON.stringify(before)); } catch { /* the samples still go away, only the limit stays */ }
  book.save();
  view.month = monthOf(now);
  say('Here are seven months of sample entries.');
}

export function dropSamples() {
  let before = null;
  try { before = JSON.parse(storage.getItem('sbets-before-samples')); } catch { /* keep the limit then */ }
  book.items = book.items.filter((entry) => !entry.id.startsWith(MARK));
  book.bills = book.bills.filter((bill) => !bill.id.startsWith(MARK));
  if (before) { book.limit = before.limit; book.budgets = before.budgets; }
  storage.removeItem('sbets-before-samples');
  book.save();
  say('The sample entries are gone.');
}
