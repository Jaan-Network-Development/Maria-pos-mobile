// Full-detail sales and inventory reports, rendered as HTML and saved as PDF.
import { Platform } from 'react-native';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { Directory, File, Paths } from 'expo-file-system';
import { productsApi, salesApi, customersApi, reportsApi, settingsApi, rangeBounds } from '../services/api';
import {
  money, escapeHtml, qtyLabel, priceLabel, discountLabel, lineNet, lineGross, localDateKey,
  expiryInfo, isUnlimited, isLowStock, isOutOfStock, round3, dueDateKey, daysLate, round2, isDistributor,
  getBusinessMode, isShopCustomer,
} from './format';
import { paymentsOf, paymentLabel, creditPortion } from './payments';
import { productImageDataUri } from './productImages';

const e = (v) => escapeHtml(v ?? '');
const when = (iso) => {
  const d = new Date(iso);
  return `${localDateKey(d)} ${d.toTimeString().slice(0, 5)}`;
};

// Columns marked with a leading ">" are right-aligned. Cells are already-safe HTML.
const table = (heads, rows, empty = 'Nothing to show.') => {
  if (!rows.length) return `<p class="empty">${empty}</p>`;
  const right = heads.map((h) => h.startsWith('>'));
  const cell = (tag, v, i) => `<${tag}${right[i] ? ' class="r"' : ''}>${v}</${tag}>`;
  return `<table><thead><tr>${heads.map((h, i) => cell('th', e(h.replace(/^>/, '')), i)).join('')}</tr></thead>
    <tbody>${rows.map((r) => `<tr>${r.map((v, i) => cell('td', v, i)).join('')}</tr>`).join('')}</tbody></table>`;
};

const stats = (pairs) =>
  `<div class="stats">${pairs.map(([k, v]) => `<div><span>${e(k)}</span><b>${e(v)}</b></div>`).join('')}</div>`;

