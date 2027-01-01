/** Read the codes at the till: UPI links and Bharat QR. And write the links that open a UPI app. */
import { parseAmount } from './money.js';

export const UPI_ID = /^[\w.-]{2,100}@[a-z][a-z0-9]{1,40}$/i;
export const isUpiId = (text) => UPI_ID.test(String(text ?? '').trim());

/** Returns { upi, merchant, paise, note, ref, link, signed } or null when the text is not a payment. */
export const readCode = (text) => readLink(String(text ?? '')) ?? readBharatQr(String(text ?? '').trim());

function readLink(text) {
  let link;
  try { link = new URL(text.trim()); } catch { return null; }
  if (link.protocol !== 'upi:' || !/^(\/\/)?pay\/?$/i.test((link.host ? `//${link.host}` : '') + link.pathname)) return null;
  const field = (name) => { const value = link.searchParams.get(name)?.trim() ?? ''; return value === 'null' ? '' : value; };
  if (!isUpiId(field('pa')) || (field('cu') || 'INR').toUpperCase() !== 'INR') return null;
  const paise = parseAmount(field('am'));
  return { upi: field('pa'), merchant: field('pn') || field('pa'), paise, note: field('tn'), ref: field('tr'), link: text.trim(), signed: link.searchParams.has('sign'), fixed: Boolean(paise) && !field('mam') };
}

/** Bharat QR is a list of fields: two digits for the name, two for the length, then the value. */
function readFields(text) {
  const fields = {};
  for (let at = 0; at < text.length;) {
    const size = Number(text.slice(at + 2, at + 4));
    if (!/^\d{4}$/.test(text.slice(at, at + 4)) || at + 4 + size > text.length) return null;
    fields[text.slice(at, at + 2)] = text.slice(at + 4, at + 4 + size);
    at += 4 + size;
  }
  return fields;
}

/** The check at the end of the code: CRC-16 with the polynomial 1021, started at FFFF. */
export function checksum(text) {
  let crc = 0xffff;
  for (const byte of new TextEncoder().encode(text)) {
    crc ^= byte << 8;
    for (let bit = 0; bit < 8; bit += 1) crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}

function readBharatQr(text) {
  if (!/^000201.*6304[0-9A-F]{4}$/is.test(text) || checksum(text.slice(0, -4)) !== text.slice(-4).toUpperCase()) return null;
  const fields = readFields(text);
  if (!fields || (fields[53] && fields[53] !== '356')) return null;
  // The accounts of the shop are in fields 26 to 51, one for each payment network.
  for (let name = 26; name <= 51; name += 1) {
    const upi = Object.values((fields[name] && readFields(fields[name])) || {}).find(isUpiId);
    if (upi) {
      const paise = parseAmount(fields[54]);
      const merchant = fields[59]?.trim() || upi;
      return { upi, merchant, paise, note: '', ref: '', link: buildUpi({ upi, merchant, paise, code: fields[52] }), signed: false, fixed: Boolean(paise) };
    }
  }
  return null;
}

const write = (fields) => `upi://pay?${Object.entries(fields).filter(([, value]) => value).map(([name, value]) => `${name}=${encodeURIComponent(value).replaceAll('%40', '@')}`).join('&')}`;

/** A payment link with the amount filled in. "code" is the shop's category code from a Bharat QR. */
export const buildUpi = ({ upi, merchant, paise, note, code }) => write({ pa: upi, pn: merchant, mc: code && code !== '0000' ? code : '', am: paise ? (paise / 100).toFixed(2) : '', cu: 'INR', tn: note });

/**
 * The link for the UPI app. A scanned link stays exactly as the shop made it, because shop codes carry
 * references the bank checks. The amount is only added when the link has none and is not signed.
 */
export function payLink({ upi, merchant, paise, note, link, signed }) {
  if (!link) return buildUpi({ upi, merchant, paise, note });
  if (signed || !paise || /[?&]am=\d/.test(link)) return link;
  const bare = link.replace(/([?&])am=(null)?(?=&|$)/i, '$1').replace(/&&+/g, '&').replace(/[?&]$/, '').replace('?&', '?');
  return `${bare}&am=${(paise / 100).toFixed(2)}${/[?&]cu=/i.test(bare) ? '' : '&cu=INR'}`;
}

/** What a UPI app answers after a payment: "txnId=…&Status=SUCCESS&ApprovalRefNo=…". */
export function readAnswer(text) {
  const answer = Object.fromEntries([...new URLSearchParams(String(text ?? ''))].map(([name, value]) => [name.toLowerCase(), value.trim()]));
  const status = (answer.status ?? '').toLowerCase();
  const plain = (value) => (/^(undefined|null|)$/i.test(value ?? '') ? '' : value);
  return { state: /^(success|submitted)$/.test(status) ? status : /^fail/.test(status) ? 'failed' : 'unknown', ref: plain(answer.approvalrefno) || plain(answer.txnref) || plain(answer.txnid) || '' };
}
