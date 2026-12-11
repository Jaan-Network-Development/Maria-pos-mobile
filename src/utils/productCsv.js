// Product CSV import / template. Uses the same columns as the MariaPOS desktop app, so a
// desktop template or Inventory export imports here as-is, plus the mobile-only sku and
// case_size. Desktop-only columns (description, tax_class, ...) are accepted and ignored.
import { Platform } from 'react-native';
import * as Sharing from 'expo-sharing';
import { Directory, File, Paths } from 'expo-file-system';
import { parseCsv, toCsv } from './csv';
import { parseDateKey } from './format';

export const TEMPLATE_HEADERS = [
  'name', 'price', 'cost', 'wholesale_price', 'barcode', 'sku', 'category', 'stock', 'min_stock',
  'case_size', 'product_type', 'unit', 'discount_type', 'discount_value', 'expire_date',
];
const REQUIRED = ['name', 'price'];
const IGNORED = ['description', 'is_unlimited', 'tax_class', 'hsn_sac_code', '#', 'id', 'total_value', 'image'];

// Other spellings that mean the same column (desktop report export, older sheets)
const ALIASES = {
  product_name: 'name', selling_price: 'price', 'price_(fifo)': 'price', 'cost_(fifo)': 'cost',
  cost_price: 'cost', wholesale: 'wholesale_price', qty: 'stock', quantity: 'stock',
  low_stock_threshold: 'min_stock', pieces_per_case: 'case_size', expiry_date: 'expire_date',
  expiry: 'expire_date', type: 'product_type',
};

