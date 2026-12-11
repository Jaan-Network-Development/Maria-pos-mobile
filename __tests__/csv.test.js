import { parseCsv, toCsv } from '../src/utils/csv';
import { readProductCsv, templateCsv, TEMPLATE_HEADERS } from '../src/utils/productCsv';

describe('parseCsv', () => {
  it('parses simple rows', () => {
    expect(parseCsv('a,b\n1,2')).toEqual([['a', 'b'], ['1', '2']]);
  });

  it('handles quotes, escaped quotes, commas and line breaks inside quotes', () => {
    expect(parseCsv('"Tea, black","say ""hi""","two\nlines"')).toEqual([
      ['Tea, black', 'say "hi"', 'two\nlines'],
    ]);
  });

  it('handles CRLF, a BOM and blank lines', () => {
    expect(parseCsv('﻿a,b\r\n1,2\r\n\r\n,\r\n')).toEqual([['a', 'b'], ['1', '2']]);
  });

  it('keeps empty trailing fields', () => {
    expect(parseCsv('a,b,\n1,,3')).toEqual([['a', 'b', ''], ['1', '', '3']]);
  });

  it('returns no rows for empty input', () => {
    expect(parseCsv('')).toEqual([]);
    expect(parseCsv(null)).toEqual([]);
  });
});

describe('toCsv', () => {
  it('quotes cells that need it and adds BOM + CRLF', () => {
    expect(toCsv([['a', 'b,c'], ['"q"', null]])).toBe('﻿a,"b,c"\r\n"""q""",\r\n');
  });

  it('round-trips through parseCsv', () => {
    const rows = [['name', 'note'], ['Tea, 100g', 'line1\nline2'], ['Say "x"', '']];
    expect(parseCsv(toCsv(rows))).toEqual(rows);
  });
});

describe('readProductCsv', () => {
  const csv = (...lines) => lines.join('\n');

  it('reads the downloadable template without errors', () => {
    const { rows, ignored } = readProductCsv(templateCsv());
    expect(ignored).toEqual([]);
    expect(rows).toHaveLength(3);
    rows.forEach((r) => expect(r.error).toBeUndefined());
    expect(rows[0].data).toMatchObject({ name: 'Coca-Cola 500ml', price: 220, case_size: 24, sell_by: 'unit' });
    expect(rows[1].data).toMatchObject({
      sell_by: 'weight', unit: 'kg', discount_type: 'percent', discount_value: 5, expiry_date: '2027-12-31',
    });
    expect(rows[2].data).toMatchObject({ discount_type: 'fixed', discount_value: 50 });
    expect(TEMPLATE_HEADERS).toContain('sku');
  });

  it('rejects files without product rows or required columns', () => {
    expect(() => readProductCsv('name,price')).toThrow(/no product rows/);
    expect(() => readProductCsv(csv('name,stock', 'Tea,4'))).toThrow('Missing column: price.');
    expect(() => readProductCsv(csv('sku', 'X'))).toThrow('Missing columns: name, price.');
  });

  it('accepts header aliases and spacing/case differences', () => {
    const { rows } = readProductCsv(csv('Product Name,Selling Price,Qty,Expiry Date', 'Tea,450,10,2027-01-01'));
    expect(rows[0].data).toMatchObject({ name: 'Tea', price: 450, stock: 10, expiry_date: '2027-01-01' });
  });

  it('accepts formatted numbers like "1,250.00" and "Rs. 250"', () => {
    const { rows } = readProductCsv(csv('name,price,cost', 'A,"1,250.00",Rs. 250'));
    expect(rows[0].data).toMatchObject({ price: 1250, cost: 250 });
  });

  it('strips other currency prefixes but keeps decimals and plain numbers', () => {
    const { rows } = readProductCsv(csv('name,price,cost,wholesale_price', 'A,Rs.99.5,$ 12,.75', 'B,LKR 1000,  7 ,0'));
    expect(rows[0].data).toMatchObject({ price: 99.5, cost: 12, wholesale_price: 0.75 });
    expect(rows[1].data).toMatchObject({ price: 1000, cost: 7, wholesale_price: 0 });
  });

  it('reports bad rows with their spreadsheet line number and keeps good ones', () => {
    const { rows } = readProductCsv(csv(
      'name,price,stock,barcode,product_type,unit,discount_type,expire_date',
      'Good,10,1,,,,,',
      ',10,,,,,,',
      'NoPrice,,,,,,,',
      'Zero,0,,,,,,',
      'Text,abc,,,,,,',
      'Neg,10,-1,,,,,',
      'Excel,10,,4.79123E+12,,,,',
      'Type,10,,,box,,,',
      'Unit,10,,,unit,lb,,',
      'Disc,10,,,,,half,',
      'Date,10,,,,,,31/12/2027',
    ));
    expect(rows.map((r) => [r.line, r.error || 'ok'])).toEqual([
      [2, 'ok'],
      [3, 'Name is empty.'],
      [4, 'price is empty.'],
      [5, 'price must be more than 0.'],
      [6, 'price "abc" is not a number.'],
      [7, 'stock cannot be below 0.'],
      [8, 'barcode "4.79123E+12" was changed by Excel. Format the column as Text.'],
      [9, 'product_type "box" must be normal or unit.'],
      [10, 'unit "lb" must be KG, G or L.'],
      [11, 'discount_type "half" must be none, fixed or percentage.'],
      [12, 'expire_date "31/12/2027" must be YYYY-MM-DD.'],
    ]);
    expect(rows[1].name).toBe('(no name)');
  });

  it('lists unknown columns and silently ignores desktop-only ones', () => {
    const { ignored } = readProductCsv(csv('name,price,tax_class,colour', 'A,1,x,red'));
    expect(ignored).toEqual(['colour']);
  });

  it('leaves blank cells out so updates keep existing values', () => {
    const { rows } = readProductCsv(csv('name,price,cost,stock', 'A,5,,'));
    expect(rows[0].data).toEqual({ name: 'A', price: 5 });
  });
});
