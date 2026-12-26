'use strict';

const { test, expect, eur, eurPattern, eurWithin } = require('./fixtures/wallet');
const { testCase } = require('./case-link');
const { MonthPage } = require('./pages/month.page');
const { AuthPage } = require('./pages/auth.page');
const { readFile } = require('node:fs/promises');
const { createServer } = require('node:http');
const path = require('node:path');
const { startServer } = require('../contract/support');
const { contrastRatio, parseRgb } = require('./support/contrast');

/**
 * Screen 6.2. State is arranged through the API: a test about the month view
 * should fail when the month view is broken, not when the keypad is.
 */

test.describe('This month', () => {
  test('support_control: an older JSON body cannot replace a newer Month state', async ({ signedIn, api }) => {
    const month = new MonthPage(signedIn);
    const [category] = await api.categories();
    await signedIn.evaluate(() => {
      window.__oldBodyEntered = false;
      window.__oldBodyConsumed = false;
      const nativeFetch = window.fetch.bind(window);
      let firstSummary = true;
      window.fetch = async (...args) => {
        const gateThis = firstSummary && String(args[0]).includes('/api/summary');
        if (gateThis) firstSummary = false;
        const response = await nativeFetch(...args);
        if (gateThis) {
          const originalJson = response.json.bind(response);
          response.json = async () => {
            const value = await originalJson();
            window.__oldBodyEntered = true;
            await new Promise(resolve => { window.__releaseOldBody = resolve; });
            requestAnimationFrame(() => { window.__oldBodyConsumed = true; });
            return value;
          };
        }
        return response;
      };
    });
    await month.goToMonth();
    await signedIn.waitForFunction(() => window.__oldBodyEntered === true);
    await api.addExpense({ amount_cents: 3100, category_id: category.id });
    await month.goToAdd();
    await month.goToMonth();
    await expect(month.total).toHaveText(eurPattern(3100));
    await signedIn.evaluate(() => window.__releaseOldBody());
    await signedIn.waitForFunction(() => window.__oldBodyConsumed === true);
    await expect(month.total).toHaveText(eurPattern(3100));
    await expect(month.rows).toHaveCount(1);
  });

  test('support_control: old 401 after new sign-in cannot sign out or overwrite the new account', async ({ signedIn, request }) => {
    const month = new MonthPage(signedIn);
    const auth = new AuthPage(signedIn);
    await signedIn.evaluate(() => {
      window.__old401Consumed = false;
      const nativeFetch = window.fetch.bind(window);
      let firstSummary = true;
      window.fetch = async (...args) => {
        const old = firstSummary && String(args[0]).includes('/api/summary');
        if (old) firstSummary = false;
        const response = await nativeFetch(...args);
        if (old) {
          const originalJson = response.json.bind(response);
          response.json = async () => {
            const value = await originalJson();
            requestAnimationFrame(() => { window.__old401Consumed = true; });
            return value;
          };
        }
        return response;
      };
    });
    let release, observed;
    const held = new Promise(resolve => { release = resolve; });
    const firstObserved = new Promise(resolve => { observed = resolve; });
    let calls = 0;
    await signedIn.route('**/api/summary?history=1', async route => {
      calls += 1;
      if (calls !== 1) return route.continue();
      observed();
      await held;
      return route.fulfill({ status: 401, contentType: 'application/json',
        body: JSON.stringify({ error: { code: 'UNAUTHORIZED', message: 'Synthetic old-session denial' } }) });
    });
    await signedIn.route(/\/api\/schedules\?active=1$/, route => route.fulfill({ status: 401,
      contentType: 'application/json',
      body: JSON.stringify({ error: { code: 'UNAUTHORIZED', message: 'Synthetic current-session denial' } }),
    }));
    try {
      await month.goToMonth();
      await firstObserved;
      await month.goToUpcoming();
      await expect(auth.submit).toBeVisible();
      const email = `new-session-${Date.now()}@wallet.test`;
      const password = 'synthetic-new-session-password';
      const registered = await request.post('/api/auth/register', { data: { email, password } });
      expect(registered.status()).toBe(201);
      const { token } = await registered.json();
      const categories = await (await request.get('/api/categories', {
        headers: { Authorization: `Bearer ${token}` },
      })).json();
      await request.post('/api/transactions', { headers: { Authorization: `Bearer ${token}` },
        data: { amount_cents: 2300, category_id: categories[0].id } });
      await auth.signIn(email, password);
      await month.goToMonth();
      await expect(month.total).toHaveText(eurPattern(2300));
    } finally { release(); }
    await signedIn.waitForFunction(() => window.__old401Consumed === true);
    await expect(month.total).toHaveText(eurPattern(2300));
    await expect(auth.submit).toBeHidden();
  });

  test('support_control: an old-session network rejection cannot show an error after new sign-in', async ({ signedIn, request }) => {
    const month = new MonthPage(signedIn);
    const auth = new AuthPage(signedIn);
    await month.goToMonth();
    await signedIn.evaluate(() => {
      window.__oldErrorConsumed = false;
      const nativeFetch = window.fetch.bind(window);
      window.fetch = async (...args) => {
        try { return await nativeFetch(...args); }
        catch (error) {
          if (String(args[0]).includes('/api/settings')) {
            requestAnimationFrame(() => { window.__oldErrorConsumed = true; });
          }
          throw error;
        }
      };
    });
    let releaseOld;
    const held = new Promise(resolve => { releaseOld = resolve; });
    let oldPosts = 0;
    await signedIn.route('**/api/settings', async route => {
      if (route.request().method() !== 'PUT') return route.continue();
      oldPosts += 1;
      await held;
      return route.abort('failed');
    });
    await signedIn.route(/\/api\/schedules\?active=1$/, route => route.fulfill({ status: 401,
      contentType: 'application/json',
      body: JSON.stringify({ error: { code: 'UNAUTHORIZED', message: 'Synthetic session end' } }),
    }));
    try {
      await month.incomeEdit.click();
      await month.incomeInput.fill('1000.00');
      await month.incomeSave.click();
      await expect.poll(() => oldPosts).toBe(1);
      await month.goToUpcoming();
      await expect(auth.submit).toBeVisible();
      const email = `new-error-session-${Date.now()}@wallet.test`;
      const password = 'synthetic-new-session-password';
      const registered = await request.post('/api/auth/register', { data: { email, password } });
      expect(registered.status()).toBe(201);
      await auth.signIn(email, password);
      await month.goToMonth();
      await expect(month.total).toHaveText(eurPattern(0));
    } finally { releaseOld(); }
    await signedIn.waitForFunction(() => window.__oldErrorConsumed === true);
    await expect(auth.submit).toBeHidden();
    await expect(month.toastError).toBeHidden();
  });

  test('support_control: a left screen ignores late success and error after their bodies settle', async ({ signedIn, api }) => {
    const month = new MonthPage(signedIn);
    const schedule = await api.addSchedule({ name: 'Late screen control', amount_cents: 500,
      day_of_month: 12, starts_on: '2026-01-01' });
    await signedIn.evaluate(() => {
      window.__lateScheduleBodies = 0;
      const nativeFetch = window.fetch.bind(window);
      window.fetch = async (...args) => {
        const response = await nativeFetch(...args);
        if (String(args[0]).includes('/api/schedules?active=1')) {
          const originalJson = response.json.bind(response);
          response.json = async () => {
            const value = await originalJson();
            requestAnimationFrame(() => { window.__lateScheduleBodies += 1; });
            return value;
          };
        }
        return response;
      };
    });
    let releaseSuccess, releaseError, observedSuccess, observedError;
    const successHeld = new Promise(resolve => { releaseSuccess = resolve; });
    const errorHeld = new Promise(resolve => { releaseError = resolve; });
    const successObserved = new Promise(resolve => { observedSuccess = resolve; });
    const errorObserved = new Promise(resolve => { observedError = resolve; });
    let calls = 0;
    await signedIn.route(/\/api\/schedules\?active=1$/, async route => {
      calls += 1;
      if (calls === 1) {
        const response = await route.fetch();
        observedSuccess();
        await successHeld;
        return route.fulfill({ response });
      }
      observedError();
      await errorHeld;
      return route.fulfill({ status: 503, contentType: 'application/json',
        body: JSON.stringify({ error: { code: 'INTERNAL', message: 'Synthetic late read error' } }) });
    });
    try {
      await month.goToUpcoming();
      await successObserved;
      await month.goToSchedules();
      await expect(signedIn.getByTestId(`schedule-row-${schedule.id}`)).toHaveCount(1);
      releaseSuccess();
      await signedIn.waitForFunction(() => window.__lateScheduleBodies === 1);
      await expect(signedIn.getByTestId(`schedule-row-${schedule.id}`)).toHaveCount(1);
      await expect(month.toastError).toBeHidden();

      await month.goToUpcoming();
      await errorObserved;
      await month.goToSchedules();
      releaseError();
      await signedIn.waitForFunction(() => window.__lateScheduleBodies === 2);
      await expect(signedIn.getByTestId(`schedule-row-${schedule.id}`)).toHaveCount(1);
      await expect(month.toastError).toBeHidden();
    } finally { releaseSuccess(); releaseError(); }
  });

  test('support_control: older Month response cannot replace a newer same-screen load', async ({ signedIn, api }) => {
    const month = new MonthPage(signedIn);
    const [category] = await api.categories();
    await signedIn.evaluate(() => {
      window.__oldSummaryConsumed = false;
      const nativeFetch = window.fetch.bind(window);
      let observedSummary = false;
      window.fetch = async (...args) => {
        const oldSummary = !observedSummary && String(args[0]).includes('/api/summary');
        if (oldSummary) observedSummary = true;
        const response = await nativeFetch(...args);
        if (oldSummary) {
          const originalJson = response.json.bind(response);
          response.json = async () => {
            const value = await originalJson();
            // The app's await continuation runs before this next task.
            requestAnimationFrame(() => { window.__oldSummaryConsumed = true; });
            return value;
          };
        }
        return response;
      };
    });
    let release;
    const held = new Promise(resolve => { release = resolve; });
    let observed;
    const firstObserved = new Promise(resolve => { observed = resolve; });
    let calls = 0;
    await signedIn.route('**/api/summary?history=1', async route => {
      calls += 1;
      if (calls !== 1) return route.continue();
      const oldResponse = await route.fetch();
      observed();
      await held;
      return route.fulfill({ response: oldResponse });
    });
    try {
      await month.goToMonth();
      await firstObserved;
      await api.addExpense({ amount_cents: 1700, category_id: category.id });
      await month.goToAdd();
      await month.goToMonth();
      await expect(month.total).toHaveText(eurPattern(1700));
    } finally {
      release();
    }
    await signedIn.waitForFunction(() => window.__oldSummaryConsumed === true);
    await expect.poll(() => calls).toBe(2);
    await expect(month.total).toHaveText(eurPattern(1700));
    await expect(month.rows).toHaveCount(1);
  });

  test('the total, the bars and the list agree with what was spent', testCase('TC-E2E-012'), async ({ signedIn, api }) => {
    const month = new MonthPage(signedIn);
    const [groceries, transport] = await api.categories();

    const first = await api.addExpense({ amount_cents: 2500, category_id: groceries.id });
    const second = await api.addExpense({ amount_cents: 750, category_id: transport.id });

    await month.goToMonth();

    await expect(month.total).toHaveText(eurPattern(3250));
    await expect(month.rows).toHaveCount(2);
    await expect(month.row(first.id)).toBeVisible();
    await expect(month.row(second.id)).toBeVisible();

    await expect(month.bar(groceries.id)).toBeVisible();
    await expect(month.bar(transport.id)).toBeVisible();
    await expect(month.bars).toHaveCount(2);
  });

  test('a category bar is labelled with its share of the month', testCase('TC-E2E-013'), async ({ signedIn, api }) => {
    const month = new MonthPage(signedIn);
    const [groceries, transport] = await api.categories();

    await api.addExpense({ amount_cents: 7500, category_id: groceries.id });
    await api.addExpense({ amount_cents: 2500, category_id: transport.id });

    await month.goToMonth();

    // 75 % and 25 % of 100,00 €. The label is the accessible name of the bar,
    // so this checks the number a screen reader would announce.
    await expect(month.bar(groceries.id)).toHaveAttribute('aria-label', /75%/);
    await expect(month.bar(transport.id)).toHaveAttribute('aria-label', /25%/);
  });

  test('deleting an expense removes the row and lowers the total', testCase('TC-E2E-014'), async ({ signedIn, api }) => {
    const month = new MonthPage(signedIn);
    const [groceries] = await api.categories();

    const kept = await api.addExpense({ amount_cents: 1000, category_id: groceries.id });
    const doomed = await api.addExpense({ amount_cents: 2500, category_id: groceries.id });

    await month.goToMonth();
    await expect(month.total).toHaveText(eurPattern(3500));

    await month.deleteButton(doomed.id).click();

    await expect(month.toastSuccess).toHaveText('Expense deleted');
    await expect(month.row(doomed.id)).toHaveCount(0);
    await expect(month.row(kept.id)).toBeVisible();
    await expect(month.total).toHaveText(eurPattern(1000));
  });

  test('a month with nothing in it shows zero, not a broken screen', testCase('TC-E2E-015'), async ({ signedIn }) => {
    const month = new MonthPage(signedIn);

    await month.goToMonth();

    await expect(month.total).toHaveText(eurPattern(0));
    await expect(month.rows).toHaveCount(0);
    await expect(month.bars).toHaveCount(0);
  });

  test('one user never sees another user\'s expenses', testCase('TC-E2E-016'), async ({ signedIn, api, request }) => {
    const month = new MonthPage(signedIn);
    const [groceries] = await api.categories();
    await api.addExpense({ amount_cents: 1234, category_id: groceries.id });

    // A second, unrelated account created inline — this test owns both.
    const stamp = `${Date.now()}-${Math.floor(Math.random() * 1e9)}`;
    const other = await request.post('/api/auth/register', {
      data: { email: `other-${stamp}@wallet.test`, password: `other-passphrase-${stamp}` },
    });
    const { token } = await other.json();

    await month.page.addInitScript((t) => {
      window.localStorage.setItem('wallet_token', t);
    }, token);
    await month.page.reload();
    await month.goToMonth();

    await expect(month.total).toHaveText(eurPattern(0));
    await expect(month.rows).toHaveCount(0);
  });

  test('at 320 px the largest amount stays whole and clear of the name', testCase('TC-E2E-081'), async ({ signedIn, api }) => {
    // Nothing may overflow on a 320 px screen (the layout contract in
    // style.css), and the widest thing a row can hold is the amount ceiling.
    await signedIn.setViewportSize({ width: 320, height: 568 });
    const month = new MonthPage(signedIn);
    const [groceries] = await api.categories();
    const tx = await api.addExpense({ amount_cents: 100000000, category_id: groceries.id });

    await month.goToMonth();
    await expect(month.txAmount(tx.id)).toHaveText(eur(100000000));

    // The painted text, not the element boxes: a name running past its own
    // box leaves the boxes apart and still draws over the amount.
    const inked = (locator) => locator.evaluate((node) => {
      const range = document.createRange();
      range.selectNodeContents(node);
      const { left, right, top, bottom } = range.getBoundingClientRect();
      return { left, right, top, bottom };
    });
    const name = await inked(month.txName(tx.id));
    const amount = await inked(month.txAmount(tx.id));
    const apart = name.right <= amount.left || amount.right <= name.left ||
      name.bottom <= amount.top || amount.bottom <= name.top;
    expect(apart, `name ${JSON.stringify(name)} overlaps amount ${JSON.stringify(amount)}`).toBe(true);

    // Whole: no part of the amount is clipped, and it stays inside its row.
    const fit = await month.txAmount(tx.id).evaluate((node) => ({ scroll: node.scrollWidth, client: node.clientWidth }));
    expect(fit.scroll, 'the amount is clipped').toBeLessThanOrEqual(fit.client);
    const row = await month.row(tx.id).boundingBox();
    expect(amount.left).toBeGreaterThanOrEqual(row.x);
    expect(amount.right).toBeLessThanOrEqual(row.x + row.width);
  });
});
/**
 * The monthly spending limit. Requirements, decision table, boundaries and the
 * traceability matrix: qa/docs/analysis-monthly-limit.md. These five cases are
 * the screen half of that matrix; the decision table itself is exercised
 * against the API in collection folder 12.
 */
