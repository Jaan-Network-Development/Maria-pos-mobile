import {
  money, round2, round3, setCurrency, setBusinessMode, lineNet, lineGross, lineDiscount, discountLabel,
  qtyLabel, packLabel, splitCases, caseSize, priceFor, priceTypeOf, itemUnits, parseDateKey,
  localDateKey, daysLate, dueDateKey, expiryInfo, isOutOfStock, isLowStock, isUnlimited, segmentOf,
  isShopCustomer, escapeHtml,
} from '../src/utils/format';

beforeEach(() => {
  setCurrency('Rs.');
  setBusinessMode('retail');
});

describe('money and rounding', () => {
  it('formats with the current currency', () => {
    expect(money(1234.5)).toBe('Rs. 1234.50');
    setCurrency('$');
    expect(money('7')).toBe('$ 7.00');
  });

  it('falls back to Rs. for a blank currency and 0 for bad numbers', () => {
    setCurrency('   ');
    expect(money('abc')).toBe('Rs. 0.00');
  });

  it('rounds money to 2 and quantities to 3 decimals', () => {
    expect(round2(0.1 + 0.2)).toBe(0.3);
    expect(round2(19.999)).toBe(20);
    expect(round3(0.1234)).toBe(0.123);
    expect(round2(undefined)).toBe(0);
  });
});

describe('line discounts', () => {
  const line = { price: 100, qty: 3 };

  it('applies percent discounts to the whole line', () => {
    expect(lineNet({ ...line, discount_type: 'percent', discount_value: 10 })).toBe(270);
  });

  it('applies fixed discounts per unit and never goes below zero', () => {
    expect(lineNet({ ...line, discount_type: 'fixed', discount_value: 15 })).toBe(255);
    expect(lineNet({ ...line, discount_type: 'fixed', discount_value: 500 })).toBe(0);
  });

  it('clamps percent discounts to 0..100', () => {
    expect(lineNet({ ...line, discount_type: 'percent', discount_value: 150 })).toBe(0);
    expect(lineNet({ ...line, discount_type: 'percent', discount_value: -20 })).toBe(300);
  });

  it('reads the legacy itemDiscount field from older sales', () => {
    expect(lineDiscount({ itemDiscount: 5 })).toEqual({ type: 'percent', value: 5 });
    expect(lineNet({ ...line, item_discount: 50 })).toBe(150);
  });

  it('computes gross without discount', () => {
    expect(lineGross({ price: '12.5', qty: 4, discount_value: 50 })).toBe(50);
  });

  it('labels discounts', () => {
    expect(discountLabel({ discount_type: 'percent', discount_value: 0 })).toBe('');
    expect(discountLabel({ discount_type: 'percent', discount_value: 10 })).toBe('10% off');
    expect(discountLabel({ discount_type: 'fixed', discount_value: 5 })).toBe('Rs. 5.00 off each');
    expect(discountLabel({ discount_type: 'fixed', discount_value: 5, sell_by: 'weight', unit: 'kg' }))
      .toBe('Rs. 5.00 off per kg');
  });
});

describe('quantities, weights and cases', () => {
  it('labels counted and weighed quantities', () => {
    expect(qtyLabel({ qty: 3 })).toBe('3');
    expect(qtyLabel({ qty: 0.75, sell_by: 'weight', unit: 'kg' })).toBe('0.750 kg');
    expect(qtyLabel({ qty: 250, sell_by: 'weight', unit: 'g' })).toBe('250 g');
  });

  it('counts a weighed line as one item', () => {
    expect(itemUnits({ qty: 2.5, sell_by: 'weight' })).toBe(1);
    expect(itemUnits({ qty: 0, sell_by: 'weight' })).toBe(0);
    expect(itemUnits({ qty: 4 })).toBe(4);
  });

  it('ignores cases in retail mode', () => {
    expect(caseSize({ case_size: 24 })).toBe(0);
    expect(packLabel({ case_size: 24, qty: 30 })).toBe('30');
  });

  it('splits into cases in distributor mode', () => {
    setBusinessMode('distributor');
    const item = { case_size: 24 };
    expect(splitCases(item, 53)).toEqual({ cases: 2, pieces: 5 });
    expect(packLabel(item, 53)).toBe('2 cs + 5 pcs');
    expect(packLabel(item, 48)).toBe('2 cs');
    expect(packLabel(item, 5)).toBe('5 pcs');
    expect(packLabel(item, 53, true)).toBe('2cs+5');
    expect(caseSize({ case_size: 1 })).toBe(0);
    expect(caseSize({ case_size: 24, sell_by: 'weight' })).toBe(0);
  });
});

