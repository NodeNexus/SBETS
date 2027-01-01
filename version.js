/** The version of SBETS. sw.js, package.json and the Android build carry the same number, and a test checks that. */
export const VERSION = '3.0.0';

export const CHANGES = [
  {
    version: '3.0.0', date: '2027-01-02', title: 'A new book',
    items: [
      'A new look with a light and a dark theme, made for one hand',
      'A monthly limit that tells you what is safe to spend today, with money kept aside for open bills',
      'Rent, recharges, subscriptions and a salary that come back on their own date',
      'Split a payment with friends and collect it with a UPI code',
      'Paste bank messages or load a bank statement instead of typing',
      'Bharat QR codes, codes from pictures, and a torch for dark shops',
      'Insights: months, weekdays, shops, and what changed',
      'An Android app with a widget, reminders, a fingerprint lock and its own updates',
    ],
  },
  { version: '2.0.0', date: '2026-12-26', title: 'Works offline', items: ['Scan, pay and keep the entry in the browser', 'Budgets, warnings and CSV files'] },
  { version: '1.0.0', date: '2026-02-04', title: 'First version', items: ['Smart Business Expense Tracker System, the demo'] },
];

/** True when a version such as "3.10.0" is newer than "3.9.1". */
export function isNewer(version, than) {
  const [a, b] = [version, than].map((text) => String(text).split('.').map(Number));
  for (let i = 0; i < 3; i += 1) if ((a[i] || 0) !== (b[i] || 0)) return (a[i] || 0) > (b[i] || 0);
  return false;
}
