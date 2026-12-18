// Receipt layout: 48 columns on 80mm paper, 32 on 58mm.
// English bills are plain fixed-width text lines. Sinhala bills use the same layout, but
// lines that need alignment are objects (see "Sinhala lines" below), because Sinhala letters
// are not fixed-width; printerService draws them as HTML (system print) or as an image
// (Bluetooth thermal printers have no Sinhala characters).
import {
  getCurrency, lineDiscount, lineNet, qtyLabel, isWeighted, unitOf, caseSize, packLabel, escapeHtml,
} from './format';
import { paymentsOf, creditPortion, paymentLabel } from './payments';

const POWERED_BY = 'Powered By MariaPos - mariapos.com';
const DEFAULT_FOOTER = 'Thank you!';
const pad2 = (n) => String(n).padStart(2, '0');

export const BILL_LANGUAGES = [
  { key: 'en', label: 'English' },
  { key: 'si', label: 'සිංහල' },
];
export const billLanguageOf = (store) => (store?.bill_language === 'si' ? 'si' : 'en');

const LABELS = {
  en: {
    tel: 'Tel', invoiceNo: 'Invoice No', date: 'Date', customer: 'Customer', cashier: 'Cashier',
    walkIn: 'Walk-in Customer', reprint: '*** REPRINT ***',
    item: 'Item', qty: 'Qty', price: 'Price', total: 'Total',
    discountFixed: (amt, unit) => `Discount ${amt} per ${unit}`,
    discountPercent: (v) => `Discount ${v}%`,
    perItem: 'item',
    subtotal: 'Subtotal:', discount: 'Discount:', grandTotal: 'TOTAL:', paymentMethod: 'Payment Method',
    paid: 'Paid Amount:', change: 'Change:', creditDue: 'Credit Due:', refunded: 'Refunded:',
    previousBalance: 'Previous Balance:', balanceDue: 'Total Balance Due:', thanks: DEFAULT_FOOTER,
    paymentReceipt: 'PAYMENT RECEIPT', receiptNo: 'Receipt No', receivedBy: 'Received by',
    amountPaid: 'Amount Paid:', paidBy: 'Paid by', dueCaps: 'BALANCE DUE:', balanceCaps: 'BALANCE:',
    allPaid: 'All credit is now paid. Thank you!', paidTowards: 'Paid towards bills:',
    stillDue: 'still due', fullyPaid: 'Fully paid',
    methods: {},
  },
  si: {
    tel: 'දුරකථන', invoiceNo: 'ඉන්වොයිස් අංකය', date: 'දිනය', customer: 'පාරිභෝගිකයා', cashier: 'මුදල්කරු',
    walkIn: 'Walk-in Customer', reprint: '*** නැවත මුද්‍රණය ***',
    item: 'භාණ්ඩය', qty: 'ප්‍රමාණය', price: 'මිල', total: 'එකතුව',
    discountFixed: (amt, unit) => `වට්ටම ${amt} (${unit} එකකට)`,
    discountPercent: (v) => `වට්ටම ${v}%`,
    perItem: 'භාණ්ඩ',
    subtotal: 'උප එකතුව:', discount: 'වට්ටම:', grandTotal: 'මුළු එකතුව:', paymentMethod: 'ගෙවීම් ක්‍රමය',
    paid: 'ගෙවූ මුදල:', profit: 'ලාභය:', change: 'ශේෂය:', creditDue: 'ණය මුදල:', refunded: 'ආපසු ගෙවූ මුදල:',
    previousBalance: 'පෙර හිඟ මුදල:', balanceDue: 'මුළු හිඟ මුදල:', thanks: 'ස්තූතියි!',
    paymentReceipt: 'ගෙවීම් රිසිට්පත', receiptNo: 'රිසිට් අංකය', receivedBy: 'භාරගත්තේ',
    amountPaid: 'ගෙවූ මුදල:', paidBy: 'ගෙවූ ක්‍රමය', dueCaps: 'ගෙවිය යුතු ශේෂය:', balanceCaps: 'ශේෂය:',
    allPaid: 'සියලු ණය ගෙවා අවසන්. ස්තූතියි!', paidTowards: 'ගෙවූ බිල්පත්:',
    stillDue: 'තවම ගෙවිය යුතුයි', fullyPaid: 'සම්පූර්ණයෙන් ගෙවා ඇත',
    methods: {
      'Bank Transfer': 'බැංකු මාරුව', Cash: 'මුදල්', Card: 'කාඩ්පත', Credit: 'ණය',
      Cheque: 'චෙක්පත', Split: 'බෙදූ ගෙවීම', Return: 'ආපසු භාණ්ඩ',
    },
  },
};

