'use strict';

const { clampToMonth, nextDue } = require('./dates');

const monthIndex = month => Number(month.slice(0, 4)) * 12 + Number(month.slice(5, 7)) - 1;

function recentSpending(db, userId, month, end) {
  const months = new Map();
  const last = monthIndex(month);
  for (let i = Math.max(0, last - 5); i <= last; i++) {
    const key = String(Math.floor(i / 12)).padStart(4, '0') + '-' + String(i % 12 + 1).padStart(2, '0');
    months.set(key, { month: key, total_cents: 0, by_category: [] });
  }
  const start = months.keys().next().value + '-01';
  const rows = db.prepare(`
    SELECT substr(t.spent_on, 1, 7) AS period, t.category_id, c.name, SUM(t.net_cents) AS total_cents
    FROM net_transactions t LEFT JOIN categories c ON c.id = t.category_id AND c.user_id = t.user_id
    WHERE t.user_id = ? AND t.spent_on BETWEEN ? AND ?
    GROUP BY period, t.category_id
    ORDER BY period, total_cents DESC, t.category_id
  `).all(userId, start, end);
  for (const { period, ...category } of rows) {
    const item = months.get(period);
    item.total_cents += category.total_cents;
    item.by_category.push(category);
  }
  return [...months.values()];
}

// A payment covers its original Pay month, even if its expense date is later
// edited. Never infer a payment from next_due or spread several payments in
// one month across other months. Deleted and pre-upgrade payments leave a
// gap in the ledger vs paid_count; we cannot reconstruct their periods.
function forecast(db, userId, asOf, balance) {
  const month = asOf.slice(0, 7);
  const year = Number(month.slice(0, 4));
  const number = Number(month.slice(5));
  const rows = db.prepare(`
    SELECT s.id, s.name, s.amount_cents, s.starts_on, s.day_of_month, s.paid_count,
           s.total_count, COUNT(p.transaction_id) AS recorded,
           MAX(CASE WHEN p.period = ? THEN 1 ELSE 0 END) AS paid
    FROM schedules s LEFT JOIN schedule_payments p ON p.schedule_id = s.id
    WHERE s.user_id = ? AND s.active = 1 AND s.starts_on <= ?
    GROUP BY s.id
  `).all(month, userId, clampToMonth(year, number, 31));
  const prior = db.prepare(`
    SELECT COUNT(DISTINCT period) AS n FROM schedule_payments
    WHERE schedule_id = ? AND period >= ? AND period < ?
  `);
  const items = [];
  let reserved = 0;
  for (const s of rows) {
    const due = clampToMonth(year, number, s.day_of_month);
    if (due < s.starts_on) continue;
    const first = nextDue(s.day_of_month, s.starts_on).slice(0, 7);
    const elapsed = monthIndex(month) - monthIndex(first);
    const covered = prior.get(s.id, first, month).n;
    const status = s.paid ? 'paid' : s.recorded !== s.paid_count ? 'uncertain'
      : due < asOf ? 'overdue' : 'reserved';
    if (status === 'reserved') reserved += s.amount_cents;
    // Unmatched does not imply a debt. Finite schedules cannot owe more
    // instalments than are still outstanding after this month's reservation.
    const cap = s.total_count === null ? elapsed
      : Math.max(0, s.total_count - s.paid_count - Number(status === 'reserved'));
    items.push({
      schedule_id: s.id, name: s.name, due_on: due, amount_cents: s.amount_cents, status,
      prior_unmatched: Math.min(cap, elapsed - covered),
    });
  }
  items.sort((a, b) => a.due_on.localeCompare(b.due_on) || a.schedule_id - b.schedule_id);
  return { as_of: asOf, reserved_cents: reserved, projected_cents: balance - reserved, items };
}

module.exports = { recentSpending, forecast };