async function salesSection(range, from, to) {
  const [summary, allSales, customers, bills, repayments] = await Promise.all([
    reportsApi.summary(range, from, to),
    salesApi.list(),
    customersApi.list(),
    customersApi.allCreditBills(),
    customersApi.allRepayments(),
  ]);
  const { start, end } = rangeBounds(range, from, to);
  const inRange = (iso) => {
    const t = new Date(iso);
    return t >= start && t < end;
  };
  const sales = allSales.filter((s) => s.created_at && inRange(s.created_at));
  const refunded = sales.reduce((s, x) => s + (x.refunded_amount || 0), 0);
  const discounts = sales.reduce(
    (s, x) => s + (x.discount || 0)
      + (x.items || []).reduce((t, l) => t + (lineGross(l) - lineNet(l)), 0),
    0
  );

  const saleBlocks = sales.map((s) => {
    const lines = (s.items || []).map((l) => [
      e(l.name),
      e(l.sku || '—'),
      e(qtyLabel(l)),
      e(priceLabel(l)),
      e(discountLabel(l) || '—'),
      e(money(lineNet(l))),
      s.refunded_qty?.[l.id] ? e(qtyLabel(l, s.refunded_qty[l.id])) : '—',
    ]);
    const refunds = (s.refunds || []).map((r) =>
      `<div class="warn">Return ${e(when(r.at))}: ${e(money(r.amount))} — ${e(r.reason)} (${e(
        r.items.map((i) => `${i.name} × ${qtyLabel(i)}`).join(', ')
      )})${r.restocked === false ? ' — written off, not restocked' : ''}</div>`
    ).join('');
    return `<div class="sale">
      <h3>${e(s.receipt_no)} · ${e(when(s.created_at))} · ${e(s.status.replace(/_/g, ' '))}</h3>
      <div class="meta">Customer: ${e(s.customer_name || 'Walk-in Customer')} · Cashier: ${e(s.cashier || '—')}</div>
      ${table(['Item', 'SKU', '>Qty', '>Price', 'Discount', '>Net', '>Returned'], lines)}
      <div class="totals">
        Subtotal ${e(money(s.subtotal))} · Bill discount ${e(money(s.discount || 0))} · <b>Total ${e(money(s.total))}</b>
      </div>
      <div class="meta">Paid by: ${paymentsOf(s).map((p) => `${e(paymentLabel(p))} ${e(money(p.amount))}`).join(' + ')}
        ${s.change_given > 0 ? ` · Cash given ${e(money(s.cash_tendered))}, change ${e(money(s.change_given))}` : ''}</div>
      ${refunds}
    </div>`;
  }).join('');

  const customerName = Object.fromEntries(customers.map((c) => [c.id, c.name]));

  return `
    <h1>Sales Report</h1>
    <p class="period">${range === 'All Time' ? 'All time' : e(summary.period_label)}</p>
    ${stats([
      ['Revenue (after returns)', money(summary.total_revenue)],
      ['Gross profit', money(summary.gross_profit)],
      ['Bills', summary.total_transactions],
      ['Items sold', summary.total_items],
      ['Average bill', money(summary.avg_bill)],
      ['Discounts given', money(discounts)],
      ['Returns', money(refunded)],
      ['Sold on credit', money(sales.reduce((s, x) => s + creditPortion(x), 0))],
    ])}
    <h2>Payment Methods</h2>
    ${table(['Method', '>Amount'], Object.entries(summary.payment_breakdown).map(([m, a]) => [e(m), e(money(a))]))}
    <h2>Top Products</h2>
    ${table(['#', 'Product', '>Quantity', '>Revenue'], summary.top_products.map((p, i) =>
      [String(i + 1), e(p.name), e(qtyLabel(p, p.qty_sold)), e(money(p.revenue))]))}
    ${isDistributor() ? `<h2>Sales by Area</h2>
    ${table(['Area', '>Bills', '>Revenue'], summary.area_sales.map((a) => [e(a.area), e(String(a.bills)), e(money(a.revenue))]))}
    <h2>Credit Owed by Area (current balances)</h2>
    ${table(['Area', '>Customers owing', '>Owed'], summary.area_credit.map((a) => [e(a.area), e(String(a.customers)), e(money(a.owed))]), 'Nobody owes money.')}` : ''}
    <h2>All Bills (${sales.length})</h2>
    ${saleBlocks || '<p class="empty">No sales in this period.</p>'}
    <h2>Customer Credit (current balances)</h2>
    ${isDistributor()
    ? table(['Customer', 'Area', 'Phone', '>Credit limit', '>Owes', '>Total spent'], customers.map((c) =>
      // Only shops (distributor customers) have a credit limit
      [e(c.name), e(c.area || '—'), e(c.phone || '—'), isShopCustomer(c) ? e(money(c.credit_limit)) : 'No limit',
        e(money(c.credit_balance)), e(money(c.total_spent))]))
    : table(['Customer', 'Phone', '>Owes', '>Total spent'], customers.map((c) =>
      [e(c.name), e(c.phone || '—'), e(money(c.credit_balance)), e(money(c.total_spent))]))}
    <h2>Unpaid Credit Bills</h2>
    ${table(['Receipt', 'Date', 'Customer', '>Amount', '>Paid', '>Due'],
      bills.filter((b) => b.remaining_amount > 0.01).map((b) => [
        e(b.receipt_no), e(when(b.date)), e(customerName[b.customer_id] || b.customer_name),
        e(money(b.total_amount)), e(money(b.paid_amount)), e(money(b.remaining_amount)),
      ]))}
    <h2>Repayments Received in Period</h2>
    ${table(['Date', 'Customer', 'Method', 'Reference', '>Amount'],
      repayments.filter((r) => inRange(r.at)).map((r) =>
        [e(when(r.at)), e(r.customer_name), e(r.method), e(r.reference || '—'), e(money(r.amount))]))}
  `;
}

