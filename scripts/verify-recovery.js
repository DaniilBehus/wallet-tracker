#!/usr/bin/env node
'use strict';

const Database = require('better-sqlite3');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const assert = require('node:assert/strict');
const { isDeepStrictEqual } = require('node:util');
const { copyDatabase } = require('./backup-database');

const quote = name => '"' + name.replace(/"/g, '""') + '"';

function catalog(db) {
  return db.prepare('SELECT type, name, tbl_name, sql FROM sqlite_schema ORDER BY type, name').all();
}

function orderedRows(db, table) {
  const columns = db.pragma('table_info(' + quote(table) + ')').map(column => quote(column.name));
  const order = columns.flatMap(column => [column + ' COLLATE BINARY', 'typeof(' + column + ')']);
  return db.prepare('SELECT * FROM ' + quote(table) + ' ORDER BY ' + order.join(', '))
    .safeIntegers().raw().iterate();
}

function compareDatabases(original, restored) {
  const schema = catalog(original);
  assert.ok(schema.some(entry => entry.type === 'table' && entry.name === 'users') &&
    schema.some(entry => entry.type === 'table' && entry.name === 'transactions'),
  'Snapshot is missing required Wallet tables');
  assert.ok(isDeepStrictEqual(schema, catalog(restored)), 'Restored schema differs');
  let tables = 0, rows = 0;
  for (const { type, name } of schema) {
    if (type !== 'table') continue;
    tables++;
    const output = orderedRows(restored, name);
    try {
      for (const row of orderedRows(original, name)) {
        const restoredRow = output.next();
        assert.ok(!restoredRow.done && isDeepStrictEqual(row, restoredRow.value),
          'Restored table differs at ordinal ' + tables);
        rows++;
      }
      assert.ok(output.next().done, 'Unexpected restored rows at table ordinal ' + tables);
    } finally { output.return(); }
  }
  return { tables, rows };
}

async function verifyRecovery(source) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'wallet-recovery-'));
  try {
    const snapshot = path.join(directory, 'snapshot.sqlite');
    const restored = path.join(directory, 'restored.sqlite');
    // Freeze one consistent point before comparing. The live source can receive
    // writes independently of the verification pass.
    await copyDatabase(source, snapshot);
    await copyDatabase(snapshot, restored);
    const original = new Database(snapshot, { readonly: true, fileMustExist: true });
    try {
      const recovered = new Database(restored, { readonly: true, fileMustExist: true });
      try { return compareDatabases(original, recovered); }
      finally { recovered.close(); }
    } finally { original.close(); }
  } finally { fs.rmSync(directory, { recursive: true, force: true }); }
}

if (require.main === module) {
  const args = process.argv.slice(2);
  if (args.length !== 1) {
    console.error('Usage: node scripts/verify-recovery.js path-to-wallet.sqlite');
    process.exitCode = 1;
  } else {
    verifyRecovery(args[0]).then(result => console.log(JSON.stringify({ verdict: 'PASS', ...result }))).catch(error => {
      // SQLite errors can include the source path or content. Summarize locally.
      console.error('Wallet recovery verification failed (' + (error.code || 'verification mismatch') + ').');
      process.exitCode = 1;
    });
  }
}
module.exports = { verifyRecovery, compareDatabases };
