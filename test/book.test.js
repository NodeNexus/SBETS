import assert from 'node:assert/strict';
import { test } from 'node:test';
import { expected, nextAfter, dueSoon, dueText } from '../book/bills.js';
import { parseCsv } from '../book/csv.js';
import { addDays, addMonths, dayInMonth, dayName, daysBetween, isRealDate, isoDate, readDate, weekday } from '../book/dates.js';
import { changes, monthSeries, repeating, runningTotal, search, since, topPayees, weekdayAverages } from '../book/insights.js';
import { Ledger, ownShare } from '../book/ledger.js';
import { calculate, compactAmount, formatAmount, parseAmount, shareOut } from '../book/money.js';
import { balances, knownPeople, settle } from '../book/people.js';
import { againstLastMonth, monthPlan, notices, suggestLimit } from '../book/plan.js';

class Memory { data = {}; getItem(key) { return this.data[key] ?? null; } setItem(key, value) { this.data[key] = value; } }
const newBook = () => new Ledger(new Memory());
const reload = (book) => new Ledger(book.storage);
const tea = { merchant: 'Tea stall', category: 'Food', paise: 3000, date: '2026-02-04' };

test('amounts are read exactly', () => {
  for (const [text, paise] of [['120', 12000], ['99.5', 9950], ['₹1,23,456.78', 12345678], ['0.29', 29], ['1.15', 115], [' 5 ', 500]]) assert.equal(parseAmount(text), paise, text);
  for (const text of ['', '0', '-5', '1.234', 'abc', '1e5', 'Infinity', '9999999999999', null, undefined]) assert.equal(parseAmount(text), null, String(text));
  assert.equal(formatAmount(12345678), '₹1,23,456.78');
  assert.equal(formatAmount(5000), '₹50');
  assert.equal(formatAmount(-12345), '−₹123.45');
  assert.deepEqual([95000, 1240000, 12000000, 3.4e9].map(compactAmount), ['₹950', '₹12.4K', '₹1.2L', '₹3.4Cr']);
});

test('the amount field can add up', () => {
  for (const [text, paise] of [['120+45*2', 21000], ['1,200 + 50', 125000], ['100/3', 3333], ['50 × 3 − 20', 13000], ['120+', 12000], ['0.1+0.2', 30], ['99.5', 9950]]) assert.equal(calculate(text), paise, text);
  for (const text of ['10-20', '5--3', '(2)', '1/0', '+', '', 'alert(1)']) assert.equal(calculate(text), null, text);
  assert.deepEqual(shareOut(10000, 3), [3334, 3333, 3333]);
  assert.deepEqual(shareOut(2, 4), [1, 1, 0, 0]);
});

test('dates', () => {
  assert.equal(isoDate(new Date(2026, 0, 5, 1, 0)), '2026-01-05');
  assert.ok(isRealDate('2024-02-29'));
  for (const text of ['2026-02-29', '2026-13-01', '2026-1-1', '', 'today']) assert.ok(!isRealDate(text), text);
  assert.deepEqual([addDays('2026-02-28', 1), addDays('2026-01-01', -1), addMonths('2026-12', 1), dayInMonth('2027-02', 31)], ['2026-03-01', '2025-12-31', '2027-01', '2027-02-28']);
  assert.equal(daysBetween('2026-12-30', '2027-01-02'), 3);
  assert.equal(weekday('2027-01-04'), 0);
  assert.deepEqual(['2027-01-02', '2027-01-01', '2027-01-03', '2026-12-28'].map((date) => dayName(date, '2027-01-02')), ['Today', 'Yesterday', 'Tomorrow', 'Mon, 28 Dec 2026']);
  for (const text of ['02-01-27', '02/01/2027', '2 Jan 27', '02Jan27', '2027-01-02', '02-JAN-2027', '2027:01:02 10:15']) assert.equal(readDate(text), '2027-01-02', text);
  for (const text of ['31-02-27', 'Jan 2', '', '1/2']) assert.equal(readDate(text), null, text);
});

