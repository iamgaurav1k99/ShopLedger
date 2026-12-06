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

test('CURRENT BEHAVIOUR: orders.list sorts DD/MM/YYYY strings lexicographically instead of chronologically', () => {
  const db = makeDb();
  const listed = orders.list(db, {});
  assert.deepEqual(
    listed.map(o => o.id),
    [1004, 1001, 1008, 1002]
  );
});

test('CURRENT BEHAVIOUR: orders.list from/to date filters fail on DD/MM/YYYY string comparison', () => {
  const db = makeDb();
  const filtered = orders.list(db, { from: '2022-01-01', to: '2022-02-28' });
  // Today '30/01/2022' > '28/02/2022' is excluded, while '15/03/2022' <= '28/02/2022' is wrongly included
  assert.deepEqual(
    filtered.map(o => o.id),
    [1008, 1002]
  );
});

test('CURRENT BEHAVIOUR: dates.normalizeDateKey converts YYYY-MM-DD to DD/MM/YYYY', () => {
  assert.equal(dates.normalizeDateKey('2022-03-15'), '15/03/2022');
  assert.equal(dates.normalizeDateKey('28/12/2021'), '28/12/2021');
});

test('dates.getFiscalYear resolves Indian FY boundaries', () => {
  assert.equal(dates.getFiscalYear('15/03/2022'), 'FY21-22');
  assert.equal(dates.getFiscalYear('01/04/2022'), 'FY22-23');
});

test('ledger.recordSettlement updates balance when amount is numeric', () => {
  const db = makeDb();
  const res = ledger.recordSettlement(db, 1, 500, 'upi', 'Counter UPI');
  assert.equal(res.ok, true);
  assert.equal(res.customer.totalSettled, 1700);
  assert.equal(res.customer.balance, 732.01);
});

test('CURRENT BEHAVIOUR: ledger.recordSettlement concatenates string amount "500" onto totalSettled', () => {
  const db = makeDb();
  const res = ledger.recordSettlement(db, 1, '500', 'upi', 'Input field string');
  assert.equal(res.ok, true);
  assert.equal(res.customer.totalSettled, '1200500');
  assert.equal(res.customer.balance, -1198067.99);
});

test('ledger.recordSettlement rejects zero and negative amounts', () => {
  const db = makeDb();
  assert.equal(ledger.recordSettlement(db, 1, 0, 'cash', '').ok, false);
  assert.equal(ledger.recordSettlement(db, 1, -100, 'cash', '').ok, false);
});

test('CURRENT BEHAVIOUR: ledger.recordSettlement accepts non-numeric string "abc" and produces NaN balance', () => {
  const db = makeDb();
  const res = ledger.recordSettlement(db, 1, 'abc', 'cash', '');
  assert.equal(res.ok, true);
  assert.equal(res.customer.totalSettled, '1200abc');
  assert.ok(Number.isNaN(res.customer.balance));
});
