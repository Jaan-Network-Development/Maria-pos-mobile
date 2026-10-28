// src/services/dummyData.js
// Optional demo data (products, customers, sales) loaded from the first-run setup screen

export const INITIAL_PRODUCTS = [
  {
    id: 'prod-001',
    name: 'Ceylon Premium Black Tea (100g)',
    sku: 'TEA-CEY-100',
    category: 'Beverages',
    price: 450.00,
    cost: 280.00,
    stock: 35,
    low_stock_threshold: 10,
    barcode: '4791001000012',
  },
  {
    id: 'prod-002',
    name: 'Fresh Milk 1L (Anchor)',
    sku: 'MILK-ANC-1L',
    category: 'Beverages',
    price: 520.00,
    cost: 410.00,
    stock: 14,
    low_stock_threshold: 8,
    barcode: '4791001000029',
  },
  {
    id: 'prod-003',
    name: 'Coca-Cola 500ml Pet',
    sku: 'BEV-COKE-500',
    category: 'Beverages',
    price: 220.00,
    cost: 160.00,
    stock: 48,
    low_stock_threshold: 15,
    barcode: '4791001000036',
  },
  {
    id: 'prod-004',
    name: 'Iced Caramel Latte',
    sku: 'COF-LATTE-ICED',
    category: 'Beverages',
    price: 850.00,
    cost: 390.00,
    stock: 22,
    low_stock_threshold: 5,
    barcode: '4791001000043',
  },
  {
    id: 'prod-005',
    name: 'Pure Mineral Water 1.5L',
    sku: 'WAT-MIN-15',
    category: 'Beverages',
    price: 160.00,
    cost: 95.00,
    stock: 4,
    low_stock_threshold: 10,
    barcode: '4791001000050',
  },
  {
    id: 'prod-006',
    name: 'Chicken Kotthu Roti',
    sku: 'FOOD-KOT-CHK',
    category: 'Snacks',
    price: 950.00,
    cost: 580.00,
    stock: 18,
    low_stock_threshold: 5,
    barcode: '4791001000067',
  },
  {
    id: 'prod-007',
    name: 'Cheese & Egg Toast Sandwich',
    sku: 'SNK-SND-EGG',
    category: 'Snacks',
    price: 450.00,
    cost: 220.00,
    stock: 12,
    low_stock_threshold: 6,
    barcode: '4791001000074',
  },
  {
    id: 'prod-008',
    name: 'Butter Croissant',
    sku: 'BAK-CROIS-01',
    category: 'Snacks',
    price: 380.00,
    cost: 190.00,
    stock: 2,
    low_stock_threshold: 5,
    barcode: '4791001000081',
  },
  {
    id: 'prod-009',
    name: 'Spicy Cassava Chips 100g',
    sku: 'SNK-CHP-SPCY',
    category: 'Snacks',
    price: 280.00,
    cost: 140.00,
    stock: 0,
    low_stock_threshold: 10,
    barcode: '4791001000098',
  },
  {
    id: 'prod-010',
    name: 'Fortune Super Basmati Rice 5kg',
    sku: 'GRO-BAS-5KG',
    category: 'Other',
    price: 2650.00,
    cost: 2100.00,
    stock: 16,
    low_stock_threshold: 4,
    barcode: '4791001000104',
  },
  {
    id: 'prod-011',
    name: 'White Sandwich Bread 450g',
    sku: 'BAK-BRD-450',
    category: 'Other',
    price: 180.00,
    cost: 125.00,
    stock: 9,
    low_stock_threshold: 5,
    barcode: '4791001000111',
  },
  {
    id: 'prod-012',
    name: 'USB-C Fast Charging Cable 1.2m',
    sku: 'ELE-CBL-USBC',
    category: 'Electronics',
    price: 950.00,
    cost: 420.00,
    stock: 25,
    low_stock_threshold: 5,
    barcode: '4791001000128',
  },
];