async function inventorySection() {
  const [products, log] = await Promise.all([productsApi.list(), productsApi.fullStockLog()]);
  const value = (key) => products.reduce((s, p) => s + (p[key] || 0) * (p.stock || 0), 0);
  const low = products.filter(isLowStock);
  const out = products.filter(isOutOfStock);
  const expiring = products
    .filter((p) => ['expired', 'soon'].includes(expiryInfo(p)?.status))
    .sort((a, b) => a.expiry_date.localeCompare(b.expiry_date));

  const status = (p) => [
    isUnlimited(p) ? 'Unlimited' : isOutOfStock(p) ? 'Out of stock' : isLowStock(p) ? 'Low stock' : 'In stock',
    expiryInfo(p)?.status === 'expired' ? 'Expired' : expiryInfo(p)?.status === 'soon' ? 'Expiring' : null,
  ].filter(Boolean).join(', ');

  // One at a time keeps memory use low with many photos
  const rows = [];
  for (const p of products) {
    const image = await productImageDataUri(p.image);
    rows.push([
      image ? `<img src="${image}" />` : '—',
      `${e(p.name)}<br><small>${e(p.category || 'Uncategorized')}</small>`,
      `${e(p.sku || '—')}<br><small>${e(p.barcode || '')}</small>`,
      e(priceLabel(p)),
      e(money(p.cost)),
      e(discountLabel(p) || '—'),
      e(isUnlimited(p) ? 'Unlimited' : qtyLabel(p, p.stock)),
      e(isUnlimited(p) ? '—' : qtyLabel(p, p.low_stock_threshold ?? 5)),
      e(p.expiry_date || '—'),
      e(status(p)),
      e(money(p.cost * p.stock)),
      e(money(p.price * p.stock)),
    ]);
  }

  return `
    <h1>Inventory Report</h1>
    <p class="period">Stock as of ${e(when(new Date().toISOString()))}</p>
    ${stats([
      ['Products', products.length],
      ['Stock value at cost', money(value('cost'))],
      ['Stock value at selling price', money(value('price'))],
      ['Low stock', low.length],
      ['Out of stock', out.length],
      ['Expired / expiring', expiring.length],
    ])}
    <h2>Low and Out of Stock</h2>
    ${table(['Product', 'SKU', '>In stock', '>Alert at'], [...out, ...low].map((p) =>
      [e(p.name), e(p.sku || '—'), e(qtyLabel(p, p.stock)), e(qtyLabel(p, p.low_stock_threshold ?? 5))]))}
    <h2>Expired and Expiring Soon</h2>
    ${table(['Product', 'SKU', '>In stock', 'Expiry date', 'Status'], expiring.map((p) =>
      [e(p.name), e(p.sku || '—'), e(qtyLabel(p, p.stock)), e(p.expiry_date), e(expiryInfo(p).label)]))}
    <h2>All Products</h2>
    ${table(['Image', 'Product', 'SKU / Barcode', '>Price', '>Cost', 'Discount', '>Stock', '>Alert',
      'Expiry', 'Status', '>Cost value', '>Retail value'], rows, 'No products.')}
    <h2>Stock Movements (excluding sales)</h2>
    ${table(['Date', 'Product', '>Change', '>Stock after', 'Reason'], log.map((l) => [
      e(when(l.at)), e(l.product_name), e(`${l.delta > 0 ? '+' : ''}${round3(l.delta)}`),
      e(String(round3(l.stock_after))), e(l.reason),
    ]))}
  `;
}

// One row per customer of the current business type, then each customer's bills
async function customersSection(range, from, to) {
  const segment = getBusinessMode();
  const shops = segment === 'distributor';
  const { rows, walk_in: walkIn, totals } = await reportsApi.customers(range, from, to, segment);
  const { start, end } = rangeBounds(range, from, to);
  const last = new Date(end.getTime() - 1);
  const day = (iso) => (iso ? localDateKey(new Date(iso)) : '—');

  const heads = [shops ? 'Shop' : 'Customer', '>Bills', '>Sales', '>On credit', '>Received', '>Owes now',
    ...(shops ? ['>Overdue'] : []), 'Last bill'];
  const summary = rows.map((r) => [
    `${e(r.name)}${r.area ? `<br><small>${e(r.area)}</small>` : ''}`, e(r.bills), e(money(r.sales)),
    e(money(r.credit)), e(money(r.received)), `<b>${e(money(r.balance))}</b>`,
    ...(shops ? [r.overdue > 0 ? `<span class="warn">${e(money(r.overdue))}</span>` : '—'] : []),
    e(day(r.last_at)),
  ]);
  const details = rows.filter((r) => r.sales_list.length).map((r) => `
    <h3>${e(r.name)} — ${e(r.bills)} bill${r.bills === 1 ? '' : 's'}, ${e(money(r.sales))}</h3>
    ${table(['Bill No', 'Date', 'Paid by', '>Total', '>On credit', '>Returned'], r.sales_list.map((s) => [
      e(s.receipt_no), e(when(s.at)), e(s.method), e(money(s.total)),
      s.credit ? e(money(s.credit)) : '—', s.refunded ? e(money(s.refunded)) : '—',
    ]))}`).join('');

  return `
    <h1>${shops ? 'Shop-wise' : 'Customer-wise'} Sales Report</h1>
    <p class="period">${e(range === 'All Time' ? 'All time' : `${localDateKey(start)} to ${localDateKey(last)}`)}</p>
    ${stats([
      [shops ? 'Shops with activity' : 'Customers with activity', totals.customers],
      ['Bills', totals.bills],
      ['Sales', money(totals.sales)],
      ['Given on credit', money(totals.credit)],
      ['Payments received', money(totals.received)],
      ['Owed now (all)', money(totals.balance)],
      ...(shops ? [['Overdue', money(totals.overdue)]] : []),
      ['Walk-in sales', `${money(walkIn.sales)} (${walkIn.bills} bills)`],
    ])}
    <h2>Summary</h2>
    ${table(heads, summary, 'No customer sales or payments in this period.')}
    ${details ? `<h2>Bills by ${shops ? 'Shop' : 'Customer'}</h2>${details}` : ''}
  `;
}

