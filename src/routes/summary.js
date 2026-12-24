'use strict';

const express = require('express');
const { db } = require('../db');
const { recentSpending, forecast } = require('../forecast');
const { monthBounds, today } = require('../dates');
const { readSettings, readBudgetHistory, limitState } = require('../settings');
const v = require('../validate');

const router = express.Router();

// GET /api/summary?month=YYYY-MM
router.get('/', (req, res) => {
  const asOf = today();
  const current = asOf.slice(0, 7);
  const month = req.query.month === undefined ? current : req.query.month;
  for (const flag of ['history', 'forecast']) {
    if (req.query[flag] !== undefined && req.query[flag] !== '1') {
      throw v.badRequest(flag + ' must be 1 when present');
    }
  }
  if (req.query.forecast && month !== current) throw v.badRequest('forecast requires the current month');
  const bounds = monthBounds(month);
  if (!bounds) throw v.badRequest('month must be in YYYY-MM form');

  // Pay may arrive from another server process between the aggregate and
  // schedule reads. Read both from one snapshot to avoid double counting.
  res.status(200).json(readSummary(req.userId, month, bounds, asOf, req.query));
});

const readSummary = db.transaction((userId, month, bounds, asOf, options) => {
  const params = [userId, bounds.from, bounds.to];

  const { total_cents: totalCents } = db
    .prepare(
      `SELECT COALESCE(SUM(net_cents), 0) AS total_cents
       FROM net_transactions
       WHERE user_id = ? AND spent_on >= ? AND spent_on <= ?`
    )
    .get(...params);

  // LEFT JOIN, not JOIN: a transaction whose category was deleted still counts
  // towards the month total, so it must still appear in the breakdown rather
  // than making the parts stop summing to the whole.
  const spentRows = db
    .prepare(
      `SELECT t.category_id AS category_id,
              c.name        AS name,
              c.monthly_limit_cents,
              SUM(t.net_cents) AS total_cents
       FROM net_transactions t
       LEFT JOIN categories c ON c.id = t.category_id AND c.user_id = t.user_id
       WHERE t.user_id = ? AND t.spent_on >= ? AND t.spent_on <= ?
       GROUP BY t.category_id
       ORDER BY total_cents DESC`
    )
    .all(...params);

  // A planned budget is visible before its first expense (REQ-CL-07). Only
  // persisted expenses count: paying a schedule writes one, planning it does not.
  const spentIds = new Set(spentRows.map(row => row.category_id));
  const zeroRows = db.prepare(
    `SELECT id AS category_id, name, 0 AS total_cents, monthly_limit_cents
     FROM categories WHERE user_id = ? AND monthly_limit_cents IS NOT NULL ORDER BY id`
  ).all(userId).filter(row => !spentIds.has(row.category_id));
  const byCategory = [...spentRows, ...zeroRows]
    .sort((a, b) => b.total_cents - a.total_cents || a.category_id - b.category_id)
    .map(({ monthly_limit_cents, ...row }) => ({
      ...row,
      // Uncategorised is absence of a budget line, never a zero-budget category.
      ...limitState(row.category_id === null ? null : monthly_limit_cents, row.total_cents),
    }));

  // Computed on read, never stored (spec §5, D-021). A stored balance is wrong
  // the moment the next expense is added — the same reason next_due is not
  // stored. It may be negative: spending more than you earned is a fact, not an
  // error, and hiding it behind a zero would be the app lying to be polite.
  const settings = readSettings(userId);
  const incomeCents = settings.monthly_income_cents;

  return {
    month,
    total_cents: totalCents,
    income_cents: incomeCents,
    remaining_cents: incomeCents - totalCents,
    // The limit and the state it produces, computed here for the same reason
    // as the balance above and never stored.
    ...limitState(settings.monthly_limit_cents, totalCents),
    by_category: byCategory,
    ...(options.history && {
      current_month: asOf.slice(0, 7),
      history: readBudgetHistory(userId, recentSpending(db, userId, month, bounds.to), asOf.slice(0, 7), settings),
    }),
    ...(options.forecast && {
      forecast: forecast(db, userId, asOf, incomeCents - totalCents),
    }),
  };
});

module.exports = router;