export const INITIAL_CUSTOMERS = [
  {
    id: 'cust-001',
    name: 'Kamal Perera',
    phone: '0771234567',
    address: 'No 45, Temple Road, Colombo 03',
    credit_limit: 25000.00,
    credit_balance: 4500.00,
    total_spent: 68500.00,
    notes: 'Regular morning customer - Grocery & Bakery',
  },
  {
    id: 'cust-002',
    name: 'Nimal Fernando',
    phone: '0719876543',
    address: '12/A Galle Road, Dehiwala',
    credit_limit: 15000.00,
    credit_balance: 0.00,
    total_spent: 42000.00,
    notes: 'Prompt payer, prefers Card',
  },
  {
    id: 'cust-003',
    name: 'Priya Jayawardena',
    phone: '0765551234',
    address: '78 Flower Road, Colombo 07',
    credit_limit: 30000.00,
    credit_balance: 12800.00,
    total_spent: 94200.00,
    notes: 'Khata account since 2024. Pays monthly.',
  },
  {
    id: 'cust-004',
    name: 'Sunil Silva',
    phone: '0704449876',
    address: '88 Kandy Road, Kiribathgoda',
    credit_limit: 10000.00,
    credit_balance: 2150.00,
    total_spent: 31000.00,
    notes: 'Small weekly credit account',
  },
  {
    id: 'cust-005',
    name: 'Anura Wickramasinghe',
    phone: '0723338899',
    address: '22 Station Lane, Nugegoda',
    credit_limit: 50000.00,
    credit_balance: 0.00,
    total_spent: 125000.00,
    notes: 'VIP wholesale customer',
  },
];

const now = new Date();
const todayIso = now.toISOString();
const yesterdayIso = new Date(Date.now() - 86400000).toISOString();

const BASE_SALES = [
  {
    id: 'sale-1001',
    receipt_no: 'REC-001001',
    customer_id: 'cust-001',
    customer_name: 'Kamal Perera',
    cashier: 'Admin',
    created_at: todayIso,
    subtotal: 1470.00,
    discount: 70.00,
    total: 1400.00,
    payment_method: 'Cash',
    change: 600.00,
    status: 'completed',
    items: [
      { id: 'prod-006', name: 'Chicken Kotthu Roti', price: 950.00, qty: 1 },
      { id: 'prod-002', name: 'Fresh Milk 1L (Anchor)', price: 520.00, qty: 1 },
    ],
  },
  {
    id: 'sale-1002',
    receipt_no: 'REC-001002',
    customer_id: null,
    customer_name: 'Walk-in Customer',
    cashier: 'Admin',
    created_at: todayIso,
    subtotal: 1070.00,
    discount: 0.00,
    total: 1070.00,
    payment_method: 'Card',
    change: 0.00,
    status: 'completed',
    items: [
      { id: 'prod-004', name: 'Iced Caramel Latte', price: 850.00, qty: 1 },
      { id: 'prod-003', name: 'Coca-Cola 500ml Pet', price: 220.00, qty: 1 },
    ],
  },
  {
    id: 'sale-1003',
    receipt_no: 'REC-001003',
    customer_id: 'cust-003',
    customer_name: 'Priya Jayawardena',
    cashier: 'Admin',
    created_at: todayIso,
    subtotal: 4500.00,
    discount: 200.00,
    total: 4300.00,
    payment_method: 'Credit',
    change: 0.00,
    status: 'completed',
    items: [
      { id: 'prod-010', name: 'Fortune Super Basmati Rice 5kg', price: 2650.00, qty: 1 },
      { id: 'prod-012', name: 'USB-C Fast Charging Cable 1.2m', price: 950.00, qty: 1 },
      { id: 'prod-001', name: 'Ceylon Premium Black Tea (100g)', price: 450.00, qty: 2 },
    ],
  },
  {
    id: 'sale-1004',
    receipt_no: 'REC-001004',
    customer_id: null,
    customer_name: 'Walk-in Customer',
    cashier: 'Admin',
    created_at: yesterdayIso,
    subtotal: 830.00,
    discount: 0.00,
    total: 830.00,
    payment_method: 'Online / QR',
    change: 0.00,
    status: 'completed',
    items: [
      { id: 'prod-007', name: 'Cheese & Egg Toast Sandwich', price: 450.00, qty: 1 },
      { id: 'prod-008', name: 'Butter Croissant', price: 380.00, qty: 1 },
    ],
  },
  {
    id: 'sale-1005',
    receipt_no: 'REC-001005',
    customer_id: 'cust-004',
    customer_name: 'Sunil Silva',
    cashier: 'Admin',
    created_at: yesterdayIso,
    subtotal: 2150.00,
    discount: 0.00,
    total: 2150.00,
    payment_method: 'Credit',
    change: 0.00,
    status: 'completed',
    items: [
      { id: 'prod-006', name: 'Chicken Kotthu Roti', price: 950.00, qty: 2 },
      { id: 'prod-003', name: 'Coca-Cola 500ml Pet', price: 220.00, qty: 1 },
    ],
  },
];

