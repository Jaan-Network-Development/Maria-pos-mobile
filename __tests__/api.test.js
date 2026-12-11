// Integration tests for the on-device data layer: real api.js code against in-memory storage.
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import {
  authApi, settingsApi, dataApi, productsApi, customersApi, salesApi, uniqueReceiptNo,
} from '../src/services/api';
import { readProductCsv } from '../src/utils/productCsv';
import { getCurrency, setBusinessMode } from '../src/utils/format';

const cash = (amount) => ({ method: 'Cash', amount: String(amount) });
const credit = (amount) => ({ method: 'Credit', amount: String(amount) });

// Sells products the way the billing screen does
const sell = (lines, payment_rows, extra = {}) => {
  const subtotal = lines.reduce((s, l) => s + l.price * l.qty, 0);
  return salesApi.create({
    items: lines, subtotal, discount: 0, total: subtotal, payment_rows, ...extra,
  });
};

beforeEach(async () => {
  await AsyncStorage.clear();
  SecureStore.__store.clear();
  setBusinessMode('retail');
  await dataApi.startEmpty();
});

describe('auth (PIN)', () => {
  it('sets up, logs in and rejects a wrong PIN', async () => {
    expect(await authApi.isSetup()).toBe(false);
    await authApi.setup({ name: '  Maria ', pin: '1234' });
    expect(await authApi.isSetup()).toBe(true);
    const res = await authApi.login('1234');
    expect(res.user.full_name).toBe('Maria');
    await expect(authApi.login('0000')).rejects.toThrow('Incorrect PIN.');
  });

  it('only accepts 4 to 6 digit PINs', async () => {
    await expect(authApi.setup({ pin: '123' })).rejects.toThrow(/4 to 6 digits/);
    await expect(authApi.setup({ pin: '1234567' })).rejects.toThrow(/4 to 6 digits/);
    await expect(authApi.setup({ pin: '12ab' })).rejects.toThrow(/4 to 6 digits/);
  });

  it('changes the PIN only with the current one', async () => {
    await authApi.setup({ pin: '1234' });
    await expect(authApi.changePin('9999', '5555')).rejects.toThrow('Current PIN is incorrect.');
    await expect(authApi.changePin('1234', '55')).rejects.toThrow(/4 to 6 digits/);
    await authApi.changePin('1234', '5555');
    await expect(authApi.login('5555')).resolves.toBeTruthy();
  });
});

describe('settings', () => {
  it('returns defaults and applies currency and business mode', async () => {
    const s = await settingsApi.get();
    expect(s.store_name).toBe('MariaPOS');
    await settingsApi.save({ currency: 'LKR', business_mode: 'distributor', areas: [' North', 'north', '', 'South'] });
    expect(getCurrency()).toBe('LKR');
    const saved = await settingsApi.get();
    expect(saved.business_mode).toBe('distributor');
    expect(saved.areas).toEqual(['North', 'South']);
  });

  it('migrates the old business_type setting', async () => {
    await AsyncStorage.setItem('@mariapos_settings_v1', JSON.stringify({ business_type: 'distributor' }));
    expect((await settingsApi.get()).business_mode).toBe('distributor');
  });
});

describe('products', () => {
  it('creates a product, logs opening stock and finds it by barcode/SKU', async () => {
    const p = await productsApi.create({ name: 'Tea', price: '450', stock: '10', barcode: '012345678905', sku: 'TEA-1' });
    expect(p).toMatchObject({ price: 450, stock: 10, sell_by: 'unit', low_stock_threshold: 5 });
    expect((await productsApi.stockLog(p.id))[0]).toMatchObject({ delta: 10, reason: 'Opening stock' });
    expect((await productsApi.findByBarcode('0012345678905')).id).toBe(p.id); // EAN-13 form of a UPC-A
    expect((await productsApi.findByBarcode('tea-1')).id).toBe(p.id);
    expect(await productsApi.findByBarcode('')).toBeNull();
  });

  it('rejects invalid products', async () => {
    await productsApi.create({ name: 'A', price: 10, barcode: '111' });
    await expect(productsApi.create({ name: 'B', price: 10, barcode: '111' })).rejects.toThrow(/already used by "A"/);
    await expect(productsApi.create({ name: 'C', price: 10, discount_value: 150 })).rejects.toThrow(/100%/);
    await expect(productsApi.create({ name: 'D', price: 10, discount_type: 'fixed', discount_value: 11 }))
      .rejects.toThrow(/selling price/);
    await expect(productsApi.create({ name: 'E', price: 10, stock: 1.5 })).rejects.toThrow(/whole number/);
    await expect(productsApi.create({ name: 'F', price: 10, expiry_date: '2026-13-01' })).rejects.toThrow(/YYYY-MM-DD/);
    await expect(productsApi.create({ name: 'G', price: 10, case_size: 2.5 })).rejects.toThrow(/whole number/);
  });

  it('keeps unlimited-quantity products at zero stock and refuses stock adjustments', async () => {
    const p = await productsApi.create({ name: 'Service', price: 1000, stock: 50, unlimited_stock: true });
    expect(p.stock).toBe(0);
    await expect(productsApi.adjustStock(p.id, 5)).rejects.toThrow(/unlimited quantity/);
  });

  it('adjusts stock and refuses to go negative', async () => {
    const p = await productsApi.create({ name: 'Tea', price: 10, stock: 3 });
    await productsApi.adjustStock(p.id, 2, 'Delivery');
    await expect(productsApi.adjustStock(p.id, -6)).rejects.toThrow('Only 5 in stock; cannot remove 6.');
    await expect(productsApi.adjustStock(p.id, 0)).rejects.toThrow(/other than zero/);
    await expect(productsApi.adjustStock(p.id, 0.5)).rejects.toThrow(/whole number/);
    expect((await productsApi.get(p.id)).stock).toBe(5);
  });
});

