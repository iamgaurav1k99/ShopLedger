'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const inventory = require('../lib/inventory');
const orders = require('../lib/orders');

function makeDb() {
  return {
    nextOrderId: 1007,
    nextSettlementId: 505,
    products: [
      { id: 6, sku: 'DRY-001', name: 'A2 Gir Cow Ghee 500ml', hsn: '0405', price: 450, stock: 3, reserved: 0 },
      { id: 4, sku: 'OIL-001', name: 'Cold-Pressed Sunflower Oil 1L', hsn: '1512', price: 190, stock: 24, reserved: 4 },
      { id: 11, sku: 'SPC-001', name: 'Byadgi Kashmiri Chilli Powder 500g', hsn: '0904', price: 220, stock: 4, reserved: 3 }
    ],
    customers: [
      { id: 4, name: 'Suresh Deshmukh', openingBalance: 1200, totalBilled: 1407, totalSettled: 1000, balance: 1607 }
    ],
    orders: []
  };
}

test('CURRENT BEHAVIOUR: inventory.check rejects qty 1 when sellable stock is 1 (DRY-001)', () => {
  const products = [{ id: 6, name: 'A2 Gir Cow Ghee 500ml', stock: 1, reserved: 0 }];
  const res1 = inventory.check(products, [{ id: 6, qty: 1 }]);
  assert.equal(res1.ok, false);
  assert.match(res1.msg, /1 sellable available/);

  const res2 = inventory.check(products, [{ id: 6, qty: 2 }]);
  assert.equal(res2.ok, false);

  const res0 = inventory.check(products, [{ id: 6, qty: 0 }]);
  assert.equal(res0.ok, true);
});

test('CURRENT BEHAVIOUR: inventory.check rejects qty 1 on SPC-001 (stock 4, reserved 3, sellable 1)', () => {
  const db = makeDb();
  const res1 = inventory.check(db.products, [{ id: 11, qty: 1 }]);
  assert.equal(res1.ok, false);

  const res2 = inventory.check(db.products, [{ id: 11, qty: 2 }]);
  assert.equal(res2.ok, false);
});

test('CURRENT BEHAVIOUR: orders.cancel after inventory.reserve leaves stock deducted', () => {
  const db = makeDb();
  const lineItems = [
    { id: 6, sku: 'DRY-001', name: 'A2 Gir Cow Ghee 500ml', hsn: '0405', price: 450, qty: 2 },
    { id: 4, sku: 'OIL-001', name: 'Cold-Pressed Sunflower Oil 1L', hsn: '1512', price: 190, qty: 2 }
  ];

  assert.equal(db.products[0].stock, 3);
  assert.equal(db.products[0].reserved, 0);
  assert.equal(db.products[1].stock, 24);
  assert.equal(db.products[1].reserved, 4);

  inventory.reserve(db.products, lineItems);
  assert.equal(db.products[0].stock, 1);
  assert.equal(db.products[1].stock, 22);

  const order = orders.add(db, {
    customer: 'Suresh Deshmukh',
    customerId: 4,
    paymentMode: 'khata',
    status: 'pending',
    items: lineItems,
    coupon: '',
    subtotal: 1280,
    discount: 0,
    tax: 127,
    total: 1407
  });

  const cancelRes = orders.cancel(db, order.id, 'Test cancel');
  assert.equal(cancelRes.ok, true);
  assert.equal(cancelRes.order.status, 'cancelled');

  // Today release checks items[i].productId and mutates reserved, so stock stays deducted
  assert.equal(db.products[0].stock, 1);
  assert.equal(db.products[0].reserved, 0);
  assert.equal(db.products[1].stock, 22);
  assert.equal(db.products[1].reserved, 4);

  // Double cancel is rejected
  const second = orders.cancel(db, order.id, 'Retry');
  assert.equal(second.ok, false);
});
