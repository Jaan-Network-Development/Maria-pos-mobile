// src/services/printerService.js
// Receipt printing via expo-print (system print dialog / AirPrint / Android print services).
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Print from 'expo-print';
import { settingsApi } from './api';
import { escapeHtml, lineNet, itemDiscountOf, money } from '../utils/format';

const PRINTER_KEY = 'printer_config';

const isCancel = (err) => /cancel|did not complete/i.test(err?.message || '');

export const printerService = {
  saveConfig: async (config) => {
    await AsyncStorage.setItem(PRINTER_KEY, JSON.stringify(config));
  },

  getConfig: async () => {
    const raw = await AsyncStorage.getItem(PRINTER_KEY);
    return raw ? JSON.parse(raw) : null;
  },

  clearConfig: async () => AsyncStorage.removeItem(PRINTER_KEY),

  // iOS only: lets the user pick an AirPrint printer once so later prints skip the picker
  selectPrinter: async () => {
    const printer = await Print.selectPrinterAsync();
    const config = { ...((await printerService.getConfig()) || {}), printerUrl: printer.url, printerName: printer.name };
    await printerService.saveConfig(config);
    return config;
  },

  // Resolves true when sent, false when the user cancelled. Throws on a real failure.
  print: async (receiptLines) => {
    const config = (await printerService.getConfig()) || {};
    const is80mm = (config.paperMm || 58) >= 80;
    const pageWidth = is80mm ? '80mm' : '58mm';
    const bodyWidth = is80mm ? '72mm' : '48mm';

    const textContent = escapeHtml(
      Array.isArray(receiptLines) ? receiptLines.join('\n') : String(receiptLines)
    );

    const html = `
      <!DOCTYPE html>
      <html>
        <head>
          <meta charset="utf-8" />
          <meta name="viewport" content="width=device-width, initial-scale=1.0" />
          <style>
            @page { size: ${pageWidth} auto; margin: 0; }
            * { box-sizing: border-box; }
            body {
              font-family: 'Courier New', Courier, monospace;
              font-size: ${is80mm ? '13px' : '11px'};
              line-height: 1.3;
              color: #000;
              background-color: #fff;
              width: ${bodyWidth};
              margin: 0 auto;
              padding: 4mm 0;
              word-break: break-all;
            }
            pre {
              white-space: pre-wrap;
              word-wrap: break-word;
              font-family: 'Courier New', Courier, monospace;
              font-size: inherit;
              line-height: inherit;
              margin: 0;
            }
          </style>
        </head>
        <body><pre>${textContent}</pre></body>
      </html>
    `;

    try {
      await Print.printAsync({ html, printerUrl: config.printerUrl || undefined });
      return true;
    } catch (err) {
      if (isCancel(err)) return false;
      throw err;
    }
  },

  // Builds and prints a receipt from a stored sale record
  printSale: async (sale, { reprint = false } = {}) => {
    const [store, config] = await Promise.all([settingsApi.get(), printerService.getConfig()]);
    return printerService.print(buildReceipt(sale, store, { paperMm: config?.paperMm, reprint }));
  },
};

// ─── Receipt builder ──────────────────────────────────────────────────────────
export function buildReceipt(sale, store = {}, { paperMm, reprint = false } = {}) {
  const W = (paperMm || 58) >= 80 ? 48 : 32;
  const line = '-'.repeat(W);

  const center = (t = '') => {
    const s = String(t).slice(0, W);
    return ' '.repeat(Math.max(0, Math.floor((W - s.length) / 2))) + s;
  };
  const row = (l = '', r = '') => {
    const space = Math.max(1, W - String(l).length - String(r).length);
    return String(l) + ' '.repeat(space) + String(r);
  };
  const rs = (n) => money(n);

  const out = [
    center(store.store_name || 'MariaPOS'),
    store.address ? center(store.address) : null,
    store.phone ? center(`Tel: ${store.phone}`) : null,
    line,
    `Receipt : ${sale.receipt_no}${reprint ? ' (REPRINT)' : ''}`,
    `Cashier : ${sale.cashier || '-'}`,
    sale.customer_name && sale.customer_name !== 'Walk-in Customer' ? `Customer: ${sale.customer_name}` : null,
    `Date    : ${new Date(sale.created_at || Date.now()).toLocaleString()}`,
    line,
  ];

  for (const i of sale.items || []) {
    const d = itemDiscountOf(i);
    out.push(`${i.name}`);
    out.push(row(`  ${i.qty} x ${(parseFloat(i.price) || 0).toFixed(2)}${d ? ` -${d}%` : ''}`, lineNet(i).toFixed(2)));
  }

  out.push(line);
  out.push(row('Subtotal', rs(sale.subtotal ?? sale.total)));
  if (sale.discount > 0) out.push(row('Discount', `-${rs(sale.discount)}`));
  out.push(row('TOTAL', rs(sale.total)));
  out.push(line);
  out.push(row('Payment', sale.payment_method));
  if (sale.payment_method === 'Cash') {
    if (sale.cash_tendered != null) out.push(row('Tendered', rs(sale.cash_tendered)));
    out.push(row('Change', rs(sale.change_given ?? sale.change ?? 0)));
  }
  if (sale.refunded_amount > 0) out.push(row('Refunded', `-${rs(sale.refunded_amount)}`));
  out.push(line);
  out.push(center(store.footer || 'Thank you!'));
  out.push('', '', '');

  return out.filter((l) => l !== null);
}