// ~4 weeks of paid sales (cash / card / QR) so the Reports tab has a week, month and chart to show.
// Seeded so the numbers are the same on every install; dates are relative to today.
const buildSalesHistory = () => {
  let seed = 20260;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };
  const pick = (arr) => arr[Math.floor(rand() * arr.length)];
  const methods = ['Cash', 'Cash', 'Cash', 'Card', 'Card', 'Online / QR'];
  const sales = [];
  let n = 2000;

  for (let daysAgo = 0; daysAgo <= 29; daysAgo++) {
    const count = daysAgo === 0 ? 3 : 3 + Math.floor(rand() * 5);
    for (let k = 0; k < count; k++) {
      const when = new Date();
      when.setDate(when.getDate() - daysAgo);
      const maxHour = daysAgo === 0 ? Math.max(8, new Date().getHours()) : 20;
      when.setHours(8 + Math.floor(rand() * (maxHour - 8 + 1)), Math.floor(rand() * 60), 0, 0);

      const lineCount = 1 + Math.floor(rand() * 4);
      const chosen = [];
      while (chosen.length < lineCount) {
        const prod = pick(INITIAL_PRODUCTS);
        if (!chosen.find((c) => c.id === prod.id)) chosen.push(prod);
      }
      const items = chosen.map((prod) => ({
        id: prod.id, name: prod.name, price: prod.price, cost: prod.cost, qty: 1 + Math.floor(rand() * 3),
      }));
      const subtotal = items.reduce((a, i) => a + i.price * i.qty, 0);
      const discount = rand() < 0.15 ? Math.round(subtotal * 0.05) : 0;
      const total = subtotal - discount;
      const method = pick(methods);
      n += 1;
      sales.push({
        id: `sale-${n}`,
        receipt_no: `REC-00${n}`,
        customer_id: null,
        customer_name: 'Walk-in Customer',
        cashier: 'Admin',
        created_at: when.toISOString(),
        subtotal,
        discount,
        total,
        payment_method: method,
        change: method === 'Cash' ? Math.ceil(total / 500) * 500 - total : 0,
        status: 'completed',
        items,
      });
    }
  }

  // One older sale with a partial return, so refunds show up in the reports
  const refunded = sales[sales.length - 4];
  const line = refunded.items[0];
  const share = refunded.subtotal > 0 ? refunded.total / refunded.subtotal : 1;
  refunded.refunded_qty = { [line.id]: 1 };
  refunded.refunded_amount = Math.round(line.price * share * 100) / 100;
  refunded.refund_reason = 'Customer Return';
  refunded.status = 'partially_refunded';
  return sales;
};

export const INITIAL_SALES = [...BASE_SALES, ...buildSalesHistory()];

// Cash repayments received against credit bills (shown in the Reports "Right Now" and drawer figures)
export const INITIAL_REPAYMENTS = [
  {
    id: 'pay-demo-1', customer_id: 'cust-003', customer_name: 'Priya Jayawardena',
    amount: 2000.00, method: 'Cash', notes: '', at: new Date(Date.now() - 3 * 86400000).toISOString(),
  },
  {
    id: 'pay-demo-2', customer_id: 'cust-001', customer_name: 'Kamal Perera',
    amount: 1500.00, method: 'Cash', notes: '', at: new Date().toISOString(),
  },
];

export const INITIAL_CREDIT_BILLS = [
  {
    id: 'cb-001',
    customer_id: 'cust-001',
    customer_name: 'Kamal Perera',
    sale_id: 'sale-0995',
    receipt_no: 'REC-000995',
    date: yesterdayIso,
    total_amount: 4500.00,
    paid_amount: 0.00,
    remaining_amount: 4500.00,
    status: 'pending',
  },
  {
    id: 'cb-002',
    customer_id: 'cust-003',
    customer_name: 'Priya Jayawardena',
    sale_id: 'sale-1003',
    receipt_no: 'REC-001003',
    date: todayIso,
    total_amount: 4300.00,
    paid_amount: 0.00,
    remaining_amount: 4300.00,
    status: 'pending',
  },
  {
    id: 'cb-003',
    customer_id: 'cust-003',
    customer_name: 'Priya Jayawardena',
    sale_id: 'sale-0988',
    receipt_no: 'REC-000988',
    date: new Date(Date.now() - 3 * 86400000).toISOString(),
    total_amount: 10500.00,
    paid_amount: 2000.00,
    remaining_amount: 8500.00,
    status: 'partial',
  },
  {
    id: 'cb-004',
    customer_id: 'cust-004',
    customer_name: 'Sunil Silva',
    sale_id: 'sale-1005',
    receipt_no: 'REC-001005',
    date: yesterdayIso,
    total_amount: 2150.00,
    paid_amount: 0.00,
    remaining_amount: 2150.00,
    status: 'pending',
  },
];