test.describe('Monthly spending limit', () => {
  test('the screen states the limit and how much of it is left', testCase('TC-E2E-065'), async ({ signedIn, api }) => {
    const month = new MonthPage(signedIn);
    const [groceries] = await api.categories();
    await api.setSettings({ monthly_income_cents: 150000, monthly_limit_cents: 20000 });
    await api.addExpense({ amount_cents: 5000, category_id: groceries.id });

    await month.goToMonth();

    await expect(month.limit).toHaveText(eurPattern(20000));
    await expect(month.limitStatus).toContainText('Within limit');
    await expect(month.limitStatus).toContainText(eurWithin(15000));
  });

  test('over the limit is said in words and marked, not only coloured', testCase('TC-E2E-066'), async ({ signedIn, api }) => {
    const month = new MonthPage(signedIn);
    const [groceries] = await api.categories();
    await api.setSettings({ monthly_income_cents: 150000, monthly_limit_cents: 10000 });
    await api.addExpense({ amount_cents: 12500, category_id: groceries.id });

    await month.goToMonth();

    await expect(month.limitStatus).toContainText('Over limit');
    await expect(month.limitStatus).toContainText(eurWithin(2500));
    // The class carries the same fact for anyone styling it; the words above
    // are what a person reads (REQ-ML-09, RISK-ML-6).
    await expect(month.limitStatus).toHaveClass(/figure--over/);
  });

  test('setting a limit on the screen updates the state without a reload', testCase('TC-E2E-067'), async ({ signedIn, api }) => {
    const month = new MonthPage(signedIn);
    const [groceries] = await api.categories();
    await api.addExpense({ amount_cents: 5000, category_id: groceries.id });

    await month.goToMonth();
    await expect(month.limit).toHaveText('Set limit');

    await api.setSettings({ monthly_income_cents: 200000 });
    await month.setLimit('60.00');

    await expect(month.limit).toHaveText(eurPattern(6000));
    await expect(month.limitStatus).toContainText('Within limit');
    await expect(month.limitStatus).toContainText(eurWithin(1000));
    expect(await api.settings()).toEqual({ monthly_income_cents: 200000, monthly_limit_cents: 6000 });
  });

  test('clearing the field removes the limit and the state line', testCase('TC-E2E-068'), async ({ signedIn, api }) => {
    const month = new MonthPage(signedIn);
    await api.setSettings({ monthly_income_cents: 150000, monthly_limit_cents: 20000 });

    await month.goToMonth();
    await expect(month.limit).toHaveText(eurPattern(20000));

    await month.setLimit('');

    await expect(month.limit).toHaveText('Set limit');
    await expect(month.limitStatus).toBeHidden();
    expect((await api.settings()).monthly_limit_cents).toBeNull();
  });

  test('a figure that is not a number is refused and changes nothing', testCase('TC-E2E-069'), async ({ signedIn, api }) => {
    const month = new MonthPage(signedIn);
    await api.setSettings({ monthly_income_cents: 150000, monthly_limit_cents: 20000 });

    await month.goToMonth();
    await month.setLimit('not a number');

    await expect(month.toastError).toBeVisible();
    await expect(month.limit).toHaveText(eurPattern(20000));
    expect((await api.settings()).monthly_limit_cents).toBe(20000);
  });
});

