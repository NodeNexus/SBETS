/** How the month is going: what is left, what is still to come, and where it will end. */
import { expected } from './bills.js';
import { addMonths, dayInMonth, dayOf, daysIn, monthName, monthOf } from './dates.js';
import { ownShare } from './ledger.js';
import { formatAmount, median } from './money.js';

const sum = (numbers) => numbers.reduce((total, number) => total + number, 0);

/** Spending of the days that are not rent or bills, with single very large days held back. */
function usualDay(book, month, days) {
  const totals = Array(days).fill(0);
  for (const entry of book.month(month).items) {
    if (entry.kind === 'out' && !entry.bill && !['Rent', 'Bills'].includes(entry.category) && dayOf(entry.date) <= days) totals[dayOf(entry.date) - 1] += ownShare(entry);
  }
  const most = 3 * median(totals.filter(Boolean));
  return sum(totals.map((paise) => Math.min(paise, most))) / days;
}

export function monthPlan(book, month, today) {
  const { spent, received, byCategory } = book.month(month);
  const current = month === monthOf(today), day = dayOf(today), limit = book.limit;
  const waiting = current ? expected(book.bills.filter((bill) => bill.kind === 'out'), dayInMonth(month, 31)) : [];
  const reserved = sum(waiting.map(({ bill }) => bill.paise));
  const daysLeft = current ? daysIn(month) - day + 1 : 0;
  const result = { spent, received, limit, current, waiting, reserved, daysLeft, left: limit ? limit - spent : null, perDay: null, leftToday: null, endsNear: null, byCategory };
  if (current && limit) {
    const spentToday = book.days(month)[day - 1];
    result.perDay = Math.max(0, Math.floor((limit - spent - reserved + spentToday) / daysLeft / 100) * 100);
    result.leftToday = result.perDay - spentToday;
  }
  if (current && day >= 5) result.endsNear = Math.round(spent + reserved + usualDay(book, month, day) * (daysLeft - 1));
  return result;
}

/** Spending compared with the month before, up to the same day. Null when there is nothing to compare with. */
export function againstLastMonth(book, month, today) {
  const before = addMonths(month, -1), until = month === monthOf(today) ? dayOf(today) : 31;
  const earlier = sum(book.days(before).slice(0, until));
  return earlier ? { before, earlier, difference: sum(book.days(month).slice(0, until)) - earlier, sameDay: month === monthOf(today) } : null;
}

/** Things worth knowing about the month, the urgent ones first. */
export function notices(book, month, today) {
  const { items, spent, byCategory } = book.month(month);
  const found = [];
  if (book.limit && spent > book.limit) found.push({ kind: 'over', text: `You are ${formatAmount(spent - book.limit)} over your limit for ${monthName(month)}.` });
  for (const [category, budget] of Object.entries(book.budgets)) {
    const used = byCategory[category] ?? 0;
    if (used >= budget * 0.8) found.push({ kind: used > budget ? 'over' : 'near', category, text: `${category}: ${formatAmount(used)} of ${formatAmount(budget)} used` });
  }
  const { endsNear } = monthPlan(book, month, today);
  if (book.limit && spent <= book.limit && endsNear > book.limit) found.push({ kind: 'near', text: `At this pace the month ends near ${formatAmount(Math.round(endsNear / 1e4) * 1e4)}, over your limit of ${formatAmount(book.limit)}.` });
  for (const entry of items) {
    if (entry.kind !== 'out' || entry.bill) continue;
    const others = book.items.filter((other) => other.kind === 'out' && other.category === entry.category && other.id !== entry.id).map(ownShare);
    const times = ownShare(entry) / median(others);
    if (others.length >= 5 && times >= 3 && ownShare(entry) >= 50000) found.push({ kind: 'spike', id: entry.id, text: `${formatAmount(ownShare(entry))} at ${entry.merchant} is ${Math.round(times)} times your usual ${entry.category} payment` });
  }
  return found.sort((a, b) => ['over', 'near', 'spike'].indexOf(a.kind) - ['over', 'near', 'spike'].indexOf(b.kind));
}

/** A limit to start with: the middle one of the last full months, rounded up to ₹500. */
export function suggestLimit(book, today) {
  const months = [-1, -2, -3].map((back) => book.month(addMonths(monthOf(today), back)).spent).filter(Boolean);
  return months.length ? Math.ceil(median(months) / 50000) * 50000 : 0;
}
