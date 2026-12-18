'use strict';

const backup = window.WalletBackup;
const dbName = 'wallet-offline';
const defaults = ['Groceries', 'Transport', 'Housing', 'Restaurants', 'Health', 'Other']
  .map((name, i) => ({id: 'default:' + (i + 1), name, icon: null, monthly_limit_cents: null}));
const initial = () => ({format: backup.format, version: backup.version, categories: defaults, expenses: [],
  settings: {monthly_income_cents: 0, monthly_limit_cents: null}});
const $ = id => document.getElementById(id);
const form = $('expense-form');
const save = form.querySelector('button');
const month = $('view-month');
const field = name => form.elements.namedItem(name);
const money = new Intl.NumberFormat(navigator.language, {style: 'currency', currency: 'EUR'});
const euros = cents => money.format(cents / 100);
const today = () => {
  const now = new Date();
  const pad = n => String(n).padStart(2, '0');
  return now.getFullYear() + '-' + pad(now.getMonth() + 1) + '-' + pad(now.getDate());
};

function openProfile() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(dbName, 1);
    request.onupgradeneeded = () => request.result.createObjectStore('profile');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(new Error('Local storage could not be opened'));
    request.onblocked = () => reject(new Error('Close other Wallet Offline windows and try again'));
  });
}

function update(profile, change) {
  return new Promise((resolve, reject) => {
    const tx = profile.transaction('profile', change ? 'readwrite' : 'readonly');
    const store = tx.objectStore('profile');
    const request = store.get('current');
    let next;
    let cause;
    request.onsuccess = () => {
      try {
        const previous = request.result || { archive: initial(), restored: null };
        next = change ? change(previous) : previous;
        if (change && next !== previous) store.put(next, 'current');
      } catch (error) {
        cause = error;
        tx.abort();
      }
    };
    tx.oncomplete = () => resolve(next);
    tx.onabort = () => reject(cause || new Error('The local data could not be saved'));
  });
}

function render(archive) {
  const category = field('category');
  const previous = category.value;
  category.replaceChildren(new Option('Uncategorised', ''));
  for (const row of archive.categories) category.add(new Option(row.name, row.id));
  category.value = archive.categories.some(row => row.id === previous) ? previous : '';

  const rows = archive.expenses.filter(row => row.spent_on.slice(0, 7) === month.value)
    .sort((a, b) => b.spent_on.localeCompare(a.spent_on));
  const sum = rows.reduce((total, row) => total + row.amount_cents, 0);
  const names = new Map(archive.categories.map(row => [row.id, row.name]));
  $('total').textContent = euros(sum);
  $('balance').textContent = 'Income less expenses: ' + euros(archive.settings.monthly_income_cents - sum);
  const limit = archive.settings.monthly_limit_cents;
  $('budget').textContent = limit === null ? '' : 'Monthly limit: ' + euros(limit);
  $('expenses').replaceChildren(...rows.map(row => {
    const item = document.createElement('li');
    item.textContent = [row.spent_on, names.get(row.category_id) || 'Uncategorised', euros(row.amount_cents), row.note]
      .filter(Boolean).join(' · ');
    return item;
  }));
}

function report(message, error = '') {
  $('result').textContent = message;
  $('error').textContent = error;
}

function amountToCents(value) {
  const match = /^(\d{1,7})(?:[.,](\d{1,2}))?$/.exec(value.trim());
  if (!match) throw new Error('Enter a positive amount with up to two decimal places');
  return Number(match[1]) * 100 + Number((match[2] || '').padEnd(2, '0'));
}

async function start() {
  field('date').value = today();
  month.value = today().slice(0, 7);
  const profile = await openProfile();
  let current = await update(profile);
  let busy = false;
  function enable(enabled) {
    save.disabled = !enabled;
    $('import').disabled = !enabled;
    $('export').disabled = !enabled;
  }
  async function act(action) {
    if (busy) return;
    busy = true;
    enable(false);
    report('');
    try { await action(); }
    catch (error) { report('', error.message); }
    finally { busy = false; enable(true); }
  }
  render(current.archive);
  enable(true);
  month.addEventListener('change', () => render(current.archive));

  form.addEventListener('submit', event => {
    event.preventDefault();
    act(async () => {
      const row = {id: 'local:' + crypto.randomUUID(), category_id: field('category').value || null,
        amount_cents: amountToCents(field('amount').value), spent_on: field('date').value,
        note: field('note').value.trim() || null};
      current = await update(profile, previous => ({...previous,
        archive: backup.validateOffline({...previous.archive, expenses: [...previous.archive.expenses, row]})}));
      month.value = row.spent_on.slice(0, 7);
      field('amount').value = '';
      field('note').value = '';
      render(current.archive);
      report('Expense saved on this device');
      field('amount').focus();
    });
  });
  $('export').addEventListener('click', () => act(async () => {
    current = await update(profile);
    const file = new Blob([JSON.stringify(current.archive)], {type: 'application/json'});
    const offlineOnly = file.size > backup.maxBytes;
    const url = URL.createObjectURL(file);
    const download = document.createElement('a');
    download.href = url;
    download.download = offlineOnly ? 'wallet-offline-v1.json' : 'wallet-portable-v1.json';
    document.body.append(download);
    download.click();
    download.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
    report(offlineOnly ? 'Backup prepared. Restore this file in Wallet Offline.' : 'Backup prepared');
  }));
  $('import').addEventListener('change', event => {
    const input = event.target;
    const file = input.files[0];
    input.value = '';
    if (!file) return;
    act(async () => {
      if (file.size > backup.maxOfflineBytes) throw new Error('Backup exceeds the 8 MiB offline limit');
      const archive = backup.validateOffline(JSON.parse(await file.text()));
      const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(archive)));
      const digest = Array.from(new Uint8Array(hash), value => value.toString(16).padStart(2, '0')).join('');
      let repeated = false;
      current = await update(profile, previous => {
        if (previous.restored === digest) {
          repeated = true;
          return previous;
        }
        if (previous.archive.expenses.length || previous.restored) throw new Error('This profile already contains changes');
        return { archive, restored: digest };
      });
      render(current.archive);
      report(repeated ? 'This backup was already restored' : 'Backup restored on this device');
    });
  });
}

start().catch(error => report('', error.message));
(async () => {
  try {
    await navigator.serviceWorker.register('./sw.js');
    await navigator.serviceWorker.ready;
    if (!navigator.serviceWorker.controller) {
      await new Promise(resolve => navigator.serviceWorker.addEventListener('controllerchange', resolve, {once: true}));
    }
    $('offline-state').textContent = 'Ready for offline use';
  } catch {
    $('offline-state').textContent = 'Offline launch unavailable on this address';
  }
})();
