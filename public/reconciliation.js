'use strict';

// Reconcile against original statement cents, even when a draft was corrected.
// Only toImport reflects the amounts that will actually be submitted.
function reconcile(rows, selections) {
  const selected = new Map(selections.map(item => [item.line, item]));
  const empty = () => ({ count: 0, cents: 0 });
  const result = {
    total: empty(), imported: empty(), ready: empty(), review: empty(),
    unselected: empty(), skipped: 0, toImport: empty(), edited: 0,
  };

  function add(bucket, cents) {
    bucket.count++;
    bucket.cents += cents;
  }

  for (const row of rows) {
    if (row.error) {
      result.skipped++;
      continue;
    }
    add(result.total, row.amount_cents);
    const item = selected.get(row.line);
    if (!item) {
      add(result.unselected, row.amount_cents);
      continue;
    }
    if (item.amount_cents !== row.amount_cents) result.edited++;
    if (item.state === 'already_imported') {
      add(result.imported, row.amount_cents);
    } else if (item.state === 'possible_duplicate' && !item.include) {
      add(result.review, row.amount_cents);
    } else if (item.state === 'new' || item.state === 'possible_duplicate') {
      add(result.ready, row.amount_cents);
      add(result.toImport, item.amount_cents);
    } else {
      throw Error('Unsupported preview state');
    }
  }
  return result;
}

if (typeof module !== 'undefined') module.exports = reconcile;
if (typeof window !== 'undefined') window.WalletReconciliation = reconcile;
