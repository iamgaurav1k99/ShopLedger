'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const invoice = require('../lib/invoice');
const pricing = require('../lib/pricing');

// In-memory order models matching routes/orders.js line-item shape (no gstRate field)
const order1001 = {
  id: 1001,
  coupon: '',
  items: [
    { id: 8, sku: 'BEV-001', name: 'Assam CTC Masala Chai 250g', hsn: '0902', price: 140, qty: 2 },
    { id: 2, sku: 'GRN-002', name: 'Unpolished Toor Dal 1kg', hsn: '0713', price: 165, qty: 2 }
  ]
};

const order1002 = {
  id: 1002,
  coupon: 'SAVE10',
  items: [
    { id: 1, sku: 'GRN-001', name: 'Indrayani Basmati Rice 5kg', hsn: '1006', price: 640, qty: 1 },
    { id: 4, sku: 'OIL-001', name: 'Cold-Pressed Sunflower Oil 1L', hsn: '1512', price: 190, qty: 2 }
  ]
};

const order1004 = {
  id: 1004,
  coupon: 'SAVE10',
  items: [
    { id: 5, sku: 'OIL-002', name: 'Cold-Pressed Groundnut Oil 5L', hsn: '1508', price: 1120, qty: 2 }
  ]
};

const order1007 = {
  id: 1007,
  coupon: '',
  items: [
    { id: 6, sku: 'DRY-001', name: 'A2 Gir Cow Ghee 500ml', hsn: '0405', price: 450, qty: 2 },
    { id: 4, sku: 'OIL-001', name: 'Cold-Pressed Sunflower Oil 1L', hsn: '1512', price: 190, qty: 2 }
  ]
};

const order1008 = {
  id: 1008,
  coupon: '',
  items: [
    { id: 8, sku: 'BEV-001', name: 'Assam CTC Masala Chai 250g', hsn: '0902', price: 140, qty: 1 },
    { id: 12, sku: 'BEV-003', name: 'Kokum Sherbet Concentrate 750ml', hsn: '2106', price: 180, qty: 2 }
  ]
};

test('#1001 invoice applies 18% and 5% HSN GST slabs matching checkout', () => {
  const checkout = pricing.computeTotals(order1001.items, order1001.coupon);
  const inv = invoice.computeInvoiceFigures(order1001);

  assert.equal(inv.subtotal, 610);
  assert.equal(inv.tax, 66.9);
  assert.equal(inv.total, 676.9);
  assert.equal(inv.tax, checkout.tax);
  assert.equal(inv.total, checkout.total);
});

test('#1007 invoice applies 12% and 5% HSN GST slabs matching checkout', () => {
  const checkout = pricing.computeTotals(order1007.items, order1007.coupon);
  const inv = invoice.computeInvoiceFigures(order1007);

  assert.equal(inv.subtotal, 1280);
  assert.equal(inv.tax, 127);
  assert.equal(inv.total, 1407);
  assert.equal(inv.tax, checkout.tax);
  assert.equal(inv.total, checkout.total);
});

test('#1002 invoice applies SAVE10 pre-tax and 5% HSN GST slabs matching checkout', () => {
  const checkout = pricing.computeTotals(order1002.items, order1002.coupon);
  const inv = invoice.computeInvoiceFigures(order1002);

  assert.equal(inv.subtotal, 1020);
  assert.equal(inv.discount, 102);
  assert.equal(inv.tax, 45.9);
  assert.equal(inv.total, 963.9);
  assert.equal(inv.total, checkout.total);
});

test('#1004 invoice honors SAVE10 ₹150 discount cap and 5% HSN slab', () => {
  const checkout = pricing.computeTotals(order1004.items, order1004.coupon);
  const inv = invoice.computeInvoiceFigures(order1004);

  assert.equal(inv.subtotal, 2240);
  assert.equal(inv.discount, 150);
  assert.equal(inv.tax, 104.5);
  assert.equal(inv.total, 2194.5);
  assert.equal(inv.total, checkout.total);
});

test('order #1008 (all 18% items, no coupon) matches checkout totals', () => {
  const checkout = pricing.computeTotals(order1008.items, order1008.coupon);
  const inv = invoice.computeInvoiceFigures(order1008);

  assert.equal(checkout.subtotal, 500);
  assert.equal(checkout.discount, 0);
  assert.equal(checkout.tax, 90);
  assert.equal(checkout.total, 590);

  assert.equal(inv.subtotal, checkout.subtotal);
  assert.equal(inv.discount, checkout.discount);
  assert.equal(inv.tax, checkout.tax);
  assert.equal(inv.total, checkout.total);
});

test('invoice.computeInvoiceFigures matches pricing.computeTotals for all HSN slabs and capped coupons', () => {
  for (const ord of [order1001, order1002, order1004, order1007, order1008]) {
    const checkout = pricing.computeTotals(ord.items, ord.coupon);
    const inv = invoice.computeInvoiceFigures(ord);

    assert.equal(inv.subtotal, checkout.subtotal, `subtotal for #${ord.id}`);
    assert.equal(inv.discount, checkout.discount, `discount for #${ord.id}`);
    assert.equal(inv.tax, checkout.tax, `tax for #${ord.id}`);
    assert.equal(inv.cgst, checkout.cgst, `cgst for #${ord.id}`);
    assert.equal(inv.sgst, checkout.sgst, `sgst for #${ord.id}`);
    assert.equal(inv.total, checkout.total, `total for #${ord.id}`);
  }
});
