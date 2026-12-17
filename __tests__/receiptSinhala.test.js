import {
  buildReceipt, buildPaymentReceipt, isRichReceipt, receiptLinesToHtml, billLanguageOf, saleProfit,
} from '../src/utils/receipt';
import { setBusinessMode, setCurrency } from '../src/utils/format';

const sale = (over = {}) => ({
  receipt_no: 'INV-000123',
  created_at: new Date(2026, 0, 2, 9, 5, 7).toISOString(),
  cashier: 'Owner',
  items: [
    { id: 'p1', name: 'Orange', price: 500, qty: 1 },
    { id: 'p2', name: 'Sunlight Soap', price: 60, qty: 1, discount_type: 'fixed', discount_value: 5 },
  ],
  subtotal: 555,
  discount: 0,
  total: 555,
  payment_method: 'Cash',
  payments: [{ method: 'Cash', amount: 555 }],
  cash_tendered: 1000,
  change_given: 445,
  ...over,
});

// All the text of a receipt, whatever kind of line it is
const textOf = (lines) => lines
  .map((l) => (typeof l === 'string' ? l : l.text ?? l.cells.join(' ')))
  .join('\n')
  .replace(/ {2,}/g, ' ');

beforeEach(() => {
  setCurrency('Rs.');
  setBusinessMode('retail');
});

describe('bill language', () => {
  it('defaults to English for anything but Sinhala', () => {
    expect(billLanguageOf({})).toBe('en');
    expect(billLanguageOf({ bill_language: 'xx' })).toBe('en');
    expect(billLanguageOf({ bill_language: 'si' })).toBe('si');
  });

  it('keeps English bills as plain text lines', () => {
    const lines = buildReceipt(sale(), { store_name: 'Shop' }, { paperMm: 80 });
    expect(isRichReceipt(lines)).toBe(false);
    expect(textOf(lines)).toContain('Invoice No: INV-000123');
  });
});

describe.each([58, 80])('Sinhala sale bill on %imm paper', (paperMm) => {
  const lines = buildReceipt(sale(), { store_name: 'JAAN Network', phone: '076 593 3255' }, { paperMm, lang: 'si' });
  const text = textOf(lines);

  it('uses Sinhala labels', () => {
    expect(isRichReceipt(lines)).toBe(true);
    ['දුරකථන: 076 593 3255', 'ඉන්වොයිස් අංකය: INV-000123', 'දිනය: 2026-01-02 09:05:07',
      'පාරිභෝගිකයා: Walk-in Customer', 'මුදල්කරු: Owner', 'උප එකතුව:', 'මුළු එකතුව:',
      'ගෙවීම් ක්‍රමය: මුදල්', 'ගෙවූ මුදල:', 'ශේෂය:', 'ස්තූතියි!'].forEach((t) => expect(text).toContain(t));
  });

  it('keeps product names and amounts as typed', () => {
    expect(text).toContain('Orange');
    expect(text).toContain('Rs. 555.00');
    expect(text).toContain('Rs. 445.00');
  });

  it('puts the total in bold, aligned to the right', () => {
    const total = lines.find((l) => l.t === 'cells' && l.cells[0] === 'මුළු එකතුව:');
    expect(total.bold).toBe(true);
    expect(total.cells[1].replace(/ +/g, ' ')).toBe('Rs. 555.00');
  });

  it('builds HTML for the print dialog', () => {
    const html = receiptLinesToHtml(lines);
    expect(html).toContain('මුළු එකතුව:');
    expect(html).not.toContain('<script');
  });
});

it('keeps the owner\'s own footer in a Sinhala bill', () => {
  const lines = buildReceipt(sale(), { footer: 'Thank you for your business!' }, { lang: 'si' });
  expect(textOf(lines)).toContain('Thank you for your business!');
});

it('prints a Sinhala payment receipt', () => {
  const lines = buildPaymentReceipt({
    receipt_no: 'PAY-000001', at: new Date(2026, 0, 3).toISOString(), customer_name: 'Saman Stores',
    amount: 2000, method: 'Cash', balance_before: 5000, balance_after: 3000,
    applied: [{ receipt_no: 'INV-1', amount: 2000, remaining: 0 }],
  }, {}, { lang: 'si' });
  const text = textOf(lines);
  ['ගෙවීම් රිසිට්පත', 'පෙර හිඟ මුදල:', 'ගෙවූ මුදල:', 'ගෙවූ ක්‍රමය: මුදල්', 'ගෙවිය යුතු ශේෂය:', 'සම්පූර්ණයෙන් ගෙවා ඇත']
    .forEach((t) => expect(text).toContain(t));
});

describe('profit (ලාභය)', () => {
  const costly = (over) => sale({
    items: [
      { id: 'p1', name: 'Orange', price: 500, qty: 2, cost: 400 },
      { id: 'p2', name: 'Soap', price: 60, qty: 1, cost: 45 },
    ],
    subtotal: 1060, total: 1060, payments: [{ method: 'Cash', amount: 1060 }], cash_tendered: 1060, change_given: 0,
    ...over,
  });

  it('is the selling price minus the cost price', () => {
    expect(saleProfit(costly())).toBe(1060 - (2 * 400 + 45));
  });

  it('takes off bill discounts and returned items', () => {
    expect(saleProfit(costly({ total: 1000, discount: 60 }))).toBe(1000 - 845);
    expect(saleProfit(costly({ refunded_amount: 500, refunded_qty: { p1: 1 } }))).toBe(560 - 445);
  });

  it('prints under the paid amount on Sinhala bills only', () => {
    const si = buildReceipt(costly(), {}, { lang: 'si' });
    const paidAt = si.findIndex((l) => l.cells?.[0] === 'ගෙවූ මුදල:');
    expect(si[paidAt + 1].cells[0]).toBe('ලාභය:');
    expect(si[paidAt + 1].cells[1].replace(/ +/g, ' ')).toBe('Rs. 215.00');
    expect(buildReceipt(costly(), {}, {}).join('\n')).not.toMatch(/Profit|ලාභය/);
  });
});
