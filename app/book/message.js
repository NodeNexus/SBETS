/** Read the text of a bank message: how much, to whom, when, and the reference number. Nothing leaves the phone. */
import { addDays, isoDate, readDate } from './dates.js';
import { parseAmount } from './money.js';

const DONE = /\b(debited|spent|withdrawn|sent rs|sent inr|deposited)\b/i;
/** Messages about money that did not move: codes, offers, reminders, failed payments and card bills you paid yourself. */
const NOT_A_PAYMENT = [
  /\b(otp|one[- ]?time password|passcode|verification code)\b/i, /\breward points\b/i, /\bup ?to (rs|inr|₹)/i, /\bconvert (rs|inr|₹)/i,
  /\b(will be|to be|shall be) (debited|deducted|charged|credited)\b/i, /\b(declined|failed|unsuccessful|insufficient)\b/i, /\b(has|have) requested\b|\brequest(ed)? (for|of) (rs|inr|₹)/i,
  /\bstatement\b/i, /\b(payment|pymt)\b.{0,80}\b(received|credited)\b.{0,60}\bcredit ?card\b/i,
];
const REMINDER = /\b(payment|bill|amt|amount|minimum|min)\b.{0,120}\bdue\b/i;
const OUT = /\b(debited|sent|paid|spent|withdrawn|withdrawal|dr|purchase|used at|using \w+ debit card|transaction (?:number|of)|payment successful)\b/i;
const IN = /\b(credited|received|deposited|refund(?:ed)?|reversed|cr)\b/i;
const MONEY = /(?:₹|\binr\b|\brs\b\.?|\brs(?=\d))\s*:?\s*([\d,]*\d(?:\.\d{1,2})?)/gi;
const OTHER_MONEY = /\b(usd|eur|gbp|aed|sgd|jpy|aud|cad|thb|chf)\s*[\d,]+/i;
/** A name ends where the message goes on with a date, a reference or the next sentence. */
const END = String.raw`(?=\s*(?:[.,;(](?:\s|$)|\n|$|\bon\b|\bref|\brrn\b|\bvia\b|\bthru\b|\bupi\b|\bfrom\b|\bwith\b|\bfor (?:rs|inr)\b|\bhas been\b|\brefunded\b|\d{1,2}[-/]\d{1,2}[-/]\d{2}|\d{1,2}-?[a-z]{3}-?\d{2}))`;
const NAME = String.raw`([a-z0-9][^\n;(]{1,60}?)`;
const names = (starts) => new RegExp(String.raw`(?:${starts})\s*[:.]*\s*${NAME}${END}`, 'gi');
const NOT_A_NAME = /^(your|you|a\/?c\b|acct|account|block|report|dispute|call|sms|cancel|pay|the|an?\b|\d{5,}|\d+$|[x*]+\d|using|mobile|this|avl|bal)/i;

/** ALL CAPITALS read badly in a list, so they become normal words. KFC and PVR stay as they are. */
export function tidyName(name) {
  const clean = name.replace(/^(upi[_-])/i, '').replace(/^[^\p{L}\p{N}]+|[\s.,*_-]+$/gu, '').replace(/\s+0{2,}$/, '').replace(/[\s,]+(pvt\.?|private)?\s*(ltd|limited)\.?$/i, '').replace(/\s+/g, ' ').trim();
  return clean === clean.toUpperCase() ? clean.replace(/\p{L}+/gu, (word) => (/[AEIOUY]/.test(word) ? word[0] + word.slice(1).toLowerCase() : word)) : clean;
}

function findDate(text, today) {
  for (const found of text.matchAll(/(?<![\d*x])(\d{4}[-/:]\d{1,2}[-/:]\d{1,2}|\d{1,2}[-/.]\d{1,2}[-/.](?:\d{4}|\d{2})(?!\d)|\d{1,2}[-\s]?[a-z]{3}[-\s]?(?:\d{4}|\d{2})(?!\d))/gi)) {
    const date = readDate(found[0]);
    if (date && date <= addDays(today, 1)) return { date, time: findTime(text.slice(found.index + found[0].length)) };
  }
  // "20DEC" without a year belongs to the last twelve months.
  const short = text.match(/\b(\d{1,2})(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)\b/i);
  if (short) {
    const year = Number(today.slice(0, 4)), at = (one) => readDate(`${short[1]}-${short[2]}-${one}`);
    const date = at(year) && at(year) <= today ? at(year) : at(year - 1);
    if (date) return { date, time: findTime(text.slice(short.index + short[0].length)) };
  }
  return { date: today, time: '' };
}