describe('CSV import', () => {
  const rows = (text) => readProductCsv(text).rows;

  it('previews without saving, then creates', async () => {
    const r = rows('name,price,stock,barcode\nTea,450,10,111\nMilk,520,5,\nBad,,1,');
    const preview = await productsApi.importRows(r, { dryRun: true });
    expect(preview).toMatchObject({ created: 2, failed: 1 });
    expect(await productsApi.list()).toHaveLength(0);
    await productsApi.importRows(r);
    expect(await productsApi.list()).toHaveLength(2);
  });

  it('skips or updates existing products, matched by barcode or name', async () => {
    await productsApi.importRows(rows('name,price,stock,barcode\nTea,450,10,111\nMilk,520,5,'));
    const again = rows('name,price,stock,barcode\nTea v2,500,,111\nmilk,600,8,');
    expect(await productsApi.importRows(again, { mode: 'skip' })).toMatchObject({ skipped: 2, created: 0 });
    expect(await productsApi.importRows(again, { mode: 'update' })).toMatchObject({ updated: 2 });
    const tea = await productsApi.findByBarcode('111');
    expect(tea).toMatchObject({ name: 'Tea v2', price: 500, stock: 10 }); // blank stock kept
  });

  it('rejects duplicate barcodes inside one file', async () => {
    const res = await productsApi.importRows(rows('name,price,barcode\nA,1,9\nB,1,9'));
    expect(res.results[1]).toMatchObject({ status: 'error', error: 'Same barcode as row 2.' });
  });
});

