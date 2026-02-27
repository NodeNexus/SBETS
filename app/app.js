import { CATEGORIES, Ledger, formatAmount, isoDate, parseAmount } from './ledger.js';
import { buildUpi, parseUpi } from './upi.js';

const byId = (id) => document.getElementById(id);
const el = (tag, props = {}, ...children) => { const node = Object.assign(document.createElement(tag), props); node.append(...children); return node; };
const book = new Ledger(localStorage);
let month = isoDate().slice(0, 7);
let editing = {};
let stopCamera = () => {};

function say(text, undo) {
  byId('message').replaceChildren(text, ...(undo ? [el('button', { textContent: 'Undo', onclick: undo })] : []));
  clearTimeout(say.timer);
  say.timer = setTimeout(() => byId('message').replaceChildren(), 6000);
}

// --- The two pages of the book ----------------------------------------------

function render() {
  const { items, byCategory, total } = book.month(month);
  const [year, number] = month.split('-').map(Number);
  byId('month-name').textContent = new Date(year, number - 1).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
  byId('next').disabled = month >= isoDate().slice(0, 7);
  byId('total').textContent = formatAmount(total);
  byId('chart').innerHTML = chart(book.days(month));
  byId('alerts').replaceChildren(...book.alerts(month).map(({ text, over }) => el('li', { textContent: text, className: over ? 'over' : '' })));
  byId('budgets').replaceChildren(...CATEGORIES.map((name) => budgetRow(name, byCategory[name])));

  const words = byId('search').value.trim().toLowerCase(), wanted = byId('filter').value;
  const shown = items.filter((item) => (!wanted || item.category === wanted) && `${item.merchant} ${item.note} ${item.upi}`.toLowerCase().includes(words));
  byId('entries').replaceChildren(...shown.map((item) => el('tr', {},
    el('td', { textContent: item.date.slice(8) }),
    el('td', {}, el('button', { textContent: item.merchant, onclick: () => edit(item) }), el('small', { textContent: [item.category, item.note].filter(Boolean).join(' · ') })),
    el('td', { className: 'number', textContent: formatAmount(item.paise) }))));
  byId('empty').textContent = shown.length ? '' : items.length ? 'No entry matches.' : 'No entries this month. Scan a UPI code or write one in.';
  byId('sample').hidden = book.items.length > 0;
}

function chart(days) {
  const most = Math.max(...days, 1), width = 300 / days.length;
  const bars = days.map((paise, index) => { const height = paise ? Math.max(3, paise / most * 80) : 2; return `<rect class="${paise ? '' : 'zero'}" x="${index * width + 1}" y="${90 - height}" width="${width - 2}" height="${height}"><title>${index + 1}: ${formatAmount(paise)}</title></rect>`; });
  return `<svg viewBox="0 0 300 106" role="img" aria-label="Spending per day. The highest day is ${formatAmount(Math.max(...days))}.">${bars.join('')}<text x="1" y="104">1</text><text x="299" y="104" text-anchor="end">${days.length}</text></svg>`;
}

function budgetRow(name, spent) {
  const budget = book.budgets[name], share = budget ? spent / budget : 0;
  const input = el('input', { id: `budget-${name}`, inputMode: 'decimal', placeholder: 'No limit', value: budget ? budget / 100 : '' });
  input.addEventListener('change', () => {
    const paise = parseAmount(input.value);
    if (input.value.trim() && !paise) { say('Enter the budget as a number, such as 5000.'); return; }
    book.setBudget(name, paise);
    render();
  });
  return el('div', { className: 'budget' }, el('label', { htmlFor: input.id, textContent: `${name} ${formatAmount(spent)}` }), input,
    ...(budget ? [el('div', { className: 'bar' }, el('i', { className: share > 1 ? 'over' : share >= 0.8 ? 'near' : '', style: `width:${Math.min(100, share * 100)}%` }))] : []));
}

function turn(step) {
  const [year, number] = month.split('-').map(Number);
  month = isoDate(new Date(year, number - 1 + step, 1)).slice(0, 7);
  render();
}

// --- Writing an entry -------------------------------------------------------

function edit(item) {
  editing = item;
  byId('editor-title').textContent = item.id ? 'Change entry' : 'New entry';
  byId('merchant').value = item.merchant || '';
  byId('amount').value = item.paise ? (item.paise / 100).toFixed(item.paise % 100 ? 2 : 0) : '';
  byId('date').value = item.date || isoDate();
  byId('note').value = item.note || '';
  byId('upi').textContent = item.upi || '';
  byId('delete').hidden = !item.id;
  const scanned = Boolean(item.upi && !item.id);
  byId('pay').hidden = !scanned; byId('pay-help').hidden = !scanned;
  choose(item.category || book.suggestCategory(item.merchant || '', item.upi));
  editing.chosen = Boolean(item.category);
  updatePayLink();
  byId('editor').showModal();
  if (item.merchant && !item.paise) byId('amount').focus();
}

const choose = (category) => { document.querySelector(`[name="category"][value="${category}"]`).checked = true; };

function updatePayLink() {
  const paise = parseAmount(byId('amount').value);
  if (editing.upi && paise) byId('pay').href = buildUpi({ upi: editing.upi, merchant: byId('merchant').value, paise, note: byId('note').value });
  else byId('pay').removeAttribute('href');
}

