/** Hand a payment to the UPI app, and keep the entry safe until you are back. */
import { isoTime } from '../book/dates.js';
import { formatAmount } from '../book/money.js';
import { payLink, readAnswer } from '../book/upi.js';
import qrcode from '../vendor/qrcode.js';
import { ask, copy, hasUpiApps, inApp, storage, tick } from './native.js';
import { Icon, Sheet, html } from './parts.js';
import { book, close, open, say, swap, today, view } from './store.js';

const WAITING = 'sbets-waiting';
let left = 0;

/** The payment that was started, also after the phone had to close the page in between. */
export function waiting() {
  try { const entry = JSON.parse(storage.getItem(WAITING)); return entry && Date.now() - entry.started < 36e5 * 12 ? entry : null; } catch { return null; }
}
const forget = () => storage.removeItem(WAITING);

export function payNow(entry) {
  const link = payLink(entry), payment = { ...entry, link, started: Date.now() };
  storage.setItem(WAITING, JSON.stringify(payment));
  left = Date.now();
  (view.sheets.length ? swap : open)('paying', { payment });
  if (inApp) ask('pay', link); else if (hasUpiApps()) location.href = link;
}

async function keep(payment, ref = '') {
  const { bill: id, started, link, signed, ...entry } = payment;
  const bill = id && book.bills.find((one) => one.id === id);
  const saved = book.put({ ...entry, ref: ref || entry.ref, date: entry.date || today(), time: entry.time || isoTime(new Date(started)), bill: bill ? id : '' });
  if (bill) book.skipBill(id);
  forget();
  tick();
  view.month = saved.date.slice(0, 7);
  await close();
  say(`${formatAmount(saved.paise)} to ${saved.merchant} is in the book.`, () => { book.remove(saved.id); if (bill) book.putBill(bill); });
}

const drop = async () => { forget(); await close(); say('Nothing was written in.'); };

/** The Android app tells what the UPI app answered. "Unknown" means you have to say it. */
globalThis.sbetsPaid = (text) => {
  const payment = waiting(), { state, ref } = readAnswer(text);
  if (!payment) return;
  if (state === 'success') keep(payment, ref);
  else if (state === 'failed') { swap('paying', { payment, failed: true }); } else swap('paying', { payment });
};
globalThis.sbetsNoUpiApp = () => { const payment = waiting(); if (payment) swap('paying', { payment, missing: true }); };

/** A UPI code as a picture. White around it, because scanners need the margin. */
export function Code({ text, label }) {
  const code = qrcode(0, 'M');
  code.addData(text);
  code.make();
  const size = code.getModuleCount(), cells = [];
  for (let y = 0; y < size; y += 1) for (let x = 0; x < size; x += 1) if (code.isDark(y, x)) cells.push(`M${x + 3} ${y + 3}h1v1h-1z`);
  return html`<svg class="code" viewBox=${`0 0 ${size + 6} ${size + 6}`} role="img" aria-label=${label} shape-rendering="crispEdges"><rect width="100%" height="100%" fill="#fff" /><path d=${cells.join('')} fill="#14101a" /></svg>`;
}

export function PayingSheet({ payment, failed, missing }) {
  const again = () => { left = Date.now(); if (inApp) ask('pay', payment.link); else location.href = payment.link; };
  const here = hasUpiApps() && !missing;
  return html`<${Sheet} title=${failed ? 'The payment did not go through' : here ? 'Did it go through?' : missing ? 'Scan this with another phone' : 'Scan this with your phone'}
    footer=${html`<button type="button" class="button" onClick=${drop}>${failed ? 'Leave it' : 'No'}</button>${failed ? html`<button type="button" class="button strong" onClick=${again}>Try again</button>` : html`<button type="button" class="button strong" onClick=${() => keep(payment)}><${Icon} name="check" size=${20} />Yes, it is paid</button>`}`}>
    <p class="pay-to"><b>${formatAmount(payment.paise)}</b>to ${payment.merchant}</p>
    ${!here && html`<${Code} text=${payment.link} label="UPI code for this payment" /><p class="hint">${missing ? 'There is no UPI app on this phone.' : 'A computer has no UPI app.'} Scan the code with the phone you pay with, then say here if it went through.</p>`}
    ${here && !failed && html`<p class="hint">${payment.signed ? 'This shop code is signed, so the UPI app may ask for the amount again. ' : ''}Some UPI apps refuse payments that start in another app. Then scan the code in your UPI app, and write it in here.</p>
      <div class="row"><button type="button" class="button" onClick=${again}><${Icon} name="smartphone" size=${18} />Open the UPI app again</button><button type="button" class="button" onClick=${async () => say((await copy(payment.upi)) ? 'The UPI ID is copied.' : payment.upi)}><${Icon} name="copy" size=${18} />Copy the UPI ID</button></div>`}
  <//>`;
}

/** Back from the UPI app, or opened again later: ask about the payment that is still open. */
export function askAgain() {
  const payment = waiting();
  if (payment && !view.sheets.some((sheet) => sheet.name === 'paying') && Date.now() - left > 1500) open('paying', { payment });
}
