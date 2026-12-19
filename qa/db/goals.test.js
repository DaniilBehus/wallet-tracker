'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const Database = require('better-sqlite3');
const { capture, isolatedEnv, startServer } = require('../contract/support');

test('support_control: savings schema preserves old expenses over repeated boots', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wallet-savings-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, 'legacy.db');
  const db = new Database(file);
  try {
    db.exec(`
      CREATE TABLE users (id INTEGER PRIMARY KEY, email TEXT, password_hash TEXT);
      CREATE TABLE transactions (id INTEGER PRIMARY KEY, user_id INTEGER, category_id INTEGER,
        amount_cents INTEGER, spent_on TEXT, note TEXT, schedule_id INTEGER, created_at TEXT);
      INSERT INTO users VALUES (1, 'saved@example.test', 'fixture');
      INSERT INTO transactions VALUES (9, 1, NULL, 4523, '2024-02-29', 'old', NULL, '2024-02-29');`);
  } finally { db.close(); }
  for (let pass = 0; pass < 2; pass++) {
    execFileSync(process.execPath, [path.join(__dirname, 'boot.js')], { env: isolatedEnv({ DB_PATH: file }) });
    const check = new Database(file);
    try {
      assert.deepEqual(check.prepare('SELECT id, amount_cents, note FROM transactions').all(),
        [{ id: 9, amount_cents: 4523, note: 'old' }]);
      assert.equal(check.prepare('SELECT count(*) FROM savings_goals').pluck().get(), pass);
      if (!pass) check.prepare('INSERT INTO savings_goals (user_id,id,name,target_cents,archived) VALUES (1,?,?,100,0)')
        .run(randomUUID(), 'Test');
      assert.deepEqual(check.pragma('foreign_key_check'), []);
    } finally { check.close(); }
  }
});

async function account(server, name) {
  const user = await capture(server, 'POST', '/api/auth/register', {
    body: { email: name + '@wallet.test', password: 'synthetic-only-goals-42' },
  });
  assert.equal(user.status, 201);
  return async (method, route, body, expected = 200) => {
    const response = await capture(server, method, '/api/' + route, { token: user.body.token, body });
    assert.equal(response.status, expected, method + ' ' + route);
    return response.body;
  };
}

test('support_control: savings retries and corrections preserve spending and isolation', async t => {
  const server = await startServer('off');
  t.after(() => server.stop());
  const owner = await account(server, 'owner');
  const other = await account(server, 'other');
  const goal = { id: randomUUID(), name: 'Train', target_cents: 5000, due_on: '2028-02-29' };
  const path = 'goals/' + goal.id;
  const entry = { id: randomUUID(), amount_cents: 4000 };
  const expenses = await owner('GET', 'backup');
  const first = await owner('POST', 'goals', goal);
  assert.deepEqual(await owner('POST', 'goals', goal), first);
  const partial = await owner('POST', path + '/entries', entry);
  assert.equal(partial.goals[0].entries[0].amount_cents, 4000);
  assert.deepEqual(await owner('POST', path + '/entries', entry), partial);
  await owner('POST', path + '/entries', { ...entry, amount_cents: 1 }, 409);
  await owner('POST', path + '/entries', { id: randomUUID(), amount_cents: -4001 }, 400);
  assert.deepEqual(await owner('GET', 'goals'), partial);
  await owner('POST', path + '/entries', { id: randomUUID(), amount_cents: -250 });
  const result = await owner('POST', path + '/entries', { id: randomUUID(), amount_cents: 1250 });
  assert.equal(result.goals[0].entries.reduce((sum, item) => sum + item.amount_cents, 0), goal.target_cents);
  const closed = await owner('PATCH', path, { archived: true });
  assert.equal(closed.goals[0].archived, true);
  await owner('POST', path + '/entries', { id: randomUUID(), amount_cents: 1 }, 409);
  assert.deepEqual(await owner('POST', path + '/entries', entry), closed);
  assert.deepEqual(await owner('GET', 'backup'), expenses);
  assert.deepEqual((await other('GET', 'goals')).goals, []);
  await other('POST', path + '/entries', entry, 404);
  await other('PATCH', path, { archived: false }, 404);
  assert.deepEqual(await owner('GET', 'goals'), closed);
});

test('support_control: savings restore is atomic and preserves IDs and archived history', async t => {
  const server = await startServer('off');
  t.after(() => server.stop());
  const source = await account(server, 'before');
  const dest = await account(server, 'after');
  const goal = { id: randomUUID(), name: 'Trip', target_cents: 6000 };
  const entry = { id: randomUUID(), amount_cents: 2000 };
  const path = 'goals/' + goal.id;
  await source('POST', 'goals', goal);
  await source('POST', path + '/entries', entry);
  await source('PATCH', path, { archived: true });
  await source('POST', 'goals', { ...goal, id: randomUUID(), name: 'Second' });
  const archive = await source('GET', 'goals');
  const invalid = structuredClone(archive);
  invalid.goals[1].entries.push({ ...entry, on: '2026-03-01' });
  await dest('POST', 'goals/restore', invalid, 400);
  await dest('POST', 'goals/restore', { ...archive, extra: true }, 400);
  assert.deepEqual((await dest('GET', 'goals')).goals, []);
  assert.deepEqual(await dest('POST', 'goals/restore', archive), archive);
  assert.deepEqual(await dest('POST', 'goals/restore', archive), archive);
  assert.deepEqual(await dest('POST', path + '/entries', entry), archive);
  await dest('POST', 'goals/restore', { ...archive, goals: [] }, 409);
  assert.deepEqual(await dest('GET', 'goals'), archive);
});