/** '#b73b32' or 'rgb(…)' → 'rgb(r, g, b)', so a token and a computed colour compare. */
function asRgb(value) {
  const v = String(value).trim();
  if (!v.startsWith('#')) return v;
  const byte = (i) => parseInt(v.slice(i, i + 2), 16);
  return `rgb(${byte(1)}, ${byte(3)}, ${byte(5)})`;
}

const WHITE = 'rgb(255, 255, 255)';

/**
 * What the status box looks like right now, and what the palette says it
 * should be. The box is read as the browser resolved it — the appearance, not
 * the class.
 */
function readBox(month) {
  return month.limitStatus.evaluate((el) => {
    const style = getComputedStyle(el);
    const root = getComputedStyle(document.documentElement);
    return {
      fill: style.backgroundColor,
      border: style.borderTopColor,
      borderWidth: parseFloat(style.borderTopWidth),
      text: style.color,
      weight: Number(style.fontWeight),
      usedUp: root.getPropertyValue('--limit-used-up'),
      outline: root.getPropertyValue('--limit-outline'),
    };
  });
}

/**
 * The outline against what it is drawn on (WCAG 1.4.11 asks 3:1 of a
 * graphical object). The month header is painted with a gradient, so its
 * backgroundColor is transparent and the walk-up in the BUG-001 check would
 * land on the page behind it. The stops are read off background-image instead,
 * and the outline must clear 3:1 against every one — the ends of the gradient
 * are its darkest and lightest points here, because every channel of both
 * palettes' header gradients moves toward the same end.
 */