test('entries survive a reload', () => {
  const book = newBook();
  const { id } = book.put(tea);
  const again = reload(book);
  assert.deepEqual(again.items, book.items);
  again.put({ ...again.items[0], paise: 4000 });
  assert.deepEqual(reload(book).items.map((entry) => entry.paise), [4000]);
  assert.equal(again.remove(id).merchant, 'Tea stall');
  assert.equal(reload(book).items.length, 0);
});

test('a book written by SBETS 2 opens without losing anything', () => {
  const memory = new Memory();
  memory.setItem('sbets-ledger', JSON.stringify({ items: [{ id: 'a', date: '2026-02-04', merchant: 'Tea stall', category: 'Food', paise: 3000, note: 'Two cups', upi: 'tea@okaxis' }, { id: 'b', date: '2026-02-05', merchant: 'Cinema', category: 'Entertainment', paise: 36000, note: '', upi: '' }], budgets: { Food: 350000 }, learned: { 'tea@okaxis': 'Food', ramesh: 'Health' } }));
  const book = new Ledger(memory);
  assert.deepEqual(book.items.map(({ id, kind, method, merchant, note }) => ({ id, kind, method, merchant, note })), [{ id: 'b', kind: 'out', method: '', merchant: 'Cinema', note: '' }, { id: 'a', kind: 'out', method: 'UPI', merchant: 'Tea stall', note: 'Two cups' }]);
  assert.deepEqual(book.budgets, { Food: 350000 });
  assert.equal(book.suggestCategory('Ramesh'), 'Health');
  assert.equal(book.month('2026-02').spent, 39000);
});

test('damaged storage does not crash the app', () => {
  for (const text of ['{', 'null', '[]', '5', '{"items":5}', '{"items":[null,{"paise":"x"},{"paise":-1}],"budgets":7,"learned":3,"bills":{},"own":[null],"me":4}']) {
    const memory = new Memory();
    memory.setItem('sbets-ledger', text);
    const book = new Ledger(memory);
    assert.equal(book.items.length, 0, text);
    assert.ok(book.put(tea), text);
  }
});

test('the app hears about a full storage', () => {
  const book = new Ledger({ getItem: () => null, setItem() { throw new Error('QuotaExceededError'); } });
  book.put(tea);
  assert.equal(book.full, true);
  assert.equal(book.items.length, 1);
});

test('bad entries are refused', () => {
  const book = newBook();
  for (const change of [{ merchant: ' ' }, { paise: 0 }, { paise: 1.5 }, { paise: NaN }, { paise: 1e12 }, { date: '2026-02-30' }]) assert.equal(book.put({ ...tea, ...change }), null);
  assert.equal(book.items.length, 0);
  assert.equal(book.put({ ...tea, method: 'Magic', time: '25:00', category: '' }).category, 'Other');
  assert.deepEqual([book.items[0].method, book.items[0].time], ['', '']);
});

test('month and day totals keep spending and income apart', () => {
  const book = newBook();
  book.put(tea);
  book.put({ ...tea, date: '2026-02-28', category: 'Bills', paise: 100 });
  book.put({ ...tea, date: '2026-03-01' });
  book.put({ ...tea, merchant: 'Employer', kind: 'in', category: 'Salary', paise: 5000000 });
  const february = book.month('2026-02');
  assert.deepEqual([february.spent, february.received], [3100, 5000000]);
  assert.deepEqual([february.byCategory, february.incomeByCategory], [{ Food: 3000, Bills: 100 }, { Salary: 5000000 }]);
  const days = book.days('2026-02');
  assert.deepEqual([days.length, days[3], days[27], days[0]], [28, 3000, 100, 0]);
  assert.equal(book.firstMonth(), '2026-02');
});

