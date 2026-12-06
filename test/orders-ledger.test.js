'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const dates = require('../lib/dates');
const orders = require('../lib/orders');
const ledger = require('../lib/ledger');

function makeDb() {
  return {
    nextOrderId: 1010,
    nextSettlementId: 510,
    products: [],
    settlements: [],
    customers: [
      {
        id: 1,
        name: 'Meera Joshi',
        phone: '98230 11420',
        type: 'Retail',
        gstin: '',
        creditLimit: 5000,
        openingBalance: 450,
        totalBilled: 1982.01,
        totalSettled: 1200,
        balance: 1232.01
      }
    ],
    orders: [
      { id: 1001, date: '28/12/2021', customer: 'Meera Joshi', status: 'completed', coupon: '' },
      { id: 1002, date: '05/01/2022', customer: 'Anil Kulkarni', status: 'completed', coupon: 'SAVE10' },
      { id: 1004, date: '30/01/2022', customer: 'Kalyani Foods', status: 'completed', coupon: 'SAVE10' },
      { id: 1008, date: '15/03/2022', customer: 'Walk-in', status: 'completed', coupon: '' }
    ]
  };
}

test('orders.list sorts newest first chronologically and uses order ID as tie-breaker', () => {
  const db = makeDb();
  db.orders.push({ id: 1009, date: '15/03/2022', customer: 'Walk-in', status: 'completed', coupon: '' });
  const listed = orders.list(db, {});
  assert.deepEqual(
    listed.map(o => o.id),
    [1009, 1008, 1004, 1002, 1001]
  );
});

test('orders.list from/to date filters work with YYYY-MM-DD bounds against DD/MM/YYYY orders', () => {
  const db = makeDb();
  const filtered = orders.list(db, { from: '2022-01-01', to: '2022-02-28' });
  assert.deepEqual(
    filtered.map(o => o.id),
    [1004, 1002]
  );
});

test('dates.normalizeDateKey normalizes DD/MM/YYYY and YYYY-MM-DD to sortable YYYY-MM-DD', () => {
  assert.equal(dates.normalizeDateKey('2022-03-15'), '2022-03-15');
  assert.equal(dates.normalizeDateKey('28/12/2021'), '2021-12-28');
  assert.equal(dates.normalizeDateKey('5/1/2022'), '2022-01-05');
});

test('dates.getFiscalYear resolves Indian FY boundaries', () => {
  assert.equal(dates.getFiscalYear('15/03/2022'), 'FY21-22');
  assert.equal(dates.getFiscalYear('01/04/2022'), 'FY22-23');
});

test('ledger.recordSettlement updates balance cleanly for numeric and string amounts', () => {
  const db1 = makeDb();
  const numRes = ledger.recordSettlement(db1, 1, 500, 'upi', 'Counter UPI');
  assert.equal(numRes.ok, true);
  assert.equal(numRes.customer.totalSettled, 1700);
  assert.equal(numRes.customer.balance, 732.01);

  const db2 = makeDb();
  const strRes = ledger.recordSettlement(db2, 1, '500', 'upi', 'Input field string');
  assert.equal(strRes.ok, true);
  assert.equal(strRes.customer.totalSettled, 1700);
  assert.equal(strRes.customer.balance, 732.01);
});

test('ledger.recordSettlement rejects zero, negative, and non-numeric amounts', () => {
  const db = makeDb();
  for (const bad of [0, -100, 'abc', '', '   ', null, undefined, NaN, Infinity, true]) {
    const res = ledger.recordSettlement(db, 1, bad, 'cash', '');
    assert.equal(res.ok, false, `expected rejection for ${String(bad)}`);
  }
  assert.equal(db.customers[0].totalSettled, 1200);
  assert.equal(db.customers[0].balance, 1232.01);
});
