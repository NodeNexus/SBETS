import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Ledger, formatAmount, isRealDate, isoDate, parseAmount, parseCsv } from '../ledger.js';
import { buildUpi, parseUpi } from '../upi.js';

class Memory { data = {}; getItem(key) { return this.data[key] ?? null; } setItem(key, value) { this.data[key] = value; } }
const tea = { merchant: 'Tea stall', category: 'Food', paise: 3000, date: '2026-02-04' };

test('amounts are read exactly', () => {
  for (const [text, paise] of [['120', 12000], ['99.5', 9950], ['₹1,23,456.78', 12345678], ['0.29', 29], ['1.15', 115], [' 5 ', 500]]) assert.equal(parseAmount(text), paise, text);
  for (const text of ['', '0', '-5', '1.234', 'abc', '1e5', 'Infinity', '9999999999999', null, undefined]) assert.equal(parseAmount(text), null, String(text));
  assert.equal(formatAmount(12345678), '₹1,23,456.78');
  assert.equal(formatAmount(5000), '₹50');
});

test('dates', () => {
  assert.equal(isoDate(new Date(2026, 0, 5, 1, 0)), '2026-01-05');
  assert.ok(isRealDate('2024-02-29'));
  for (const text of ['2026-02-29', '2026-13-01', '2026-1-1', '', 'today']) assert.ok(!isRealDate(text), text);
});

test('entries survive a reload', () => {
  const memory = new Memory();
  const { id } = new Ledger(memory).put(tea);
  const reloaded = new Ledger(memory);
  assert.deepEqual(reloaded.items.map((item) => item.id), [id]);
  reloaded.put({ ...reloaded.items[0], paise: 4000 });
  assert.deepEqual(new Ledger(memory).items.map((item) => item.paise), [4000]);
  assert.equal(reloaded.remove(id).merchant, 'Tea stall');
  assert.equal(new Ledger(memory).items.length, 0);
});

test('damaged storage does not crash the app', () => {
  for (const text of ['{', 'null', '[]', '{"items":5}', '{"items":[{"paise":"x"}, null_]}', '{"items":[{"paise":-1}],"budgets":7,"learned":3}']) {
    const memory = new Memory(); memory.setItem('sbets-ledger', text);
    assert.equal(new Ledger(memory).items.length, 0, text);
  }
});

test('bad entries are refused', () => {
  const book = new Ledger(new Memory());
  for (const change of [{ merchant: ' ' }, { paise: 0 }, { paise: 1.5 }, { paise: NaN }, { date: '2026-02-30' }, { category: 'Gifts' }]) assert.equal(book.put({ ...tea, ...change }), null);
  assert.equal(book.items.length, 0);
});

test('month and day totals', () => {
  const book = new Ledger(new Memory());
  book.put(tea); book.put({ ...tea, date: '2026-02-28', category: 'Bills', paise: 100 }); book.put({ ...tea, date: '2026-03-01' });
  const february = book.month('2026-02');
  assert.equal(february.total, 3100);
  assert.deepEqual([february.byCategory.Food, february.byCategory.Bills], [3000, 100]);
  const days = book.days('2026-02');
  assert.equal(days.length, 28);
  assert.deepEqual([days[3], days[27], days[0]], [3000, 100, 0]);
});

test('it remembers the category you chose', () => {
  const book = new Ledger(new Memory());
  assert.equal(book.suggestCategory('Uber India'), 'Transport');
  assert.equal(book.suggestCategory('Ramesh'), 'Other');
  book.put({ ...tea, merchant: 'Ramesh', upi: 'ramesh@okaxis', category: 'Health' });
  assert.equal(book.suggestCategory('Another name', 'RAMESH@okaxis'), 'Health');
  assert.equal(book.suggestCategory('constructor'), 'Other');
});

test('budget and spike alerts', () => {
  const book = new Ledger(new Memory());
  for (let day = 1; day <= 6; day += 1) book.put({ ...tea, date: `2026-02-0${day}`, paise: 10000 });
  assert.deepEqual(book.alerts('2026-02'), []);
  book.setBudget('Food', 70000);
  assert.deepEqual(book.alerts('2026-02'), [{ kind: 'budget', over: false, text: 'Food: ₹600 of ₹700 used' }]);
  book.put({ ...tea, merchant: 'Wedding', paise: 50000 });
  const alerts = book.alerts('2026-02');
  assert.equal(alerts[0].over, true);
  assert.equal(alerts[1].text, '₹500 at Wedding is 5 times your usual Food payment');
  book.setBudget('Food', null);
  assert.equal(new Ledger(book.storage).budgets.Food, undefined);
});

test('CSV goes out and comes back the same', () => {
  const book = new Ledger(new Memory());
  book.put({ ...tea, merchant: 'A "quoted", shop\nline two', note: '=1+1' });
  book.put({ ...tea, merchant: 'चाय', paise: 12345, upi: 'chai@upi' });
  const csv = book.toCsv();
  assert.ok(csv.includes("'=1+1"));
  const copy = new Ledger(new Memory());
  assert.deepEqual(copy.importCsv(`\uFEFF${csv}`), { added: 2, skipped: 0 });
  const plain = (items) => items.map(({ id, ...rest }) => rest).sort((a, b) => a.paise - b.paise);
  assert.deepEqual(plain(copy.items), plain(book.items));
  assert.deepEqual(copy.importCsv(csv), { added: 0, skipped: 2 });
});

test('CSV from elsewhere', () => {
  const book = new Ledger(new Memory());
  assert.deepEqual(book.importCsv('Merchant,Amount,Date\nUber,150,2026-02-01\nBad,abc,2026-02-01\n\n'), { added: 1, skipped: 1 });
  assert.equal(book.items[0].category, 'Transport');
  assert.throws(() => book.importCsv('a,b\n1,2'), /columns/);
  assert.throws(() => book.importCsv(''), /columns/);
  assert.deepEqual(parseCsv('a,"b ""c""",\r\nd,,e'), [['a', 'b "c"', ''], ['d', '', 'e']]);
});

test('UPI codes', () => {
  assert.deepEqual(parseUpi('upi://pay?pa=shop@okaxis&pn=Tea%20Stall&am=30.00&cu=INR&tn=Chai'), { upi: 'shop@okaxis', merchant: 'Tea Stall', paise: 3000, note: 'Chai' });
  assert.deepEqual(parseUpi('UPI://PAY?pa=q123.abc-1@ybl'), { upi: 'q123.abc-1@ybl', merchant: 'q123.abc-1@ybl', paise: null, note: '' });
  assert.equal(parseUpi('upi:pay?pa=shop@okaxis').upi, 'shop@okaxis');
  for (const text of ['https://example.com?pa=shop@okaxis', 'upi://mandate?pa=shop@okaxis', 'upi://pay?pn=NoId', 'upi://pay?pa=not-an-id', 'upi://pay?pa=shop@okaxis&cu=USD', '000201010211', '', 'javascript:alert(1)']) assert.equal(parseUpi(text), null, text);
});

test('the payment link carries the same details', () => {
  const payment = { upi: 'shop@okaxis', merchant: 'Tea & Co', paise: 3050, note: 'Two cups' };
  assert.equal(buildUpi(payment), 'upi://pay?pa=shop@okaxis&pn=Tea%20%26%20Co&am=30.50&cu=INR&tn=Two%20cups');
  assert.deepEqual(parseUpi(buildUpi(payment)), payment);
});