test('it remembers the category you chose', () => {
  const book = newBook();
  assert.equal(book.suggestCategory('Uber India'), 'Transport');
  assert.equal(book.suggestCategory('Ramesh'), 'Other');
  book.put({ ...tea, merchant: 'Ramesh', upi: 'ramesh@okaxis', category: 'Health' });
  assert.equal(book.suggestCategory('Another name', 'RAMESH@okaxis'), 'Health');
  for (const name of ['constructor', '__proto__', 'toString']) assert.equal(book.suggestCategory(name), 'Other');
  book.put({ ...tea, merchant: 'Ramesh', kind: 'in', category: 'Gift' });
  assert.equal(book.suggestCategory('ramesh', '', 'in'), 'Gift');
  for (const [name, category] of [['Sai Kirana Store', 'Groceries'], ['HP Petrol Pump', 'Fuel'], ['Cafe Coffee Day', 'Food'], ['IRCTC', 'Travel'], ['Apollo Pharmacy', 'Health'], ['Amazon', 'Shopping']]) assert.equal(book.suggestCategory(name), category, name);
});

test('your own categories', () => {
  const book = newBook();
  assert.ok(book.addCategory('Pets', 'paw-print'));
  assert.equal(book.addCategory(' pets ', 'tag'), false);
  assert.equal(book.addCategory('Food', 'tag'), false);
  book.put({ ...tea, category: 'Pets' });
  const names = reload(book).categories().map((one) => one.name);
  assert.deepEqual(names.slice(-2), ['Pets', 'Other']);
  assert.equal(book.iconOf('Pets'), 'paw-print');
  book.dropCategory('Pets');
  book.dropCategory('Fuel');
  assert.ok(!book.categories().some((one) => ['Pets', 'Fuel'].includes(one.name)));
  assert.equal(book.suggestCategory('Petrol pump'), 'Other');
  assert.equal(reload(book).items[0].category, 'Pets');
  book.showCategory('Fuel');
  assert.ok(book.categories().some((one) => one.name === 'Fuel'));
});

test('suggested names come from earlier entries', () => {
  const book = newBook();
  for (const [merchant, times] of [['Tea stall', 3], ['Team lunch', 1], ['Bookshop', 2]]) for (let day = 1; day <= times; day += 1) book.put({ ...tea, merchant, date: `2026-02-0${day}` });
  assert.deepEqual(book.suggestPayees('tea').map((one) => [one.merchant, one.times]), [['Tea stall', 3], ['Team lunch', 1]]);
  assert.deepEqual(book.suggestPayees('tea stall'), []);
  assert.equal(book.suggestPayees('').length, 3);
});

test('split payments count only your share', () => {
  const book = newBook();
  const dinner = book.put({ ...tea, merchant: 'Dinner', paise: 120000, split: [{ name: 'Asha', paise: 40000 }, { name: 'Ravi', paise: 40000, paid: '2026-02-05' }] });
  assert.equal(ownShare(dinner), 40000);
  assert.equal(book.month('2026-02').spent, 40000);
  book.put({ ...tea, merchant: 'Cab', paise: 15000, owed: 'asha' });
  assert.deepEqual(balances(book.items).map(({ name, paise }) => [name, paise]), [['Asha', 25000]].map(([name, paise]) => [book.items[0].owed === 'asha' ? 'asha' : name, paise]));
  const before = settle(book, 'ASHA', '2026-02-06');
  assert.equal(before.length, 2);
  assert.deepEqual(balances(reload(book).items), []);
  for (const entry of before) book.put(entry);
  assert.equal(balances(book.items)[0].paise, 25000);
  assert.deepEqual(knownPeople(book.items).map((name) => name.toLowerCase()).sort(), ['asha', 'ravi']);
  assert.deepEqual(book.put({ ...tea, split: [{ name: 'Asha', paise: 99999999 }] }).split, []);
});

