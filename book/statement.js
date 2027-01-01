/** Read the CSV or text file a bank offers as "download statement". Every bank names its columns differently. */
import { parseCsv } from './csv.js';
import { readDate } from './dates.js';
import { tidyName } from './message.js';
import { parseAmount } from './money.js';

const COLUMNS = {
  date: [/^(txn|tran|transaction|trans)\.? date$/, /^date( of transaction)?$/, /^(value|posting|post|book|booking) ?(date|dt)$/, /date/],
  text: [/narration/, /description/, /particulars/, /remarks/, /details/],
  debit: [/withdrawal/, /\bdebit/, /^dr\b/, /paid out/], credit: [/deposit/, /\bcredit/, /^cr\b/, /paid in/],
  amount: [/^(transaction |txn )?amount/], type: [/^(type|dr ?\/ ?cr|cr ?\/ ?dr|debit ?\/ ?credit|transaction type)/], ref: [/ref/, /chq|cheque|utr/],
};

const plain = (cell) => cell.toLowerCase().replace(/[^a-z/ ]+/g, ' ').replace(/\s+/g, ' ').trim();
const column = (header, patterns) => { for (const pattern of patterns) { const at = header.findIndex((cell) => pattern.test(cell)); if (at >= 0) return at; } return -1; };

/** The line with the column names. Banks put the address and the account number above it. */
function findHeader(rows) {
  for (const [line, row] of rows.slice(0, 60).entries()) {
    const header = row.map(plain);
    const type = column(header, COLUMNS.type), ignoreType = (at) => (at === type ? -1 : at);
    const at = { date: column(header, COLUMNS.date), text: column(header, COLUMNS.text), debit: ignoreType(column(header, COLUMNS.debit)), credit: ignoreType(column(header, COLUMNS.credit)), amount: column(header, COLUMNS.amount), type, ref: column(header, COLUMNS.ref) };
    if (at.date >= 0 && at.text >= 0 && (at.debit >= 0 || at.amount >= 0)) return { line, at };
  }
  return null;
}

const FILLER = /^(upi|dr|cr|p2[amp]|pay(ment)?( from.*| to.*|ment)?|pay|paid via.*|collect.*|sent (using|from).*|no remarks|na|null|transfer|ok\w*|[a-z]{4}|.*\bbank( ltd)?|\d+|upi[a-z]*|imps|neft|rtgs|pos|ach|mob|mb|inb|ib|wdl tfr|dep tfr|by|to|state ban|hdfc ban|icici ban|axis ban)$/i;

/** "UPI/DR/700212345678/ZOMATO/HDFC/zomato@hdfc/Payment" and its many cousins. */
export function readNarration(text) {
  const clean = text.replace(/\s+/g, ' ').replace(/^(wdl|dep) tfr\s*/i, '').trim();
  const upiWay = /\bupi\b/i.test(clean), ref = clean.match(/(?<!\d)(\d{12})(?!\d)/)?.[1] ?? '';
  const dashed = clean.match(/^UPI-(.+?)-([\w.-]+@[a-z]\w*)-/i);
  if (dashed) return { merchant: tidyName(dashed[1]), upi: dashed[2].toLowerCase(), ref, method: 'UPI' };
  const interest = /\bint(erest)?\.? ?(pd|paid|credit)|credit interest/i.test(clean), atm = /\b(atm|nwd|cash wdl|atw)\b/i.test(clean);
  if (interest) return { merchant: 'Bank interest', upi: '', ref, method: 'Bank' };
  if (/^emi\b/i.test(clean)) return { merchant: 'Loan EMI', upi: '', ref, method: 'Bank' };
  if (atm) return { merchant: 'Cash from the ATM', upi: '', ref, method: 'Bank' };
  const upi = clean.match(/[\w.-]{2,}@[a-z]\w*/i)?.[0].toLowerCase() ?? '';
  const parts = clean.split(upiWay || clean.includes('/') ? '/' : '-').map((part) => part.replace(/^(to|by) transfer-?/i, '').replace(/\b[A-Z]{4}0[A-Z0-9]{6}\b/g, '').replace(/^(pos|vps|ecom|neft|imps|rtgs|ach|nach|emi|dc intl pos|visa)\b( cr| dr| d| c)?[\s-]*/i, '').replace(/\b[\dx*]{5,}\b/gi, '').trim());
  const merchant = parts.find((part) => part.length > 2 && /[a-z]{2}/i.test(part) && !part.includes('@') && !FILLER.test(part) && !/^[a-z]{1,4}\d+$/i.test(part));
  const method = upiWay || upi ? 'UPI' : /\b(pos|vps|ecom|visa|card)\b/i.test(clean) ? 'Card' : 'Bank';
  return { merchant: tidyName(merchant ?? '').slice(0, 80) || upi.split('@')[0] || tidyName(clean).slice(0, 60), upi, ref, method };
}

/** Returns the payments of the file, the oldest first. Throws when the file is not a statement. */
export function readStatement(text) {
  const rows = parseCsv(text), header = findHeader(rows);
  if (!header) throw new Error('I could not find the columns for date, description and amount in this file.');
  const { line, at } = header, entries = [];
  const amount = (cell) => parseAmount(String(cell ?? '').match(/\d[\d,]*(\.\d{1,2})?/)?.[0]);
  for (const row of rows.slice(line + 1)) {
    const date = readDate(row[at.date]), narration = (row[at.text] ?? '').trim();
    if (!date || !narration) continue;
    let paise = at.debit >= 0 ? amount(row[at.debit]) : null, kind = 'out';
    if (!paise && at.credit >= 0) { paise = amount(row[at.credit]); kind = 'in'; }
    if (!paise && at.amount >= 0) {
      paise = amount(row[at.amount]);
      kind = /\bcr/i.test(`${row[at.type] ?? ''} ${row[at.amount]}`) || (at.type < 0 && /^\s*\+/.test(row[at.amount])) ? 'in' : 'out';
    }
    if (!paise) continue;
    const details = readNarration(narration);
    entries.push({ ...details, ref: details.ref || ((row[at.ref] ?? '').match(/\d{12}/)?.[0] ?? ''), date, time: '', paise, kind, note: '' });
  }
  if (!entries.length) throw new Error('There are no payments in this file.');
  return entries.sort((a, b) => a.date.localeCompare(b.date));
}
