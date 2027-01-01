import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readMessage, readMessages } from '../book/message.js';
import { readNarration, readStatement } from '../book/statement.js';
import { buildUpi, checksum, payLink, readAnswer, readCode } from '../book/upi.js';

const today = '2027-01-02';

test('UPI codes', () => {
  const link = 'upi://pay?pa=shop@okaxis&pn=Tea%20Stall&am=30.00&cu=INR&tn=Chai';
  assert.deepEqual(readCode(link), { upi: 'shop@okaxis', merchant: 'Tea Stall', paise: 3000, note: 'Chai', ref: '', link, signed: false, fixed: true });
  const open = readCode('UPI://PAY?pa=q123.abc-1@ybl');
  assert.deepEqual([open.upi, open.merchant, open.paise, open.fixed], ['q123.abc-1@ybl', 'q123.abc-1@ybl', null, false]);
  assert.equal(readCode('upi:pay?pa=shop@okaxis').upi, 'shop@okaxis');
  assert.equal(readCode('upi://pay?pa=shop@okaxis&am=100&mam=50').fixed, false);
  assert.equal(readCode('upi://pay?pa=shop@okaxis&am=100&mam=null').fixed, true);
  for (const text of ['https://example.com?pa=shop@okaxis', 'upi://mandate?pa=shop@okaxis', 'upi://pay?pn=NoId', 'upi://pay?pa=not-an-id', 'upi://pay?pa=shop@okaxis&cu=USD', '000201010211', '', null, 'javascript:alert(1)']) assert.equal(readCode(text), null, String(text));
});

const field = (name, value) => `${name}${String(value.length).padStart(2, '0')}${value}`;
const bharat = (...fields) => { const body = `000201${fields.join('')}6304`; return body + checksum(body); };

test('Bharat QR codes', () => {
  assert.equal(checksum('123456789'), '29B1');
  const shop = [field('01', '11'), field('26', field('00', 'A000000524') + field('01', 'chai.shop@ybl')), field('52', '5814'), field('53', '356')];
  const open = readCode(bharat(...shop, field('58', 'IN'), field('59', 'CHAI SHOP'), field('60', 'PUNE')));
  assert.deepEqual([open.upi, open.merchant, open.paise, open.link], ['chai.shop@ybl', 'CHAI SHOP', null, 'upi://pay?pa=chai.shop@ybl&pn=CHAI%20SHOP&mc=5814&cu=INR']);
  const priced = readCode(bharat(...shop, field('54', '45.50'), field('58', 'IN'), field('59', 'CHAI SHOP')));
  assert.deepEqual([priced.paise, priced.fixed, priced.link], [4550, true, 'upi://pay?pa=chai.shop@ybl&pn=CHAI%20SHOP&mc=5814&am=45.50&cu=INR']);
  const good = bharat(...shop, field('59', 'CHAI SHOP'));
  assert.equal(readCode(`${good.slice(0, -4)}0000`), null, 'a code with a wrong check is refused');
  assert.equal(readCode(bharat(field('26', field('01', 'shop@ybl')), field('53', '840'))), null, 'another currency');
  assert.equal(readCode(bharat(field('02', '4403847800202706'), field('53', '356'), field('59', 'CARDS ONLY'))), null, 'no UPI in it');
});

test('the payment link keeps what the shop wrote', () => {
  const payment = { upi: 'shop@okaxis', merchant: 'Tea & Co', paise: 3050, note: 'Two cups' };
  assert.equal(buildUpi(payment), 'upi://pay?pa=shop@okaxis&pn=Tea%20%26%20Co&am=30.50&cu=INR&tn=Two%20cups');
  assert.deepEqual([readCode(buildUpi(payment)).merchant, readCode(buildUpi(payment)).paise], ['Tea & Co', 3050]);
  assert.equal(payLink(payment), buildUpi(payment));
  const scanned = 'upi://pay?pa=shop@okaxis&pn=Tea&mc=5814&tr=ABC123';
  assert.equal(payLink({ ...payment, link: scanned }), `${scanned}&am=30.50&cu=INR`);
  assert.equal(payLink({ ...payment, link: `${scanned}&cu=INR` }), `${scanned}&cu=INR&am=30.50`);
  assert.equal(payLink({ ...payment, link: 'upi://pay?am=&pa=shop@okaxis&cu=INR' }), 'upi://pay?pa=shop@okaxis&cu=INR&am=30.50');
  assert.equal(payLink({ ...payment, link: `${scanned}&am=99.00` }), `${scanned}&am=99.00`);
  const signed = `${scanned}&mode=02&sign=MEUCIQ==`;
  assert.equal(payLink({ ...payment, link: signed, signed: true }), signed, 'a signed code is never changed');
});

