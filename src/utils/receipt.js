// Receipt text layout. Plain lines of fixed width: 48 columns on 80mm paper, 32 on 58mm.
import { getCurrency, itemDiscountOf, lineNet } from './format';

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
  const qtyW = Math.max(3, ...items.map((i) => String(i.qty).length));
  const priceW = Math.max(5, symbol.length + priceDigits);
  const totalW = Math.max(5, symbol.length + totalDigits);
  const nameW = W - qtyW - priceW - totalW - 3;
  const stacked = nameW < 8; // narrow paper with large amounts: name gets its own line
  const columns = (qty, price, total) =>
    `${String(qty).padStart(qtyW)} ${price.padStart(priceW)} ${total.padStart(totalW)}`;
  const itemRows = (name, qty, price, total) =>
    stacked
      ? [name, row(`  ${qty} x ${price}`, total)]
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
        i.qty,
        amount(i.price, priceDigits),
        amount(lineNet(i), totalDigits)
      )
    );
    const d = itemDiscountOf(i);
    if (d) out.push(`  Discount ${d}%`);
  }

  const total = parseFloat(sale.total) || 0;
  const method = sale.payment_method || 'Cash';
  // Cash: what was handed over and the change. Credit: nothing paid, the total is owed.
  let paid = total;
  let balance = 0;
  if (method === 'Cash') {
    paid = sale.cash_tendered ?? total;
    balance = sale.change_given ?? sale.change ?? 0;
  } else if (method === 'Credit') {
    paid = 0;
    balance = total;
  }
  const refunded = parseFloat(sale.refunded_amount) || 0;
  const sumDigits = widest([sale.subtotal ?? total, total, sale.discount, paid, balance, refunded]);

  out.push(single);
  out.push(row('Subtotal:', amount(sale.subtotal ?? total, sumDigits)));
  if (sale.discount > 0) out.push(row('Discount:', `-${amount(sale.discount, sumDigits)}`));
  out.push(double);
  out.push(row('TOTAL:', amount(total, sumDigits)));
  out.push(double);
  out.push('');
  out.push(`Payment Method: ${method}`);
  out.push('');
  out.push(row('Paid Amount:', amount(paid, sumDigits)));
  out.push(row('Total Balance:', amount(balance, sumDigits)));
  if (refunded > 0) out.push(row('Refunded:', `-${amount(refunded, sumDigits)}`));
  out.push('');
  out.push(...center(store.footer || 'Thank you!'));
  out.push('');
  out.push(...center(POWERED_BY));
  out.push('');
  out.push(double);

  return out;
}
