// src/services/printerService.js
// Receipt printing via expo-print (system print dialog / AirPrint / Android print services).
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Print from 'expo-print';
import { Platform, PermissionsAndroid } from 'react-native';
import RNBluetoothClassic from 'react-native-bluetooth-classic';
import { Buffer } from 'buffer';
import { settingsApi } from './api';
import { logoToEscPos } from '../utils/logo';
import { escapeHtml } from '../utils/format';
import {
  buildReceipt, buildPaymentReceipt, billLanguageOf, isRichReceipt, receiptLinesToHtml, RECEIPT_HTML_CSS,
} from '../utils/receipt';
import { renderReceiptImage } from '../components/ReceiptImageHost';

const PRINTER_KEY = 'printer_config';

// ─── Bluetooth ESC/POS (Android, e.g. Xprinter XP-801A) ─────────────────────
// ESC/POS control codes are all < 0x80, so a plain ASCII string is safe to send.
const ESC_INIT = '\x1b@';
// CODE128 (subset B) barcode, centred, without printed digits
const barcodeCommand = (value) => {
  const data = `{B${toAscii(value).replace(/\{/g, '')}`;
  return (
    '\x1ba\x01' + // centre
    '\x1dh\x50' + // height 80 dots
    '\x1dw\x02' + // module width
    '\x1dH\x00' + // no human readable text
    '\x1dk\x49' + String.fromCharCode(data.length) + data +
    '\n\x1ba\x00'
  );
};
const ESC_CUT = '\x1d\x56\x42\x00'; // feed to cut position + partial cut
const toAscii = (t) =>
  String(t)
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '') // accented letters print as the plain letter
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201c\u201d]/g, '"')
    .replace(/\u20b9/g, 'INR ')
    .replace(/\u20ac/g, 'EUR ')
    .replace(/\u00a3/g, 'GBP ')
    .replace(/[^\x09\x0a\x20-\x7e]/g, '?');

async function ensureBluetoothPermission() {
  if (Platform.OS !== 'android') throw new Error('Bluetooth printing is only supported on Android.');
  if (Platform.Version >= 31) {
    const res = await PermissionsAndroid.requestMultiple([
      PermissionsAndroid.PERMISSIONS.BLUETOOTH_CONNECT,
      PermissionsAndroid.PERMISSIONS.BLUETOOTH_SCAN,
    ]);
    if (Object.values(res).some((v) => v !== PermissionsAndroid.RESULTS.GRANTED)) {
      throw new Error('Bluetooth permission was denied. Allow "Nearby devices" for this app in Android settings.');
    }
  } else {
    const res = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION);
    if (res !== PermissionsAndroid.RESULTS.GRANTED) throw new Error('Location permission is required for Bluetooth.');
  }
}

async function printBluetooth(address, receiptLines, { logo, paperMm, barcode }) {
  await ensureBluetoothPermission();
  let device;
  try {
    device = await RNBluetoothClassic.getConnectedDevice(address);
  } catch (_) {
    device = null;
  }
  if (!device) {
    device = await RNBluetoothClassic.connectToDevice(address, { delimiter: '', charset: 'ascii' });
  }
  // Limit the print area to the chosen paper width, so the centred logo and barcode line
  // up with the text even when a 58mm layout is printed on an 80mm printer.
  const dots = paperMm >= 80 ? 576 : 384;
  const setWidth = [0x1d, 0x57, dots & 0xff, dots >> 8]; // GS W nL nH
  await device.write(ESC_INIT, 'ascii');
  await device.write(Buffer.from(setWidth).toString('base64'), 'base64');
  if (logo) {
    let raster = null;
    try {
      raster = logoToEscPos(logo, dots);
    } catch (e) {
      console.log('Logo could not be converted:', e); // still print the bill
    }
    if (raster) await device.write(raster.toString('base64'), 'base64');
  }
  if (isRichReceipt(receiptLines)) {
    // Sinhala: the printer has no Sinhala letters, so the whole bill is printed as an image
    const png = await renderReceiptImage(receiptLines, { dots, columns: paperMm >= 80 ? 48 : 32 });
    await device.write(logoToEscPos(png, dots).toString('base64'), 'base64');
  } else {
    const text = Array.isArray(receiptLines) ? receiptLines.join('\n') : String(receiptLines);
    await device.write(toAscii(text) + '\n', 'ascii');
  }
  await device.write((barcode ? barcodeCommand(barcode) : '') + '\n\n\n' + ESC_CUT, 'ascii');
}

