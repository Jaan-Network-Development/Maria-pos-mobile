import { buildPayment, paymentsOf, creditPortion, paymentLabel, REPAYMENT_METHODS } from '../src/utils/payments';
import { setBusinessMode, setCurrency } from '../src/utils/format';

const cash = (amount) => ({ method: 'Cash', amount: String(amount) });
const pay = (method, amount, extra = {}) => ({ method, amount: String(amount), ...extra });
const shop = { id: 'c1', segment: 'distributor', credit_limit: 1000, credit_balance: 700 };
const walkInCustomer = { id: 'c2', segment: 'retail' };

beforeEach(() => {
  setCurrency('Rs.');
  setBusinessMode('retail');
});

describe('buildPayment: cash', () => {
  it('records exact cash with no change', () => {
    expect(buildPayment([cash(500)], 500)).toEqual({
      payments: [{ method: 'Cash', amount: 500 }],
      payment_method: 'Cash',
      cash_tendered: 500,
      change_given: 0,
    });
  });

  it('gives change when more cash is handed over', () => {
    const res = buildPayment([cash(1000)], 735.5);
    expect(res.change_given).toBe(264.5);
    expect(res.cash_tendered).toBe(1000);
    expect(res.payments).toEqual([{ method: 'Cash', amount: 735.5 }]);
  });

  it('rejects too little cash', () => {
    expect(buildPayment([cash(400)], 500).error).toBe('Still to pay: Rs. 100.00.');
  });

  it('avoids floating-point errors', () => {
    expect(buildPayment([cash(0.3)], 0.1 + 0.2).error).toBeUndefined();
  });
});

describe('buildPayment: validation', () => {
  it('requires at least one payment', () => {
    expect(buildPayment([], 100).error).toBe('Add a payment.');
  });

  it('rejects zero, negative or blank amounts', () => {
    expect(buildPayment([cash(0)], 100).error).toMatch(/greater than zero/);
    expect(buildPayment([cash(-5)], 100).error).toMatch(/greater than zero/);
    expect(buildPayment([cash('')], 100).error).toMatch(/greater than zero/);
    expect(buildPayment([cash('abc')], 100).error).toMatch(/greater than zero/);
  });

  it('rejects non-cash payments above the total', () => {
    expect(buildPayment([pay('Card', 600)], 500).error).toMatch(/more than the total/);
  });

  it('rejects cash when other payments already cover the total', () => {
    expect(buildPayment([pay('Card', 500), cash(100)], 500).error).toMatch(/Remove the cash payment/);
  });

  it('needs a cheque number and a valid cheque date', () => {
    expect(buildPayment([pay('Cheque', 500)], 500).error).toBe('Enter the cheque number.');
    expect(buildPayment([pay('Cheque', 500, { reference: '123', cheque_date: '31/12/2026' })], 500).error)
      .toBe('Enter the cheque date as YYYY-MM-DD.');
    expect(buildPayment([pay('Cheque', 500, { reference: '123', cheque_date: '2026-12-31' })], 500).error)
      .toBeUndefined();
  });
});

describe('buildPayment: split payments', () => {
  it('splits card and cash, with change on the cash part', () => {
    const res = buildPayment([pay('Card', 300), cash(500)], 700);
    expect(res.payment_method).toBe('Split');
    expect(res.payments).toEqual([{ method: 'Cash', amount: 400 }, { method: 'Card', amount: 300 }]);
    expect(res.cash_tendered).toBe(500);
    expect(res.change_given).toBe(100);
  });

  it('keeps trimmed references and drops blank ones', () => {
    const res = buildPayment([pay('Bank Transfer', 200, { reference: '  TX9 ', bank: ' ', cheque_date: '' })], 200);
    expect(res.payments).toEqual([{ method: 'Bank Transfer', amount: 200, reference: 'TX9' }]);
    expect(res.cash_tendered).toBeNull();
    expect(res.change_given).toBeNull();
  });

  it('reports a single method when two rows use the same method', () => {
    expect(buildPayment([pay('Card', 100), pay('Card', 50)], 150).payment_method).toBe('Card');
  });
});

describe('buildPayment: credit', () => {
  it('requires a customer', () => {
    expect(buildPayment([pay('Credit', 500)], 500).error).toBe('Select a customer for the credit amount.');
  });

  it('allows credit with paid-now cash', () => {
    const res = buildPayment([cash(200), pay('Credit', 300)], 500, { customer: walkInCustomer });
    expect(res.payment_method).toBe('Split');
    expect(creditPortion(res)).toBe(300);
    expect(res.change_given).toBe(0);
  });

  it('ignores credit limits in retail mode', () => {
    expect(buildPayment([pay('Credit', 5000)], 5000, { customer: shop }).error).toBeUndefined();
  });

  it('enforces the shop credit limit in distributor mode', () => {
    setBusinessMode('distributor');
    expect(buildPayment([pay('Credit', 300)], 300, { customer: shop }).error).toBeUndefined();
    expect(buildPayment([pay('Credit', 300.01)], 300.01, { customer: shop }).error)
      .toBe('Exceeds available credit (Rs. 300.00).');
  });

  it('shows zero available credit when the shop is over its limit', () => {
    setBusinessMode('distributor');
    const over = { ...shop, credit_balance: 1200 };
    expect(buildPayment([pay('Credit', 1)], 1, { customer: over }).error).toBe('Exceeds available credit (Rs. 0.00).');
  });

  it('does not apply shop limits to retail customers in distributor mode', () => {
    setBusinessMode('distributor');
    expect(buildPayment([pay('Credit', 99999)], 99999, { customer: walkInCustomer }).error).toBeUndefined();
  });
});

describe('stored sale helpers', () => {
  it('reads payments from older sales that only stored payment_method', () => {
    expect(paymentsOf({ payment_method: 'Card', total: '250' })).toEqual([{ method: 'Card', amount: 250 }]);
    expect(paymentsOf({ total: 10 })).toEqual([{ method: 'Cash', amount: 10 }]);
    expect(creditPortion({ payment_method: 'Credit', total: 99.999 })).toBe(100);
  });

  it('labels payments with their details', () => {
    expect(paymentLabel({ method: 'Cash' })).toBe('Cash');
    expect(paymentLabel({ method: 'Cheque', reference: '55', bank: 'BOC', cheque_date: '2026-01-01' }))
      .toBe('Cheque (BOC, No. 55, dated 2026-01-01)');
    expect(paymentLabel({ method: 'Card', reference: 'A1' })).toBe('Card (Ref A1)');
  });

  it('does not offer Credit to repay credit', () => {
    expect(REPAYMENT_METHODS.map((m) => m.key)).not.toContain('Credit');
  });
});