async function expectOutlineContrast(month, color) {
  const image = await month.head.evaluate((el) => getComputedStyle(el).backgroundImage);
  const stops = image.match(/rgba?\([^)]*\)/g) || [];
  expect(stops.length, `the month header should be a gradient, got: ${image}`).toBeGreaterThanOrEqual(2);
  for (const stop of stops) {
    const ratio = contrastRatio(color, stop);
    expect(ratio, `outline ${color} on ${stop} is ${ratio.toFixed(2)}:1, below 3:1`).toBeGreaterThanOrEqual(3);
  }
}

/** The text on the red fill: normal-size text, so WCAG 1.4.3 asks 4.5:1. */
function expectTextContrast(box) {
  const ratio = contrastRatio(box.text, box.fill);
  expect(ratio, `text ${box.text} on ${box.fill} is ${ratio.toFixed(2)}:1, below 4.5:1`).toBeGreaterThanOrEqual(4.5);
}

/**
 * UAT-OBS-01, rev 2. The owner rejected a frame around the limit figure and
 * asked for the status line itself to carry the state: a solid red box with
 * white text once the limit is used up, a white outline while budget remains,
 * nothing without a limit. These cases read the box as the browser drew it;
 * the words are checked alongside where the box deliberately says less than
 * they do.
 */
