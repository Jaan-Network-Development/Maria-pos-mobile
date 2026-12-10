// Payment methods and the rules for single and split payments.
import { money, round2, parseDateKey, isDistributor, isShopCustomer } from './format';

export const PAYMENT_METHODS = [
  { key: 'Cash', label: 'Cash', icon: 'cash-outline' },
  { key: 'Bank Transfer', label: 'Bank Transfer', icon: 'business-outline' },
  { key: 'Cheque', label: 'Cheque', icon: 'document-text-outline' },
  { key: 'Credit', label: 'Credit', icon: 'time-outline' },
  { key: 'Card', label: 'Card', icon: 'card-outline' },
  { key: 'Online / QR', label: 'QR', icon: 'qr-code-outline' },
];

// Money already owed can't be repaid "on credit"
export const REPAYMENT_METHODS = PAYMENT_METHODS.filter((m) => m.key !== 'Credit');

// The payments of a stored sale. Sales saved before split payments have only payment_method.
export const paymentsOf = (sale) =>
  Array.isArray(sale.payments) && sale.payments.length
    ? sale.payments
    : [{ method: sale.payment_method || 'Cash', amount: Number(sale.total) || 0 }];

export const creditPortion = (sale) =>
  round2(paymentsOf(sale).filter((p) => p.method === 'Credit').reduce((s, p) => s + p.amount, 0));

export const paymentLabel = (p) => {
  const extra = [
    p.bank,
    p.reference && (p.method === 'Cheque' ? `No. ${p.reference}` : `Ref ${p.reference}`),
    p.cheque_date && `dated ${p.cheque_date}`,
  ].filter(Boolean).join(', ');
  return extra ? `${p.method} (${extra})` : p.method;
};

// Turns the payment form rows into what gets stored.
// rows: [{ method, amount, reference, bank, cheque_date }]; cash "amount" is what was handed over.
// Returns { error } or { payments, payment_method, cash_tendered, change_given }.
export function buildPayment(rows, total, { customer } = {}) {
  const due = round2(total);
  if (!rows.length) return { error: 'Add a payment.' };

  const parsed = rows.map((r) => ({ ...r, value: round2(parseFloat(r.amount)) }));
  if (due > 0 && parsed.some((r) => !(r.value > 0))) {
    return { error: 'Enter an amount greater than zero for every payment.' };
  }

  const sum = (list) => round2(list.reduce((s, r) => s + r.value, 0));
  const nonCash = sum(parsed.filter((r) => r.method !== 'Cash'));
  const tendered = sum(parsed.filter((r) => r.method === 'Cash'));
  const hasCash = parsed.some((r) => r.method === 'Cash');

  if (nonCash > due + 0.001) {
    return { error: `Non-cash payments (${money(nonCash)}) are more than the total (${money(due)}).` };
  }
  const cashDue = round2(due - nonCash);
  if (tendered < cashDue - 0.001) {
    return { error: `Still to pay: ${money(round2(cashDue - tendered))}.` };
  }
  if (hasCash && cashDue <= 0 && due > 0) {
    return { error: 'The other payments already cover the total. Remove the cash payment.' };
  }

  for (const r of parsed) {
    if (r.method === 'Cheque') {
      if (!(r.reference || '').trim()) return { error: 'Enter the cheque number.' };
      if ((r.cheque_date || '').trim() && !parseDateKey(r.cheque_date)) {
        return { error: 'Enter the cheque date as YYYY-MM-DD.' };
      }
    }
  }

  const credit = sum(parsed.filter((r) => r.method === 'Credit'));
  if (credit > 0) {
    if (!customer) return { error: 'Select a customer for the credit amount.' };
    // Credit limits are a distributor feature, and only shops (distributor customers) have one
    if (isDistributor() && isShopCustomer(customer)) {
      const available = round2((customer.credit_limit || 0) - (customer.credit_balance || 0));
      if (credit > available + 0.001) {
        return { error: `Exceeds available credit (${money(Math.max(0, available))}).` };
      }
    }
  }

  const payments = parsed
    .filter((r) => r.method !== 'Cash')
    .map((r) => {
      const payment = { method: r.method, amount: r.value };
      for (const key of ['reference', 'bank', 'cheque_date']) {
        const text = (r[key] || '').trim();
        if (text) payment[key] = text;
      }
      return payment;
    });
  if (hasCash) payments.unshift({ method: 'Cash', amount: cashDue });

  const methods = [...new Set(payments.map((p) => p.method))];
  return {
    payments,
    payment_method: methods.length === 1 ? methods[0] : 'Split',
    cash_tendered: hasCash ? tendered : null,
    change_given: hasCash ? round2(tendered - cashDue) : null,
  };
}