// type: 'sales' | 'inventory' | 'full' | 'customers'
export async function buildReportHtml(type, { range = 'All Time', from = '', to = '' } = {}) {
  const store = await settingsApi.get();
  const sections = [];
  if (type === 'customers') sections.push(await customersSection(range, from, to));
  else {
    if (type !== 'inventory') sections.push(await salesSection(range, from, to));
    if (type !== 'sales') sections.push(await inventorySection());
  }

  return `<!DOCTYPE html><html><head><meta charset="utf-8" />
    <style>
      @page { size: A4 landscape; margin: 10mm; }
      body { font-family: Helvetica, Arial, sans-serif; font-size: 10px; color: #141414; margin: 0; }
      header { border-bottom: 3px solid #9b0e17; padding-bottom: 6px; margin-bottom: 8px; }
      header b { font-size: 18px; color: #9b0e17; }
      h1 { font-size: 16px; margin: 12px 0 2px; }
      h2 { font-size: 13px; margin: 14px 0 6px; color: #9b0e17; break-after: avoid; }
      h3 { font-size: 11px; margin: 0 0 3px; }
      section + section { break-before: page; }
      table { width: 100%; border-collapse: collapse; margin: 3px 0; }
      thead { display: table-header-group; }
      tr { break-inside: avoid; }
      th, td { border: 1px solid #ddd; padding: 3px 5px; text-align: left; vertical-align: top; }
      th { background: #f1f1f1; }
      .r { text-align: right; }
      td img { width: 34px; height: 34px; object-fit: cover; }
      small, .period, .meta, .empty { color: #555; }
      .stats { display: flex; flex-wrap: wrap; gap: 6px; margin: 6px 0; }
      .stats div { border: 1px solid #ddd; border-radius: 4px; padding: 5px 9px; }
      .stats span { display: block; color: #555; }
      .stats b { font-size: 13px; }
      .sale { border-top: 1px solid #999; padding: 6px 0; }
      .totals { text-align: right; margin: 2px 0; }
      .warn { color: #b91c1c; }
    </style></head><body>
    <header><b>${e(store.store_name)}</b>
      <div>${e([store.address, store.phone].filter(Boolean).join(' · '))}</div>
      <div>Generated ${e(when(new Date().toISOString()))}</div></header>
    ${sections.map((s) => `<section>${s}</section>`).join('')}
  </body></html>`;
}

// Creates the PDF file and returns it. On web the browser's print dialog is used instead.
export async function createReportPdf(type, period) {
  const html = await buildReportHtml(type, period);
  if (Platform.OS === 'web') {
    await Print.printAsync({ html });
    return null;
  }
  const { uri } = await Print.printToFileAsync({
    html,
    width: 842, // A4 landscape in points
    height: 595,
    margins: { top: 28, bottom: 28, left: 28, right: 28 }, // iOS ignores the CSS page margin
  });
  const name = `MariaPOS-${type}-report-${localDateKey(new Date())}.pdf`;
  const target = new File(Paths.cache, name);
  if (target.exists) target.delete();
  await new File(uri).move(target);
  return target;
}