function findTime(rest) {
  const found = rest.match(/^[\s,:]*(?:at\s+)?(\d{1,2})[:.](\d{2})(?:[:.]\d{2})?\s*(am|pm)?/i);
  if (!found) return '';
  let hour = Number(found[1]);
  if (/pm/i.test(found[3] ?? '') && hour < 12) hour += 12;
  if (/am/i.test(found[3] ?? '') && hour === 12) hour = 0;
  return hour < 24 && Number(found[2]) < 60 ? `${String(hour).padStart(2, '0')}:${found[2]}` : '';
}

function findPayee(text, kind) {
  const fixed = [/\bUPI\/(?:P2[AMP]|DR|CR)\/\d{6,}\/([^/\n]+)/i, /\bUPI-\d{9,}-([^.\n]+)/i, /;\s*([^;\n]+?)\s+credited\b/i, /\binfo:?\s*(?:ACH|NACH)\*([^.\n]+)/i, /\bNEFT(?: cr)?-\w+-([^-.\n]+)/i];
  for (const pattern of fixed) { const found = text.match(pattern); if (found) return found[1]; }
  const starts = kind === 'in' ? ['\\bfrom\\b', '\\bby\\b', '\\bfor\\b'] : ['\\btrf to\\b', '\\btowards\\b', '\\bto\\b', '\\bat\\b', '@', '\\bon\\b'];
  for (const start of starts) {
    for (const found of text.matchAll(names(start))) {
      const name = found[1].trim();
      if (!NOT_A_NAME.test(name) && !/@\w/.test(name) && !readDate(name) && /[a-z]{2}/i.test(name) && !/\b(bank|card|imps|neft)\b.*\b(a\/?c|ac|card|x+\d|ref)\b/i.test(name)) return name;
    }
  }
  return '';
}

/** Returns an entry without a category, or null when the text is not a finished payment in rupees. */
export function readMessage(raw, today = isoDate()) {
  const text = String(raw ?? '').replace(/\r/g, '').replace(/[ \t]+/g, ' ').trim();
  if (NOT_A_PAYMENT.some((pattern) => pattern.test(text)) || (REMINDER.test(text) && !DONE.test(text))) return null;
  const out = text.search(OUT), into = text.search(IN);
  if (out < 0 && into < 0) return null;
  const kind = into >= 0 && (out < 0 || into < out) ? 'in' : 'out';

  const amounts = [...text.matchAll(MONEY)].filter((found) => !/(bal|balance|limit|lmt|due)\b[^\d\n]{0,14}$/i.test(text.slice(0, found.index)));
  const plain = text.match(/\b(?:debited|credited|sent|paid)\s+(?:by|with|for|of)?\s*([\d,]*\d(?:\.\d{1,2})?)(?![\d/-])/i);
  const foreign = text.search(OTHER_MONEY);
  if (foreign >= 0 && (!amounts.length || foreign < amounts[0].index)) return null;
  const paise = parseAmount(amounts[0]?.[1] ?? plain?.[1]);
  if (!paise) return null;

  const upi = text.match(/(?<![\w.-])([\w.-]{2,100}@[a-z][a-z0-9]{1,40})(?![\w-]|\.[a-z])/i)?.[1].toLowerCase() ?? '';
  const ref = text.match(/\bUPI\/\w+\/(\d{9,16})/i)?.[1] ?? text.match(/\bUPI-(\d{9,16})/i)?.[1] ?? text.match(/(?:\bref(?:erence)?\.?\s*(?:no|id|number)?|\brrn|\butr|\bupi(?: ref)?(?: no)?)\.?\s*[:#-]?\s*(\d{9,16})\b/i)?.[1] ?? '';
  const card = /\bcard\b/i.test(text) && !/\ba\/c\b.*\bupi\b/is.test(text), cash = /\b(atm|cash wdl|withdrawn)\b/i.test(text);
  const found = tidyName(findPayee(text, kind));
  const merchant = found || upi || (cash ? 'Cash from the ATM' : kind === 'in' ? 'Money received' : card ? 'Card payment' : 'Bank payment');
  const method = card ? 'Card' : /\b(upi|vpa)\b/i.test(text) || upi ? 'UPI' : 'Bank';
  return { ...findDate(text, today), merchant: merchant.slice(0, 80), paise, kind, upi, ref, method, note: '' };
}

/** Several messages pasted together, with empty lines between them. */
export function readMessages(raw, today = isoDate()) {
  const whole = readMessage(raw, today), parts = String(raw ?? '').split(/\n\s*\n/).map((part) => readMessage(part, today)).filter(Boolean);
  return parts.length > 1 ? parts : whole ? [whole] : parts;
}

