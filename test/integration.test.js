'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');

const store = require('../lib/store');
const app = require('../server');

function createSeedDb() {
  return {
    nextOrderId: 1009,
    nextSettlementId: 505,
    products: [
      { id: 1, sku: 'GRN-001', name: 'Indrayani Basmati Rice 5kg', category: 'Staples & Grains', unit: 'bag', hsn: '1006', price: 640, stock: 18, reserved: 2, reorderLevel: 10 },
      { id: 4, sku: 'OIL-001', name: 'Cold-Pressed Sunflower Oil 1L', category: 'Oils & Spices', unit: 'btl', hsn: '1512', price: 190, stock: 22, reserved: 4, reorderLevel: 12 },
      { id: 6, sku: 'DRY-001', name: 'A2 Gir Cow Ghee 500ml', category: 'Dairy & Ghee', unit: 'jar', hsn: '0405', price: 450, stock: 1, reserved: 0, reorderLevel: 5 }
    ],
    customers: [
      { id: 1, name: 'Meera Joshi', phone: '98230 11420', type: 'Retail', gstin: '', creditLimit: 5000, openingBalance: 450, totalBilled: 1982.01, totalSettled: 1200, balance: 1232.01 },
      { id: 4, name: 'Suresh Deshmukh', phone: '94220 77819', type: 'Wholesale', gstin: '27AAJFD4412N1Z2', creditLimit: 15000, openingBalance: 1200, totalBilled: 1407, totalSettled: 1000, balance: 1607 }
    ],
    orders: [
      {
        id: 1002,
        date: '05/01/2022',
        customer: 'Anil Kulkarni',
        customerId: 2,
        paymentMode: 'upi',
        status: 'completed',
        items: [
          { id: 1, sku: 'GRN-001', name: 'Indrayani Basmati Rice 5kg', hsn: '1006', price: 640, qty: 1 },
          { id: 4, sku: 'OIL-001', name: 'Cold-Pressed Sunflower Oil 1L', hsn: '1512', price: 190, qty: 2 }
        ],
        coupon: 'SAVE10',
        subtotal: 1020,
        discount: 102,
        tax: 45.9,
        total: 963.9
      },
      {
        id: 1007,
        date: '04/03/2022',
        customer: 'Suresh Deshmukh',
        customerId: 4,
        paymentMode: 'khata',
        status: 'pending',
        items: [
          { id: 6, sku: 'DRY-001', name: 'A2 Gir Cow Ghee 500ml', hsn: '0405', price: 450, qty: 2 },
          { id: 4, sku: 'OIL-001', name: 'Cold-Pressed Sunflower Oil 1L', hsn: '1512', price: 190, qty: 2 }
        ],
        coupon: '',
        subtotal: 1280,
        discount: 0,
        tax: 127,
        total: 1407
      }
    ],
    settlements: [],
    auditLog: []
  };
}

function requestJson(baseUrl, method, urlPath, body) {
  return new Promise((resolve, reject) => {
    const payload = body ? JSON.stringify(body) : null;
    const req = http.request(baseUrl + urlPath, {
      method,
      headers: payload ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(payload) } : {}
    }, res => {
      let raw = '';
      res.on('data', chunk => { raw += chunk; });
      res.on('end', () => {
        let parsed = raw;
        try { parsed = JSON.parse(raw); } catch { /* HTML response */ }
        resolve({ status: res.statusCode, body: parsed });
      });
    });
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

test('HTTP API integration uses in-memory store without touching data/db.json', async t => {
  let memDb = createSeedDb();
  const origRead = store.read;
  const origWrite = store.write;
  store.read = () => memDb;
  store.write = nextDb => { memDb = nextDb; };

  const server = http.createServer(app);
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  t.after(() => {
    store.read = origRead;
    store.write = origWrite;
    server.close();
  });

  // 1. GST reconciliation balances 2/2
  const recon = await requestJson(baseUrl, 'GET', '/api/reports/gst-reconciliation');
  assert.equal(recon.status, 200);
  assert.equal(recon.body.mismatchCount, 0);
  assert.equal(recon.body.totalDelta, 0);

  // 2. Invoice HTML renders #1002 without reconciliation mismatch notice
  const invHtml = await requestJson(baseUrl, 'GET', '/orders/1002/invoice');
  assert.equal(invHtml.status, 200);
  assert.match(invHtml.body, /INV-1002/);
  assert.doesNotMatch(invHtml.body, /Accountant Reconciliation Notice/);

  // 3. String settlement amount over JSON updates balance numerically and rejects invalid string
  const settleOk = await requestJson(baseUrl, 'POST', '/api/customers/1/settle', { amount: '500', mode: 'upi' });
  assert.equal(settleOk.status, 201);
  assert.equal(settleOk.body.customer.totalSettled, 1700);
  assert.equal(settleOk.body.customer.balance, 732.01);

  const settleBad = await requestJson(baseUrl, 'POST', '/api/customers/1/settle', { amount: 'abc', mode: 'cash' });
  assert.equal(settleBad.status, 400);

  // 4. Last sellable unit (DRY-001 stock 1) succeeds via POST /api/orders
  const orderOk = await requestJson(baseUrl, 'POST', '/api/orders', {
    items: [{ id: 6, qty: 1 }],
    paymentMode: 'cash'
  });
  assert.equal(orderOk.status, 201);
  assert.equal(memDb.products.find(p => p.id === 6).stock, 0);

  // 5. Cancelling pending #1007 restores stock back to DRY-001 (0 -> 2) and reverses Khata debit
  const cancelRes = await requestJson(baseUrl, 'POST', '/api/orders/1007/cancel', { reason: 'Customer cancelled' });
  assert.equal(cancelRes.status, 200);
  assert.equal(memDb.products.find(p => p.id === 6).stock, 2);
  assert.equal(memDb.customers.find(c => c.id === 4).balance, 200);
});
