/** Read and write UPI payment links, the text inside a UPI QR code. */
import { parseAmount } from './ledger.js';

const UPI_ID = /^[\w.-]{2,100}@[a-z][a-z0-9]{1,40}$/i;

/** Returns { upi, merchant, paise, note } or null when the text is not a UPI payment. */
export function parseUpi(text) {
  let link;
  try { link = new URL(text.trim()); } catch { return null; }
  if (link.protocol !== 'upi:' || !/^(\/\/)?pay\/?$/i.test((link.host ? `//${link.host}` : '') + link.pathname)) return null;
  const upi = link.searchParams.get('pa')?.trim() ?? '';
  const currency = link.searchParams.get('cu') || 'INR';
  if (!UPI_ID.test(upi) || currency.toUpperCase() !== 'INR') return null;
  return { upi, merchant: link.searchParams.get('pn')?.trim() || upi, paise: parseAmount(link.searchParams.get('am')), note: link.searchParams.get('tn')?.trim() || '' };
}

/** The link that opens a UPI app on a phone with everything filled in. */
export function buildUpi({ upi, merchant, paise, note }) {
  const fields = { pa: upi, pn: merchant, am: (paise / 100).toFixed(2), cu: 'INR', ...(note && { tn: note }) };
  return `upi://pay?${Object.entries(fields).map(([key, value]) => `${key}=${encodeURIComponent(value).replace('%40', '@')}`).join('&')}`;
}