test.describe('The limit status box (UAT-OBS-01)', () => {
  test('no limit, no box', testCase('TC-E2E-076'), async ({ signedIn, api }) => {
    const month = new MonthPage(signedIn);
    await api.setSettings({ monthly_income_cents: 150000, monthly_limit_cents: null });

    await month.goToMonth();
    await expect(month.limit).toHaveText('Set limit');

    await expect(month.limitStatus).toBeHidden();
    await expect(month.limitStatus).not.toHaveClass(/limit-status--/);
  });

  test('budget left: a white outline and no fill', testCase('TC-E2E-077'), async ({ signedIn, api }) => {
    const month = new MonthPage(signedIn);
    const [groceries] = await api.categories();
    await api.setSettings({ monthly_income_cents: 150000, monthly_limit_cents: 20000 });
    await api.addExpense({ amount_cents: 5000, category_id: groceries.id });

    await month.goToMonth();
    await expect(month.limitStatus).toContainText('Within limit');

    const box = await readBox(month);
    expect(parseRgb(box.fill).a, `budget left must not be filled, got ${box.fill}`).toBe(0);
    expect(box.borderWidth, 'the outline is missing').toBeGreaterThanOrEqual(1);
    expect(box.border).toBe(asRgb(box.outline));
    expect(asRgb(box.outline), 'the outline and the red must not be the same colour').not.toBe(asRgb(box.usedUp));
    await expectOutlineContrast(month, box.border);
  });

  test('exactly at the limit: the red box, while the words still say reached', testCase('TC-E2E-078'), async ({ signedIn, api }) => {
    const month = new MonthPage(signedIn);
    const [groceries] = await api.categories();
    await api.setSettings({ monthly_income_cents: 150000, monthly_limit_cents: 10000 });
    await api.addExpense({ amount_cents: 10000, category_id: groceries.id });

    await month.goToMonth();

    // Nothing is left, so the box is red — but equality is "reached", not
    // "over" (REQ-ML-05 R5), and the words and their class keep saying so.
    await expect(month.limitStatus).toHaveText('Limit reached');
    await expect(month.limitStatus).not.toHaveClass(/figure--over/);
    const box = await readBox(month);
    expect(box.fill).toBe(asRgb(box.usedUp));
    expect(box.text).toBe(WHITE);
  });

  test('over the limit: white bold text on solid red, at 4.5:1', testCase('TC-E2E-079'), async ({ signedIn, api }) => {
    const month = new MonthPage(signedIn);
    const [groceries] = await api.categories();
    await api.setSettings({ monthly_income_cents: 150000, monthly_limit_cents: 10000 });
    await api.addExpense({ amount_cents: 12500, category_id: groceries.id });

    await month.goToMonth();
    await expect(month.limitStatus).toContainText('Over limit');
    await expect(month.limitStatus).toHaveClass(/figure--over/);

    const box = await readBox(month);
    expect(box.fill).toBe(asRgb(box.usedUp));
    expect(parseRgb(box.fill).a, 'the red must be solid').toBe(1);
    expect(box.text).toBe(WHITE);
    expect(box.weight, 'the text must be bold').toBeGreaterThanOrEqual(700);
    expectTextContrast(box);
  });

  test('the light palette clears both thresholds too', testCase('TC-E2E-080'), async ({ signedIn, api }) => {
    // theme.css is the shipped dark palette; style.css carries a light one of
    // its own underneath. Withholding theme.css is how that palette renders.
    const month = new MonthPage(signedIn);
    const gradient = () => month.head.evaluate((el) => getComputedStyle(el).backgroundImage);
    const shipped = await gradient();
    await signedIn.route('**/theme.css', (route) => route.abort());
    await signedIn.reload();
    // Without this the case could measure the shipped palette twice and pass.
    expect(await gradient(), 'theme.css was not withheld').not.toBe(shipped);

    const [groceries] = await api.categories();
    await api.setSettings({ monthly_income_cents: 150000, monthly_limit_cents: 20000 });
    await api.addExpense({ amount_cents: 5000, category_id: groceries.id });

    await month.goToMonth();
    await expect(month.limitStatus).toContainText('Within limit');
    const within = await readBox(month);
    expect(parseRgb(within.fill).a).toBe(0);
    expect(within.border).toBe(asRgb(within.outline));
    await expectOutlineContrast(month, within.border);

    // Push the month over the limit and let the screen redraw.
    await api.addExpense({ amount_cents: 20000, category_id: groceries.id });
    await signedIn.reload();
    await month.goToMonth();
    await expect(month.limitStatus).toContainText('Over limit');
    const over = await readBox(month);
    expect(over.fill).toBe(asRgb(over.usedUp));
    expect(over.text).toBe(WHITE);
    expectTextContrast(over);
  });

  test('the limit figure is never framed, and the figures above do not move', testCase('TC-E2E-084'), async ({ signedIn, api }) => {
    const month = new MonthPage(signedIn);
    const [groceries] = await api.categories();

    const figures = async () => {
      const frame = await month.limitFigure.evaluate((el) => {
        const style = getComputedStyle(el);
        return ['Top', 'Right', 'Bottom', 'Left'].map((side) => parseFloat(style[`border${side}Width`]));
      });
      const at = async (locator) => {
        const { x, y } = await locator.boundingBox();
        return [Math.round(x), Math.round(y)];
      };
      return { frame, places: [await at(month.income), await at(month.remaining), await at(month.limit)] };
    };
    const showState = async (words) => {
      await signedIn.reload();
      await month.goToMonth();
      await expect(month.limitStatus).toContainText(words);
    };

    await api.setSettings({ monthly_income_cents: 150000, monthly_limit_cents: null });
    await month.goToMonth();
    await expect(month.limit).toHaveText('Set limit');
    const first = await figures();
    expect(first.frame, 'the limit figure has a frame with no limit set').toEqual([0, 0, 0, 0]);

    // Within, then exactly at, then over the limit: one account, one step each.
    await api.setSettings({ monthly_income_cents: 150000, monthly_limit_cents: 20000 });
    await api.addExpense({ amount_cents: 5000, category_id: groceries.id });
    await showState('Within limit');
    const within = await figures();

    await api.addExpense({ amount_cents: 15000, category_id: groceries.id });
    await showState('Limit reached');
    const reached = await figures();

    await api.addExpense({ amount_cents: 5000, category_id: groceries.id });
    await showState('Over limit');
    const over = await figures();

    for (const [state, seen] of Object.entries({ within, reached, over })) {
      expect(seen.frame, `the limit figure has a frame when ${state}`).toEqual([0, 0, 0, 0]);
      expect(seen.places, `the figures above moved when ${state}`).toEqual(first.places);
    }
  });

  test('the box fits at 320, 375 and 393 px with the largest amounts', testCase('TC-E2E-085'), async ({ signedIn, api }) => {
    const month = new MonthPage(signedIn);
    const [groceries] = await api.categories();

    const expectFits = async () => {
      for (const width of [320, 375, 393]) {
        await signedIn.setViewportSize({ width, height: 740 });
        const box = await month.limitStatus.boundingBox();
        const head = await month.head.boundingBox();
        const overflow = await month.limitStatus.evaluate((el) => ({
          clipped: el.scrollWidth > el.clientWidth,
          page: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        }));
        expect(overflow.page, `${width} px: the page scrolls sideways`).toBe(0);
        expect(overflow.clipped, `${width} px: the status text is clipped`).toBe(false);
        expect(box.x, `${width} px: the box starts outside the header`).toBeGreaterThanOrEqual(head.x);
        expect(box.x + box.width, `${width} px: the box ends outside the header`).toBeLessThanOrEqual(head.x + head.width);
      }
    };

    // The longest sentence the outline can hold: the largest limit, untouched.
    await api.setSettings({ monthly_income_cents: 100000000, monthly_limit_cents: 100000000 });
    await month.goToMonth();
    await expect(month.limitStatus).toHaveText(`Within limit · ${eur(100000000)} left`);
    await expectFits();

    // The widest red box: a zero limit and ten expenses at the amount ceiling.
    await api.setSettings({ monthly_income_cents: 100000000, monthly_limit_cents: 0 });
    await api.addExpenses(10, { amount_cents: 100000000, category_id: groceries.id });
    await signedIn.reload();
    await month.goToMonth();
    await expect(month.limitStatus).toHaveText(`Over limit by ${eur(1000000000)}`);
    await expectFits();
  });
});