test('bills move to their next date', () => {
  const rent = { every: 'month', anchor: '2026-01-31' };
  assert.deepEqual(['2026-01-31', '2026-02-28', '2026-03-31'].map((date) => nextAfter(rent, date)), ['2026-02-28', '2026-03-31', '2026-04-30']);
  assert.equal(nextAfter({ every: 'week', anchor: '2026-01-05' }, '2026-03-01'), '2026-03-02');
  assert.equal(nextAfter({ every: 'quarter', anchor: '2025-11-30' }, '2025-11-30'), '2026-02-28');
  assert.equal(nextAfter({ every: 'year', anchor: '2024-02-29' }, '2026-03-01'), '2027-02-28');
  assert.equal(nextAfter({ every: 'month', anchor: '2020-01-15' }, '2026-06-15'), '2026-07-15');
  assert.deepEqual([0, 1, 4, -1, -9].map(dueText), ['Due today', 'Due tomorrow', 'Due in 4 days', 'Due yesterday', '9 days late']);
});

test('paying, skipping and automatic bills', () => {
  const book = newBook();
  const rent = book.putBill({ merchant: 'Landlord', category: 'Rent', paise: 1200000, every: 'month', anchor: '2026-01-05', next: '2026-01-05' });
  const salary = book.putBill({ merchant: 'Employer', category: 'Salary', kind: 'in', paise: 5000000, every: 'month', anchor: '2025-12-31', next: '2025-12-31', auto: true });
  assert.equal(book.putBill({ merchant: 'X', paise: 1, next: '2026-01-05', every: 'moon' }), null);
  assert.deepEqual(dueSoon(book.bills, '2026-01-03').map(({ bill, days }) => [bill.id, days]), [[rent.id, 2]]);
  assert.deepEqual(expected(book.bills, '2026-02-28').map(({ date }) => date), ['2025-12-31', '2026-01-05', '2026-01-31', '2026-02-05', '2026-02-28']);
  const paid = book.payBill(rent.id, { date: '2026-01-06' });
  assert.deepEqual([paid.date, paid.paise, paid.bill, book.bills.find((bill) => bill.id === rent.id).next], ['2026-01-06', 1200000, rent.id, '2026-02-05']);
  assert.deepEqual(book.runAutomatic('2026-03-01').map((entry) => entry.date), ['2025-12-31', '2026-01-31', '2026-02-28']);
  assert.deepEqual(book.runAutomatic('2026-03-01'), []);
  assert.equal(reload(book).bills.find((bill) => bill.id === salary.id).next, '2026-03-31');
  book.skipBill(rent.id);
  assert.equal(book.bills.find((bill) => bill.id === rent.id).next, '2026-03-05');
  assert.equal(book.removeBill(rent.id).merchant, 'Landlord');
});

test('the plan keeps money aside for bills that are still open', () => {
  const book = newBook();
  book.setLimit(3000000);
  book.putBill({ merchant: 'Landlord', category: 'Rent', paise: 1200000, every: 'month', anchor: '2026-01-25', next: '2026-01-25' });
  for (let day = 1; day <= 10; day += 1) book.put({ ...tea, date: `2026-01-${String(day).padStart(2, '0')}`, paise: 50000 });
  const plan = monthPlan(book, '2026-01', '2026-01-10');
  assert.deepEqual([plan.spent, plan.reserved, plan.left, plan.daysLeft], [500000, 1200000, 2500000, 22]);
  assert.equal(plan.perDay, 61300, 'whole rupees, rounded down');
  assert.equal(plan.leftToday, plan.perDay - 50000);
  assert.equal(plan.endsNear, 500000 + 1200000 + 50000 * 21);
  const closed = monthPlan(book, '2025-12', '2026-01-10');
  assert.deepEqual([closed.daysLeft, closed.perDay, closed.endsNear], [0, null, null]);
});

