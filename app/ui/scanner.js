/** Read a code with the camera, from a picture, or from pasted text. */
import { readMessages } from '../book/message.js';
import { readStatement } from '../book/statement.js';
import { dayName, daysBetween } from '../book/dates.js';
import { readCode } from '../book/upi.js';
import qrcode from '../vendor/qrcode.js';
import { ask, copied, inApp, tick } from './native.js';
import { Icon, Sheet, html, useEffect, useRef, useState } from './parts.js';
import { book, close, money, open, say, swap, today } from './store.js';

const SIZES = [1000, 600, 1600, 2400];

/** The jsQR library reads codes on every phone. Large pictures are tried in several sizes, because a small or blurred code is easier to find in one of them. */
let own;
const getOwnReader = () => (own ??= (async () => {
  const { default: jsQR } = await import('../vendor/jsqr.js');
  const canvas = document.createElement('canvas'), pen = canvas.getContext('2d', { willReadFrequently: true });
  return async (source, sizes = [700]) => {
    const width = source.videoWidth || source.width, height = source.videoHeight || source.height;
    for (const size of sizes) {
      const scale = Math.min(1, size / Math.max(width, height));
      canvas.width = Math.round(width * scale);
      canvas.height = Math.round(height * scale);
      pen.drawImage(source, 0, 0, canvas.width, canvas.height);
      const found = jsQR(pen.getImageData(0, 0, canvas.width, canvas.height).data, canvas.width, canvas.height);
      if (found?.data) return [found.data];
    }
    return [];
  };
})());

/** A code we know, as a picture. */
function drawCode(text) {
  const code = qrcode(0, 'M'), canvas = document.createElement('canvas'), pen = canvas.getContext('2d'), dot = 8;
  code.addData(text);
  code.make();
  const count = code.getModuleCount();
  canvas.width = canvas.height = (count + 8) * dot;
  pen.fillStyle = '#fff';
  pen.fillRect(0, 0, canvas.width, canvas.height);
  pen.fillStyle = '#000';
  for (let y = 0; y < count; y += 1) for (let x = 0; x < count; x += 1) if (code.isDark(y, x)) pen.fillRect((x + 4) * dot, (y + 4) * dot, dot, dot);
  return canvas;
}

/**
 * The reader of the phone is faster and sees more, but it has to read a code we know first. On phones that miss a part of
 * Google Play it is there, says it can read these codes, and never finds one.
 */
let reader;
const getReader = () => (reader ??= (async () => {
  try {
    const detector = new BarcodeDetector({ formats: ['qr_code'] }), read = async (source) => (await detector.detect(source)).map((code) => code.rawValue);
    if ((await read(drawCode('SBETS'))).includes('SBETS')) return read;
  } catch { /* There is none. */ }
  return getOwnReader();
})());

/** Every code in a picture, such as a screenshot or a photo of the sign at the till. */
export async function readPicture(file) {
  const picture = await createImageBitmap(file), read = await getReader(), readOwn = await getOwnReader(), found = await read(picture, SIZES);
  return found.length || read === readOwn ? found : readOwn(picture, SIZES);
}

const use = (code) => { tick(); swap('entry', { entry: code }); };

