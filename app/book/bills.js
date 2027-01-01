/** Payments that come back: rent, recharges, subscriptions, a salary. */
import { addDays, addMonths, dayInMonth, dayOf, daysBetween, isoDate, monthOf } from './dates.js';

export const EVERY = { week: 'Every week', month: 'Every month', quarter: 'Every 3 months', year: 'Every year' };
const MONTHS = { month: 1, quarter: 3, year: 12 };

/** The date of payment number "count", counted from the first one. A bill on the 31st falls on the last day of short months. */
const payment = (bill, count) => (bill.every === 'week' ? addDays(bill.anchor, count * 7) : dayInMonth(addMonths(monthOf(bill.anchor), count * MONTHS[bill.every]), dayOf(bill.anchor)));

/** The first payment after that date. */
export function nextAfter(bill, date) {
  const step = bill.every === 'week' ? 7 : MONTHS[bill.every] * 30;
  let count = Math.max(0, Math.floor(daysBetween(bill.anchor, date) / step) - 2);
  while (payment(bill, count) <= date) count += 1;
  return payment(bill, count);
}

/** Every payment that is still open up to the last date, also the ones that are late. */
export function expected(bills, until) {
  const open = [];
  for (const bill of bills) for (let date = bill.next, times = 0; date <= until && times < 60; date = nextAfter(bill, date), times += 1) open.push({ bill, date });
  return open.sort((a, b) => a.date.localeCompare(b.date));
}

/** What is late or due within the next days, one line per bill. */
export const dueSoon = (bills, today = isoDate(), within = 5) => bills.filter((bill) => !bill.auto && bill.next <= addDays(today, within)).map((bill) => ({ bill, days: daysBetween(today, bill.next) })).sort((a, b) => a.days - b.days);

export function dueText(days) {
  if (days === 0) return 'Due today';
  if (days === 1) return 'Due tomorrow';
  return days > 0 ? `Due in ${days} days` : days === -1 ? 'Due yesterday' : `${-days} days late`;
}
