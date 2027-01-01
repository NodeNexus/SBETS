/** Dates are text such as 2026-02-28 and months are 2026-02, always in the local time of the phone. */
const two = (number) => String(number).padStart(2, '0');

/** The local date as YYYY-MM-DD. toISOString() would give yesterday before 5:30 in India. */
export const isoDate = (date = new Date()) => `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;
export const isoTime = (date = new Date()) => `${two(date.getHours())}:${two(date.getMinutes())}`;

export function isRealDate(text) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return false;
  const [year, month, day] = text.split('-').map(Number);
  const date = new Date(year, month - 1, day);
  return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day;
}

export const monthOf = (iso) => iso.slice(0, 7);
export const dayOf = (iso) => Number(iso.slice(8, 10));

export function toDate(iso) {
  const [year, month, day = 1] = iso.split('-').map(Number);
  return new Date(year, month - 1, day);
}

export function addDays(iso, days) {
  const date = toDate(iso);
  date.setDate(date.getDate() + days);
  return isoDate(date);
}

export function addMonths(month, count) {
  const date = toDate(month);
  return monthOf(isoDate(new Date(date.getFullYear(), date.getMonth() + count, 1)));
}

export const daysIn = (month) => { const date = toDate(month); return new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate(); };

/** The day in that month, or its last day when the month is too short: the 31st becomes 28 February. */
export const dayInMonth = (month, day) => `${month}-${two(Math.min(day, daysIn(month)))}`;

/** Whole days from one date to the other. Counted in UTC so a clock change cannot lose an hour. */
export function daysBetween(from, to) {
  const utc = (iso) => { const [year, month, day] = iso.split('-').map(Number); return Date.UTC(year, month - 1, day); };
  return Math.round((utc(to) - utc(from)) / 864e5);
}

/** 0 is Monday. */
export const weekday = (iso) => (toDate(iso).getDay() + 6) % 7;
export const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

export const monthName = (month, style = 'long') => toDate(month).toLocaleDateString('en-IN', style === 'short' ? { month: 'short' } : { month: 'long', year: 'numeric' });

/** "Today", "Yesterday", "Tomorrow", or "Mon, 4 Jan". The year shows when it is another one. */
export function dayName(iso, today = isoDate()) {
  const away = daysBetween(today, iso);
  if (away === 0) return 'Today';
  if (away === -1) return 'Yesterday';
  if (away === 1) return 'Tomorrow';
  const date = toDate(iso);
  const text = `${WEEKDAYS[weekday(iso)]}, ${date.getDate()} ${date.toLocaleDateString('en-IN', { month: 'short' })}`;
  return iso.slice(0, 4) === today.slice(0, 4) ? text : `${text} ${iso.slice(0, 4)}`;
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

/** Read a date the way Indian banks write it: 02-01-27, 02/01/2027, 2 Jan 27, 02Jan27, 2027-01-02. Returns null otherwise. */
export function readDate(text) {
  const clean = String(text ?? '').trim();
  let year, month, day;
  let found = clean.match(/^(\d{4})[-/.:](\d{1,2})[-/.:](\d{1,2})/);
  if (found) [, year, month, day] = found;
  else if ((found = clean.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4}|\d{2})(?!\d)/))) [, day, month, year] = found;
  else if ((found = clean.match(/^(\d{1,2})[-/\s]?([a-z]{3})[a-z]*[-/\s,]*(\d{4}|\d{2})(?!\d)/i))) {
    [, day, month, year] = found;
    month = MONTHS.indexOf(month.toLowerCase()) + 1;
  } else return null;
  const iso = `${String(year).length === 2 ? `20${year}` : year}-${two(Number(month))}-${two(Number(day))}`;
  return isRealDate(iso) ? iso : null;
}
