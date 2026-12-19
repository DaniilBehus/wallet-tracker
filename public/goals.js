'use strict';

window.WalletGoals = (() => {
  let api, formatMoney, toastOk, toastErr, root;
  let revision = 0;
  let saving = false;
  let current = null;

  function element(tag, text, className) {
    const node = document.createElement(tag);
    if (text !== undefined) node.textContent = text;
    if (className) node.className = className;
    return node;
  }

  function button(label, action) {
    const node = element('button', label, action ? 'btn' : 'btn btn--primary');
    node.type = action ? 'button' : 'submit';
    if (action) node.addEventListener('click', action);
    return node;
  }

  function field(form, label, options) {
    const wrapper = element('label', label);
    const input = Object.assign(element('input'), options);
    wrapper.append(input);
    form.append(wrapper);
    return input;
  }

  function panel(title, contents) {
    const details = element('details');
    details.append(element('summary', title), contents);
    return details;
  }

  function cents(input) {
    const match = /^(\d{1,7})(?:[,.](\d{1,2}))?$/.exec(input.value.trim());
    const amount = match && Number(match[1]) * 100 + Number((match[2] || '').padEnd(2, '0'));
    if (!amount || amount > 100000000) {
      input.focus();
      toastErr('Enter €0.01 to €1,000,000 with up to two decimals.');
      return null;
    }
    return amount;
  }

  async function save(path, body, notice, focusId, method = 'POST') {
    if (saving) return;
    saving = true;
    const run = ++revision;
    const controls = [...root.querySelectorAll('input,button,select')].filter(node => !node.disabled);
    controls.forEach(node => { node.disabled = true; });
    try {
      const archive = await api('/goals' + path, { method, body });
      if (run !== revision) return;
      render(archive, true);
      const target = focusId && document.getElementById('goal-' + focusId);
      (target || root.querySelector('summary')).focus();
      toastOk(notice);
    } catch (error) {
      if (run !== revision || error.stale) return;
      if (path === '/restore') toastErr('Check your goals backup and restore only to an empty list.', error);
      else if (error.status === 400) toastErr('Check the amount, date and 90 KiB savings limit.', error);
      else if (error.status === 409) toastErr('This goal changed. Reload your goals before trying again.', error);
      else toastErr('Save unconfirmed. Retry the same form or reload to check.', error);
    } finally {
      if (run === revision) {
        saving = false;
        controls.forEach(node => { node.disabled = false; });
      }
    }
  }

  // Reuse the same ID while the response is uncertain. After a reload, the
  // ledger is fetched again before a new form is offered.
  function createForm() {
    const form = element('form', undefined, 'goals-form');
    const title = field(form, 'Goal name', { required: true, maxLength: 60, placeholder: 'Emergency fund' });
    const target = field(form, 'Target (€)', { required: true, inputMode: 'decimal', placeholder: '500.00' });
    const due = field(form, 'Target date (optional)', { type: 'date', min: '0001-01-01', max: '9999-12-31' });
    form.append(button('Create goal'));
    let id;
    form.addEventListener('submit', event => {
      event.preventDefault();
      if (!title.value.trim()) { title.focus(); return; }
      const amount = cents(target);
      if (!amount) return;
      id ||= crypto.randomUUID();
      save('', { id, name: title.value.trim(), target_cents: amount, due_on: due.value || null }, 'Goal created', id);
    });
    return panel('New savings goal', form);
  }

  function entryForm(goal, saved) {
    const form = element('form', undefined, 'goals-form');
    form.setAttribute('aria-label', 'Change savings for ' + goal.name);
    const mode = element('select');
    mode.append(new Option('Add savings', 'add'), new Option('Subtract savings', 'subtract'));
    const label = element('label', 'Change');
    label.append(mode);
    form.append(label);
    const value = field(form, 'Amount (€)', { required: true, inputMode: 'decimal', placeholder: '25.00' });
    form.append(button('Record change'));
    let id;
    form.addEventListener('submit', event => {
      event.preventDefault();
      const amount = cents(value);
      if (!amount) return;
      const change = mode.value === 'add' ? amount : -amount;
      if (change < -saved) {
        value.focus();
        toastErr('You can only subtract up to the amount saved.');
        return;
      }
      id ||= crypto.randomUUID();
      save('/' + goal.id + '/entries', { id, amount_cents: change }, 'Savings updated', goal.id);
    });
    return form;
  }

  function card(goal) {
    const article = element('article', undefined, 'goals-item');
    const heading = element('h3', goal.name);
    heading.id = 'goal-' + goal.id;
    heading.tabIndex = -1;
    article.setAttribute('aria-labelledby', heading.id);
    const target = goal.target_cents;
    const saved = goal.entries.reduce((sum, entry) => sum + entry.amount_cents, 0);
    const progress = element('progress');
    progress.max = target;
    progress.value = Math.min(target, saved);
    progress.setAttribute('aria-label', goal.name + ' savings progress');
    const status = saved >= target ? 'Goal reached' : formatMoney(target - saved) + ' left';
    const line = element('p', formatMoney(saved) + ' saved of ' + formatMoney(target));
    const badge = element('strong', status);
    article.append(heading, line, progress, badge);
    if (goal.due_on) article.append(element('span', 'Target date ' + goal.due_on));
    if (!goal.archived) article.append(entryForm(goal, saved));
    const actions = element('div', undefined, 'goals-actions');
    const action = goal.archived ? 'Reopen' : 'Archive';
    actions.append(button(action, () => save('/' + goal.id, { archived: !goal.archived },
      goal.archived ? 'Goal reopened' : 'Goal archived', goal.archived ? goal.id : null, 'PATCH')));
    if (goal.entries.length) {
      const log = element('ol');
      for (const entry of goal.entries.slice().reverse()) {
        const amount = (entry.amount_cents > 0 ? '+' : '') + formatMoney(entry.amount_cents);
        log.append(element('li', entry.on + ' · ' + amount));
      }
      actions.append(panel('History (' + goal.entries.length + ')', log));
    }
    article.append(actions);
    return article;
  }

  function backup(archive) {
    const tools = element('div', undefined, 'goals-tools');
    tools.append(element('p', 'The regular expense backup excludes goals. This separate file includes all goals and their history. Keep it private. Limit 90 KiB.'));
    if (archive.goals.length) {
      tools.append(button('Download goals backup', () => {
        const file = new Blob([JSON.stringify(archive)], { type: 'application/json' });
        const link = element('a');
        link.href = URL.createObjectURL(file);
        link.download = 'wallet-goals-v1.json';
        link.click();
        setTimeout(() => URL.revokeObjectURL(link.href), 30000);
      }));
      tools.append(element('p', 'Restore is available only with an empty goals list.'));
    } else {
      const form = element('form', undefined, 'goals-form');
      const file = field(form, 'Goals backup', { type: 'file', required: true, accept: '.json,application/json' });
      form.append(button('Restore goals'));
      form.addEventListener('submit', async event => {
        event.preventDefault();
        const run = revision;
        const selected = file.files[0];
        if (!selected || selected.size > 90 * 1024) return toastErr('Choose a goals backup up to 90 KiB.');
        try {
          const data = JSON.parse(await selected.text());
          if (run !== revision || file.files[0] !== selected) return;
          if (data?.format !== 'wallet-goals-v1' || !Array.isArray(data.goals)) throw new Error();
          save('/restore', data, 'Goals restored');
        } catch {
          if (run === revision) toastErr('Choose a valid Wallet goals backup.');
        }
      });
      tools.append(form);
    }
    return panel('Back up or restore goals', tools);
  }

  function render(archive, open) {
    current = archive;
    const active = archive.goals.filter(goal => !goal.archived);
    const archived = archive.goals.filter(goal => goal.archived);
    const list = element('div', undefined, 'goals-list');
    list.append(element('p', 'Savings are tracked separately from expenses and your forecast. All dates are shown.'), createForm());
    for (const goal of active) list.append(card(goal));
    if (archived.length) {
      const group = element('div', undefined, 'goals-list');
      for (const goal of archived) group.append(card(goal));
      list.append(panel('Archived goals (' + archived.length + ')', group));
    }
    list.append(backup(archive));
    const details = panel('Savings goals · ' + active.length + ' active', list);
    details.open = open;
    root.replaceChildren(details);
  }

  async function refresh() {
    if (saving) return;
    const run = ++revision;
    try {
      const archive = await api('/goals');
      if (run !== revision || JSON.stringify(current) === JSON.stringify(archive)) return;
      render(archive, !!root.firstElementChild?.open);
    } catch (error) {
      if (run !== revision || error.stale) return;
      current = null;
      root.replaceChildren(button('Reload savings goals', refresh));
    }
  }

  function reset() {
    revision++;
    saving = false;
    current = null;
    root.replaceChildren();
  }

  function init(helpers) {
    ({ api, formatMoney, toastOk, toastErr } = helpers);
    root = document.getElementById('wallet-goals');
  }

  return { init, refresh, reset };
})();
