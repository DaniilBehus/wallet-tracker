'use strict';

const Database = require('better-sqlite3');
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');

async function copyDatabase(sourceFile, targetFile) {
  const source = fs.realpathSync(sourceFile);
  const target = path.resolve(targetFile);
  const input = new Database(source, {readonly: true, fileMustExist: true});
  let reserved = false;
  try {
    assert.equal(input.pragma('quick_check', {simple: true}), 'ok', 'Source database failed quick_check');
    for (const suffix of ['-wal', '-shm', '-journal']) {
      if (fs.existsSync(target + suffix)) throw new Error('Destination has SQLite sidecars');
    }
    fs.closeSync(fs.openSync(target, 'wx', 0o600));
    reserved = true;
    await input.backup(target);
    const check = new Database(target, {readonly: true, fileMustExist: true});
    try {
      assert.equal(check.pragma('integrity_check', {simple: true}), 'ok', 'Snapshot failed integrity_check');
      assert.deepEqual(check.pragma('foreign_key_check'), [], 'Snapshot failed foreign_key_check');
    } finally { check.close(); }
  } catch (error) {
    if (reserved) fs.unlinkSync(target);
    throw error;
  } finally { input.close(); }
}

if (require.main === module) {
  const [source, target, ...extra] = process.argv.slice(2);
  if (!source || !target || extra.length) {
    console.error('Usage: node scripts/backup-database.js source.db new-target.db');
    process.exitCode = 1;
  } else {
    copyDatabase(source, target).then(() => console.log('Verified SQLite copy created.')).catch(error => {
      console.error('SQLite copy failed: ' + error.message);
      process.exitCode = 1;
    });
  }
}
module.exports = { copyDatabase };