describe('sales', () => {
  let tea;
  let rice;
  let service;
  beforeEach(async () => {
    tea = await productsApi.create({ name: 'Tea', price: 450, cost: 300, stock: 5 });
    rice = await productsApi.create({ name: 'Rice', price: 250, stock: 2, sell_by: 'weight', unit: 'kg' });
    service = await productsApi.create({ name: 'Repair', price: 1000, unlimited_stock: true });
  });

  it('records a cash sale, takes stock and snapshots cost', async () => {
    const res = await sell([{ ...tea, qty: 2 }, { ...rice, qty: 0.75 }], [cash(2000)]);
    expect(res.sale).toMatchObject({ total: 1087.5, payment_method: 'Cash', change_given: 912.5, status: 'completed' });
    expect(res.sale.items[0].cost).toBe(300);
    expect((await productsApi.get(tea.id)).stock).toBe(3);
    expect((await productsApi.get(rice.id)).stock).toBe(1.25);
    expect(await salesApi.get(res.receipt_no)).toBeTruthy();
  });

  it('never takes stock for unlimited-quantity products', async () => {
    const res = await sell([{ ...service, qty: 3 }], [cash(3000)]);
    expect(res.sale.items[0].stock_untracked).toBe(true);
    expect((await productsApi.get(service.id)).stock).toBe(0);
  });

  it('re-checks stock, expiry, empty carts and bad payments', async () => {
    await expect(sell([], [cash(1)])).rejects.toThrow('Cart is empty.');
    await expect(sell([{ ...tea, qty: 6 }], [cash(9999)])).rejects.toThrow('Only 5 of "Tea" left in stock.');
    await expect(sell([{ ...tea, qty: 0 }], [cash(1)])).rejects.toThrow(/Enter a quantity/);
    await expect(sell([{ ...tea, qty: 1 }], [cash(100)])).rejects.toThrow(/Still to pay/);
    const old = await productsApi.create({ name: 'Old milk', price: 10, stock: 5, expiry_date: '2020-01-01' });
    await expect(sell([{ ...old, qty: 1 }], [cash(10)])).rejects.toThrow('"Old milk" expired on 2020-01-01.');
    // Nothing was taken from stock by the failed sales
    expect((await productsApi.get(tea.id)).stock).toBe(5);
    expect(await salesApi.list()).toHaveLength(0);
  });

  it('reports out of stock', async () => {
    await sell([{ ...tea, qty: 5 }], [cash(2250)]);
    await expect(sell([{ ...tea, qty: 1 }], [cash(450)])).rejects.toThrow('"Tea" is out of stock.');
  });

  it('never gives two sales the same receipt number', async () => {
    const now = jest.spyOn(Date, 'now');
    // Exactly 1,000,000 ms apart: the old "last 6 digits" scheme gave both RCP-000000
    now.mockReturnValue(1767000000000);
    const a = await sell([{ ...tea, qty: 1 }], [cash(450)]);
    now.mockReturnValue(1767001000000);
    const b = await sell([{ ...tea, qty: 1 }], [cash(450)]);
    now.mockRestore();
    expect(a.receipt_no).toBe('RCP-000000');
    expect(b.receipt_no).toBe('RCP-1000000');
    expect((await salesApi.get(a.receipt_no)).id).toBe(a.sale_id);
  });

  it('does not reuse a receipt number passed in by the caller', async () => {
    const a = await sell([{ ...tea, qty: 1 }], [cash(450)], { receipt_no: 'RCP-1' });
    const b = await sell([{ ...tea, qty: 1 }], [cash(450)], { receipt_no: 'RCP-1' });
    expect(a.receipt_no).toBe('RCP-1');
    expect(b.receipt_no).not.toBe('RCP-1');
  });

  it('filters and searches the sales list', async () => {
    await sell([{ ...tea, qty: 1 }], [cash(450)], { receipt_no: 'RCP-A' });
    const cust = await customersApi.create({ name: 'Kamal' });
    await sell([{ ...tea, qty: 1 }], [credit(450)], { receipt_no: 'RCP-B', customer_id: cust.id, customer_name: 'Kamal' });
    expect(await salesApi.list('', 'Credit')).toHaveLength(1);
    expect(await salesApi.list('kamal')).toHaveLength(1);
    expect(await salesApi.list('', 'Today')).toHaveLength(2);
  });
});

