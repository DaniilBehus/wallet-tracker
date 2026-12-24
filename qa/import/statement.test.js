'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { startWallet, registerUser, localToday, countTransactions, client } = require('../ai/support/wallet-server');
const { parse, statement } = require('../../public/imports');
const reconcile = require('../../public/reconciliation');

const source = 'statement-csv-v1';
const mapping = { date: 1, description: 0, amount: 2, currency: 3, id: 4 };
const csv = '\uFEFFdescription;date;amount;currency;id\r\n' +
  '"Coffee; ""regular""";29.02.2024;-3,50;EUR;coffee-1\r\n' +
  '"Lunch\nbreak";29.02.2024;-12.25;EUR;food-2\r\n' +
  'Income;29.02.2024;+20.00;EUR;salary-3\r\n' +
  'Tax;29.02.2024;-5;GBP;tax-4\r\n' +
  'Gift;30.02.2024;-1;EUR;\r\n' +
  'Unknown;29.02.2024;-1,200;EUR;';

test('CSV maps explicit dates, quotes and cents and explains skipped lines', () => {
  const rows = statement(parse(csv, ';'), mapping, 'local');
  const valid = rows.filter(row => !row.error);
  assert.deepEqual(valid.map(r => [r.line, r.spent_on, r.note, r.amount_cents, r.bankId]), [
    [2, '2024-02-29', 'Coffee; "regular"', 350, 'coffee-1'],
    [3, '2024-02-29', 'Lunch\nbreak', 1225, 'food-2'],
  ]);
  assert.equal(valid.reduce((total, row) => total + row.amount_cents, 0), 1575);
  assert.deepEqual(rows.filter(r => r.error).map(r => r.line), [5, 6, 7, 8]);
  assert.match(rows[2].error, /Credit/);
  assert.match(rows[3].error, /EUR/);
  assert.match(rows[4].error, /date/);
  assert.match(rows[5].error, /debit/);
  const simple = parse('What,When,Amount,Unit\nStore,2024-12-31,"-3,49",EUR', ',');
  assert.equal(statement(simple, { ...mapping, id: -1 }, 'iso')[0].amount_cents, 349);
  assert.throws(() => parse(csv + '\n"truncated', ';'), /quote/);
  assert.throws(() => parse('a;b;c;d\n' + '1;2;3;4\n'.repeat(501), ';'), /500/);
});

const debits = [
  { line: 2, amount_cents: 8000 },
  { line: 3, amount_cents: 3500 },
  { line: 4, amount_cents: 500 },
];

test('statement reconciliation accounts for every valid debit exactly once', () => {
  const result = reconcile(debits, [
    { ...debits[2], state: 'possible_duplicate', include: false },
    { ...debits[0], state: 'already_imported' },
    { ...debits[1], state: 'new' },
  ]);
  assert.deepEqual(result, {
    total: { count: 3, cents: 12000 },
    imported: { count: 1, cents: 8000 },
    ready: { count: 1, cents: 3500 },
    review: { count: 1, cents: 500 },
    unselected: { count: 0, cents: 0 },
    skipped: 0,
    toImport: { count: 1, cents: 3500 },
    edited: 0,
  });
});

test('accepting a match moves its original value to ready and only submits the edited cents', () => {
  const result = reconcile(debits, [
    { ...debits[1], state: 'new' },
    { line: 4, amount_cents: 499, state: 'possible_duplicate', include: true },
  ]);
  assert.deepEqual(result.total, { count: 3, cents: 12000 });
  assert.deepEqual(result.unselected, { count: 1, cents: 8000 });
  assert.deepEqual(result.ready, { count: 2, cents: 4000 });
  assert.deepEqual(result.review, { count: 0, cents: 0 });
  assert.deepEqual(result.toImport, { count: 2, cents: 3999 });
  assert.equal(result.edited, 1);
});