// expo-print allows one print at a time and fails any other with "already in progress".
// Print jobs run one after another instead, so a second request waits for the first.
let printQueue = Promise.resolve();
const runPrintJob = (job) => {
  const run = printQueue.then(job, job);
  printQueue = run.catch(() => {});
  return run;
};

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

  // Android: paired Bluetooth devices (pair the printer in Android Settings first, PIN usually 0000 or 1234)
  listBluetoothPrinters: async () => {
    await ensureBluetoothPermission();
    if (!(await RNBluetoothClassic.isBluetoothEnabled())) await RNBluetoothClassic.requestBluetoothEnabled();
    const devices = await RNBluetoothClassic.getBondedDevices();
    return devices.map((d) => ({ name: d.name || d.address, address: d.address }));
  },

  selectBluetoothPrinter: async (device) => {
    const config = { ...((await printerService.getConfig()) || {}), btAddress: device.address, btName: device.name };
    await printerService.saveConfig(config);
    return config;
  },

  clearBluetoothPrinter: async () => {
    const { btAddress, btName, ...rest } = (await printerService.getConfig()) || {};
    await printerService.saveConfig(rest);
    return rest;
  },

  // iOS only: lets the user pick an AirPrint printer once so later prints skip the picker
  selectPrinter: async () => {
    const printer = await Print.selectPrinterAsync();
    const config = { ...((await printerService.getConfig()) || {}), printerUrl: printer.url, printerName: printer.name };
    await printerService.saveConfig(config);
    return config;
  },

  // Resolves true when sent, false when the user cancelled. Throws on a real failure.
  // The logo defaults to the one saved in store settings.
  print: async (receiptLines, { barcode } = {}) => {
    const config = (await printerService.getConfig()) || {};
    const { logo } = await settingsApi.get();
    if (config.btAddress) {
      await printBluetooth(config.btAddress, receiptLines, { logo, paperMm: config.paperMm || 58, barcode });
      return true;
    }
    const is80mm = (config.paperMm || 58) >= 80;
    const pageWidth = is80mm ? '80mm' : '58mm';
    const bodyWidth = is80mm ? '72mm' : '48mm';

    const rich = isRichReceipt(receiptLines);
    const textContent = rich
      ? receiptLinesToHtml(receiptLines)
      : `<pre>${escapeHtml(Array.isArray(receiptLines) ? receiptLines.join('\n') : String(receiptLines))}</pre>`;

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
            img {
              display: block;
              max-width: 80%;
              max-height: 25mm;
              margin: 0 auto 2mm;
            }
            pre {
              white-space: pre-wrap;
              word-wrap: break-word;
              font-family: 'Courier New', Courier, monospace;
              font-size: inherit;
              line-height: inherit;
              margin: 0;
            }
            ${rich ? RECEIPT_HTML_CSS : ''}
          </style>
        </head>
        <body>${logo ? `<img src="data:image/png;base64,${logo}" />` : ''}${textContent}</body>
      </html>
    `;

    return runPrintJob(async () => {
      try {
        await Print.printAsync({ html, printerUrl: config.printerUrl || undefined });
        return true;
      } catch (err) {
        if (isCancel(err)) return false;
        throw err;
      }
    });
  },

  // Builds and prints a receipt from a stored sale record
  printSale: async (sale, { reprint = false } = {}) => {
    const [store, config] = await Promise.all([settingsApi.get(), printerService.getConfig()]);
    const lines = buildReceipt(sale, store, { paperMm: config?.paperMm, reprint, lang: billLanguageOf(store) });
    return printerService.print(lines, { barcode: sale.receipt_no });
  },

  // Prints the receipt for a credit repayment
  printRepayment: async (repayment, { reprint = false } = {}) => {
    const [store, config] = await Promise.all([settingsApi.get(), printerService.getConfig()]);
    const lines = buildPaymentReceipt(repayment, store, { paperMm: config?.paperMm, reprint, lang: billLanguageOf(store) });
    return printerService.print(lines, { barcode: repayment.receipt_no });
  },
};
