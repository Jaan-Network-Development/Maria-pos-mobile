// Receipt text layout. Plain lines of fixed width: 48 columns on 80mm paper, 32 on 58mm.
import { getCurrency, lineDiscount, lineNet, qtyLabel, isWeighted, unitOf, caseSize, packLabel } from './format';
import { paymentsOf, creditPortion, paymentLabel } from './payments';

const POWERED_BY = 'Powered By MariaPos - mariapos.com';
const pad2 = (n) => String(n).padStart(2, '0');

// YYYY-MM-DD HH:mm:ss in local time
const stamp = (d) =>
  `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())} ` +
  `${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`;

// Word wrap; words longer than a line are split
function wrap(text, width) {
  const lines = [];
  let cur = '';
  for (let word of String(text).split(/\s+/).filter(Boolean)) {
    if (cur && cur.length + 1 + word.length > width) {
      lines.push(cur);
      cur = '';
    }
    while (word.length > width) {
      lines.push(word.slice(0, width));
      word = word.slice(width);
    }
    cur = cur ? `${cur} ${word}` : word;
  }
  if (cur) lines.push(cur);
  return lines;
}

export function buildReceipt(sale, store = {}, { paperMm, reprint = false } = {}) {
  const W = (paperMm || 58) >= 80 ? 48 : 32;
  const single = '-'.repeat(W);
  const double = '='.repeat(W);

  const center = (t) => wrap(t, W).map((s) => ' '.repeat(Math.floor((W - s.length) / 2)) + s);
  const row = (l, r) => l + ' '.repeat(Math.max(1, W - l.length - r.length)) + r;

  // "$ 70.00" under "$600.00": the symbol stays put and the digits are right-aligned
  const cur = getCurrency();
  const symbol = /[A-Za-z.]$/.test(cur) ? `${cur} ` : cur;
  const digits = (n) => (parseFloat(n) || 0).toFixed(2);
  const widest = (values) => Math.max(0, ...values.map((v) => digits(v).length));
  const amount = (n, w = 0) => symbol + digits(n).padStart(w);

  const items = sale.items || [];
  const priceDigits = widest(items.map((i) => i.price));
  const totalDigits = widest(items.map(lineNet));
  // Weighed quantities print without a space ("0.750kg") to save width
  const qtyText = (i) => qtyLabel(i).replace(' ', '');
  const qtyW = Math.max(3, ...items.map((i) => qtyText(i).length));
  const priceW = Math.max(5, symbol.length + priceDigits);
  const totalW = Math.max(5, symbol.length + totalDigits);
  const nameW = W - qtyW - priceW - totalW - 3;
  const stacked = nameW < 8; // narrow paper with large amounts: name gets its own line
  const columns = (qty, price, total) =>
    `${String(qty).padStart(qtyW)} ${price.padStart(priceW)} ${total.padStart(totalW)}`;
  const itemRows = (name, qty, price, total) =>
    stacked
      ? [name, ...(`  ${qty} x ${price} ${total}`.length > W
        ? [`  ${qty} x ${price.trim()}`, row('', total)]
        : [row(`  ${qty} x ${price}`, total)])]
      : [`${name.padEnd(nameW)} ${columns(qty, price, total)}`];
  const shorten = (name) => {
    const max = stacked ? W : Math.min(22, nameW);
    return name.length > max ? `${name.slice(0, max - 3)}...` : name;
  };

  const out = [
    double,
    ...center(store.store_name || 'MariaPOS'),
    ...(store.address ? center(store.address) : []),
    ...(store.phone ? center(`Tel: ${store.phone}`) : []),
    double,
    '',
    ...(reprint ? center('*** REPRINT ***') : []),
    ...center(`Invoice No: ${sale.receipt_no}`),
    ...center(`Date: ${stamp(new Date(sale.created_at || Date.now()))}`),
    ...center(`Customer: ${sale.customer_name || 'Walk-in Customer'}`),
    ...center(`Cashier: ${sale.cashier || '-'}`),
    '',
    single,
    stacked ? row('Item', 'Total') : itemRows('Item', 'Qty', 'Price', 'Total')[0],
    single,
  ];

  for (const i of items) {
    out.push(
      ...itemRows(
        shorten(String(i.name)),
        qtyText(i),
        amount(i.price, priceDigits),
        amount(lineNet(i), totalDigits)
      )
    );
    const { type, value } = lineDiscount(i);
    if (value) {
      out.push(type === 'fixed'
        ? `  Discount ${amount(value)} per ${isWeighted(i) ? unitOf(i) : 'item'}`
        : `  Discount ${value}%`);
    }
    // Delivery staff count cases, so show the breakdown when at least one full case was sold
    if (caseSize(i) && i.qty >= caseSize(i)) out.push(`  = ${packLabel(i)}`);
  }

  const total = parseFloat(sale.total) || 0;
  const payments = paymentsOf(sale);
  const owed = creditPortion(sale);
  const change = sale.change_given ?? sale.change ?? 0;
  // Paid counts all the cash handed over; the credit part is still owed
  const paid = total - owed + change;
  const refunded = parseFloat(sale.refunded_amount) || 0;
  const sumDigits = widest([
    sale.subtotal ?? total, total, sale.discount, paid, change, owed, refunded,
    sale.cash_tendered, ...payments.map((p) => p.amount),
  ]);

  out.push(single);
  out.push(row('Subtotal:', amount(sale.subtotal ?? total, sumDigits)));
  if (sale.discount > 0) out.push(row('Discount:', `-${amount(sale.discount, sumDigits)}`));
  out.push(double);
  out.push(row('TOTAL:', amount(total, sumDigits)));
  out.push(double);
  out.push('');
  out.push(`Payment Method: ${sale.payment_method || 'Cash'}`);
  for (const p of payments) {
    // Cash shows what was handed over, so that paid minus change matches the bill
    const value = p.method === 'Cash' ? sale.cash_tendered ?? p.amount : p.amount;
    if (payments.length > 1) out.push(row(`${p.method}:`, amount(value, sumDigits)));
    const details = paymentLabel(p);
    if (details !== p.method) out.push(...wrap(details, W));
  }
  out.push('');
  out.push(row('Paid Amount:', amount(paid, sumDigits)));
  if (change > 0) out.push(row('Change:', amount(change, sumDigits)));
  if (owed > 0) out.push(row('Credit Due:', amount(owed, sumDigits)));
  if (refunded > 0) out.push(row('Refunded:', `-${amount(refunded, sumDigits)}`));
  // Customers on credit see what they owe in total after this bill
  if (sale.balance_after != null && (owed > 0 || sale.previous_balance > 0.009)) {
    const balDigits = widest([sale.previous_balance, sale.balance_after]);
    out.push(single);
    out.push(row('Previous Balance:', amount(sale.previous_balance || 0, balDigits)));
    out.push(row('Total Balance Due:', amount(sale.balance_after, balDigits)));
  }
  out.push('');
  out.push(...center(store.footer || 'Thank you!'));
  out.push('');
  out.push(...center(POWERED_BY));
  out.push('');
  out.push(double);

  return out;
}