test('answers of UPI apps', () => {
  assert.deepEqual(readAnswer('txnId=AXI1&responseCode=00&Status=SUCCESS&txnRef=T1&ApprovalRefNo=700212345678'), { state: 'success', ref: '700212345678' });
  assert.deepEqual(readAnswer('txnId=AXI1&Status=FAILURE&ApprovalRefNo=null'), { state: 'failed', ref: 'AXI1' });
  assert.equal(readAnswer('Status=Submitted').state, 'submitted');
  for (const text of ['', null, undefined, 'Status=undefined', 'hello']) assert.deepEqual(readAnswer(text), { state: 'unknown', ref: '' });
});

test('bank messages in the words of each bank', () => {
  const messages = {
    'Sent Rs.120.00\nFrom HDFC Bank A/C *1234\nTo CHAI POINT\nOn 01/01/27\nRef 700112345678\nNot You?\nCall 1800/SMS BLOCK UPI to 7300': ['out', 12000, '2027-01-01', 'Chai Point', '', '700112345678', 'UPI'],
    'ICICI Bank Acct XX123 debited for Rs 1,250.50 on 31-Dec-26; BOOK WORLD PVT LTD credited. UPI:636512345678. Call 1800 for dispute.': ['out', 125050, '2026-12-31', 'Book World', '', '636512345678', 'UPI'],
    'Dear UPI user A/C X1234 debited by 60.0 on date 01Jan27 trf to RAMESH TEA Refno 700112345679. If not u? call 1800. -SBI': ['out', 6000, '2027-01-01', 'Ramesh Tea', '', '700112345679', 'UPI'],
    'INR 75.00 debited\nA/c no. XX1234\n02-01-27, 09:15:30\nUPI/P2M/700212345670/METRO CARD\nNot you? SMS BLOCKUPI\nAxis Bank': ['out', 7500, '2027-01-02', 'Metro Card', '', '700212345670', 'UPI'],
    'Sent Rs.15.00 from Kotak Bank AC X1234 to chai.q1@paytm on 01-01-27.UPI Ref 700112345670. Not you, https://example.com/x': ['out', 1500, '2027-01-01', 'chai.q1@paytm', 'chai.q1@paytm', '700112345670', 'UPI'],
    'A/c X0298 debited INR 80.00 Dt 01-01-27 21:25:48 to SUNIL thru UPI:700112345671.Bal INR 165.00 Not u?Fwd this SMS to 9264': ['out', 8000, '2027-01-01', 'Sunil', '', '700112345671', 'UPI'],
    'Rs.499.00 spent on your SBI Credit Card ending with 1234 at FILMS ONLINE on 30/12/26. Trxn. not done by you?': ['out', 49900, '2026-12-30', 'Films Online', '', '', 'Card'],
    'Dear Customer, Acct XX123 is credited with Rs 500.00 on 01-Jan-27 from ASHA K. UPI:700112345672-ICICI Bank.': ['in', 50000, '2027-01-01', 'Asha K', '', '700112345672', 'UPI'],
    'Your A/C XXXXXXX1234 is debited by INR 70.00 on 01/01/27 17:30. New Bal :INR 5000.00': ['out', 7000, '2027-01-01', 'Bank payment', '', '', 'Bank'],
  };
  for (const [text, wanted] of Object.entries(messages)) {
    const read = readMessage(text, today);
    assert.ok(read, text);
    assert.deepEqual([read.kind, read.paise, read.date, read.merchant, read.upi, read.ref, read.method], wanted, text);
  }
  assert.equal(readMessage('INR 75.00 debited\nA/c no. XX1234\n02-01-27, 09:15:30\nUPI/P2M/700212345670/METRO', today).time, '09:15');
});

test('messages about money that did not move are left alone', () => {
  for (const text of ['123456 is your OTP for a transaction of Rs.1,249.00 at BOOK WORLD. Do not share it.', 'Payment of Rs.34,567.80 for your Credit Card XX4821 is due on 10-JAN-27. Please ignore if paid.', 'Rs.199.00 will be debited on 05-01-27 for FILMS ONLINE autopay.', 'Your UPI payment of Rs 120 to CHAI POINT has failed.', 'Asha has requested Rs 300 from you on UPI.', 'Get a loan up to Rs 5 lakh credited today! T&C apply.', 'Payment of Rs 25,000.00 has been received on your Credit Card XX5678 on 01-JAN-27.', 'USD 12.00 spent using Card XX5678 on 01-Jan-27 on SOFTWARE CO. Avl Limit: INR 1,49,000.00.', 'Your A/C has Avl BAL of INR 1,234.56', 'See you at 5', '', null]) assert.equal(readMessage(text, today), null, String(text));
});