byId('entry').addEventListener('input', (event) => {
  if (event.target.name === 'category') editing.chosen = true;
  if (event.target.name === 'merchant' && !editing.chosen) choose(book.suggestCategory(byId('merchant').value, editing.upi));
  byId('amount').setCustomValidity('');
  updatePayLink();
});

byId('entry').addEventListener('submit', (event) => {
  event.preventDefault();
  const form = new FormData(event.target);
  const paise = parseAmount(form.get('amount'));
  if (!paise) { byId('amount').setCustomValidity('Enter an amount such as 120 or 99.50.'); byId('amount').reportValidity(); return; }
  const item = book.put({ ...editing, merchant: form.get('merchant'), paise, date: form.get('date'), category: form.get('category'), note: form.get('note') });
  if (!item) { say('That entry is not complete.'); return; }
  byId('editor').close();
  month = item.date.slice(0, 7);
  render();
  say(`${formatAmount(item.paise)} to ${item.merchant} is in the book.`);
});

byId('delete').addEventListener('click', () => {
  const removed = book.remove(editing.id);
  byId('editor').close();
  render();
  say('Entry deleted.', () => { book.put(removed); render(); say('Entry restored.'); });
});

// --- Scanning ---------------------------------------------------------------

/** The browser's own reader where it exists, and the jsQR library everywhere else. */
async function makeReader() {
  if ('BarcodeDetector' in window && (await BarcodeDetector.getSupportedFormats()).includes('qr_code')) {
    const detector = new BarcodeDetector({ formats: ['qr_code'] });
    return async (video) => (await detector.detect(video))[0]?.rawValue;
  }
  const { default: jsQR } = await import('https://cdn.jsdelivr.net/npm/jsqr@1.4.0/+esm');
  const canvas = document.createElement('canvas'), context = canvas.getContext('2d', { willReadFrequently: true });
  return async (video) => {
    [canvas.width, canvas.height] = [video.videoWidth, video.videoHeight];
    context.drawImage(video, 0, 0);
    return jsQR(context.getImageData(0, 0, canvas.width, canvas.height).data, canvas.width, canvas.height)?.data;
  };
}

function useCode(text) {
  const payment = parseUpi(text);
  if (!payment) { byId('scan-help').textContent = 'That is not a UPI payment code.'; return false; }
  byId('scanner').close();
  edit(payment);
  return true;
}

byId('scan').addEventListener('click', async () => {
  byId('scan-help').textContent = 'Starting the camera…';
  byId('scanner').showModal();
  let open = true, stream;
  stopCamera = () => { open = false; stream?.getTracks().forEach((track) => track.stop()); };
  try {
    stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
    if (!open) { stopCamera(); return; }
    byId('camera').srcObject = stream;
    await byId('camera').play();
    const read = await makeReader();
    byId('scan-help').textContent = '';
    while (open) {
      const text = byId('camera').videoWidth ? await read(byId('camera')) : null;
      if (text && open && useCode(text)) return;
      await new Promise((resolve) => { setTimeout(resolve, 200); });
    }
  } catch {
    byId('scan-help').textContent = 'The camera is not available. Paste the payment link instead.';
  }
});
byId('scanner').addEventListener('close', () => stopCamera());
byId('paste').addEventListener('submit', (event) => { event.preventDefault(); useCode(byId('link').value); });

// --- Files and samples ------------------------------------------------------

byId('export').addEventListener('click', () => {
  const url = URL.createObjectURL(new Blob(['\uFEFF', book.toCsv()], { type: 'text/csv' }));
  el('a', { href: url, download: `sbets-${isoDate()}.csv` }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});
byId('import').addEventListener('click', () => byId('file').click());
byId('file').addEventListener('change', async () => {
  const [file] = byId('file').files;
  byId('file').value = '';
  if (!file) return;
  try { const { added, skipped } = book.importCsv(await file.text()); say(`${added} added, ${skipped} skipped.`); render(); } catch (error) { say(error.message); }
});
byId('clear').addEventListener('click', () => { if (confirm('Erase every entry and budget in this browser?')) { book.clear(); render(); } });
byId('sample').addEventListener('click', () => {
  const samples = [['Tea stall', 'Food', 30], ['City bus', 'Transport', 25], ['Electricity board', 'Bills', 1840], ['Vegetable market', 'Food', 210], ['Bookshop', 'Shopping', 480], ['Lunch', 'Food', 120], ['Cinema', 'Entertainment', 360], ['Chemist', 'Health', 145], ['Dinner for six', 'Food', 1950], ['Auto', 'Transport', 90], ['Breakfast', 'Food', 60], ['Groceries', 'Food', 640]];
  const today = new Date();
  samples.forEach(([merchant, category, rupees], index) => { const day = new Date(today.getFullYear(), today.getMonth(), Math.max(1, today.getDate() - index * 2)); book.put({ merchant, category, paise: rupees * 100, date: isoDate(day), note: 'Sample' }); });
  book.setBudget('Food', 350000);
  render();
});

for (const name of CATEGORIES) {
  byId('filter').append(el('option', { value: name, textContent: name }));
  byId('categories').append(el('label', {}, el('input', { type: 'radio', name: 'category', value: name }), name));
}
byId('add').addEventListener('click', () => edit({}));
byId('cancel').addEventListener('click', () => byId('editor').close());
byId('previous').addEventListener('click', () => turn(-1));
byId('next').addEventListener('click', () => turn(1));
byId('search').addEventListener('input', render);
byId('filter').addEventListener('change', render);
render();
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js');
