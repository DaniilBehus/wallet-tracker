'use strict';

const express = require('express');
const { createHash } = require('node:crypto');
const { db, DEFAULT_CATEGORIES } = require('../db');
const { readSettings, writeSettings } = require('../settings');
const { badRequest, conflict } = require('../validate');
const { validate, format, version } = require('../../public/offline/backup-format');

const router = express.Router();
const categoriesFor = db.prepare('SELECT id, name, icon, monthly_limit_cents FROM categories WHERE user_id = ? ORDER BY id');
const expensesFor = db.prepare('SELECT id, category_id, amount_cents, spent_on, note FROM transactions WHERE user_id = ? ORDER BY id');
const hasRefund = db.prepare(`SELECT 1 FROM transaction_refunds r JOIN transactions t
  ON t.id = r.transaction_id WHERE t.user_id = ? LIMIT 1`);
const hasSchedule = db.prepare('SELECT 1 FROM schedules WHERE user_id = ? LIMIT 1');
const hasScheduleExpense = db.prepare('SELECT 1 FROM transactions WHERE user_id = ? AND schedule_id IS NOT NULL LIMIT 1');
const imported = db.prepare('SELECT 1 FROM portable_backup_restores WHERE user_id = ? AND digest = ?');

const makeArchive = db.transaction(userId => {
  if (hasRefund.get(userId)) {
    throw conflict('Portable backup excludes linked refunds. Use the full database backup.');
  }
  if (hasSchedule.get(userId) || hasScheduleExpense.get(userId)) {
    throw conflict('Portable backup excludes schedules and their linked expenses. Use the full database backup.');
  }
  const categories = categoriesFor.all(userId).map(row => ({...row, id: 'category:' + row.id}));
  const expenses = expensesFor.all(userId).map(row => ({...row, id: 'expense:' + row.id,
    category_id: row.category_id === null ? null : 'category:' + row.category_id}));
  try { return validate({format, version, categories, expenses, settings: readSettings(userId)}); }
  catch (error) { throw conflict('This profile cannot be exported to the portable format: ' + error.message); }
});

function isEmpty(userId) {
  if (expensesFor.get(userId) || hasSchedule.get(userId) ||
      db.prepare('SELECT 1 FROM transaction_requests WHERE user_id = ? LIMIT 1').get(userId) ||
      db.prepare('SELECT 1 FROM schedule_create_requests WHERE user_id = ? LIMIT 1').get(userId) ||
      db.prepare('SELECT 1 FROM portable_backup_restores WHERE user_id = ? LIMIT 1').get(userId)) return false;
  const settings = readSettings(userId);
  if (settings.monthly_income_cents !== 0 || settings.monthly_limit_cents !== null) return false;
  const categories = categoriesFor.all(userId);
  if (categories.length !== DEFAULT_CATEGORIES.length) return false;
  const defaults = new Map(DEFAULT_CATEGORIES.map(row => [row.name, row.icon]));
  return categories.every(row => defaults.get(row.name) === row.icon && row.monthly_limit_cents === null);
}

const restoreArchive = db.transaction((userId, archive, digest) => {
  if (imported.get(userId, digest)) return { restored: false, already_restored: true };
  if (!isEmpty(userId)) throw conflict('The target profile already contains changes');
  db.prepare('DELETE FROM categories WHERE user_id = ?').run(userId);
  const insertCategory = db.prepare('INSERT INTO categories (user_id,name,icon,monthly_limit_cents) VALUES (?,?,?,?)');
  const ids = new Map();
  for (const row of archive.categories) {
    ids.set(row.id, Number(insertCategory.run(userId, row.name, row.icon, row.monthly_limit_cents).lastInsertRowid));
  }
  const insertExpense = db.prepare('INSERT INTO transactions (user_id,category_id,amount_cents,spent_on,note) VALUES (?,?,?,?,?)');
  for (const row of archive.expenses) {
    insertExpense.run(userId, row.category_id === null ? null : ids.get(row.category_id),
      row.amount_cents, row.spent_on, row.note);
  }
  writeSettings(userId, {incomeCents: archive.settings.monthly_income_cents, limitCents: archive.settings.monthly_limit_cents});
  db.prepare('INSERT INTO portable_backup_restores (user_id,digest) VALUES (?,?)').run(userId, digest);
  return { restored: true, already_restored: false };
});

router.get('/', (req, res) => {
  const archive = makeArchive(req.userId);
  res.set('Cache-Control', 'no-store').attachment('wallet-portable-v1.json').json(archive);
});

router.post('/', (req, res) => {
  let archive;
  try { archive = validate(req.body); }
  catch (error) { throw badRequest(error.message); }
  const digest = createHash('sha256').update(JSON.stringify(archive)).digest('hex');
  res.set('Cache-Control', 'no-store').status(200).json(restoreArchive.immediate(req.userId, archive, digest));
});

module.exports = router;
