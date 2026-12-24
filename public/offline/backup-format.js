'use strict';

(function expose(root) {
  const format = 'wallet-portable';
  const version = 1;
  // The server accepts small portable files. Offline profiles have a separate
  // bound so every committed profile can still be exported and restored whole.
  const maxBytes = 90 * 1024;
  const maxOfflineBytes = 8 * 1024 * 1024;
  const maxCents = 100000000;

  function object(value, keys, label) {
    if (!value || typeof value !== 'object' || Array.isArray(value) ||
        Object.keys(value).length !== keys.length || keys.some(k => !Object.hasOwn(value, k))) {
      throw new Error('Invalid ' + label + ' fields');
    }
    return value;
  }

  function cents(value, minimum = 0) {
    if (!Number.isSafeInteger(value) || value < minimum || value > maxCents) throw new Error('Invalid amount');
    return value;
  }

  function limit(value) {
    return value === null ? null : cents(value);
  }

  function id(value) {
    if (typeof value !== 'string' || !/^[a-zA-Z0-9:_-]{1,100}$/.test(value)) throw new Error('Invalid record ID');
    return value;
  }

  function text(value, maximum) {
    if (value !== null && (typeof value !== 'string' || value.length > maximum)) throw new Error('Invalid text');
    return value;
  }

  function date(value) {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new Error('Invalid date');
    const parsed = new Date(value + 'T00:00:00.000Z');
    if (!Number.isFinite(parsed.valueOf()) || parsed.toISOString().slice(0, 10) !== value) throw new Error('Invalid date');
    return value;
  }

  function ordered(rows) {
    return rows.sort((a, b) => a.id === b.id ? 0 : a.id < b.id ? -1 : 1);
  }

  function validateArchive(value, byteLimit, sizeError) {
    object(value, ['format', 'version', 'categories', 'expenses', 'settings'], 'backup');
    if (value.format !== format || value.version !== version) throw new Error('Unsupported backup format');
    if (!Array.isArray(value.categories) || !Array.isArray(value.expenses) ||
        value.categories.length > 500 || value.expenses.length > 10000) throw new Error('Invalid backup record count');
    const categoryIds = new Set();
    const categoryNames = new Set();
    const categories = value.categories.map(row => {
      object(row, ['id', 'name', 'icon', 'monthly_limit_cents'], 'category');
      const key = id(row.id);
      if (typeof row.name !== 'string' || row.name !== row.name.trim() || !row.name || row.name.length > 60 ||
          categoryIds.has(key) || categoryNames.has(row.name)) throw new Error('Invalid or duplicate category');
      categoryIds.add(key);
      categoryNames.add(row.name);
      return {id: key, name: row.name, icon: text(row.icon, 500), monthly_limit_cents: limit(row.monthly_limit_cents)};
    });
    const expenseIds = new Set();
    const expenses = value.expenses.map(row => {
      object(row, ['id', 'category_id', 'amount_cents', 'spent_on', 'note'], 'expense');
      const key = id(row.id);
      if (expenseIds.has(key) || (row.category_id !== null && !categoryIds.has(row.category_id))) {
        throw new Error('Duplicate expense or missing category');
      }
      expenseIds.add(key);
      return {id: key, category_id: row.category_id, amount_cents: cents(row.amount_cents, 1),
        spent_on: date(row.spent_on), note: text(row.note, 5000)};
    });
    const settings = object(value.settings, ['monthly_income_cents', 'monthly_limit_cents'], 'settings');
    const canonical = {format, version, categories: ordered(categories), expenses: ordered(expenses), settings: {
      monthly_income_cents: cents(settings.monthly_income_cents), monthly_limit_cents: limit(settings.monthly_limit_cents),
    }};
    if (new TextEncoder().encode(JSON.stringify(canonical)).length > byteLimit) throw new Error(sizeError);
    return canonical;
  }

  function validate(value) {
    return validateArchive(value, maxBytes, 'Backup exceeds the portable size limit');
  }

  function validateOffline(value) {
    return validateArchive(value, maxOfflineBytes, 'This profile exceeds the 8 MiB offline limit');
  }

  const api = {validate, validateOffline, format, version, maxBytes, maxOfflineBytes, maxCents};
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.WalletBackup = api;
})(globalThis);