// Profit (ලාභය) on a bill: for each item kept, the selling (retail) price minus the wholesale price,
// times the quantity. It does not depend on which price the bill used. Each line carries the retail
// and wholesale prices saved at the time of the sale; a line with no wholesale price (or an older
// bill) is measured from the product cost instead.
export function saleProfit(sale) {
  const refundedQty = sale.refunded_qty || {};
  const profit = (sale.items || []).reduce((sum, l) => {
    const qty = Math.max(0, (Number(l.qty) || 0) - (refundedQty[l.id] || 0));
    const selling = Number(l.retail_price) || Number(l.price) || 0;
    const base = Number(l.wholesale_price) > 0 ? Number(l.wholesale_price) : Number(l.cost) || 0;
    return sum + qty * (selling - base);
  }, 0);
  return Math.round(profit * 100) / 100;
}

// Payment method names ("Cash + Credit", "Card ****1234") in the bill language
const methodText = (text, L) =>
  Object.entries(L.methods).reduce((s, [en, local]) => s.split(en).join(local), String(text));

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

// ── Sinhala lines ──
// A line is a plain string (fixed-width text, e.g. "-----" rules), or one of:
//   { t: 'center', text, bold }          centred, wraps
//   { t: 'text', text }                  left aligned, wraps
//   { t: 'cells', cells, widths, bold, small, big }
//       first cell fills the line; the others are right aligned, `widths[i]` characters wide
//       (null = as wide as the text)
// English bills only ever contain strings.
const layout = (W, rich) => ({
  center: (t, o = {}) => (rich
    ? [{ t: 'center', text: String(t), ...o }]
    : wrap(t, W).map((s) => ' '.repeat(Math.floor((W - s.length) / 2)) + s)),
  row: (l, r, o = {}) => (rich
    ? { t: 'cells', cells: [l, r], widths: [null, null], ...o }
    : l + ' '.repeat(Math.max(1, W - l.length - r.length)) + r),
  para: (t) => (rich ? [{ t: 'text', text: String(t) }] : wrap(t, W)),
});

export const isRichReceipt = (lines) => Array.isArray(lines) && lines.some((l) => l && typeof l === 'object');