export function ScanSheet() {
  const video = useRef(), track = useRef(null), file = useRef();
  const [help, setHelp] = useState('Starting the camera…'), [torch, setTorch] = useState(null), [camera, setCamera] = useState(true), [refused, setRefused] = useState(false), [round, setRound] = useState(0);
  const check = (texts) => {
    const payment = texts.map(readCode).find(Boolean);
    if (payment) { use(payment); return true; }
    if (texts.length) setHelp('This code is not a UPI payment code.');
    return false;
  };

  useEffect(() => {
    let on = true, stream;
    const stop = () => { on = false; stream?.getTracks().forEach((one) => one.stop()); };
    // Nobody needs the camera while another app is in front.
    const away = () => { if (document.hidden) { stop(); document.addEventListener('visibilitychange', () => setRound((now) => now + 1), { once: true }); } };
    document.addEventListener('visibilitychange', away);
    setCamera(true);
    setRefused(false);
    const ready = getReader();
    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 720 } } });
        if (!on) { stop(); return; }
        [track.current] = stream.getVideoTracks();
        video.current.srcObject = stream;
        await video.current.play();
        if (track.current.getCapabilities?.().torch) setTorch(false);
        setHelp('Hold the code inside the frame');
        const read = await ready;
        while (on) {
          const texts = video.current?.videoWidth ? await read(video.current).catch(() => []) : [];
          if (on && texts.length && check(texts)) return;
          await new Promise((resolve) => { setTimeout(resolve, 140); });
        }
      } catch (error) {
        if (!on) return;
        setCamera(false);
        setRefused(error.name === 'NotAllowedError');
        setHelp(error.name === 'NotAllowedError' ? 'The camera is not allowed for SBETS. Allow it in the settings of your browser or phone, or use one of the ways below.' : 'There is no camera here. Use one of the ways below.');
      }
    })();
    return () => { stop(); document.removeEventListener('visibilitychange', away); };
  }, [round]);

  const light = async () => { const next = !torch; try { await track.current.applyConstraints({ advanced: [{ torch: next }] }); setTorch(next); } catch { setTorch(null); } };
  const picture = async (event) => {
    const [chosen] = event.target.files;
    event.target.value = '';
    if (!chosen) return;
    try { if (!check(await readPicture(chosen))) setHelp((now) => (now.startsWith('This code') ? now : 'I found no code in this picture. Try one where the code is larger.')); } catch { setHelp('This file is not a picture I can read.'); }
  };

  return html`<${Sheet} title="Scan a UPI code" tall>
    <div class=${`finder ${camera ? '' : 'off'}`}>${camera && html`<video ref=${video} muted playsinline></video><svg class="frame" viewBox="0 0 100 100" aria-hidden="true"><rect x="3" y="3" width="94" height="94" rx="12" /></svg>`}
      <p role="status">${help}</p>
      ${torch !== null && html`<button type="button" class=${`round torch ${torch ? 'lit' : ''}`} aria-label=${torch ? 'Torch off' : 'Torch on'} onClick=${light}><${Icon} name=${torch ? 'flashlight-off' : 'flashlight'} /></button>`}</div>
    ${inApp && refused && html`<button type="button" class="button wide" onClick=${() => ask('openSettings')}><${Icon} name="settings" size=${20} />Allow the camera</button>`}
    <ul class="list">
      <li><button type="button" class="line" onClick=${() => file.current.click()}><${Icon} name="image" /><span>Code from a picture<small>A screenshot, or a code somebody sent you</small></span></button></li>
      <li><button type="button" class="line" onClick=${() => swap('paste')}><${Icon} name="clipboard-paste" /><span>Paste a link or a bank message</span></button></li>
      <li><button type="button" class="line" onClick=${() => swap('entry', { entry: {} })}><${Icon} name="pencil" /><span>Write it in yourself</span></button></li>
    </ul>
    <input type="file" accept="image/*" hidden ref=${file} onChange=${picture} />
  <//>`;
}

/** What the text is: a payment link, one bank message, several of them, or nothing we know. */
export function understand(text) {
  const code = readCode(text);
  if (code) return { code };
  const found = readMessages(text, today()).map((entry) => ({ ...entry, read: true, category: book.suggestCategory(entry.merchant, entry.upi, entry.kind) }));
  return { entries: found };
}

/** Open the right sheet for the text. Returns false when there is nothing in it. */
export function takeText(text, show = swap) {
  const { code, entries } = understand(text);
  if (code) show('entry', { entry: code });
  else if (entries.length === 1) { const [entry] = entries; if (book.has(entry)) say('This payment is already in the book.'); show('entry', { entry: { ...entry, category: '' } }); } else if (entries.length) show('review', { entries, from: 'messages' });
  else return false;
  return true;
}

export function PasteSheet({ text: given = '' }) {
  const [text, setText] = useState(given), [wrong, setWrong] = useState('');
  const use = (value) => { if (!takeText(value)) setWrong('I found no payment in this text. It works with messages about money that was paid or received, and with upi:// links.'); };
  const paste = async () => { try { const taken = await copied(); setText(taken); if (taken.trim()) use(taken); else setWrong('There is no text to paste. Copy the message first.'); } catch { setWrong('Hold the field below and choose Paste.'); } };
  return html`<${Sheet} title="Paste a message or link" footer=${html`<button type="button" class="button" onClick=${paste}><${Icon} name="clipboard-paste" size=${20} />Paste</button><button type="button" class="button strong" disabled=${!text.trim()} onClick=${() => use(text)}>Read it</button>`}>
    <p class="hint">Copy the message your bank sent about a payment. You can also paste several, with an empty line between them. The text stays on this device.</p>
    <textarea id="pasted" rows="7" aria-label="Message or link" placeholder="Sent Rs.120.00 From HDFC Bank A/C *1234 To CHAI POINT On 02/01/27 Ref 700212345678" value=${text} onInput=${(event) => { setText(event.target.value); setWrong(''); }}></textarea>
    ${wrong && html`<p class="error" role="alert">${wrong}</p>`}
  <//>`;
}