// Receipt for a credit repayment: what was owed, what was paid, what is left, and the bills it paid
export function buildPaymentReceipt(rep, store = {}, { paperMm, reprint = false } = {}) {
  const W = (paperMm || 58) >= 80 ? 48 : 32;
  const single = '-'.repeat(W);
  const double = '='.repeat(W);
  const center = (t) => wrap(t, W).map((x) => ' '.repeat(Math.floor((W - x.length) / 2)) + x);
  const row = (l, r) => l + ' '.repeat(Math.max(1, W - l.length - r.length)) + r;
  const cur = getCurrency();
  const symbol = /[A-Za-z.]$/.test(cur) ? `${cur} ` : cur;
  const digits = (n) => (parseFloat(n) || 0).toFixed(2);
  const applied = rep.applied || [];
  const w = Math.max(0, ...[rep.balance_before, rep.amount, rep.balance_after, ...applied.map((a) => a.amount)]
    .map((v) => digits(v).length));
  const amount = (n) => symbol + digits(n).padStart(w);
  const details = paymentLabel({ method: rep.method, reference: rep.reference });

  const out = [
    double,
    ...center(store.store_name || 'MariaPOS'),
    ...(store.address ? center(store.address) : []),
    ...(store.phone ? center(`Tel: ${store.phone}`) : []),
    double,
    '',
    ...center('PAYMENT RECEIPT'),
    ...(reprint ? center('*** REPRINT ***') : []),
    ...center(`Receipt No: ${rep.receipt_no || '-'}`),
    ...center(`Date: ${stamp(new Date(rep.at || Date.now()))}`),
    ...center(`Customer: ${rep.customer_name || '-'}`),
    ...(rep.cashier ? center(`Received by: ${rep.cashier}`) : []),
    '',
    single,
  ];
  if (rep.balance_before != null) out.push(row('Previous Balance:', amount(rep.balance_before)));
  out.push(row('Amount Paid:', amount(rep.amount)));
  out.push(...wrap(`Paid by: ${details}`, W));
  out.push(double);
  if (rep.balance_after != null) {
    out.push(row(rep.balance_after > 0.009 ? 'BALANCE DUE:' : 'BALANCE:', amount(rep.balance_after)));
    out.push(double);
    if (rep.balance_after <= 0.009) out.push(...center('All credit is now paid. Thank you!'));
  }
  if (applied.length) {
    out.push('');
    out.push('Paid towards bills:');
    for (const a of applied) {
      out.push(row(`  ${a.receipt_no}`, amount(a.amount)));
      out.push(`    ${a.remaining > 0.009 ? `${symbol}${digits(a.remaining)} still due` : 'Fully paid'}`);
    }
  }
  out.push('');
  out.push(...center(store.footer || 'Thank you!'));
  out.push('');
  out.push(...center(POWERED_BY));
  out.push('');
  out.push(double);
  return out;
}