test('support_control: offline expense survives restart and can be restored from its backup', async ({ context, browser, baseURL, request, user }) => {
  const server = await startServer('off');
  const page = await context.newPage();
  try {
    await page.goto(server.baseUrl + '/offline/');
    await expect(page.getByText('Ready for offline use')).toBeVisible();
  } finally { await server.stop(); }
  await page.reload();
  await page.getByLabel('Amount (€)').fill('6.50');
  await page.getByLabel('Date', {exact:true}).fill('2026-01-31');
  await page.getByLabel('Category', {exact:true}).selectOption({label:'Groceries'});
  const save = page.getByRole('button', {name:'Save expense'});
  await page.evaluate(() => {
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function () {
      IDBObjectStore.prototype.put = put;
      this.transaction.abort();
    };
  });
  await save.click();
  await expect(page.getByRole('alert')).toHaveText('The local data could not be saved');
  await expect(page.getByLabel('Amount (€)')).toHaveValue('6.50');
  await expect(page.getByRole('listitem')).toHaveCount(0);
  await save.click();
  await expect(page.getByText('Expense saved on this device')).toBeVisible();
  await page.close();

  const reopened = await context.newPage();
  await reopened.goto(server.baseUrl + '/offline/');
  await reopened.getByLabel('View month').fill('2026-01');
  await expect(reopened.getByRole('listitem')).toHaveCount(1);
  await expect(reopened.getByText(/€6\.50/, {exact:false}).first()).toBeVisible();
  const file = reopened.waitForEvent('download');
  await reopened.getByRole('button', {name:'Download backup'}).click();
  const archive = await readFile(await (await file).path());
  const headers = { Authorization: 'Bearer ' + user.token };
  const upload = await request.post('/api/backup', {
    headers, data: JSON.parse(archive.toString('utf8')),
  });
  expect(upload.status()).toBe(200);
  expect(await upload.json()).toEqual({restored:true, already_restored:false});
  const summary = await request.get('/api/summary?month=2026-01', {headers});
  expect((await summary.json()).total_cents).toBe(650);
  const serverCopy = await request.get('/api/backup', {headers});
  expect(serverCopy.status()).toBe(200);
  const transferred = await serverCopy.body();
  const destination = await browser.newContext();
  try {
    const target = await destination.newPage();
    await target.goto(baseURL + '/offline/');
    const picker = target.getByLabel('Restore into a fresh profile');
    await expect(picker).toBeEnabled();
    await picker.setInputFiles({name:'wallet-test.json',mimeType:'application/json',buffer:transferred});
    await expect(target.getByText('Backup restored on this device')).toBeVisible();
    await picker.setInputFiles({name:'wallet-test.json',mimeType:'application/json',buffer:transferred});
    await expect(target.getByText('This backup was already restored')).toBeVisible();
    await target.getByLabel('View month').fill('2026-01');
    await expect(target.getByRole('listitem')).toHaveCount(1);
    await expect(target.getByRole('listitem')).toHaveText(/2026-01-31.*Groceries/);
  } finally { await destination.close(); }
});

test('support_control: interrupted offline cache update preserves the installed build', async ({ context }) => {
  const root = path.resolve(__dirname, '../../public');
  const assets = new Map([
    ['/offline/', ['offline/index.html', 'text/html']],
    ['/offline/sw.js', ['offline/sw.js', 'text/javascript']],
    ['/offline/offline.js', ['offline/offline.js', 'text/javascript']],
    ['/offline/backup-format.js', ['offline/backup-format.js', 'text/javascript']],
    ['/offline/offline.css', ['offline/offline.css', 'text/css']],
    ['/offline/manifest.json', ['offline/manifest.json', 'application/manifest+json']],
    ['/offline/icon.png', ['offline/icon.png', 'image/png']],
    ['/theme.css', ['theme.css', 'text/css']],
    ['/icon.svg', ['icon.svg', 'image/svg+xml']],
  ]);
  let interrupted = false;
  let unavailable = false;
  let failedAsset = false;
  const server = createServer(async (req, res) => {
    const asset = assets.get(req.url);
    if (!asset || unavailable) return res.writeHead(503).end();
    if (interrupted && req.url === '/offline/offline.js') {
      failedAsset = true;
      return res.writeHead(503).end();
    }
    const [file, type] = asset;
    try {
      let content = await readFile(path.join(root, file));
      if (interrupted && req.url === '/offline/sw.js') {
        content = content.toString().replace(/const version = '[^']+';/, "const version = 'wallet-offline-interrupted-test';");
      }
      res.writeHead(200, {'Content-Type': type, 'Cache-Control': 'no-store'}).end(content);
    } catch { res.writeHead(500).end(); }
  });
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const page = await context.newPage();
  try {
    await page.goto('http://127.0.0.1:' + server.address().port + '/offline/');
    await expect(page.getByText('Ready for offline use')).toBeVisible();
    const cacheNames = () => page.evaluate(() => caches.keys());
    const installedCaches = await cacheNames();
    expect(installedCaches).toHaveLength(1);
    interrupted = true;
    await page.evaluate(async () => {
      const registration = await navigator.serviceWorker.ready;
      await new Promise((resolve, reject) => {
        registration.addEventListener('updatefound', () => {
          const worker = registration.installing;
          if (!worker) return reject(new Error('Missing installing worker'));
          function check() {
            if (worker.state === 'redundant') resolve();
            if (worker.state === 'installed' || worker.state === 'activated') reject(new Error('Incomplete build installed'));
          }
          worker.addEventListener('statechange', check);
          check();
        }, {once: true});
        registration.update().catch(reject);
      });
    });
    expect(failedAsset).toBe(true);
    expect(await cacheNames()).toEqual(installedCaches);
    unavailable = true;
    await page.reload();
    await expect(page.getByRole('button', {name:'Save expense'})).toBeEnabled();
  } finally {
    try {
      await page.close();
    } finally {
      // A discarded cache fetch can leave a keep-alive socket on older Node.
      await new Promise((resolve, reject) => {
        server.close(error => error ? reject(error) : resolve());
        server.closeAllConnections();
      });
    }
  }
});

test('support_control: a large offline profile can grow and restore beyond the portable limit', async ({ page, browser, baseURL }) => {
  const snapshot = {
    format: 'wallet-portable',
    version: 1,
    categories: [],
    settings: { monthly_income_cents: 0, monthly_limit_cents: null },
    expenses: Array.from({ length: 800 }, (_, index) => ({
      id: 'local:' + index,
      category_id: null,
      spent_on: '2026-01-10',
      amount_cents: 100,
      note: 'Synthetic purchase for archive size verification',
    })),
  };
  const input = Buffer.from(JSON.stringify(snapshot));
  expect(input.byteLength).toBeGreaterThan(90 * 1024);
  await page.goto('/offline/');
  const picker = page.getByLabel('Restore into a fresh profile');
  await expect(picker).toBeEnabled();
  await picker.setInputFiles({ name: 'large.json', mimeType: 'application/json', buffer: input });
  await expect(page.getByText('Backup restored on this device')).toBeVisible();
  await page.getByLabel('Amount (€)').fill('6.50');
  await page.getByLabel('Date', { exact: true }).fill('2026-01-31');
  await page.getByRole('button', { name: 'Save expense' }).click();
  await expect(page.getByText('Expense saved on this device')).toBeVisible();
  const pending = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download backup' }).click();
  const file = await pending;
  expect(file.suggestedFilename()).toBe('wallet-offline-v1.json');
  const bytes = await readFile(await file.path());
  const exported = JSON.parse(bytes.toString('utf8'));
  expect(exported.expenses).toHaveLength(801);
  expect(exported.expenses.reduce((sum, row) => sum + row.amount_cents, 0)).toBe(80650);

  const destination = await browser.newContext();
  try {
    const restored = await destination.newPage();
    await restored.goto(baseURL + '/offline/');
    const restore = restored.getByLabel('Restore into a fresh profile');
    await expect(restore).toBeEnabled();
    await restore.setInputFiles({ name: file.suggestedFilename(), mimeType: 'application/json', buffer: bytes });
    await expect(restored.getByText('Backup restored on this device')).toBeVisible();
    await restored.reload();
    await expect(restore).toBeEnabled();
    await restored.getByLabel('View month').fill('2026-01');
    await expect(restored.getByRole('listitem')).toHaveCount(801);
    const total = await restored.evaluate(() => new Intl.NumberFormat(navigator.language, {
      style: 'currency', currency: 'EUR',
    }).format(806.5));
    await expect(restored.getByText(total, { exact: true })).toBeVisible();
  } finally {
    await destination.close();
  }
});