// Same rule as the desktop: lower-case, spaces and '/' become '_'
const normHeader = (h) => {
  const n = String(h).trim().toLowerCase().replace(/ /g, '_').replace(/\//g, '_');
  return ALIASES[n] || n;
};

const SAMPLE_ROWS = [
  {
    name: 'Coca-Cola 500ml', price: '220', cost: '170', wholesale_price: '190', barcode: '4791234567890',
    sku: 'COKE-500', category: 'Beverages', stock: '48', min_stock: '24', case_size: '24',
    product_type: 'normal', discount_type: 'none', discount_value: '0',
  },
  {
    name: 'Sample Rice (per KG)', price: '250', cost: '200', wholesale_price: '230', category: 'Groceries',
    stock: '25.5', min_stock: '5', product_type: 'unit', unit: 'KG', discount_type: 'percentage',
    discount_value: '5', expire_date: '2027-12-31',
  },
  {
    name: 'USB-C Cable 1m', price: '950', cost: '600', barcode: '4799876543210', category: 'Electronics',
    stock: '10', min_stock: '3', product_type: 'normal', discount_type: 'fixed', discount_value: '50',
  },
];

export const templateCsv = () => toCsv([
  TEMPLATE_HEADERS,
  ...SAMPLE_ROWS.map((r) => TEMPLATE_HEADERS.map((h) => r[h] ?? '')),
]);

const UNITS = { kg: 'kg', kgs: 'kg', kilo: 'kg', g: 'g', gram: 'g', grams: 'g', l: 'L', ltr: 'L', litre: 'L', liter: 'L' };

// "1,250.00" and "Rs. 250" are fine; returns NaN when it is not a number at all
const toNumber = (s) => {
  // A leading currency ("Rs.", "LKR", "$") and the dot / space after it are dropped
  const t = String(s).replace(/,/g, '').replace(/^[^\d.-]+\.?\s*/, '').trim();
  return t === '' ? NaN : Number(t);
};

// One CSV row -> the product fields it sets. Blank cells are left out, so a new product gets the
// defaults and "Update existing" keeps the current value. Throws a readable message on bad data.
function rowToProduct(get) {
  const p = {};
  const name = get('name');
  if (!name) throw new Error('Name is empty.');
  p.name = name;

  const numberField = (col, key = col, { required = false, min = 0 } = {}) => {
    const raw = get(col);
    if (!raw) {
      if (required) throw new Error(`${col} is empty.`);
      return;
    }
    const n = toNumber(raw);
    if (!Number.isFinite(n)) throw new Error(`${col} "${raw}" is not a number.`);
    if (n < min) throw new Error(`${col} cannot be below ${min}.`);
    p[key] = n;
  };
  numberField('price', 'price', { required: true });
  if (!(p.price > 0)) throw new Error('price must be more than 0.');
  numberField('cost');
  numberField('wholesale_price');
  numberField('stock');
  numberField('min_stock', 'low_stock_threshold');
  numberField('case_size');
  numberField('discount_value');

  const barcode = get('barcode');
  if (barcode) {
    // Excel turns long barcodes into 4.79123E+12 unless the column is formatted as Text
    if (/e\+?\d+$/i.test(barcode)) throw new Error(`barcode "${barcode}" was changed by Excel. Format the column as Text.`);
    p.barcode = barcode;
  }
  if (get('sku')) p.sku = get('sku');
  if (get('category')) p.category = get('category');

  const type = get('product_type').toLowerCase();
  if (type) {
    if (!['normal', 'unit', 'weight', 'piece'].includes(type)) {
      throw new Error(`product_type "${type}" must be normal or unit.`);
    }
    p.sell_by = type === 'unit' || type === 'weight' ? 'weight' : 'unit';
  }
  const unit = get('unit');
  if (unit && p.sell_by === 'weight') {
    const u = UNITS[unit.toLowerCase()];
    if (!u) throw new Error(`unit "${unit}" must be KG, G or L.`);
    p.unit = u;
  }

  const dType = get('discount_type').toLowerCase();
  if (dType) {
    if (dType === 'none') { p.discount_type = 'percent'; p.discount_value = 0; } else if (dType.startsWith('percent')) p.discount_type = 'percent';
    else if (dType === 'fixed') p.discount_type = 'fixed';
    else throw new Error(`discount_type "${dType}" must be none, fixed or percentage.`);
  }

  const expiry = get('expire_date');
  if (expiry) {
    if (!parseDateKey(expiry)) throw new Error(`expire_date "${expiry}" must be YYYY-MM-DD.`);
    p.expiry_date = expiry;
  }
  return p;
}

// Reads the CSV text. Returns { rows: [{ line, name, data?, error? }], ignored: [...] }
// or throws when the file itself cannot be used (no header, missing required columns).
export function readProductCsv(text) {
  const table = parseCsv(text);
  if (table.length < 2) throw new Error('The file has no product rows. Fill in the template and try again.');
  const headers = table[0].map(normHeader);
  const missing = REQUIRED.filter((h) => !headers.includes(h));
  if (missing.length) {
    throw new Error(`Missing column${missing.length > 1 ? 's' : ''}: ${missing.join(', ')}. Use the template's first row as the header.`);
  }
  const ignored = table[0].filter((h, i) => {
    const n = headers[i];
    return n && !TEMPLATE_HEADERS.includes(n) && !IGNORED.includes(n);
  });

  const rows = table.slice(1).map((cells, i) => {
    const get = (col) => {
      const idx = headers.indexOf(col);
      return idx === -1 ? '' : String(cells[idx] ?? '').trim();
    };
    const line = i + 2; // spreadsheet row number (row 1 is the header)
    try {
      return { line, name: get('name'), data: rowToProduct(get) };
    } catch (e) {
      return { line, name: get('name') || '(no name)', error: e.message };
    }
  });
  return { rows, ignored };
}

// Lets the user pick a CSV file and returns its text (null when cancelled)
export async function pickCsvText() {
  if (Platform.OS === 'web') throw new Error('Importing a file is only available in the phone app.');
  const res = await File.pickFileAsync({
    // Android file managers label CSV files in several ways, so accept any and check the name
    mimeTypes: ['text/*', 'application/csv', 'application/vnd.ms-excel', 'application/octet-stream', '*/*'],
  });
  if (res.canceled || !res.result) return null;
  const file = res.result;
  if (/\.(xlsx|xls|numbers|ods)$/i.test(file.name || '')) {
    throw new Error('This is a spreadsheet file. In Excel or Google Sheets choose "Save as / Download → CSV" first.');
  }
  return { name: file.name || 'file.csv', text: await file.text() };
}

const templateFile = () => {
  const file = new File(Paths.cache, 'MariaPOS-products-template.csv');
  if (file.exists) file.delete();
  file.create();
  return file;
};

// Opens the share sheet (WhatsApp, Drive, email...) with the template
export async function shareTemplate() {
  if (Platform.OS === 'web') throw new Error('Sharing is only available in the phone app.');
  const file = templateFile();
  await file.write(templateCsv());
  if (!(await Sharing.isAvailableAsync())) throw new Error('Sharing is not available on this device.');
  await Sharing.shareAsync(file.uri, { mimeType: 'text/csv', UTI: 'public.comma-separated-values-text' });
}

// Android: lets the user choose a folder (such as Download) and writes the template there
export async function saveTemplateToFolder() {
  const folder = await Directory.pickDirectoryAsync();
  const out = folder.createFile('MariaPOS-products-template.csv', 'text/csv');
  await out.write(templateCsv());
  return out.name;
}