describe('credit, repayments and refunds', () => {
  let tea;
  let cust;
  beforeEach(async () => {
    tea = await productsApi.create({ name: 'Tea', price: 100, stock: 100 });
    cust = await customersApi.create({ name: 'Kamal' });
  });
  const balance = async () => (await customersApi.get(cust.id)).credit_balance;

  it('puts the credit part on the customer and creates a bill', async () => {
    const res = await sell([{ ...tea, qty: 5 }], [cash(200), credit(300)], { customer_id: cust.id });
    expect(res.sale).toMatchObject({ payment_method: 'Split', previous_balance: 0, balance_after: 300 });
    expect(await balance()).toBe(300);
    const [bill] = await customersApi.getCreditBills(cust.id);
    expect(bill).toMatchObject({ total_amount: 300, remaining_amount: 300, status: 'pending' });
    expect(bill.due_date).toBeUndefined(); // retail customers have no payment terms
  });

  it('enforces the shop credit limit and sets a due date in distributor mode', async () => {
    setBusinessMode('distributor');
    const shop = await customersApi.create({ name: 'Shop', segment: 'distributor', credit_limit: 500, payment_days: 7 });
    await expect(sell([{ ...tea, qty: 6 }], [credit(600)], { customer_id: shop.id })).rejects.toThrow(/Exceeds available credit/);
    await sell([{ ...tea, qty: 5 }], [credit(500)], { customer_id: shop.id });
    const [bill] = await customersApi.getCreditBills(shop.id);
    expect(bill.payment_days).toBe(7);
    expect(bill.due_date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it('applies repayments to the oldest bills first', async () => {
    const first = await sell([{ ...tea, qty: 3 }], [credit(300)], { customer_id: cust.id, receipt_no: 'R1' });
    await new Promise((r) => setTimeout(r, 5)); // later created_at
    await sell([{ ...tea, qty: 2 }], [credit(200)], { customer_id: cust.id, receipt_no: 'R2' });
    expect(first.sale.balance_after).toBe(300);

    const res = await customersApi.recordRepayment({ customerId: cust.id, amount: '350', paymentMethod: 'Cash' });
    expect(res.updated_balance).toBe(150);
    expect(res.repayment.applied).toEqual([
      { receipt_no: 'R1', amount: 300, remaining: 0 },
      { receipt_no: 'R2', amount: 50, remaining: 150 },
    ]);
    const bills = await customersApi.getCreditBills(cust.id);
    expect(bills.find((b) => b.receipt_no === 'R1').status).toBe('paid');
    expect(bills.find((b) => b.receipt_no === 'R2').status).toBe('partial');
  });

  it('rejects bad repayments and deleting customers who still owe', async () => {
    await sell([{ ...tea, qty: 1 }], [credit(100)], { customer_id: cust.id });
    await expect(customersApi.recordRepayment({ customerId: cust.id, amount: 'x' })).rejects.toThrow('Invalid repayment amount');
    await expect(customersApi.recordRepayment({ customerId: cust.id, amount: 0 })).rejects.toThrow('Invalid repayment amount');
    await expect(customersApi.recordRepayment({ customerId: cust.id, amount: 101 })).rejects.toThrow(/exceeds the outstanding/);
    await expect(customersApi.remove(cust.id)).rejects.toThrow(/still owes money/);
    await customersApi.recordRepayment({ customerId: cust.id, amount: 100 });
    await expect(customersApi.remove(cust.id)).resolves.toEqual({ success: true });
  });

  it('a full refund of a credit sale cancels the credit and restocks', async () => {
    const { sale } = await sell([{ ...tea, qty: 4 }], [cash(100), credit(300)], { customer_id: cust.id });
    const res = await salesApi.refund(sale.id);
    expect(res).toMatchObject({ amount: 400, creditCancelled: 300, handBack: 100 });
    expect(await balance()).toBe(0);
    expect((await productsApi.get(tea.id)).stock).toBe(100);
    await expect(salesApi.refund(sale.id)).rejects.toThrow(/already fully refunded/);
  });

  it('partial refunds respect the bill discount and never return more than was sold', async () => {
    const lines = [{ ...tea, qty: 4 }];
    const { sale } = await salesApi.create({
      items: lines, subtotal: 400, discount: 40, total: 360, payment_rows: [cash(360)],
    });
    const part = await salesApi.refund(sale.id, { items: [{ id: tea.id, qty: 1 }] });
    expect(part.amount).toBe(90); // 100 less the 10% bill discount
    expect(part.sale.status).toBe('partially_refunded');
    const rest = await salesApi.refund(sale.id, { items: [{ id: tea.id, qty: 10 }] });
    expect(rest.amount).toBe(270);
    expect(rest.sale).toMatchObject({ status: 'refunded', refunded_amount: 360 });
  });

  it('can write off returned goods instead of restocking', async () => {
    const { sale } = await sell([{ ...tea, qty: 2 }], [cash(200)]);
    await salesApi.refund(sale.id, { restock: false, reason: 'Damaged' });
    expect((await productsApi.get(tea.id)).stock).toBe(98);
  });

  it('can settle a return against the customer\'s other unpaid bills', async () => {
    await sell([{ ...tea, qty: 5 }], [credit(500)], { customer_id: cust.id, receipt_no: 'OLD' });
    const { sale } = await sell([{ ...tea, qty: 2 }], [cash(200)], { customer_id: cust.id, receipt_no: 'NEW' });
    const res = await salesApi.refund(sale.id, { settle: 'balance' });
    expect(res).toMatchObject({ amount: 200, creditCancelled: 0, balanceApplied: 200, handBack: 0 });
    expect(await balance()).toBe(300);
    expect((await customersApi.getRepayments(cust.id))[0]).toMatchObject({ method: 'Return', reference: 'NEW', amount: 200 });
  });
});

describe('uniqueReceiptNo', () => {
  const t = 1767123456789;
  it('uses 6 digits, then more digits, then a suffix', () => {
    expect(uniqueReceiptNo('RCP', [], t)).toBe('RCP-456789');
    expect(uniqueReceiptNo('RCP', [{ receipt_no: 'RCP-456789' }], t)).toBe('RCP-3456789');
    const all = Array.from({ length: 8 }, (_, i) => ({ receipt_no: `RCP-${String(t).slice(-(6 + i))}` }));
    expect(uniqueReceiptNo('RCP', all, t)).toBe(`RCP-${t}-2`);
  });
});

describe('data lifecycle', () => {
  it('clearAll wipes business data but keeps settings and PIN', async () => {
    await authApi.setup({ pin: '1234' });
    await settingsApi.save({ store_name: 'Shop' });
    await productsApi.create({ name: 'Tea', price: 1 });
    await dataApi.clearAll();
    expect(await productsApi.list()).toEqual([]);
    expect((await settingsApi.get()).store_name).toBe('Shop');
    expect(await authApi.isSetup()).toBe(true);
  });

  it('loads demo data', async () => {
    await dataApi.loadDemo();
    expect((await productsApi.list()).length).toBeGreaterThan(0);
    expect(await dataApi.hasData()).toBe(true);
  });
});
