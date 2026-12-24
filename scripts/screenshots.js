#!/usr/bin/env node
'use strict';

/*
 * Regenerates the README screenshots.
 *
 *   npm run screenshots
 *
 * Written as a script rather than taken by hand for one reason: screenshots go
 * stale silently. A README showing an interface that no longer exists is worse
 * than one with no pictures, and the only defence is being able to redo them in
 * one command when the UI changes. D-018 is exactly that case: the interface
 * changed language and four pictures were instantly lying.
 *
 * Like the test runners (D-017) it starts a server of its own on its own port
 * with a throwaway database, so the pictures never contain real data and the
 * numbers in them are the same every time. Set QA_BASE_URL to point it at a
 * server that is already running instead.
 */

const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const { spawn } = require('child_process');
const { chromium, devices } = require('@playwright/test');

const ROOT = path.join(__dirname, '..');
const EXTERNAL_URL = process.env.QA_BASE_URL || null;
const PORT = Number(process.env.SHOTS_PORT || 3005);
const BASE_URL = EXTERNAL_URL || `http://localhost:${PORT}`;
const DB_PATH = path.join(ROOT, 'data', `shots-${Date.now()}.db`);
const OUT_DIR = path.join(ROOT, 'docs', 'screenshots');

function startServer() {
  const server = spawn(process.execPath, [path.join(ROOT, 'src', 'server.js')], {
    cwd: ROOT,
    env: {
      ...process.env,
      PORT: String(PORT),
      DB_PATH,
      JWT_SECRET: crypto.randomBytes(48).toString('hex'),
    },
    stdio: ['ignore', 'ignore', 'inherit'],
  });
  server.on('error', (err) => {
    console.error(`could not start the server: ${err.message}`);
    process.exit(1);
  });
  return server;
}

async function cleanUp(server) {
  // On Windows the SQLite child may still have the database open after kill()
  // returns. Wait for its exit before removing only this run's throwaway files.
  if (server && server.exitCode === null && !server.killed) {
    const exited = new Promise((resolve) => server.once('exit', resolve));
    server.kill();
    await exited;
  }
  for (const suffix of ['', '-wal', '-shm', '-journal']) {
    fs.rmSync(DB_PATH + suffix, { force: true });
  }
}

async function waitForServer() {
  const deadline = Date.now() + 30000;
  let lastError = 'no attempt made';
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`${BASE_URL}/api/health`);
      if (res.ok) return;
      lastError = `HTTP ${res.status}`;
    } catch (err) {
      lastError = err.message;
    }
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
  throw new Error(`the server at ${BASE_URL} never became healthy (${lastError})`);
}

const pad2 = (n) => String(n).padStart(2, '0');
const iso = (d) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;

const today = new Date();
const yesterday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1);

// Kept inside the current month so everything lands on the "This month" screen;
// two distinct days so the day grouping from spec §6.2 is visible.
const TODAY = iso(today);
const YESTERDAY = iso(yesterday.getMonth() === today.getMonth() ? yesterday : today);

async function api(pathname, { method = 'GET', token, body } = {}) {
  const headers = {};
  if (body) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = `Bearer ${token}`;

  const response = await fetch(BASE_URL + pathname, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });

  if (!response.ok) {
    throw new Error(`${method} ${pathname} -> ${response.status} ${await response.text()}`);
  }
  return response.status === 204 ? null : response.json();
}