// ── Customer statement ──
// One A4 page per customer: unpaid bills with due dates, recent payments, and the balance.
export async function buildStatementHtml(customerId, now = new Date()) {
  const [store, customer, bills, repayments] = await Promise.all([
    settingsApi.get(),
    customersApi.get(customerId),
    customersApi.getCreditBills(customerId),
    customersApi.allRepayments(),
  ]);
  if (!customer) throw new Error('Customer not found');
  const terms = isDistributor(); // due dates and payment terms are a distributor feature
  const day = (iso) => localDateKey(new Date(iso));
  const unpaid = bills
    .filter((b) => (b.remaining_amount || 0) > 0.01)
    .sort((a, b) => new Date(a.date) - new Date(b.date));
  const overdue = terms
    ? round2(unpaid.reduce((s, b) => s + (daysLate(b, customer, now) ? b.remaining_amount : 0), 0))
    : 0;
  const since = new Date(now.getTime() - 90 * 86400000);
  const paid = repayments
    .filter((r) => r.customer_id === customerId && new Date(r.at) >= since)
    .sort((a, b) => new Date(b.at) - new Date(a.at));

  return `<!DOCTYPE html><html><head><meta charset="utf-8" />
    <style>
      @page { size: A4; margin: 12mm; }
      body { font-family: Helvetica, Arial, sans-serif; font-size: 11px; color: #141414; margin: 0; }
      header { border-bottom: 3px solid #9b0e17; padding-bottom: 6px; margin-bottom: 10px; }
      header b { font-size: 18px; color: #9b0e17; }
      h1 { font-size: 16px; margin: 0 0 6px; }
      h2 { font-size: 13px; margin: 16px 0 6px; color: #9b0e17; }
      table { width: 100%; border-collapse: collapse; }
      th, td { border: 1px solid #ddd; padding: 4px 6px; text-align: left; }
      th { background: #f1f1f1; }
      .r { text-align: right; }
      .to { display: flex; justify-content: space-between; gap: 12px; }
      .stats { display: flex; gap: 8px; margin: 10px 0; }
      .stats div { border: 1px solid #ddd; border-radius: 4px; padding: 6px 10px; }
      .stats span { display: block; color: #555; }
      .stats b { font-size: 15px; }
      .warn { color: #b91c1c; }
      .empty, small { color: #555; }
    </style></head><body>
    <header><b>${e(store.store_name)}</b>
      <div>${e([store.address, store.phone].filter(Boolean).join(' · '))}</div></header>
    <div class="to">
      <div><h1>Statement of Account</h1>
        <div><b>${e(customer.name)}</b></div>
        ${customer.contact_name ? `<div>${e(customer.contact_name)}</div>` : ''}
        ${customer.address ? `<div>${e(customer.address)}</div>` : ''}
        ${customer.phone ? `<div>${e(customer.phone)}</div>` : ''}
      </div>
      <div class="r"><div>Date: ${e(localDateKey(now))}</div>
        ${terms ? `<div>Payment terms: ${e(customer.payment_days ?? 30)} days</div>` : ''}</div>
    </div>
    ${stats([
      ['Balance due', money(customer.credit_balance || 0)],
      ...(terms ? [['Overdue', money(overdue)]] : []),
      ['Unpaid bills', unpaid.length],
    ])}
    <h2>Unpaid Bills</h2>
    ${terms
    ? table(['Bill No', 'Date', 'Due date', '>Amount', '>Paid', '>Balance', 'Status'], unpaid.map((b) => {
      const late = daysLate(b, customer, now);
      return [e(b.receipt_no), e(day(b.date)), e(dueDateKey(b, customer)), e(money(b.total_amount)),
        e(money(b.paid_amount || 0)), `<b>${e(money(b.remaining_amount))}</b>`,
        late ? `<span class="warn">${late} day${late === 1 ? '' : 's'} overdue</span>` : 'Not due yet'];
    }), 'No unpaid bills. Thank you!')
    : table(['Bill No', 'Date', '>Amount', '>Paid', '>Balance'], unpaid.map((b) => [
      e(b.receipt_no), e(day(b.date)), e(money(b.total_amount)),
      e(money(b.paid_amount || 0)), `<b>${e(money(b.remaining_amount))}</b>`,
    ]), 'No unpaid bills. Thank you!')}
    <h2>Payments Received (last 90 days)</h2>
    ${table(['Date', 'Method', 'Reference', '>Amount'], paid.map((r) => [
      e(day(r.at)), e(r.method), e(r.reference || '—'), e(money(r.amount)),
    ]), 'No payments in the last 90 days.')}
    <p><small>${overdue > 0 ? 'Please pay the overdue amount as soon as possible. ' : ''}${e(store.footer || '')}</small></p>
  </body></html>`;
}

export async function createStatementPdf(customerId) {
  const html = await buildStatementHtml(customerId);
  if (Platform.OS === 'web') {
    await Print.printAsync({ html });
    return null;
  }
  const { uri } = await Print.printToFileAsync({
    html,
    width: 595, // A4 portrait in points
    height: 842,
    margins: { top: 34, bottom: 34, left: 34, right: 34 },
  });
  const customer = await customersApi.get(customerId);
  const safe = (customer?.name || 'customer').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const target = new File(Paths.cache, `Statement-${safe || 'customer'}-${localDateKey(new Date())}.pdf`);
  if (target.exists) target.delete();
  await new File(uri).move(target);
  return target;
}

export async function sharePdf(file) {
  if (!(await Sharing.isAvailableAsync())) throw new Error('Sharing is not available on this device.');
  await Sharing.shareAsync(file.uri, { mimeType: 'application/pdf', UTI: 'com.adobe.pdf' });
}

// Android: lets the user choose a folder (such as Download) and writes the PDF there
export async function savePdfToFolder(file) {
  const folder = await Directory.pickDirectoryAsync();
  const out = folder.createFile(file.name, 'application/pdf');
  await out.write(await file.bytes());
}