test('several messages at once', () => {
  const pasted = 'Sent Rs.120.00\nFrom HDFC Bank A/C *1234\nTo CHAI POINT\nOn 01/01/27\nRef 700112345678\n\nHello, call me\n\nRs.60.00 debited from a/c **1234 on 02-01-27 to VPA bus@okaxis(UPI Ref No 700212345679)';
  assert.deepEqual(readMessages(pasted, today).map((one) => [one.merchant, one.paise]), [['Chai Point', 12000], ['bus@okaxis', 6000]]);
  assert.equal(readMessages('Rs.60.00 debited from a/c **1234 on 02-01-27 to VPA bus@okaxis', today).length, 1);
  assert.deepEqual(readMessages('nothing here', today), []);
});

test('descriptions in bank statements', () => {
  const read = (text) => { const { merchant, upi, ref, method } = readNarration(text); return [merchant, upi, ref, method]; };
  assert.deepEqual(read('UPI-CHAI POINT LTD-CHAI-POINT@PTYBL-YESB0PTMUPI-700212345678-PAYMENT FROM PHONE'), ['Chai Point', 'chai-point@ptybl', '700212345678', 'UPI']);
  assert.deepEqual(read('TO TRANSFER-UPI/DR/700212345678/CHAI POI/HDFC/chai@hdf/Payment--'), ['Chai Poi', 'chai@hdf', '700212345678', 'UPI']);
  assert.deepEqual(read('UPI/700212345678/Payment from Ph/blinkit@hdfcbank/HDFC BANK/ICI1234'), ['blinkit', 'blinkit@hdfcbank', '700212345678', 'UPI']);
  assert.deepEqual(read('UPI/P2A/700212345678/ASHA KUMARI/State Ban/UPI'), ['Asha Kumari', '', '700212345678', 'UPI']);
  assert.deepEqual(read('NEFT CR-HDFC0000001-ACME SOFTWARE PVT LTD-NAME-N12345'), ['Acme Software', '', '', 'Bank']);
  assert.deepEqual(read('ATM WDL-123456-MG ROAD PUNE'), ['Cash from the ATM', '', '', 'Bank']);
  assert.deepEqual(read('POS 4123XXXXXXXX1234 BOOK WORLD'), ['Book World', '', '', 'Card']);
});

test('statements of different banks', () => {
  const short = (text) => readStatement(text).map((one) => [one.date, one.kind, one.paise, one.merchant]);
  assert.deepEqual(short('My Bank,,,,,,\nAccount No : 501,,,,,,\n\nDate,Narration,Chq./Ref.No.,Value Dt,Withdrawal Amt.,Deposit Amt.,Closing Balance\n02/12/26,NEFT CR-HDFC0000001-ACME SOFTWARE-X-N1,N1,02/12/26,,"52,000.00",1000.00\n01/12/26,UPI-CHAI POINT-CHAI@PTYBL-YESB0PTMUPI-700212345678-PAY,1,01/12/26,340.00,,1000.00\n*** end ***,,,,,,'), [['2026-12-01', 'out', 34000, 'Chai Point'], ['2026-12-02', 'in', 5200000, 'Acme Software']]);
  assert.deepEqual(short('Txn Date\tValue Date\tDescription\tRef No./Cheque No.\tDebit\tCredit\tBalance\n1 Dec 2026\t1 Dec 2026\tTO TRANSFER-UPI/DR/700212345678/METRO/HDFC/metro@hdf/Pay--\t\t120.00\t \t1,000.00\n'), [['2026-12-01', 'out', 12000, 'Metro']]);
  assert.deepEqual(short('Date,Remarks,Tran Id,UTR Number,Amount,Dr/Cr,Balance\n07/12/2026,UPI/700212345673/DR/JIO/YESB/jio@yesbank/UPI,S1,,299.00,(Dr),1\n08/12/2026,Salary for Nov,S2,,30000.00 (Cr),(Cr),1\n'), [['2026-12-07', 'out', 29900, 'Jio'], ['2026-12-08', 'in', 3000000, 'Salary for Nov']]);
  assert.throws(() => readStatement('hello,world\n1,2'), /could not find the columns/);
  assert.throws(() => readStatement('Date,Narration,Debit,Credit\n'), /no payments/);
});
