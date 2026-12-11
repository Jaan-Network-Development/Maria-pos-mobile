import React from 'react';
import { renderHook, act } from '@testing-library/react-native';
import { CartProvider, useCart } from '../src/context/CartContext';
import { setBusinessMode } from '../src/utils/format';

const wrapper = ({ children }) => <CartProvider>{children}</CartProvider>;
const setup = () => renderHook(() => useCart(), { wrapper });

const tea = { id: 'p1', name: 'Tea', price: 450, stock: 5 };
const rice = { id: 'p2', name: 'Rice', price: 250, stock: 2.5, sell_by: 'weight', unit: 'kg' };
const service = { id: 'p3', name: 'Repair', price: 1000, stock: 0, unlimited_stock: true };
const soap = { id: 'p4', name: 'Soap', price: 100, wholesale_price: 80, stock: 100 };

beforeEach(() => setBusinessMode('retail'));

it('throws when used outside the provider', async () => {
  jest.spyOn(console, 'error').mockImplementation(() => {});
  await expect(renderHook(() => useCart())).rejects.toThrow('useCart must be used inside CartProvider');
  console.error.mockRestore();
});

describe('adding items', () => {
  it('adds a product and merges repeat adds into one line', async () => {
    const { result } = await setup();
    await act(() => { result.current.addItem(tea); });
    await act(() => { result.current.addItem(tea, 2); });
    expect(result.current.items).toHaveLength(1);
    expect(result.current.items[0].qty).toBe(3);
    expect(result.current.subtotal).toBe(1350);
    expect(result.current.total).toBe(1350);
    expect(result.current.itemCount).toBe(3);
  });

  it('refuses to go past the stock', async () => {
    const { result } = await setup();
    let ok;
    await act(() => { ok = result.current.addItem(tea, 5); });
    expect(ok).toBe(true);
    await act(() => { ok = result.current.addItem(tea, 1); });
    expect(ok).toBe(false);
    expect(result.current.items[0].qty).toBe(5);
  });

  it('never limits unlimited-quantity products', async () => {
    const { result } = await setup();
    let ok;
    await act(() => { ok = result.current.addItem(service, 50); });
    expect(ok).toBe(true);
    expect(result.current.items[0].qty).toBe(50);
    expect(result.current.total).toBe(50000);
  });

  it('handles weighed products to the gram and counts the line as one item', async () => {
    const { result } = await setup();
    await act(() => { result.current.addItem(rice, 0.75); });
    await act(() => { result.current.addItem(rice, 0.5); });
    expect(result.current.items[0].qty).toBe(1.25);
    expect(result.current.total).toBe(312.5);
    expect(result.current.itemCount).toBe(1);
  });

  it("applies the product's own discount, capped to its price", async () => {
    const { result } = await setup();
    await act(() => { result.current.addItem({ ...tea, discount_type: 'fixed', discount_value: 999 }); });
    expect(result.current.items[0].discount_value).toBe(450);
    expect(result.current.total).toBe(0);
  });
});

describe('changing quantities', () => {
  it('caps the quantity at the stock and reports it', async () => {
    const { result } = await setup();
    await act(() => { result.current.addItem(tea); });
    let ok;
    await act(() => { ok = result.current.updateQty('p1', '9'); });
    expect(ok).toBe(false);
    expect(result.current.items[0].qty).toBe(5);
  });

  it('removes the line when the quantity is zero or invalid', async () => {
    const { result } = await setup();
    await act(() => { result.current.addItem(tea); });
    await act(() => { result.current.updateQty('p1', '0'); });
    expect(result.current.items).toHaveLength(0);
    await act(() => { result.current.addItem(tea); });
    await act(() => { result.current.updateQty('p1', 'abc'); });
    expect(result.current.items).toHaveLength(0);
  });

  it('keeps decimals for weighed items but whole numbers for pieces', async () => {
    const { result } = await setup();
    await act(() => { result.current.addItem(tea); result.current.addItem(rice, 1); });
    await act(() => { result.current.updateQty('p1', '2.7'); result.current.updateQty('p2', '1.2345'); });
    expect(result.current.items.find((i) => i.id === 'p1').qty).toBe(2);
    expect(result.current.items.find((i) => i.id === 'p2').qty).toBe(1.235);
  });

  it('ignores updates for products that are not in the cart', async () => {
    const { result } = await setup();
    let ok;
    await act(() => { ok = result.current.updateQty('missing', '3'); });
    expect(ok).toBe(true);
    expect(result.current.items).toHaveLength(0);
  });
});

