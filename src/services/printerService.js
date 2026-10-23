// src/services/printerService.js
// Unified receipt printing service for MariaPOS Mobile
// Uses expo-print to support Bluetooth, WiFi, AirPrint, and Network receipt printers on iOS & Android.
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Print from 'expo-print';
import { Alert, Platform } from 'react-native';

const PRINTER_KEY = 'printer_config';

export const PrinterType = {
  BLUETOOTH: 'bluetooth',
  WIFI: 'wifi',
  USB: 'usb',
};

export const printerService = {
  saveConfig: async (config) => {
    await AsyncStorage.setItem(PRINTER_KEY, JSON.stringify(config));
  },

  getConfig: async () => {
    const raw = await AsyncStorage.getItem(PRINTER_KEY);
    return raw ? JSON.parse(raw) : null;
  },

  clearConfig: async () => AsyncStorage.removeItem(PRINTER_KEY),

  print: async (receiptLines) => {
    const config = (await printerService.getConfig()) || {};
    const paperMm = config.paperMm || 58;
    const is80mm = paperMm >= 80;
    const pageWidth = is80mm ? '80mm' : '58mm';
    const bodyWidth = is80mm ? '72mm' : '48mm';

    const textContent = Array.isArray(receiptLines)
      ? receiptLines.join('\n')
      : String(receiptLines);

    const html = `
      <!DOCTYPE html>
      <html>
        <head>
          <meta charset="utf-8" />
          <meta name="viewport" content="width=device-width, initial-scale=1.0" />
          <style>
            @page {
              size: ${pageWidth} auto;
              margin: 0;
            }
            * {
              box-sizing: border-box;
            }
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
        <body>
          <pre>${textContent}</pre>
        </body>
      </html>
    `;

    try {
      await Print.printAsync({
        html,
        printerUrl: config.printerUrl || undefined, // iOS printer URL if selected
      });
    } catch (err) {
      // User cancelled print dialog or print error
      if (err.message && err.message.includes('cancel')) {
        return; // Ignore user cancellation
      }
      console.warn('Print error:', err);
      Alert.alert('Print Notice', err.message || 'Could not complete print job.');
    }
  },
};

// ─── Receipt builder ──────────────────────────────────────────────────────────
export function buildReceipt({
  storeName,
  items,
  subtotal,
  discountAmount,
  total,
  paymentMethod,
  change,
  cashier,
  receiptNo,
  paperMm,
}) {
  const wide = (paperMm || 58) >= 80;
  const W = wide ? 48 : 32;

  const center = (t = '') => {
    const s = String(t).slice(0, W);
    const pad = Math.max(0, Math.floor((W - s.length) / 2));
    return ' '.repeat(pad) + s;
  };

  const row = (l = '', r = '') => {
    const ls = String(l);
    const rs = String(r);
    const space = Math.max(1, W - ls.length - rs.length);
    return ls + ' '.repeat(space) + rs;
  };

  return [
    center(storeName || 'MariaPOS'),
    center('Made to Bill'),
    '-'.repeat(W),
    `Receipt : ${receiptNo}`,
    `Cashier : ${cashier || 'Admin'}`,
    `Date    : ${new Date().toLocaleString()}`,
    '-'.repeat(W),
    ...items.map((i) => {
      const net = (i.price * i.qty * (1 - (i.itemDiscount || 0) / 100)).toFixed(2);
      const disc = i.itemDiscount ? ` -${i.itemDiscount}%` : '';
      return `${i.name}\n  ${i.qty} x ${parseFloat(i.price).toFixed(2)}${disc}   ${net}`;
    }),
    '-'.repeat(W),
    row('Subtotal', `Rs. ${subtotal.toFixed(2)}`),
    discountAmount > 0 ? row('Discount', `-Rs. ${discountAmount.toFixed(2)}`) : null,
    row('TOTAL', `Rs. ${total.toFixed(2)}`),
    '-'.repeat(W),
    row('Payment', paymentMethod),
    paymentMethod === 'Cash' && change >= 0
      ? row('Change', `Rs. ${change.toFixed(2)}`)
      : null,
    '-'.repeat(W),
    center('Thank you!'),
    '',
    '',
    '',
  ].filter(Boolean);
}
