'use strict';

// Only reviewed fields leave the browser. File contents, headings and bank IDs
// are never posted. The same row keeps its retry key across edits and retries.
(function () {
  const maxBytes = 512 * 1024;
  const maxRows = 500;
  const maxBatch = 50;
  const csv = 'statement-csv-v1';
  const receipt = 'receipt-v1';

  function parse(text, delimiter) {
    if (text.includes('\0')) throw Error('Open a UTF-8 CSV without binary data.');
    const lines = [];
    let line = 1, start = 1, values = [], field = '', quoted = false, closed = false;
    function finishField() {
      if (values.length >= 80) throw Error('Over 80 columns at line ' + start + '.');
      values.push(field.trim());
      field = '';
      closed = false;
    }
    function finishRow() {
      finishField();
      if (values.some(Boolean)) lines.push({ line: start, values });
      if (lines.length > maxRows + 1) throw Error('Split the file into parts of up to 500 records.');
      values = [];
      start = line + 1;
    }
    text = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (quoted) {
        if (ch !== '"') field += ch;
        else if (text[i + 1] === '"') { field += '"'; i++; }
        else { quoted = false; closed = true; }
      } else if (ch === delimiter) finishField();
      else if (ch === '\n') finishRow();
      else if (ch === '"' && !field && !closed) quoted = true;
      else if (ch === '"' || (closed && ch.trim())) throw Error('Check quotes or separator at line ' + start + '.');
      else field += ch;
      if (ch === '\n') line++;
    }
    if (quoted) throw Error('Unclosed quote at line ' + start + '.');
    finishRow();
    if (lines.length < 2 || lines[0].values.length < 4) {
      throw Error('Check the separator. Include a header and at least one entry with four columns.');
    }
    return lines;
  }

  function cents(input) {
    if (!/^\d+(?:[.,]\d{1,2})?$/.test(input)) return null;
    const [whole, fraction = ''] = input.split(/[.,]/);
    const value = Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
    return value > 0 && value <= 100000000 ? value : null;
  }

  function date(input, format = 'iso') {
    const iso = format === 'iso' ? input : input.replace(/^(\d{2})\.(\d{2})\.(\d{4})$/, '$3-$2-$1');
    if (format !== 'iso' && iso === input) return null;
    if (!/^\d{4}-\d\d-\d\d$/.test(iso)) return null;
    const [y, m, d] = iso.split('-').map(Number);
    const leap = y % 4 === 0 && (y % 100 !== 0 || y % 400 === 0);
    const days = [0, 31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
    return y && d > 0 && d <= days[m] ? iso : null;
  }

  function statement(lines, columns, format) {
    const mapped = Object.values(columns).filter(i => i !== -1);
    if (new Set(mapped).size !== mapped.length || ['date', 'description', 'amount', 'currency'].some(k => columns[k] < 0)) {
      throw Error('Map each required field to a different column.');
    }
    return lines.slice(1).map(({ line, values }) => {
      if (values.length !== lines[0].values.length) return { line, error: 'Column count differs from header' };
      if (values[columns.currency].toUpperCase() !== 'EUR') return { line, error: 'Only EUR is supported' };
      const amount = values[columns.amount];
      if (/^\+?\d+(?:[.,]\d{1,2})?$/.test(amount)) return { line, error: 'Credit, refund or zero (only negative debits)' };
      const value = amount.startsWith('-') && cents(amount.slice(1));
      if (!value) return { line, error: 'Invalid debit. Use -12.34 or -12,34 without thousands separators' };
      const day = date(values[columns.date], format);
      if (!day) return { line, error: 'Invalid date for the selected format' };
      const note = values[columns.description];
      if (note.length > 160) return { line, error: 'Description exceeds 160 characters' };
      return { line, spent_on: day, amount_cents: value, note, bankId: values[columns.id] || '' };
    });
  }

  async function digest(value) {
    const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
    return Array.from(new Uint8Array(bytes), x => x.toString(16).padStart(2, '0')).join('');
  }

  if (typeof module !== 'undefined') {
    module.exports = { parse, statement, digest };
    return;
  }

  function element(tag, props = {}, ...children) {
    const node = Object.assign(document.createElement(tag), props);
    node.append(...children);
    return node;
  }
  function button(label, action, primary = false) {
    const node = element('button', { type: 'button', className: 'btn' + (primary ? ' btn--primary' : '') }, label);
    node.addEventListener('click', action);
    return node;
  }
  function field(label, node) {
    return element('label', { className: 'field' }, element('span', { className: 'field__label' }, label), node);
  }
  function select(options) {
    return element('select', {}, ...options.map(([value, name]) => new Option(name, value)));
  }
  const group = (...nodes) => element('div', { className: 'wi-group' }, ...nodes);
  const hint = text => element('p', { className: 'wi-hint' }, text);
  const check = (node, text) => element('label', { className: 'wi-check' }, node, text);
  let reset = () => {};

  function init({ api, getCategories, formatMoney, toastOk, onSaved }) {
    const trigger = button('CSV & receipts', () => dialog.showModal());
    trigger.className = 'import-open';
    trigger.setAttribute('aria-haspopup', 'dialog');
    document.getElementById('wallet-imports').replaceChildren(trigger);
    const dialog = element('dialog', { id: 'wallet-import-dialog' });
    dialog.setAttribute('aria-labelledby', 'wi-title');
    const cancel = button('Cancel', () => reset());
    const header = element('div', { className: 'wi-head' }, element('h2', { id: 'wi-title' }, 'Import expenses'), cancel);
    const input = element('input', { type: 'file', accept: '.csv,text/csv' });
    const delimiter = select([[';', 'Semicolon'], [',', 'Comma'], ['\t', 'Tab']]);
    const format = select([['iso', 'YYYY-MM-DD'], ['local', 'DD.MM.YYYY']]);
    const mapping = element('div');
    const receiptArea = element('div');
    const sourcePanel = element('div', { className: 'wi-panel' }, receiptArea,
      element('h3', {}, 'Bank statement'),
      hint('UTF-8 CSV with a header, up to 512 KiB and 500 entries. Negative EUR debits only. Files stay on this device. Only selected fields go to Wallet for preview.'),
      group(field('Separator', delimiter), field('Date format', format)),
      field('Choose CSV file', input), mapping);
    const editor = element('div', { hidden: true });
    const review = element('div', { hidden: true });
    const error = element('p', { className: 'wi-error', hidden: true, tabIndex: -1 });
    error.setAttribute('role', 'alert');
    dialog.append(header, error, sourcePanel, editor, review);
    document.body.append(dialog);

    let generation = 0, pending = false;
    function clearError() { error.hidden = true; error.textContent = ''; }
    function fail(message) {
      error.textContent = message;
      error.hidden = false;
      error.focus();
    }
    function show(panel) {
      clearError();
      for (const page of [sourcePanel, editor, review]) page.hidden = page !== panel;
      dialog.scrollTop = 0;
      const title = panel.querySelector('h3');
      if (title) { title.tabIndex = -1; title.focus({ preventScroll: true }); }
    }
    function saving(busy) {
      pending = busy;
      cancel.disabled = busy;
      review.inert = busy;
    }
    function clear() {
      generation++;
      saving(false);
      editor.inert = false;
      input.value = '';
      mapping.replaceChildren();
      review.replaceChildren();
      editor.replaceChildren();
      window.WalletReceipt?.reset?.();
      show(sourcePanel);
    }
    reset = () => {
      if (dialog.open) dialog.close();
      clear();
    };
    dialog.addEventListener('cancel', event => {
      event.preventDefault();
      if (!pending) reset();
    });

    function categorySelect() {
      return select([['', 'Choose category'], ...getCategories().map(c => [c.name, c.name])]);
    }

    async function readCSV() {
      const current = ++generation;
      clearError();
      mapping.replaceChildren();
      const file = input.files[0];
      if (!file) return;
      if (file.size > maxBytes) return fail('Choose a CSV of 512 KiB or less.');
      try {
        const bytes = await file.arrayBuffer();
        if (generation !== current) return;
        const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
        const lines = parse(text, delimiter.value);
        const names = lines[0].values;
        const labels = [['date', 'Date'], ['description', 'Description'], ['amount', 'Amount'], ['currency', 'Currency'], ['id', 'ID (optional)']];
        const columns = group();
        const fields = {};
        for (const [key, label] of labels) {
          const fieldSelect = select([[-1, key === 'id' ? 'No ID' : 'Choose column'],
            ...names.map((name, i) => [i, (i + 1) + '. ' + name])]);
          fieldSelect.value = String(names.findIndex(n => n.toLowerCase() === key));
          columns.append(field(label, fieldSelect));
          fields[key] = fieldSelect;
        }
        const category = categorySelect();
        const next = button('Show entries', async () => {
          next.disabled = true;
          try {
            const indices = Object.fromEntries(Object.entries(fields).map(([k, node]) => [k, Number(node.value)]));
            const rows = statement(lines, indices, format.value);
            // Without a bank ID only the exact file and line identify a retry.
            // Overlapping files are checked against saved expenses at preview.
            const fileId = await digest(text);
            await Promise.all(rows.filter(r => !r.error).map(async r => {
              r.external_id = await digest(r.bankId ? 'bank:' + r.bankId : fileId + ':' + r.line);
            }));
            if (generation === current) edit(csv, rows, category.value);
          } catch (e) {
            if (generation === current) fail(e instanceof TypeError ? 'Use HTTPS or localhost for secure file identification.' : e.message);
          } finally { next.disabled = false; }
        }, true);
        mapping.replaceChildren(element('div', { className: 'wi-panel' },
          element('h3', {}, 'Match columns'), columns,
          hint('Use a unique bank transaction ID when available. Without an ID, check overlaps with other files carefully.'),
          field('Default category', category), next));
      } catch (e) {
        if (generation === current) fail(e instanceof TypeError ? 'Unable to read UTF-8. Export the file again as UTF-8.' : e.message);
      }
    }

    input.addEventListener('change', readCSV);
    delimiter.addEventListener('change', readCSV);
    window.WalletReceipt?.init({
      container: receiptArea,
      onDraft(draft) {
        if (!dialog.open || sourcePanel.hidden) return;
        generation++;
        edit(receipt, [{ ...draft, external_id: draft.external_id || crypto.randomUUID() }], '');
      },
    });

    function edit(source, rows, categoryName) {
      const isCsv = source === csv;
      const invalid = rows.filter(r => r.error);
      const valid = rows.filter(r => !r.error);
      const items = element('div', { className: 'wi-panel' },
        element('h3', {}, isCsv ? 'Select debits' : 'Check receipt'),
        hint(isCsv ? 'Choose up to 50 entries for preview. Only selected entries will be sent.' :
          'Check the final total, date and description. Only the details below will be sent to Wallet.'));
      if (invalid.length) {
        const reasons = element('details', { open: true }, element('summary', {}, 'Skipped · ' + invalid.length));
        for (const row of invalid) reasons.append(hint('Line ' + row.line + ' · ' + row.error));
        items.append(reasons);
      }
      const fields = [];
      const next = button('Preview selected', preview, true);
      const count = hint('');
      function updateCount() {
        const n = fields.filter(f => f.include.checked).length;
        count.textContent = n + ' selected · ' + valid.length + ' available';
        next.disabled = n === 0 || n > maxBatch;
        for (const f of fields) f.include.disabled = !f.include.checked && n >= maxBatch;
      }
      for (const row of valid) {
        const include = element('input', { type: 'checkbox', checked: !isCsv });
        const label = isCsv ? 'Line ' + row.line : 'Receipt';
        const card = element('div', { className: 'wi-card' });
        const entry = { row, label, include };
        // Build category options only while the row is selected. Keep edits
        // locally when the selection changes, without retaining its DOM.
        function toggle() {
          if (include.checked) {
            const day = element('input', { type: 'date', value: row.spent_on || '' });
            const amount = element('input', { inputMode: 'decimal', value: row.amount_cents ? (row.amount_cents / 100).toFixed(2) : '' });
            const note = element('input', { value: row.note || '', maxLength: 160 });
            const category = categorySelect();
            category.value = categoryName;
            Object.assign(entry, { day, amount, note, category });
            for (const [k, value] of Object.entries(entry.edits || {})) entry[k].value = value;
            entry.controls = group(field('Date', day), field('Amount (€)', amount), field('Description', note), field('Category', category));
            card.append(entry.controls);
          } else {
            entry.edits = {};
            for (const k of ['day', 'amount', 'note', 'category']) {
              entry.edits[k] = entry[k].value;
              delete entry[k];
            }
            entry.controls.remove();
            delete entry.controls;
          }
          updateCount();
        }
        if (isCsv) {
          const caption = label + ' · ' + row.spent_on + ' · ' + formatMoney(row.amount_cents) + ' · ' + row.note;
          card.append(check(include, caption));
          include.addEventListener('change', toggle);
        } else toggle();
        items.append(card);
        fields.push(entry);
      }
      updateCount();
      if (isCsv) items.append(count);
      const back = button('Start over', clear);
      items.append(group(back, next));
      editor.replaceChildren(items);
      show(editor);

      async function preview() {
        const current = generation;
        const chosen = fields.filter(f => f.include.checked);
        const records = [];
        const ids = new Set();
        for (const f of chosen) {
          const value = cents(f.amount.value.trim());
          if (!date(f.day.value) || !value || !f.category.value || f.note.value.length > 160) {
            return fail(f.label + ' · Check date, positive amount, description and category.');
          }
          if (ids.has(f.row.external_id)) return fail(f.label + ' · Duplicate bank ID. Review and select only one copy.');
          ids.add(f.row.external_id);
          records.push({ external_id: f.row.external_id, spent_on: f.day.value, amount_cents: value,
            note: f.note.value.trim() || null, category_name: f.category.value });
        }
        clearError();
        editor.inert = true;
        try {
          const data = await api('/imports/preview', { method: 'POST', body: { source, records } });
          if (data.source !== source || data.records.length !== records.length ||
              records.some((item, i) => data.records[i].external_id !== item.external_id)) throw Error('Invalid preview');
          if (generation === current) reviewBatch(source, data.records, chosen, records, rows);
        } catch (e) {
          if (generation === current) fail(e.status === 409
            ? 'An ID was already used with different details or the original was deleted. Check earlier imports and deselect that row.'
            : 'Could not preview. Check dates, categories and connection. Nothing saved.');
        } finally { if (generation === current) editor.inert = false; }
      }
    }

    function statementBreakdown(summary) {
      const section = element('section', { className: 'wi-breakdown' },
        element('h4', { id: 'wi-breakdown-title' }, 'Statement breakdown'));
      section.setAttribute('aria-labelledby', 'wi-breakdown-title');
      const list = element('dl');
      for (const [label, group] of [
        ['Valid debits', summary.total],
        ['Already imported', summary.imported],
        ['Ready to import', summary.ready],
        ['Needs review', summary.review],
        ['Not selected', summary.unselected],
      ]) {
        const term = element('dt', { id: 'wi-group-' + list.childElementCount }, label);
        const value = element('dd', {}, group.count + ' · ' + formatMoney(group.cents));
        value.setAttribute('aria-labelledby', term.id);
        list.append(term, value);
      }
      section.append(list);
      if (summary.skipped) section.append(hint('Skipped rows outside this total: ' + summary.skipped));
      if (summary.unselected.count) section.append(hint('Unselected rows have not been checked for duplicates.'));
      if (summary.review.count) section.append(hint('Possible duplicates are excluded unless you include them below.'));
      if (summary.edited) section.append(hint('Amounts edited: ' + summary.edited +
        '. The breakdown uses original amounts. The import total includes your edits.'));
      return section;
    }

    function reviewBatch(source, responses, chosen, records, rows) {
      const current = generation;
      const panel = element('div', { className: 'wi-panel' }, element('h3', {}, 'Review before saving'),
        hint('Nothing saved yet. A matching date and amount may be a separate expense. Include it only if you are sure.'));
      const total = element('strong');
      total.setAttribute('role', 'status');
      const confirm = button('Confirm import', save, true);
      const back = button('Edit selection', () => show(editor));
      const breakdown = source === csv ? element('div') : null;
      if (breakdown) panel.append(breakdown);
      const choices = [];
      function selected() {
        return choices.filter(c => c.state === 'new' || c.opt?.checked).map(c => c.item);
      }
      function updateTotal() {
        let count, cents;
        if (breakdown) {
          const summary = window.WalletReconciliation(rows, choices.map(({ line, item, state, opt }) => ({
            line, amount_cents: item.amount_cents, state, include: Boolean(opt?.checked),
          })));
          breakdown.replaceChildren(statementBreakdown(summary));
          ({ count, cents } = summary.toImport);
        } else {
          const batch = selected();
          count = batch.length;
          cents = batch.reduce((sum, item) => sum + item.amount_cents, 0);
        }
        total.textContent = count + ' to import · ' + formatMoney(cents);
        confirm.disabled = count === 0;
      }
      for (const [index, response] of responses.entries()) {
        const row = records[index];
        const card = element('div', { className: 'wi-card' },
          element('strong', {}, chosen[index].label + ' · ' + formatMoney(row.amount_cents)),
          hint([row.spent_on, row.category_name, row.note].filter(Boolean).join(' · ')));
        const choice = { line: chosen[index].row.line, state: response.state, item: row };
        if (response.state === 'already_imported') {
          card.append('Already imported · skipped');
        } else if (response.state === 'possible_duplicate') {
          const opt = element('input', { type: 'checkbox' });
          opt.addEventListener('change', updateTotal);
          card.append(check(opt, 'Possible duplicate · include as a separate expense'));
          choice.opt = opt;
          choice.item = { ...row, allow_duplicate: true };
        } else if (response.state !== 'new') throw Error('Unsupported preview state');
        choices.push(choice);
        panel.append(card);
      }
      updateTotal();
      panel.append(total, group(back, confirm));
      review.replaceChildren(panel);
      show(review);

      async function save() {
        const batch = selected();
        if (!batch.length || pending) return;
        clearError();
        saving(true);
        try {
          const data = await api('/imports/confirm', { method: 'POST', body: { source, records: batch } });
          if (current !== generation) return;
          if (data.source !== source || data.records.length !== batch.length ||
              batch.some((item, i) => data.records[i].external_id !== item.external_id ||
                typeof data.records[i].replayed !== 'boolean')) throw Error('Invalid result');
          const added = data.records.filter(r => !r.replayed).length;
          reset();
          toastOk(added ? 'Expenses imported · ' + added : 'Already imported · no duplicates');
          onSaved();
        } catch (e) {
          if (current !== generation) return;
          if (e.status >= 400 && e.status < 500) {
            fail('Could not confirm. Edit the selection and preview again to check for changes.');
          } else {
            // Hold the original identities and values across a lost response.
            back.disabled = true;
            for (const { opt } of choices) if (opt) opt.disabled = true;
            confirm.textContent = 'Retry confirmation';
            fail('Result unknown. Retry this same selection or check Month before importing again.');
          }
        } finally {
          if (current === generation) saving(false);
        }
      }
    }
  }

  window.WalletImports = { init, reset: () => reset() };
})();
