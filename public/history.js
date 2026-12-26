(() => {
  'use strict';

  const months = ['January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December'];
  const label = month => months[Number(month.slice(5)) - 1] + ' ' + month.slice(0, 4);

  function node(tag, className = '', text) {
    const element = document.createElement(tag);
    if (className) element.className = className;
    if (text !== undefined) element.textContent = text;
    return element;
  }

  function button(text, accessibleName, handler) {
    const element = node('button', '', text);
    element.type = 'button';
    element.setAttribute('aria-label', accessibleName);
    element.addEventListener('click', handler);
    return element;
  }

  function disclosure(text, open) {
    const panel = node('details');
    panel.open = open;
    panel.append(node('summary', '', text));
    return panel;
  }

  function pair(name, value) {
    const row = node('div', 'trend-pair');
    row.append(node('span', '', name), node('strong', '', value));
    return row;
  }

  function nextMonth(month) {
    const n = Number(month.slice(5));
    return n === 12 ? String(Number(month.slice(0, 4)) + 1).padStart(4, '0') + '-01'
      : month.slice(0, 5) + String(n + 1).padStart(2, '0');
  }

  function render(summary, { formatMoney, onMonth, onCategory }) {
    const root = document.getElementById('history');
    if (!summary.history?.length) { root.replaceChildren(); return; }
    const { history, month, current_month: current } = summary;
    const previous = history.at(-2);
    const selected = history.at(-1);
    const focused = root.contains(document.activeElement) ? document.activeElement.dataset.move : null;
    const expanded = root.dataset.month === month && root.querySelector('details')?.open;
    const card = node('section', 'trend-card');
    card.setAttribute('aria-label', 'Spending history');
    const move = target => onMonth(target === current ? null : target);
    const navigation = node('div', 'trend-navigation');
    const back = button('‹', 'Previous month', () => move(previous.month));
    const forward = button('›', 'Next month', () => move(nextMonth(month)));
    back.disabled = !previous;
    back.dataset.move = 'back';
    forward.disabled = month >= current;
    forward.dataset.move = 'forward';
    const title = node('h2', '', label(month));
    title.setAttribute('aria-live', 'polite');
    title.tabIndex = -1;
    navigation.append(back, title, forward);
    card.append(navigation);
    if (month !== current) {
      const row = pair('Spent', formatMoney(selected.total_cents));
      const reset = button('This month', 'This month', () => move(current));
      reset.className = 'trend-reset';
      reset.dataset.move = 'reset';
      card.append(row);
      if (selected.budget) {
        const { monthly_income_cents: income, monthly_limit_cents: limit } = selected.budget;
        card.append(pair('Planned income', formatMoney(income)),
          pair('Spending limit', limit === null ? 'No limit set' : formatMoney(limit)),
          pair('Income after recorded expenses', formatMoney(income - selected.total_cents)));
      } else {
        card.append(node('p', 'trend-note', 'Budget history is unavailable for this month.'));
      }
      card.append(reset);
    }

    if (previous) {
      const diff = selected.total_cents - previous.total_cents;
      const comparison = node('p', 'trend-note',
        (diff === 0 ? 'Unchanged' : formatMoney(Math.abs(diff)) + (diff > 0 ? ' more' : ' less')) +
        ' than ' + label(previous.month) + (month === current ? ' · current month in progress' : ''));
      comparison.dataset.testid = 'history-comparison';
      card.append(comparison);
    }
    const chart = node('ol', 'trend-chart');
    chart.setAttribute('aria-label', 'Monthly spending in euros');
    const peak = Math.max(1, ...history.map(item => item.total_cents));
    for (const item of history) {
      const bar = node('li');
      const name = label(item.month);
      const short = node('span', '', name.slice(0, 3));
      const total = node('span', 'trend-total', formatMoney(item.total_cents));
      const track = node('div', 'trend-track');
      const fill = node('div', 'trend-fill');
      fill.style.width = (100 * item.total_cents / peak) + '%';
      track.setAttribute('aria-hidden', 'true');
      track.append(fill);
      short.setAttribute('aria-hidden', 'true');
      const accessible = node('span', 'trend-sr', name);
      if (item.month === month) bar.setAttribute('aria-current', 'date');
      bar.append(short, accessible, track, total);
      chart.append(bar);
    }
    card.append(chart);
    if (selected.by_category.length) {
      const categories = disclosure('Filter by category', month !== current || expanded);
      for (const row of selected.by_category) {
        const name = row.name ?? 'Uncategorised';
        const control = button('', 'Filter by ' + name, () => onCategory(row.category_id));
        control.className = 'trend-pair';
        control.append(node('span', '', name), node('strong', '', formatMoney(row.total_cents)));
        categories.append(control);
      }
      card.append(categories);
    }
    root.dataset.month = month;
    root.replaceChildren(card);
    if (focused) {
      const candidate = focused === 'forward' ? forward : focused === 'back' ? back : title;
      (candidate.disabled ? title : candidate).focus({ preventScroll: true });
    }
  }

  function forecast(summary, formatMoney) {
    const root = document.getElementById('forecast');
    const data = summary?.forecast;
    if (!data) { root.replaceChildren(); return; }
    const card = node('section', 'trend-card');
    const title = node('h2', '', 'Month-end estimate');
    const amount = node('strong', 'trend-projected', formatMoney(data.projected_cents));
    amount.dataset.testid = 'forecast-projected';
    if (data.projected_cents < 0) amount.classList.add('trend-negative');
    const total = node('div', 'trend-pair');
    total.append(title, amount);
    card.append(total, node('p', 'trend-note', formatMoney(summary.income_cents) + ' income − ' +
      formatMoney(summary.total_cents) + ' spent − ' + formatMoney(data.reserved_cents) + ' reserved'));
    const attention = data.items.filter(item => item.status === 'overdue' ||
      item.status === 'uncertain' || item.prior_unmatched > 0);
    if (attention.length) {
      card.append(node('p', 'trend-note trend-negative',
        'Review overdue or unmatched periods below. They are excluded from the estimate.'));
    }
    if (data.items.length) {
      const detail = disclosure('Payment breakdown', root.querySelector('details')?.open ?? attention.length > 0);
      const names = { reserved: 'Reserved', paid: 'Paid', overdue: 'Overdue', uncertain: 'Payment history incomplete' };
      for (const item of data.items) {
        const line = node('div', 'trend-payment');
        const status = names[item.status] + ' · due ' + item.due_on;
        // A paid schedule may have been repriced after Pay. Its current
        // amount is not evidence of the original expense.
        line.append(pair(item.name, item.status === 'paid' ? 'Paid' : formatMoney(item.amount_cents)),
          node('p', 'trend-note', item.status === 'paid' ? 'Scheduled for ' + item.due_on : status));
        if (item.prior_unmatched) {
          line.append(node('p', 'trend-note trend-negative',
            'Earlier periods without a matching payment: ' + item.prior_unmatched));
        }
        detail.append(line);
      }
      detail.append(node('p', 'trend-note',
        'Pay covers the original payment month. Only unpaid amounts due today through month-end are reserved.'));
      card.append(detail);
    }
    root.replaceChildren(card);
  }

  window.WalletHistory = { render, forecast };
})();
