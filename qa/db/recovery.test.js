'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const Database = require('better-sqlite3');
const { verifyRecovery, compareDatabases } = require('../../scripts/verify-recovery');

function fixture(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wallet-recovery-test-'));
  const file = path.join(dir, 'wallet.sqlite');
  const db = new Database(file);
  t.after(() => { db.close(); fs.rmSync(dir, { recursive: true, force: true }); });
  db.pragma('journal_mode = WAL');
  db.exec(fs.readFileSync(path.join(__dirname, '../../src/schema.sql'), 'utf8'));
  db.exec(`
    INSERT INTO users (id,email,password_hash) VALUES (1,'restore@example.test','synthetic');
    INSERT INTO settings (user_id,monthly_income_cents,monthly_limit_cents) VALUES (1,10000,0);
    INSERT INTO transactions (id,user_id,amount_cents,spent_on) VALUES (1,1,1250,'2026-03-05');
    INSERT INTO monthly_budgets VALUES (1,'2026-03',10000,0);
    INSERT INTO transaction_refunds VALUES (1,250);
    INSERT INTO savings_goals (user_id,id,name,target_cents,archived) VALUES (1,'synthetic-goal','Bicycle',30000,0);
    INSERT INTO savings_entries (user_id,goal_id,id,amount_cents,recorded_on)
      VALUES (1,'synthetic-goal','synthetic-entry',1000,'2026-03-05');
  `);
  return { db, file };
}

test('recovery drill preserves committed WAL rows, schema and sequence values', async t => {
  const { db, file } = fixture(t);
  assert.ok(fs.statSync(file + '-wal').size > 0);
  const tables = db.prepare("SELECT count(*) FROM sqlite_schema WHERE type = 'table'").pluck().get();
  const result = await verifyRecovery(file);
  assert.equal(result.tables, tables);
  assert.equal(result.rows, 9); // Seven application rows and two AUTOINCREMENT counters.
  assert.equal(db.prepare('SELECT amount_cents FROM transactions').pluck().get(), 1250);
});

test('recovery verification catches an altered value with the same row count', t => {
  const before = fixture(t).db;
  const after = fixture(t).db;
  after.exec('UPDATE savings_entries SET amount_cents = 1');
  assert.throws(() => compareDatabases(before, after), /Restored table differs/);
});

test('recovery drill rejects orphaned rows', async t => {
  const { db, file } = fixture(t);
  db.pragma('foreign_keys = OFF');
  db.exec('UPDATE transactions SET category_id = 12345');
  await assert.rejects(verifyRecovery(file), /foreign_key_check/);
});
