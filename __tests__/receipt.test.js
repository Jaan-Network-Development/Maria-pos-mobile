import { buildReceipt, buildPaymentReceipt } from '../src/utils/receipt';
import { setBusinessMode, setCurrency } from '../src/utils/format';

const sale = (over = {}) => ({
  receipt_no: 'RCP-000123',
  created_at: new Date(2026, 0, 2, 9, 5, 7).toISOString(),
  cashier: 'Owner',
  items: [
    { id: 'p1', name: 'Ceylon Premium Black Tea (100g)', price: 450, qty: 2, discount_type: 'percent', discount_value: 10 },
    { id: 'p2', name: 'Rice', price: 250, qty: 0.75, sell_by: 'weight', unit: 'kg' },
  ],
  subtotal: 997.5,
  discount: 0,
  total: 997.5,
  payment_method: 'Cash',
  payments: [{ method: 'Cash', amount: 997.5 }],
  cash_tendered: 1000,
  change_given: 2.5,
  ...over,
});

const find = (lines, text) => lines.find((l) => l.includes(text));

beforeEach(() => {
  setCurrency('Rs.');
  setBusinessMode('retail');
});

describe.each([[58, 32], [80, 48]])('%imm paper', (paperMm, width) => {
  it(`never prints a line wider than ${width} columns`, () => {
    const lines = buildReceipt(
      sale({ items: [...sale().items, { id: 'p3', name: 'X'.repeat(60), price: 123456.78, qty: 999 }] }),
      { store_name: 'A very long store name that has to wrap onto more lines', address: '1 Main St', phone: '011' },
      { paperMm }
    );
    lines.forEach((l) => expect(l.length).toBeLessThanOrEqual(width));
    expect(lines[0]).toBe('='.repeat(width));
  });
});

describe('sale receipt', () => {
  it('shows header, items, totals, payment and change', () => {
    const lines = buildReceipt(sale(), { store_name: 'Maria Shop', footer: 'Come again' }, { paperMm: 80 });
    expect(find(lines, 'Maria Shop')).toBeTruthy();
    expect(find(lines, 'Invoice No: RCP-000123')).toBeTruthy();
    expect(find(lines, 'Date: 2026-01-02 09:05:07')).toBeTruthy();
    expect(find(lines, 'Customer: Walk-in Customer')).toBeTruthy();
    expect(find(lines, '0.750kg')).toBeTruthy();
    expect(find(lines, 'Discount 10%')).toBeTruthy();
    // Amounts are right-aligned under the widest figure (1000.00), so the symbol stays in one column
    expect(find(lines, 'TOTAL:')).toMatch(/Rs\. +997\.50$/);
    expect(find(lines, 'Paid Amount:')).toMatch(/1000\.00$/);
    expect(find(lines, 'Change:')).toMatch(/2\.50$/);
    expect(find(lines, 'Come again')).toBeTruthy();
    expect(find(lines, 'REPRINT')).toBeUndefined();
    expect(find(lines, 'Credit Due')).toBeUndefined();
  });

  it('marks reprints', () => {
    expect(find(buildReceipt(sale(), {}, { reprint: true }), '*** REPRINT ***')).toBeTruthy();
  });

  it('shows the bill discount', () => {
    const lines = buildReceipt(sale({ discount: 97.5, total: 900, cash_tendered: 900, change_given: 0 }), {}, { paperMm: 80 });
    expect(find(lines, 'Discount:')).toMatch(/-Rs\. +97\.50$/);
    expect(find(lines, 'Change:')).toBeUndefined();
  });

  it('shows credit due and the customer balance for a credit sale', () => {
    const lines = buildReceipt(sale({
      customer_name: 'Kamal Stores',
      payment_method: 'Split',
      payments: [{ method: 'Cash', amount: 497.5 }, { method: 'Credit', amount: 500 }],
      cash_tendered: 497.5,
      change_given: 0,
      previous_balance: 1000,
      balance_after: 1500,
    }), {}, { paperMm: 80 });
    expect(find(lines, 'Customer: Kamal Stores')).toBeTruthy();
    expect(find(lines, 'Payment Method: Split')).toBeTruthy();
    expect(find(lines, 'Paid Amount:')).toMatch(/497\.50$/);
    expect(find(lines, 'Credit Due:')).toMatch(/500\.00$/);
    expect(find(lines, 'Previous Balance:')).toMatch(/1000\.00$/);
    expect(find(lines, 'Total Balance Due:')).toMatch(/1500\.00$/);
  });

  it('prints cheque details and refunds', () => {
    const lines = buildReceipt(sale({
      payment_method: 'Cheque',
      payments: [{ method: 'Cheque', amount: 997.5, reference: '000777', bank: 'BOC' }],
      cash_tendered: null,
      change_given: null,
      refunded_amount: 250,
    }), {}, { paperMm: 80 });
    expect(find(lines, 'Cheque (BOC, No. 000777)')).toBeTruthy();
    expect(find(lines, 'Refunded:')).toMatch(/-Rs\. +250\.00$/);
  });

  it('shows the case breakdown in distributor mode', () => {
    setBusinessMode('distributor');
    const lines = buildReceipt(sale({ items: [{ id: 'c', name: 'Cola', price: 200, qty: 53, case_size: 24 }] }));
    expect(find(lines, '= 2 cs + 5 pcs')).toBeTruthy();
  });

  it('uses a symbol currency without a space', () => {
    setCurrency('$');
    const total = find(buildReceipt(sale(), {}, { paperMm: 80 }), 'TOTAL:');
    expect(total).toMatch(/\$ *997\.50$/);
    expect(total).not.toMatch(/Rs\./);
  });
});

describe('payment (repayment) receipt', () => {
  const rep = {
    receipt_no: 'PAY-000001',
    at: new Date(2026, 0, 2).toISOString(),
    customer_name: 'Kamal Stores',
    cashier: 'Owner',
    amount: 700,
    method: 'Bank Transfer',
    reference: 'TX1',
    balance_before: 1500,
    balance_after: 800,
    applied: [
      { receipt_no: 'RCP-1', amount: 500, remaining: 0 },
      { receipt_no: 'RCP-2', amount: 200, remaining: 800 },
    ],
  };

  it('shows balances and the bills it paid', () => {
    const lines = buildPaymentReceipt(rep, {}, { paperMm: 80 });
    expect(find(lines, 'PAYMENT RECEIPT')).toBeTruthy();
    expect(find(lines, 'Previous Balance:')).toMatch(/1500\.00$/);
    expect(find(lines, 'Amount Paid:')).toMatch(/700\.00$/);
    expect(find(lines, 'Paid by: Bank Transfer (Ref TX1)')).toBeTruthy();
    expect(find(lines, 'BALANCE DUE:')).toMatch(/800\.00$/);
    expect(find(lines, 'Fully paid')).toBeTruthy();
    expect(find(lines, 'Rs. 800.00 still due')).toBeTruthy();
    lines.forEach((l) => expect(l.length).toBeLessThanOrEqual(48));
  });

  it('thanks the customer when everything is paid', () => {
    const lines = buildPaymentReceipt({ ...rep, balance_after: 0, applied: [] });
    expect(find(lines, 'BALANCE:')).toBeTruthy();
    expect(find(lines, 'All credit is now paid')).toBeTruthy();
  });
});