test('notices warn about limits and unusual payments', () => {
  const book = newBook();
  for (let day = 1; day <= 6; day += 1) book.put({ ...tea, date: `2026-02-0${day}`, paise: 20000 });
  assert.deepEqual(notices(book, '2026-02', '2026-02-07'), []);
  book.setBudget('Food', 140000);
  assert.deepEqual(notices(book, '2026-02', '2026-02-07'), [{ kind: 'near', category: 'Food', text: 'Food: ₹1,200 of ₹1,400 used' }]);
  book.put({ ...tea, merchant: 'Wedding', paise: 100000 });
  const found = notices(book, '2026-02', '2026-02-07');
  assert.deepEqual(found.map((one) => one.kind), ['over', 'spike']);
  assert.equal(found[1].text, '₹1,000 at Wedding is 5 times your usual Food payment');
  book.setLimit(200000);
  assert.match(notices(book, '2026-02', '2026-02-07')[0].text, /^You are ₹200 over your limit for February 2026/);
  book.setLimit(300000);
  assert.match(notices(book, '2026-02', '2026-02-07').find((one) => /pace/.test(one.text)).text, /^At this pace the month ends near ₹[\d,]+, over your limit of ₹3,000\.$/);
});

test('comparing with the month before stops at the same day', () => {
  const book = newBook();
  assert.equal(againstLastMonth(book, '2026-02', '2026-02-10'), null);
  book.put({ ...tea, date: '2026-01-05', paise: 10000 });
  book.put({ ...tea, date: '2026-01-25', paise: 90000 });
  book.put({ ...tea, date: '2026-02-09', paise: 4000 });
  assert.equal(againstLastMonth(book, '2026-02', '2026-02-10').difference, -6000);
  assert.equal(againstLastMonth(book, '2026-02', '2026-03-10').difference, 4000 - 100000);
  assert.equal(suggestLimit(book, '2026-02-10'), 100000);
});

test('insights', () => {
  const book = newBook();
  for (const [date, paise, merchant, category] of [['2026-01-05', 10000, 'Cafe', 'Food'], ['2026-02-02', 20000, 'Cafe', 'Food'], ['2026-02-03', 30000, 'Bus', 'Transport'], ['2026-02-09', 40000, 'cafe', 'Food']]) book.put({ date, paise, merchant, category });
  assert.deepEqual(monthSeries(book, '2026-02', 3).map((one) => one.spent), [0, 10000, 90000]);
  assert.deepEqual(runningTotal(book, '2026-02', 4), [0, 20000, 50000, 50000]);
  assert.deepEqual(topPayees(book.items).map(({ merchant, paise, times }) => [merchant.toLowerCase(), paise, times]), [['cafe', 70000, 3], ['bus', 30000, 1]]);
  assert.deepEqual(changes(book, '2026-02', '2026-02-28').map(({ category, difference }) => [category, difference]), [['Food', 50000], ['Transport', 30000]]);
  assert.equal(since(book, '2026-02-09', 1).length, 3);
  const averages = weekdayAverages(book.items.filter((entry) => entry.date >= '2026-02-02'), '2026-02-15');
  assert.deepEqual(averages, [30000, 15000, 0, 0, 0, 0, 0]);
});

test('payments that repeat are found', () => {
  const book = newBook();
  for (const month of ['2026-01', '2026-02', '2026-03']) {
    book.put({ merchant: 'Netflix', category: 'Entertainment', paise: 19900, date: `${month}-12` });
    book.put({ merchant: 'Cafe', category: 'Food', paise: 5000, date: `${month}-03` });
    book.put({ merchant: 'Cafe', category: 'Food', paise: 25000, date: `${month}-20` });
  }
  const [netflix, ...rest] = repeating(book, '2026-03-20');
  assert.deepEqual([netflix.merchant, netflix.paise, netflix.next, rest.length], ['Netflix', 19900, '2026-04-12', 0]);
  book.putBill(netflix);
  assert.deepEqual(repeating(book, '2026-03-20'), []);
});

test('search looks at every field', () => {
  const book = newBook();
  book.put({ ...tea, note: 'with Asha', upi: 'chai@okaxis' });
  book.put({ ...tea, merchant: 'Employer', kind: 'in', category: 'Salary', paise: 5000000, method: 'Bank' });
  const names = (filter) => search(book.items, filter).map((entry) => entry.merchant);
  assert.deepEqual(names({ text: 'asha tea' }), ['Tea stall']);
  assert.deepEqual(names({ text: '₹50,000' }), ['Employer']);
  assert.deepEqual(names({ text: 'okaxis' }), ['Tea stall']);
  assert.deepEqual(names({ kind: 'in' }), ['Employer']);
  assert.deepEqual(names({ category: 'Food', method: 'UPI' }), ['Tea stall']);
  assert.deepEqual(names({ text: 'asha salary' }), []);
});