describe('price types', () => {
  const product = { price: 100, wholesale_price: 80 };

  it('uses wholesale prices for wholesale customers in retail mode too', () => {
    expect(priceTypeOf({ price_type: 'wholesale' })).toBe('wholesale');
    expect(priceTypeOf({ price_type: 'retail' })).toBe('retail');
    expect(priceTypeOf(null)).toBe('retail');
    expect(priceFor(product, 'wholesale').price).toBe(80);
  });

  it('uses wholesale prices for wholesale customers in distributor mode', () => {
    setBusinessMode('distributor');
    expect(priceTypeOf({ price_type: 'wholesale' })).toBe('wholesale');
    const priced = priceFor(product, 'wholesale');
    expect(priced.price).toBe(80);
    expect(priced.retail_price).toBe(100);
    expect(priced.price_type).toBe('wholesale');
  });

  it('falls back to retail when there is no wholesale price', () => {
    setBusinessMode('distributor');
    expect(priceFor({ price: 100 }, 'wholesale')).toMatchObject({ price: 100, price_type: 'retail' });
  });

  it('switching back to retail restores the retail price of a repriced line', () => {
    setBusinessMode('distributor');
    const wholesaleLine = priceFor(product, 'wholesale');
    expect(priceFor(wholesaleLine, 'retail').price).toBe(100);
  });
});

describe('dates', () => {
  it('parses valid YYYY-MM-DD dates only', () => {
    expect(parseDateKey('2026-02-28')).toBeInstanceOf(Date);
    expect(parseDateKey('2026-02-30')).toBeNull();
    expect(parseDateKey('2026-2-3')).toBeNull();
    expect(parseDateKey('')).toBeNull();
    expect(parseDateKey(undefined)).toBeNull();
    expect(parseDateKey(' 2028-02-29 ')).toBeInstanceOf(Date);
  });

  it('formats local date keys', () => {
    expect(localDateKey(new Date(2026, 0, 5, 23, 59))).toBe('2026-01-05');
  });

  it('works out the due date and days late of a credit bill', () => {
    const bill = { date: new Date(2026, 0, 1).toISOString(), remaining_amount: 100 };
    const customer = { payment_days: 10 };
    expect(dueDateKey(bill, customer)).toBe('2026-01-11');
    expect(daysLate(bill, customer, new Date(2026, 0, 11, 15))).toBe(0);
    expect(daysLate(bill, customer, new Date(2026, 0, 14))).toBe(3);
    expect(daysLate({ ...bill, remaining_amount: 0 }, customer, new Date(2026, 5, 1))).toBe(0);
    expect(daysLate({ ...bill, due_date: '2026-03-01' }, customer, new Date(2026, 2, 2))).toBe(1);
  });

  it('uses 30 payment days by default', () => {
    expect(dueDateKey({ date: new Date(2026, 0, 1) }, {})).toBe('2026-01-31');
  });
});

describe('stock and expiry', () => {
  it('flags out-of-stock and low stock', () => {
    expect(isOutOfStock({ stock: 0 })).toBe(true);
    expect(isLowStock({ stock: 5 })).toBe(true); // default threshold 5
    expect(isLowStock({ stock: 6 })).toBe(false);
    expect(isLowStock({ stock: 3, low_stock_threshold: 2 })).toBe(false);
  });

  it('never flags unlimited-quantity products', () => {
    const p = { stock: 0, unlimited_stock: true };
    expect(isUnlimited(p)).toBe(true);
    expect(isOutOfStock(p)).toBe(false);
    expect(isLowStock(p)).toBe(false);
  });

  it('describes expiry status', () => {
    const now = new Date(2026, 5, 10);
    expect(expiryInfo({}, now)).toBeNull();
    expect(expiryInfo({ expiry_date: '2026-06-09' }, now)).toMatchObject({ status: 'expired', label: 'Expired 2026-06-09' });
    expect(expiryInfo({ expiry_date: '2026-06-10' }, now)).toMatchObject({ days: 0, status: 'soon', label: 'Expires today' });
    expect(expiryInfo({ expiry_date: '2026-06-11' }, now).label).toBe('Expires in 1 day');
    expect(expiryInfo({ expiry_date: '2026-07-10' }, now).status).toBe('soon');
    expect(expiryInfo({ expiry_date: '2026-07-11' }, now)).toMatchObject({ status: 'ok', label: 'Exp 2026-07-11' });
  });
});

describe('customers', () => {
  it('works out the segment of older customers', () => {
    expect(segmentOf({ segment: 'retail', area: 'X' })).toBe('retail');
    expect(segmentOf({ price_type: 'wholesale' })).toBe('distributor');
    expect(segmentOf({ area: 'North' })).toBe('distributor');
    expect(segmentOf({ name: 'Walk' })).toBe('retail');
    expect(isShopCustomer({ contact_name: 'Bob' })).toBe(true);
  });
});

it('escapes HTML for PDF reports', () => {
  expect(escapeHtml('<b>"A&B"</b>')).toBe('&lt;b&gt;&quot;A&amp;B&quot;&lt;/b&gt;');
});