/** The same amount within a day, and not clearly another payment: probably the one you already wrote in. */
const twin = (entry) => book.items.find((other) => other.kind === entry.kind && other.paise === entry.paise && Math.abs(daysBetween(other.date, entry.date)) <= 1 && !(other.ref && entry.ref && other.ref !== entry.ref));

/** Look over the payments of a file or of several messages before they go into the book. */
export function ReviewSheet({ entries, from }) {
  const [chosen, setChosen] = useState(() => entries.map((entry) => !twin(entry))), [most, setMost] = useState(100), count = chosen.filter(Boolean).length;
  const all = count === entries.length;
  const save = async () => {
    const ids = new Set(book.items.map((entry) => entry.id)), { added } = book.putMany(entries.filter((_, index) => chosen[index]));
    await close();
    say(`${added} ${added === 1 ? 'entry is' : 'entries are'} in the book.`, () => { book.items = book.items.filter((entry) => ids.has(entry.id)); book.save(); });
  };
  return html`<${Sheet} title=${`${entries.length} payments in your ${from === 'statement' ? 'statement' : 'messages'}`} tall footer=${html`<button type="button" class="button" onClick=${() => setChosen(chosen.map(() => !all))}>${all ? 'None' : 'All'}</button><button type="button" class="button strong" disabled=${!count} onClick=${save}>Write in ${count}</button>`}>
    <p class="hint">Payments that look like ones you already have are not ticked. Categories are a first guess. Change one, and SBETS remembers it for that shop.</p>
    <ul class="list review">${entries.slice(0, most).map((entry, index) => { const known = twin(entry); return html`<li key=${index}><label><input type="checkbox" checked=${chosen[index]} onChange=${() => setChosen(chosen.map((one, at) => (at === index ? !one : one)))} />
      <span class="who"><b>${entry.merchant}</b><small>${dayName(entry.date, today())} · ${entry.category}${known ? ' · already in the book?' : ''}</small></span><span class=${`sum ${entry.kind}`}>${entry.kind === 'in' ? '+' : ''}${money(entry.paise)}</span></label></li>`; })}</ul>
    ${entries.length > most && html`<button type="button" class="button wide" onClick=${() => setMost(most + 200)}>Show more</button>`}
  <//>`;
}

/** Load a statement, a CSV file or a backup. The file itself tells what it is. */
export function LoadSheet() {
  const file = useRef(), [wrong, setWrong] = useState('');
  const take = async (event) => {
    const [chosen] = event.target.files;
    event.target.value = '';
    if (!chosen) return;
    if (/\.(pdf|xlsx?|docx?|zip)$/i.test(chosen.name) && !/^\s*[\w"'<]/.test((await chosen.slice(0, 40).text()).replace(/^PK|^%PDF|^\u00d0\u00cf/, '\0'))) { setWrong('This is not a text file. On the website of your bank, choose CSV, "delimited" or text as the format of the download.'); return; }
    const text = await chosen.text();
    try {
      if (text.trimStart().startsWith('{')) { swap('restore', { text }); return; }
      if (/^\uFEFF?"?date"?[,;]"?merchant/i.test(text)) { const { added, skipped } = book.importCsv(text); await close(); say(`${added} added${skipped ? `, ${skipped} were already here or not complete` : ''}.`); return; }
      const entries = readStatement(text).map((entry) => ({ ...entry, category: book.suggestCategory(entry.merchant, entry.upi, entry.kind) }));
      swap('review', { entries: entries.reverse(), from: 'statement' });
    } catch (error) { setWrong(error.message); }
  };
  return html`<${Sheet} title="Load a file" footer=${html`<button type="button" class="button strong wide" onClick=${() => file.current.click()}><${Icon} name="upload" size=${20} />Choose a file</button>`}>
    <ul class="plain"><li><b>Bank statement</b> as CSV or text, from the website or app of your bank. You see every payment before it goes into the book.</li><li><b>CSV file</b> saved by SBETS, or any table with Date, Merchant and Amount.</li><li><b>Backup</b> saved by SBETS on this or another device.</li></ul>
    ${wrong && html`<p class="error" role="alert">${wrong}</p>`}
    <input type="file" accept=".csv,.txt,.tsv,.json,text/*,application/json" hidden ref=${file} onChange=${take} />
  <//>`;
}

export const openScan = () => open('scan');