test('support_control: local receipt review reads a printed total and only saves on confirmation', async ({ signedIn, request, user }) => {
  const page = signedIn;
  test.slow(); // Three sequential OCR workers share this scenario.
  // Render each slip independently and pass the PNG through the real local OCR worker.
  async function reviewPhoto(lines, shop, date, amount) {
    const photo = await page.evaluate(text => {
      const canvas = document.createElement('canvas');
      canvas.width = 750;
      canvas.height = 70 * (text.length + 1);
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = 'white';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.font = 'bold 42px Arial';
      ctx.fillStyle = 'black';
      text.forEach((line, i) => ctx.fillText(line, 50, 70 + 70 * i));
      return canvas.toDataURL('image/png').split(',')[1];
    }, lines);
    await upload.setInputFiles({ name: 'sample.png', mimeType: 'image/png', buffer: Buffer.from(photo, 'base64') });
    await dialog.getByRole('button', { name: 'Review receipt' }).click({ timeout: 20000 });
    await expect(dialog.getByLabel('Amount (€)')).toHaveValue(amount);
    await expect(dialog.getByLabel('Date', { exact: true })).toHaveValue(date);
    await expect(dialog.getByLabel('Description')).toHaveValue(shop);
    expect(imports).toEqual([]);
  }

  const upload = page.getByLabel('Choose receipt photo');
  const dialog = page.getByRole('dialog', { name: 'Import expenses' });
  const expenseCount = async () => (await (await request.get('/api/summary?month=2025-03', {
    headers: { Authorization: 'Bearer ' + user.token },
  })).json()).total_cents;
  const imports = [];
  page.on('request', req => {
    if (req.method() === 'POST') imports.push([new URL(req.url()).pathname, req.postData()?.length]);
  });
  await page.getByRole('button', { name: 'CSV & receipts' }).click();
  await test.step('Clear Slovak total and local date', async () => {
    await reviewPhoto(['MESTO MARKET', '13.03.2025', 'CELKOM  8,40 EUR'], 'MESTO MARKET', '2025-03-13', '8.40');
    await dialog.getByRole('button', { name: 'Start over' }).click();
  });
  await test.step('Conflicting totals require a manual amount', async () => {
    await reviewPhoto(['MINI MARKET', '2025-03-15', 'SPOLU  6.50 EUR', 'CELKOM  9.50 EUR'],
      'MINI MARKET', '2025-03-15', '');
    await dialog.getByRole('combobox', { name: 'Category' }).selectOption({ label: 'Groceries' });
    await dialog.getByRole('button', { name: 'Preview selected' }).click();
    await expect(dialog.getByRole('alert')).toContainText('positive amount');
    expect(imports).toEqual([]);
    await dialog.getByRole('button', { name: 'Start over' }).click();
  });
  await test.step('SPOLU takes precedence over DPH, cash and change', async () => {
    await reviewPhoto(['GREEN MARKET', '2025-03-14', 'DPH  2.00', 'SPOLU EUR  12.50', 'HOTOVOST  20.00', 'VYDAVOK  7.50'],
      'GREEN MARKET', '2025-03-14', '12.50');
  });
  await dialog.getByRole('combobox', { name: 'Category' }).selectOption({ label: 'Groceries' });
  await dialog.getByRole('button', { name: 'Preview selected' }).click();
  await expect(dialog.getByRole('heading', { name: 'Review before saving' })).toBeVisible();
  expect(await expenseCount()).toBe(0);
  await dialog.getByRole('button', { name: 'Confirm import' }).click();
  await expect(dialog).toBeHidden();
  expect(imports.map(r => r[0])).toEqual(['/api/imports/preview', '/api/imports/confirm']);
  expect(imports.every(r => r[1] < 1024)).toBe(true);
  expect(await expenseCount()).toBe(1250);
});

test('support_control: overlapping statements reconcile before an explicit duplicate decision', async ({ signedIn, request, user }) => {
  const page = signedIn;
  const dialog = page.getByRole('dialog', { name: 'Import expenses' });
  const confirm = dialog.getByRole('button', { name: 'Confirm import' });
  const breakdown = dialog.getByRole('region', { name: 'Statement breakdown' });
  const amount = label => breakdown.getByLabel(label, { exact: true });
  const original = '2025-03-14;Market;-80,00;EUR;market-1';

  async function preview(name, rows) {
    await page.getByRole('button', { name: 'CSV & receipts' }).click();
    await dialog.getByLabel('Choose CSV file').setInputFiles({
      name, mimeType: 'text/csv',
      buffer: Buffer.from(['date;description;amount;currency;id', ...rows].join('\n')),
    });
    await dialog.getByLabel('Default category').selectOption({ label: 'Groceries' });
    await dialog.getByRole('button', { name: 'Show entries' }).click();
    for (let line = 2; line <= rows.length + 1; line++) {
      await dialog.getByRole('checkbox', { name: 'Line ' + line + ' ·' }).check();
    }
    await dialog.getByRole('button', { name: 'Preview selected' }).click();
    await expect(breakdown).toBeVisible();
  }

  async function savedAmounts() {
    const response = await request.get('/api/transactions?from=2025-03-01&to=2025-03-31', {
      headers: { Authorization: 'Bearer ' + user.token },
    });
    expect(response.status()).toBe(200);
    return (await response.json()).items.map(item => item.amount_cents).sort((a, b) => a - b);
  }

  await preview('first.csv', [original, '2025-03-14;Coffee;-5,00;EUR;coffee-1']);
  await confirm.click();
  await expect(dialog).toBeHidden();

  // An identical bank ID is a replay. A second coffee with its own ID needs a decision.
  await preview('overlap.csv', [original, '2025-03-15;Shop;-35,00;EUR;shop-1', '2025-03-14;Coffee;-5,00;EUR;coffee-2']);
  await expect(amount('Valid debits')).toContainText(eurWithin(12000));
  await expect(amount('Already imported')).toContainText(eurWithin(8000));
  await expect(amount('Ready to import')).toContainText(eurWithin(3500));
  await expect(amount('Needs review')).toContainText(eurWithin(500));
  await expect(amount('Not selected')).toContainText(eurWithin(0));
  await expect(dialog.getByText('1 to import · €35.00')).toBeVisible();

  await dialog.getByRole('checkbox', { name: /Possible duplicate/ }).check();
  await expect(amount('Ready to import')).toContainText(eurWithin(4000));
  await expect(amount('Needs review')).toContainText(eurWithin(0));
  await expect(dialog.getByText('2 to import · €40.00')).toBeVisible();
  expect(await savedAmounts()).toEqual([500, 8000]);
  const submissions = [];
  await page.route('**/api/imports/confirm', async route => {
    submissions.push(route.request().postData());
    const response = await route.fetch();
    expect(response.ok()).toBe(true);
    if (submissions.length === 1) return route.abort('failed');
    await route.fulfill({ response });
  });
  await confirm.click();
  await expect(dialog.getByRole('alert')).toContainText('Result unknown');
  await expect(dialog.getByRole('button', { name: 'Edit selection' })).toBeDisabled();
  expect(await savedAmounts()).toEqual([500, 500, 3500, 8000]);
  await dialog.getByRole('button', { name: 'Retry confirmation' }).click();
  await expect(dialog).toBeHidden();
  expect(submissions).toHaveLength(2);
  expect(submissions[1]).toBe(submissions[0]);
  expect(await savedAmounts()).toEqual([500, 500, 3500, 8000]);

  await preview('replay.csv', [original]);
  await expect(amount('Already imported')).toContainText(eurWithin(8000));
  await expect(confirm).toBeDisabled();
  await dialog.getByRole('button', { name: 'Cancel' }).click();
});