test('skipped CSV rows never enter the debit total or the unselected balance', () => {
  const rows = statement(parse(csv, ';'), mapping, 'local');
  const result = reconcile(rows, [{ line: 3, amount_cents: 1225, state: 'already_imported' }]);
  assert.equal(result.skipped, 4);
  assert.deepEqual(result.total, { count: 2, cents: 1575 });
  assert.deepEqual(result.unselected, { count: 1, cents: 350 });
  assert.deepEqual(result.toImport, { count: 0, cents: 0 });
});

function record(user, id, amount = 350) {
  return { external_id: id, amount_cents: amount, spent_on: localToday(), note: 'Coffee',
    category_name: user.categories[0].name };
}

function submit(user, records, action = 'confirm', kind = source) {
  return user.api('POST', '/imports/' + action, { body: { source: kind, records } });
}

test('overlapping CSV imports replay after restart and changed IDs roll back the batch', async () => {
  const first = await startWallet();
  let restarted;
  try {
    const u = await registerUser(first.baseUrl, 'statement');
    const original = record(u, 'bank-1');
    const second = record(u, 'bank-2', 450);
    assert.equal((await submit(u, [original], 'preview')).data.records[0].state, 'new');
    assert.equal(await countTransactions(u.api), 0);
    const saved = await submit(u, [original]);
    assert.equal(saved.status, 201);
    await first.stop({ keepDatabase: true });
    restarted = await startWallet({ dbPath: first.databasePath });
    const auth = await client(restarted.baseUrl)('POST', '/auth/login',
      { body: { email: u.email, password: 'synthetic-password-1' } });
    u.api = client(restarted.baseUrl, auth.data.token);
    const failed = await submit(u, [second, { ...original, amount_cents: 500 }]);
    assert.equal(failed.status, 409);
    assert.equal(await countTransactions(u.api), 1);
    const overlap = await submit(u, [original, second]);
    assert.equal(overlap.status, 201);
    assert.deepEqual(overlap.data.records.map(r => r.replayed), [true, false]);
    assert.equal(overlap.data.records[0].transaction_id, saved.data.records[0].transaction_id);
    assert.equal((await submit(u, [original, second])).status, 200);
    assert.equal(await countTransactions(u.api), 2);
  } finally {
    if (restarted) await restarted.stop();
    await first.stop();
  }
});

test('same-day matches need a decision; receipts and distinct statement IDs can coexist', async () => {
  const wallet = await startWallet();
  try {
    const u = await registerUser(wallet.baseUrl, 'receipt');
    const pair = [record(u, 'a'), record(u, 'b')];
    const preview = await submit(u, pair, 'preview');
    assert.deepEqual(preview.data.records.map(r => r.state), ['possible_duplicate', 'possible_duplicate']);
    assert.equal((await submit(u, pair)).status, 409);
    assert.equal(await countTransactions(u.api), 0);
    const distinct = pair.map(item => ({ ...item, allow_duplicate: true }));
    assert.equal((await submit(u, distinct)).status, 201);
    assert.equal((await submit(u, pair, 'preview', 'receipt-v1')).status, 400);
    assert.equal((await submit(u, [pair[0]], 'preview', 'receipt-v1')).data.records[0].state, 'possible_duplicate');
    assert.equal((await submit(u, [pair[0]], 'confirm', 'receipt-v1')).status, 409);
    assert.equal((await submit(u, [distinct[0]], 'confirm', 'receipt-v1')).status, 201);
    assert.equal((await submit(u, [pair[0]], 'confirm', 'receipt-v1')).status, 200);
    assert.equal(await countTransactions(u.api), 3);
    const other = await registerUser(wallet.baseUrl, 'receipt-other');
    const isolated = await submit(other, [record(other, 'a')], 'preview', 'receipt-v1');
    assert.equal(isolated.data.records[0].state, 'new');
    assert.equal((await submit(other, [{ ...record(other, 'x'), allow_duplicate: 'false' }])).status, 400);
  } finally { await wallet.stop(); }
});