describe('discounts', () => {
  it('applies and clamps line discounts', async () => {
    const { result } = await setup();
    await act(() => { result.current.addItem(tea, 2); });
    await act(() => { result.current.updateLineDiscount('p1', 'percent', 10); });
    expect(result.current.subtotal).toBe(810);
    await act(() => { result.current.updateLineDiscount('p1', 'percent', 250); });
    expect(result.current.subtotal).toBe(0);
    await act(() => { result.current.updateLineDiscount('p1', 'fixed', 50); });
    expect(result.current.subtotal).toBe(800);
    await act(() => { result.current.updateLineDiscount('p1', 'fixed', -5); });
    expect(result.current.subtotal).toBe(900);
  });

  it('applies a bill discount after line discounts', async () => {
    const { result } = await setup();
    await act(() => { result.current.addItem(tea, 2); });
    await act(() => { result.current.setDiscount({ type: 'percent', value: 10 }); });
    expect(result.current.discountAmount).toBe(90);
    expect(result.current.total).toBe(810);
    await act(() => { result.current.setDiscount({ type: 'fixed', value: 5000 }); });
    expect(result.current.discountAmount).toBe(900);
    expect(result.current.total).toBe(0);
  });

  it('rounds totals to cents', async () => {
    const { result } = await setup();
    await act(() => { result.current.addItem({ id: 'x', name: 'X', price: 0.1, stock: 100 }, 3); });
    await act(() => { result.current.setDiscount({ type: 'percent', value: 33.333 }); });
    expect(result.current.subtotal).toBe(0.3);
    expect(result.current.total).toBe(0.2);
  });
});

describe('customers and price types', () => {
  it('re-prices lines for a wholesale customer in distributor mode, and back for walk-in', async () => {
    setBusinessMode('distributor');
    const { result } = await setup();
    await act(() => { result.current.addItem(soap, 10); });
    expect(result.current.total).toBe(1000);
    await act(() => { result.current.setCustomer({ id: 'c1', price_type: 'wholesale' }); });
    expect(result.current.priceType).toBe('wholesale');
    expect(result.current.total).toBe(800);
    await act(() => { result.current.setCustomer(null); });
    expect(result.current.total).toBe(1000);
  });

  it('caps a fixed discount when the wholesale price is lower', async () => {
    setBusinessMode('distributor');
    const { result } = await setup();
    await act(() => { result.current.addItem({ ...soap, discount_type: 'fixed', discount_value: 90 }); });
    await act(() => { result.current.setCustomer({ id: 'c1', price_type: 'wholesale' }); });
    expect(result.current.items[0].discount_value).toBe(80);
    expect(result.current.total).toBe(0);
  });

  it('uses wholesale prices for wholesale customers in retail mode too', async () => {
    const { result } = await setup();
    await act(() => { result.current.addItem(soap, 1); result.current.setCustomer({ id: 'c1', price_type: 'wholesale' }); });
    expect(result.current.total).toBe(80);
  });
});

describe('parked bills', () => {
  it('loads a parked bill, including the legacy numeric discount', async () => {
    const { result } = await setup();
    await act(() => { result.current.loadItems([{ ...tea, qty: 2 }], 10); });
    expect(result.current.discount).toEqual({ type: 'percent', value: 10 });
    expect(result.current.total).toBe(810);
  });

  it('clears everything', async () => {
    const { result } = await setup();
    await act(() => {
      result.current.addItem(tea);
      result.current.setDiscount({ type: 'fixed', value: 10 });
      result.current.setCustomer({ id: 'c1' });
    });
    await act(() => { result.current.clearCart(); });
    expect(result.current.items).toEqual([]);
    expect(result.current.discount).toEqual({ type: 'percent', value: 0 });
    expect(result.current.customer).toBeNull();
    expect(result.current.total).toBe(0);
  });
});