test('support_control: statement edits preserve original totals and leave unselected debits unchecked', async ({ signedIn }) => {
  const page = signedIn;
  await page.setViewportSize({ width: 320, height: 640 });
  await page.getByRole('button', { name: 'CSV & receipts' }).click();
  const dialog = page.getByRole('dialog', { name: 'Import expenses' });
  await dialog.getByLabel('Choose CSV file').setInputFiles({
    name: 'partial.csv', mimeType: 'text/csv',
    buffer: Buffer.from([
      'date;description;amount;currency;id',
      '2025-03-16;Coffee;-5,00;EUR;coffee-3',
      '2025-03-17;Shop;-35,00;EUR;shop-2',
      '2025-03-18;Refund;10,00;EUR;refund-1',
    ].join('\n')),
  });
  await dialog.getByLabel('Default category').selectOption({ label: 'Groceries' });
  await dialog.getByRole('button', { name: 'Show entries' }).click();
  await dialog.getByRole('checkbox', { name: /Line 2/ }).check();
  await dialog.getByLabel('Amount (€)').fill('4.99');
  const preview = dialog.getByRole('button', { name: 'Preview selected' });
  await preview.focus();
  await preview.press('Enter');
  const heading = dialog.getByRole('heading', { name: 'Review before saving' });
  await expect(heading).toBeFocused();
  const breakdown = dialog.getByRole('region', { name: 'Statement breakdown' });
  await expect(breakdown.getByLabel('Valid debits', { exact: true })).toContainText(eurWithin(4000));
  await expect(breakdown.getByLabel('Not selected', { exact: true })).toContainText(eurWithin(3500));
  await expect(breakdown.getByLabel('Ready to import', { exact: true })).toContainText(eurWithin(500));
  await expect(breakdown).toContainText('Skipped rows outside this total: 1');
  await expect(breakdown).toContainText('Amounts edited: 1');
  await expect(dialog.getByText('1 to import · €4.99')).toBeVisible();
  expect(await dialog.evaluate(node => node.scrollWidth <= node.clientWidth)).toBe(true);
  await dialog.getByRole('button', { name: 'Edit selection' }).click();
  await expect(dialog.getByLabel('Amount (€)')).toHaveValue('4.99');
  await dialog.getByRole('button', { name: 'Cancel' }).click();
});

test('support_control: a lost savings reply can be replayed as one contribution', async ({ signedIn, request, user }) => {
  const page = signedIn;
  const headers = { Authorization: 'Bearer ' + user.token };
  const id = '7760021c-ed6d-46c8-a0d4-0c3e6ee6be27';
  expect((await request.post('/api/goals', {
    headers, data: { id, name: 'Bicycle fund', target_cents: 50000, due_on: null },
  })).status()).toBe(200);
  const submissions = [];
  await page.route('**/api/goals/' + id + '/entries', async route => {
    submissions.push(route.request().postDataJSON());
    const response = await route.fetch();
    expect(response.ok()).toBe(true);
    if (submissions.length === 1) return route.abort('failed');
    await route.fulfill({ response });
  });
  await page.getByRole('button', { name: 'Month', exact: true }).click();
  await page.getByText('Savings goals · 1 active').click();
  const entry = page.getByRole('form', { name: 'Change savings for Bicycle fund' });
  await entry.getByRole('textbox', { name: 'Amount (€)' }).fill('25');
  const save = entry.getByRole('button', { name: 'Record change' });
  await save.click();
  await expect(page.getByText(/Save unconfirmed/)).toBeVisible();
  await save.click();
  await expect(page.getByText('Savings updated', { exact: true })).toBeVisible();
  expect(submissions).toHaveLength(2);
  expect(submissions[1]).toEqual(submissions[0]);
  const response = await request.get('/api/goals', { headers });
  expect(response.status()).toBe(200);
  expect((await response.json()).goals[0].entries.map(e => e.amount_cents)).toEqual([2500]);
});

test('support_control: a refund updates the expense and current spending', async ({ signedIn, api }) => {
  const page = signedIn;
  const month = new MonthPage(page);
  const expense = await api.addExpense({ amount_cents: 10000, note: 'Refunded purchase' });
  await month.goToMonth();
  await month.editButton(expense.id).click();
  const dialog = page.getByRole('dialog', { name: 'Edit expense' });
  await dialog.getByLabel('Total refunded (€)').fill('30,00');
  await dialog.getByRole('button', { name: 'Save' }).click();
  await expect(dialog).toBeHidden();
  await expect(month.total).toHaveText(eurPattern(7000));
  await expect(month.row(expense.id)).toContainText('Refunded €30.00');
  expect((await api.summary()).total_cents).toBe(7000);
});
