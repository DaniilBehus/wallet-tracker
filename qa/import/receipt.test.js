'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { receiptFields } = require('../../public/receipt');

test('receipt fields separate the total from VAT, discounts and change', () => {
  assert.deepEqual(receiptFields('City Market\n29.02.2024\nVAT 3.00\nDiscount 1.00\nSPOLU 13,50 EUR\nCHANGE 16.50'), {
    note: 'City Market', spent_on: '2024-02-29', amount_cents: 1350,
  });
});

test('ambiguous and non-euro totals need manual entry', () => {
  for (const text of ['TOTAL EUR 1.00\nTOTAL EUR 2.00', 'TOTAL USD 1.00', 'TOTAL EUR -9.60', 'SUBTOTAL 8.00 EUR']) {
    assert.equal(receiptFields(text).amount_cents, null);
  }
  assert.equal(receiptFields('30.02.2025').spent_on, '');
});
