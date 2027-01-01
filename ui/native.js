/** What the phone or the browser can do. In the Android app window.SbetsNative is the door to the phone. */
const phone = globalThis.SbetsNative ?? null;
export const inApp = Boolean(phone);

/** Ask the Android app for something. Returns null in a browser, or when the app is too old to know the question. */
export function ask(name, ...values) {
  try { return phone?.[name] ? phone[name](...values) : null; } catch { return null; }
}

export const askJson = (name, ...values) => { try { return JSON.parse(ask(name, ...values)); } catch { return null; } };

/** Where the book is kept: in a file of the Android app, or in the storage of the browser. */
export const storage = inApp ? {
  getItem: (key) => ask('read', key),
  setItem(key, text) { if (ask('write', key, text) !== true) throw new Error('The phone could not write the file.'); },
  removeItem: (key) => ask('erase', key),
} : localStorage;

const toBase64 = async (blob) => { const url = await new Promise((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(reader.result); reader.onerror = reject; reader.readAsDataURL(blob); }); return url.slice(url.indexOf(',') + 1); };

let answered = null;
globalThis.sbetsSaved = (done) => { answered?.(done); answered = null; };

/** Save a file: with the system dialog in the app, as a download in a browser. Returns false when you changed your mind. */
export async function saveFile(name, parts, type) {
  const blob = new Blob(parts, { type });
  if (inApp) {
    const data = await toBase64(blob), answer = new Promise((resolve) => { answered?.(false); answered = resolve; });
    ask('save', name, type, data);
    return answer;
  }
  const link = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: name });
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 2000);
  return true;
}

/** Returns "shared", "copied" or "" when neither worked. */
export async function share(text) {
  if (inApp) { ask('share', text); return 'shared'; }
  if (navigator.share && matchMedia('(pointer: coarse)').matches) {
    try { await navigator.share({ text }); return 'shared'; } catch (error) { if (error.name === 'AbortError') return 'shared'; }
  }
  return (await copy(text)) ? 'copied' : '';
}

export async function copy(text) {
  if (inApp) return ask('copyText', text) === true;
  try { await navigator.clipboard.writeText(text); return true; } catch { return false; }
}

/** The text you copied last. Browsers ask you first, and some refuse. */
export const copied = async () => (inApp ? ask('copiedText') ?? '' : navigator.clipboard.readText());

/** A short tick in the hand. Browsers that cannot do it stay silent. */
export const tick = () => { if (inApp) ask('tick'); else navigator.vibrate?.(12); };

/** Phones have a UPI app to open. On a computer the code is shown instead, for the phone to scan. */
export const hasUpiApps = () => inApp || /Android|iPhone/i.test(navigator.userAgent);