/** A month that looks like somebody's actual spending, not like test data. */
async function seed() {
  const stamp = Date.now();
  const { token } = await api('/api/auth/register', {
    method: 'POST',
    body: { email: `demo-${stamp}@wallet.test`, password: `demo-passphrase-${stamp}` },
  });

  const categories = await api('/api/categories', { token });
  const byName = new Map(categories.map((c) => [c.name, c.id]));

  // An income to measure the month against (D-021), set before the expenses so
  // the donut has a whole to divide.
  await api('/api/settings', {
    method: 'PUT',
    token,
    // Keep the example limit separate from the upcoming-payment reserve.
    body: { monthly_income_cents: 150000, monthly_limit_cents: 80000 },
  });

  // A month shaped like a real one: rent dominates, then food, then the rest.
  // Flat amounts would make every arc the same width and show nothing.
  const expenses = [
    { name: 'Housing', cents: 60000, on: YESTERDAY, note: 'Rent' },
    { name: 'Groceries', cents: 2340, on: TODAY, note: 'Lidl' },
    { name: 'Restaurants', cents: 1250, on: TODAY, note: 'Lunch' },
    { name: 'Transport', cents: 420, on: TODAY, note: null },
    { name: 'Other', cents: 4000, on: TODAY, note: 'new tyre' },
    { name: 'Groceries', cents: 1870, on: YESTERDAY, note: 'Billa' },
    { name: 'Health', cents: 890, on: YESTERDAY, note: 'Pharmacy' },
    { name: 'Entertainment', cents: 1500, on: YESTERDAY, note: 'Cinema' },
  ];

  for (const expense of expenses) {
    await api('/api/transactions', {
      method: 'POST',
      token,
      body: {
        amount_cents: expense.cents,
        category_id: byName.get(expense.name),
        spent_on: expense.on,
        note: expense.note,
      },
    });
  }

  for (const [offset, amount] of [[5, 72500], [4, 85600], [3, 78000], [2, 102600], [1, 93500]]) {
    await api('/api/transactions', {
      method: 'POST', token,
      body: { category_id: byName.get('Housing'), amount_cents: amount,
        spent_on: iso(new Date(today.getFullYear(), today.getMonth() - offset, 15)),
        note: 'Example monthly spending' },
    });
  }

  const firstOfMonth = iso(new Date(today.getFullYear(), today.getMonth(), 1));
  const monthEnd = new Date(today.getFullYear(), today.getMonth() + 1, 0).getDate();
  for (const [name, amount, day, count] of [['Phone plan', 1800, monthEnd, null], ['Laptop loan', 10000, monthEnd, 10]]) {
    await api('/api/schedules', {
      method: 'POST', token,
      body: { name, amount_cents: amount, day_of_month: day, starts_on: firstOfMonth,
        ...(count ? { total_count: count } : {}) },
    });
  }

  const id = crypto.randomUUID();
  await api('/api/goals', {
    method: 'POST', token, body: { id, name: 'Summer holiday', target_cents: 120000 },
  });
  await api('/api/goals/' + id + '/entries', {
    method: 'POST', token, body: { id: crypto.randomUUID(), amount_cents: 78000 },
  });

  return token;
}

const SHOTS = [
  { file: '1-add.png', testid: 'nav-add', settle: 'category-tile-' },
  { file: '2-month.png', testid: 'nav-month', settle: 'month-total' },
  { file: '3-upcoming.png', testid: 'nav-upcoming', settle: 'schedule-row-' },
  { file: '4-schedules.png', testid: 'nav-schedules', settle: 'schedule-save-btn' },
];

async function capture() {
  const token = await seed();
  fs.mkdirSync(OUT_DIR, { recursive: true });

  const browser = await chromium.launch();
  const context = await browser.newContext({
    ...devices['Pixel 5'],
    deviceScaleFactor: 2,          // legible when GitHub scales the image down
  });

  await context.addInitScript((value) => {
    window.localStorage.setItem('wallet_token', value);
  }, token);

  const page = await context.newPage();
  await page.goto(BASE_URL);

  for (const shot of SHOTS) {
    await page.getByTestId(shot.testid).click();
    // Wait on something the screen renders rather than on a timer, for the same
    // reason the test suite does (D-013): a screenshot taken half-rendered is
    // worse than no screenshot.
    await page.getByTestId(new RegExp(`^${shot.settle}`)).first().waitFor();
    if (shot.file === '2-month.png') await page.getByText('Savings goals · 1 active').waitFor();
    if (shot.file === '3-upcoming.png') await page.getByText('Payment breakdown', { exact: true }).click();
    await page.mouse.move(0, 0);
    await page.screenshot({ path: path.join(OUT_DIR, shot.file), animations: 'disabled' });
    console.log(`wrote docs/screenshots/${shot.file}`);
  }

  await page.getByTestId('nav-month').click();
  const savings = page.getByText('Savings goals · 1 active', { exact: true });
  await savings.click();
  await savings.evaluate(node => node.scrollIntoView({ block: 'start' }));
  await page.getByRole('heading', { name: 'Summer holiday' }).waitFor();
  await page.screenshot({ path: path.join(OUT_DIR, '5-goals.png'), animations: 'disabled' });
  await page.getByTestId('nav-add').click();
  await page.getByRole('button', { name: 'CSV & receipts' }).click();
  await page.getByRole('dialog', { name: 'Import expenses' }).waitFor();
  await page.screenshot({ path: path.join(OUT_DIR, '6-import.png'), animations: 'disabled' });
  await browser.close();
}

async function main() {
  fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
  const server = EXTERNAL_URL ? null : startServer();
  process.on('SIGINT', async () => {
    await cleanUp(server);
    process.exit(130);
  });

  try {
    await waitForServer();
    await capture();
  } catch (err) {
    console.error(err.message);
    process.exitCode = 1;
  } finally {
    await cleanUp(server);
  }
}

main();