test('CSV goes out and comes back the same', () => {
  const book = newBook();
  book.put({ ...tea, merchant: 'A "quoted", shop\nline two', note: '=1+1' });
  book.put({ ...tea, merchant: 'चाय', paise: 12345, upi: 'chai@upi', time: '18:30', ref: '700212345678' });
  book.put({ ...tea, merchant: 'Dinner', paise: 90000, split: [{ name: 'Asha K', paise: 30000 }, { name: 'Ravi', paise: 30000, paid: '2026-02-05' }] });
  book.put({ ...tea, merchant: 'Cab', paise: 15000, owed: 'Asha K', settled: '2026-02-07' });
  book.put({ ...tea, merchant: 'Employer', kind: 'in', category: 'Salary', method: 'Bank', paise: 777700 });
  const csv = book.toCsv();
  assert.ok(csv.includes("'=1+1"));
  const copy = newBook();
  assert.deepEqual(copy.importCsv(`\uFEFF${csv}`), { added: 5, skipped: 0 });
  const plain = (items) => items.map(({ id, ...rest }) => rest).sort((a, b) => a.paise - b.paise);
  assert.deepEqual(plain(copy.items), plain(book.items));
  assert.deepEqual(copy.importCsv(csv), { added: 0, skipped: 5 });
});

test('CSV from SBETS 2 and from elsewhere', () => {
  const book = newBook();
  assert.deepEqual(book.importCsv('Date,Merchant,Category,Amount,Note,UPI ID\r\n2026-02-04,Tea stall,Food,30.00,,tea@okaxis'), { added: 1, skipped: 0 });
  assert.deepEqual(book.importCsv('Merchant;Amount;Date\nUber;150;2026-02-01\nBad;abc;2026-02-01\n\n'), { added: 1, skipped: 1 });
  assert.deepEqual(book.items.map((entry) => [entry.category, entry.method]), [['Food', 'UPI'], ['Transport', '']]);
  assert.throws(() => book.importCsv('a,b\n1,2'), /columns/);
  assert.throws(() => book.importCsv(''), /columns/);
  assert.deepEqual(parseCsv('a,"b ""c""",\r\nd,,e'), [['a', 'b "c"', ''], ['d', '', 'e']]);
});

test('a backup brings everything back', () => {
  const book = newBook();
  book.put({ ...tea, split: [{ name: 'Asha', paise: 1000 }] });
  book.putBill({ merchant: 'Landlord', category: 'Rent', paise: 1200000, every: 'month', anchor: '2026-01-05', next: '2026-01-05' });
  book.addCategory('Pets', 'paw-print');
  book.setLimit(2500000);
  book.setMe({ name: 'Test', upi: 'test@okaxis' });
  const file = book.toBackup();
  const copy = newBook();
  assert.deepEqual(copy.restore(file), { added: 1, skipped: 0 });
  assert.deepEqual(copy.toJson(), book.toJson());

  const other = newBook();
  other.put({ ...tea, merchant: 'Bookshop' });
  other.setLimit(100);
  assert.deepEqual(other.restore(file, true), { added: 1, skipped: 0 });
  assert.deepEqual([other.items.length, other.bills.length, other.limit, other.own.length], [2, 1, 100, 1]);
  assert.deepEqual(other.restore(file, true), { added: 0, skipped: 1 });
  for (const text of ['', '{}', '{"app":"SBETS"}', '[]', 'null', '{"app":"SBETS","book":{"items":5}}']) assert.throws(() => other.restore(text), /not an SBETS backup/, text);
  assert.equal(other.items.length, 2);
});
