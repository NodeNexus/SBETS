/** Money is always a whole number of paise, so sums never pick up rounding errors. */
export const MAX_PAISE = 1e11;

/** "1,234.5" becomes 123450. Anything that is not a positive amount becomes null. */
export function parseAmount(text) {
  const clean = String(text ?? '').replace(/[₹,\s]/g, '');
  if (!/^\d+(\.\d{1,2})?$/.test(clean)) return null;
  const [rupees, paise = ''] = clean.split('.');
  const total = Number(rupees) * 100 + Number(paise.padEnd(2, '0'));
  return total > 0 && total <= MAX_PAISE ? total : null;
}

/** What people type in an amount field: "120", "99.50", or a small sum such as "120 + 45 × 2". */
export function calculate(text) {
  const clean = String(text ?? '').replace(/[₹,\s]/g, '').replace(/[×x]/gi, '*').replace(/÷/g, '/').replace(/[−–]/g, '-').replace(/[-+*/.]+$/, '');
  if (!/[-+*/]/.test(clean)) return parseAmount(clean);
  if (!/^(\d+(\.\d+)?|\.\d+)([-+*/](\d+(\.\d+)?|\.\d+))+$/.test(clean)) return null;
  const parts = clean.match(/\d*\.?\d+|[-+*/]/g);
  const terms = [Number(parts[0])];
  for (let i = 1; i < parts.length; i += 2) {
    const sign = parts[i], number = Number(parts[i + 1]);
    if (sign === '*') terms[terms.length - 1] *= number;
    else if (sign === '/') terms[terms.length - 1] /= number;
    else terms.push(sign === '-' ? -number : number);
  }
  const total = Math.round(terms.reduce((sum, term) => sum + term, 0) * 100);
  return Number.isFinite(total) && total > 0 && total <= MAX_PAISE ? total : null;
}

/** ₹1,23,456.78 with Indian grouping. Paise only show when there are any. */
export function formatAmount(paise) {
  const size = Math.abs(paise);
  return `${paise < 0 ? '−' : ''}₹${(size / 100).toLocaleString('en-IN', { minimumFractionDigits: size % 100 ? 2 : 0, maximumFractionDigits: 2 })}`;
}

/** Short amounts for charts: ₹950, ₹12.4K, ₹1.2L, ₹3.4Cr. */
export function compactAmount(paise) {
  const rupees = Math.abs(paise) / 100;
  const [size, letter] = rupees >= 1e7 ? [1e7, 'Cr'] : rupees >= 1e5 ? [1e5, 'L'] : rupees >= 1e4 ? [1e3, 'K'] : [1, ''];
  const value = rupees / size;
  return `${paise < 0 ? '−' : ''}₹${value.toLocaleString('en-IN', { maximumFractionDigits: letter && value < 100 ? 1 : 0 })}${letter}`;
}

/** Whole rupees, for averages and guesses. Paise would look more exact than they are. */
export const wholeRupees = (paise) => Math.round(paise / 100) * 100;

/** The amount as it goes into a text field. */
export const plainAmount = (paise) => (paise / 100).toFixed(paise % 100 ? 2 : 0);

/** Split an amount into equal parts that add up exactly. The first parts carry the odd paise. */
export function shareOut(paise, people) {
  const base = Math.floor(paise / people);
  return Array.from({ length: people }, (_, index) => base + (index < paise - base * people ? 1 : 0));
}

export const median = (numbers) => [...numbers].sort((a, b) => a - b)[Math.floor(numbers.length / 2)] ?? 0;