export function buildReceipt(sale, store = {}, { paperMm, reprint = false, lang = 'en' } = {}) {
  const W = (paperMm || 58) >= 80 ? 48 : 32;
  const rich = lang === 'si';
  const L = LABELS[rich ? 'si' : 'en'];
  const { center, row, para } = layout(W, rich);
  const single = '-'.repeat(W);
  const double = '='.repeat(W);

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
  const colWidths = [null, qtyW, priceW, totalW];
  const columns = (qty, price, total) =>
    `${String(qty).padStart(qtyW)} ${price.padStart(priceW)} ${total.padStart(totalW)}`;
  // Sinhala bills always show the four columns. Like printed Sinhala bills, the item columns are
  // plain numbers (no currency symbol) so they fit 58mm paper; columns are at least as wide as
  // their (small) Sinhala headings. If any name does not fit beside the numbers, every name
  // gets its own line with the numbers underneath, so all items look the same.
  const si = rich && (() => {
    const qW = Math.max(5, ...items.map((i) => qtyText(i).length));
    const pW = Math.max(5, priceDigits);
    const tW = Math.max(6, totalDigits);
    const nW = W - qW - pW - tW - 3;
    return { widths: [null, qW, pW, tW], ownLine: items.some((i) => String(i.name).length > nW) };
  })();
  const itemRows = (name, qty, price, total) => {
    if (si) {
      const numbers = { t: 'cells', cells: [si.ownLine ? '' : name, String(qty), price, total], widths: si.widths };
      return si.ownLine ? [...para(name), numbers] : [numbers];
    }
    if (stacked) {
      const qtyPrice = `  ${qty} x ${price}`;
      return [
        ...(rich ? para(name) : [name]),
        ...(qtyPrice.length + 1 + total.length > W
          ? [`  ${qty} x ${price.trim()}`, row('', total)]
          : [row(qtyPrice, total)]),
      ];
    }
    return rich
      ? [{ t: 'cells', cells: [name, String(qty), price, total], widths: colWidths }]
      : [`${name.padEnd(nameW)} ${columns(qty, price, total)}`];
  };
  const shorten = (name) => {
    if (rich) return name; // Sinhala names wrap instead of being cut
    const max = stacked ? W : Math.min(22, nameW);
    return name.length > max ? `${name.slice(0, max - 3)}...` : name;
  };
  const header = () => {
    if (si) return { t: 'cells', cells: [L.item, L.qty, L.price, L.total], widths: si.widths, small: true };
    if (stacked) return row(L.item, L.total);
    return rich
      ? { t: 'cells', cells: [L.item, L.qty, L.price, L.total], widths: colWidths, small: true }
      : itemRows(L.item, L.qty, L.price, L.total)[0];
  };

  const out = [
    double,
    ...center(store.store_name || 'MariaPOS'),
    ...(store.address ? center(store.address) : []),
    ...(store.phone ? center(`${L.tel}: ${store.phone}`) : []),
    double,
    '',
    ...(reprint ? center(L.reprint) : []),
    ...center(`${L.invoiceNo}: ${sale.receipt_no}`),
    ...center(`${L.date}: ${stamp(new Date(sale.created_at || Date.now()))}`),
    ...center(`${L.customer}: ${sale.customer_name || L.walkIn}`),
    ...center(`${L.cashier}: ${sale.cashier || '-'}`),
    '',
    single,
    header(),
    single,
  ];

  for (const i of items) {
    out.push(
      ...itemRows(
        shorten(String(i.name)),
        qtyText(i),
        rich ? digits(i.price) : amount(i.price, priceDigits),
        rich ? digits(lineNet(i)) : amount(lineNet(i), totalDigits)
      )
    );
    const { type, value } = lineDiscount(i);
    if (value) {
      const text = type === 'fixed'
        ? L.discountFixed(amount(value), isWeighted(i) ? unitOf(i) : L.perItem)
        : L.discountPercent(value);
      out.push(...(rich ? para(`  ${text}`) : [`  ${text}`]));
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
  const profit = rich ? saleProfit(sale) : 0; // Sinhala bills show the profit (ලාභය)
  const sumDigits = widest([
    sale.subtotal ?? total, total, sale.discount, paid, change, owed, refunded, Math.abs(profit),
    sale.cash_tendered, ...payments.map((p) => p.amount),
  ]);

  out.push(single);
  out.push(row(L.subtotal, amount(sale.subtotal ?? total, sumDigits)));
  if (sale.discount > 0) out.push(row(L.discount, `-${amount(sale.discount, sumDigits)}`));
  out.push(double);
  out.push(row(L.grandTotal, amount(total, sumDigits), { bold: true }));
  out.push(double);
  out.push('');
  out.push(...(rich
    ? center(`${L.paymentMethod}: ${methodText(sale.payment_method || 'Cash', L)}`)
    : [`${L.paymentMethod}: ${sale.payment_method || 'Cash'}`]));
  for (const p of payments) {
    // Cash shows what was handed over, so that paid minus change matches the bill
    const value = p.method === 'Cash' ? sale.cash_tendered ?? p.amount : p.amount;
    if (payments.length > 1) out.push(row(`${methodText(p.method, L)}:`, amount(value, sumDigits)));
    const details = paymentLabel(p);
    if (details !== p.method) out.push(...para(methodText(details, L)));
  }
  out.push('');
  out.push(row(L.paid, amount(paid, sumDigits)));
  if (rich) {
    out.push(row(L.profit, `${profit < 0 ? '-' : ''}${amount(Math.abs(profit), sumDigits)}`, { bold: true, big: true }));
  }
  if (change > 0) out.push(row(L.change, amount(change, sumDigits)));
  if (owed > 0) out.push(row(L.creditDue, amount(owed, sumDigits)));
  if (refunded > 0) out.push(row(L.refunded, `-${amount(refunded, sumDigits)}`));
  // Customers on credit see what they owe in total after this bill
  if (sale.balance_after != null && (owed > 0 || sale.previous_balance > 0.009)) {
    const balDigits = widest([sale.previous_balance, sale.balance_after]);
    out.push(single);
    out.push(row(L.previousBalance, amount(sale.previous_balance || 0, balDigits)));
    out.push(row(L.balanceDue, amount(sale.balance_after, balDigits), { bold: true }));
  }
  out.push('');
  out.push(...center(footerText(store, L)));
  out.push('');
  out.push(...center(POWERED_BY));
  out.push('');
  out.push(double);

  return out;
}

// The owner's own footer is printed as typed; the default one follows the bill language
const footerText = (store, L) => {
  const f = (store.footer || '').trim();
  return !f || f === DEFAULT_FOOTER ? L.thanks : f;
};

// Receipt for a credit repayment: what was owed, what was paid, what is left, and the bills it paid
export function buildPaymentReceipt(rep, store = {}, { paperMm, reprint = false, lang = 'en' } = {}) {
  const W = (paperMm || 58) >= 80 ? 48 : 32;
  const rich = lang === 'si';
  const L = LABELS[rich ? 'si' : 'en'];
  const { center, row, para } = layout(W, rich);
  const single = '-'.repeat(W);
  const double = '='.repeat(W);
  const cur = getCurrency();
  const symbol = /[A-Za-z.]$/.test(cur) ? `${cur} ` : cur;
  const digits = (n) => (parseFloat(n) || 0).toFixed(2);
  const applied = rep.applied || [];
  const w = Math.max(0, ...[rep.balance_before, rep.amount, rep.balance_after, ...applied.map((a) => a.amount)]
    .map((v) => digits(v).length));
  const amount = (n) => symbol + digits(n).padStart(w);
  const details = methodText(paymentLabel({ method: rep.method, reference: rep.reference }), L);

  const out = [
    double,
    ...center(store.store_name || 'MariaPOS'),
    ...(store.address ? center(store.address) : []),
    ...(store.phone ? center(`${L.tel}: ${store.phone}`) : []),
    double,
    '',
    ...center(L.paymentReceipt, { bold: true }),
    ...(reprint ? center(L.reprint) : []),
    ...center(`${L.receiptNo}: ${rep.receipt_no || '-'}`),
    ...center(`${L.date}: ${stamp(new Date(rep.at || Date.now()))}`),
    ...center(`${L.customer}: ${rep.customer_name || '-'}`),
    ...(rep.cashier ? center(`${L.receivedBy}: ${rep.cashier}`) : []),
    '',
    single,
  ];
  if (rep.balance_before != null) out.push(row(L.previousBalance, amount(rep.balance_before)));
  out.push(row(L.amountPaid, amount(rep.amount)));
  out.push(...para(`${L.paidBy}: ${details}`));
  out.push(double);
  if (rep.balance_after != null) {
    out.push(row(rep.balance_after > 0.009 ? L.dueCaps : L.balanceCaps, amount(rep.balance_after), { bold: true }));
    out.push(double);
    if (rep.balance_after <= 0.009) out.push(...center(L.allPaid));
  }
  if (applied.length) {
    out.push('');
    out.push(...(rich ? para(L.paidTowards) : [L.paidTowards]));
    for (const a of applied) {
      out.push(row(`  ${a.receipt_no}`, amount(a.amount)));
      const note = `    ${a.remaining > 0.009 ? `${symbol}${digits(a.remaining)} ${L.stillDue}` : L.fullyPaid}`;
      out.push(...(rich ? para(note) : [note]));
    }
  }
  out.push('');
  out.push(...center(footerText(store, L)));
  out.push('');
  out.push(...center(POWERED_BY));
  out.push('');
  out.push(double);
  return out;
}

// HTML body for a Sinhala (rich) receipt, for the system print dialog.
// `ch` is the width of one character of the monospace font, so columns line up like the text bill.
export function receiptLinesToHtml(lines) {
  const esc = (s) => escapeHtml(String(s ?? ''));
  return lines.map((l) => {
    if (typeof l === 'string') {
      if (/^=+$/.test(l)) return '<div class="rule dbl"></div>';
      if (/^-+$/.test(l)) return '<div class="rule"></div>';
      if (!l) return '<div class="gap"></div>';
      return `<div class="m">${esc(l)}</div>`;
    }
    if (l.t === 'center') return `<div class="c${l.bold ? ' b' : ''}">${esc(l.text)}</div>`;
    if (l.t === 'text') return `<div class="x">${esc(l.text)}</div>`;
    const cells = l.cells.map((c, i) => (i === 0
      ? `<span class="f">${esc(c)}</span>`
      : `<span class="n"${l.widths?.[i] ? ` style="width:${l.widths[i] + 1}ch"` : ''}>${esc(c)}</span>`));
    return `<div class="r${l.bold ? ' b' : ''}${l.small ? ' s' : ''}${l.big ? ' g' : ''}">${cells.join('')}</div>`;
  }).join('');
}

export const RECEIPT_HTML_CSS = `
  .m { white-space: pre; overflow: hidden; }
  .rule { border-top: 1px dashed #000; margin: 0.35em 0; }
  .rule.dbl { border-top: 3px double #000; }
  .gap { height: 0.5em; }
  .c { text-align: center; }
  .x { white-space: pre-wrap; }
  .r { display: flex; align-items: baseline; }
  .f { flex: 1; min-width: 0; }
  .n { text-align: right; white-space: pre; flex-shrink: 0; padding-left: 1ch; }
  .b { font-weight: bold; }
  .s { font-size: 0.8em; }
  .g { font-size: 1.2em; }
`;
