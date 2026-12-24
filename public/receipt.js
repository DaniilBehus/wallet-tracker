'use strict';

// Only the editable draft goes through the import API. No photo upload or OCR log.
function receiptFields(text) {
  const lines = text.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
  const dates = new Set(), totals = new Set();
  const foreign = /\b(?:USD|GBP|CZK|PLN|HUF|CHF|UAH|CAD|AUD)\b|[$£₴]/i.test(text);
  for (const line of lines) {
    for (const match of line.matchAll(/\b(?:(\d{4})-(\d\d)-(\d\d)|(\d\d)[./](\d\d)[./](\d{4}))\b/g)) {
      const iso = match[1] ? match[0] : [match[6], match[5], match[4]].join('-');
      const d = new Date(iso + 'T00:00:00Z');
      if (Number.isFinite(d.getTime()) && d.toISOString().slice(0, 10) === iso) dates.add(iso);
    }
    // Never use the largest number. Cash tendered, tax and change can look like totals.
    if (!/^(?:(?:grand\s+)?total(?:\s+(?:due|eur))?|amount due|spolu|celkom|suma na [uú]hradu|na [uú]hradu)\b/iu.test(line)) continue;
    if (/\b(?:vat|tax|dph|change|cash|discount|z[lľ]ava|vr[aá]ti[tť])\b|[-−(]/iu.test(line)) continue;
    const amounts = [...line.matchAll(/(?:^|[^\d.,])(\d{1,7})[.,](\d\d)(?![\d.,])/g)];
    if (amounts.length !== 1 || /\d\s+\d/.test(line)) continue;
    const cents = Number(amounts[0][1]) * 100 + Number(amounts[0][2]);
    if (cents > 0 && cents <= 100000000) totals.add(cents);
  }
  const shop = lines.slice(0, 3).find(s => /^[\p{L}][\p{L} &.'’-]{2,59}$/u.test(s) &&
    !/^(?:receipt|date|total|spolu|celkom|tax|invoice|vat|cash|eur|thank you)\b/i.test(s));
  return {
    note: shop || '',
    spent_on: dates.size === 1 ? [...dates][0] : '',
    amount_cents: !foreign && /(?:\bEUR\b|€)/i.test(text) && totals.size === 1 ? [...totals][0] : null,
  };
}

if (typeof module !== 'undefined') module.exports = { receiptFields };
if (typeof window !== 'undefined') window.WalletReceipt = (() => {
  let clear = () => {};
  function init({ container, onDraft }) {
    function node(tag, text) {
      const n = document.createElement(tag);
      if (text) n.textContent = text;
      return n;
    }
    const label = node('label', 'Choose receipt photo');
    const picker = node('input');
    picker.type = 'file';
    picker.accept = 'image/jpeg,image/png,image/webp';
    label.append(picker);
    const status = node('p');
    status.setAttribute('role', 'status');
    const review = node('button', 'Review receipt');
    review.type = 'button';
    review.className = 'btn';
    const photo = node('img');
    photo.alt = 'Selected receipt';
    container.className = 'receipt-reader';
    container.append(node('h3', 'Receipt photo'),
      node('p', 'JPEG, PNG or WebP up to 10 MiB. The photo stays on this device. Check all fields before saving.'),
      label, photo, status, review);
    let revision = 0, worker, draft, timer;
    function stop() {
      clearTimeout(timer);
      if (worker) worker.terminate();
      worker = null;
    }
    function discard() {
      revision++;
      stop();
      if (photo.src) URL.revokeObjectURL(photo.src);
      photo.removeAttribute('src');
      photo.hidden = review.hidden = true;
      status.textContent = '';
      draft = null;
    }
    clear = () => { discard(); picker.value = ''; };
    clear();
    review.addEventListener('click', () => {
      if (!draft) return;
      const selected = draft;
      clear();
      onDraft(selected);
    });
    picker.addEventListener('change', async () => {
      const file = picker.files[0];
      discard();
      if (!file) return;
      if (!/^image\/(?:jpeg|png|webp)$/.test(file.type) || file.size > 10 * 1024 * 1024) {
        status.textContent = 'Select a JPEG, PNG or WebP up to 10 MiB.';
        return;
      }
      const current = revision;
      status.textContent = 'Reading on this device…';
      photo.src = URL.createObjectURL(file);
      function manual() {
        status.textContent = 'Could not read the photo. Enter the amount, date and description yourself.';
        review.hidden = false;
      }
      try {
        await photo.decode();
        if (current !== revision) return;
        photo.hidden = false;
        const hash = await crypto.subtle.digest('SHA-256', await file.arrayBuffer());
        if (current !== revision) return;
        const external_id = Array.from(new Uint8Array(hash), n => n.toString(16).padStart(2, '0')).join('');
        draft = { external_id, spent_on: '', amount_cents: null, note: '' };
        const canvas = node('canvas');
        const scale = Math.min(1, 2000 / Math.max(photo.naturalWidth, photo.naturalHeight));
        canvas.width = Math.max(1, Math.round(scale * photo.naturalWidth));
        canvas.height = Math.max(1, Math.round(scale * photo.naturalHeight));
        const context = canvas.getContext('2d');
        context.fillStyle = 'white';
        context.fillRect(0, 0, canvas.width, canvas.height);
        context.drawImage(photo, 0, 0, canvas.width, canvas.height);
        timer = setTimeout(() => { revision++; stop(); manual(); }, 30000);
        const { default: OCR } = await import('/ocr/tesseract.esm.min.js');
        if (current !== revision) return;
        const engine = await OCR.createWorker('eng', 1, {
          workerPath: '/ocr/worker.min.js', corePath: '/ocr', langPath: '/ocr',
          workerBlobURL: false, cacheMethod: 'none', errorHandler: () => {},
        });
        if (current !== revision) { engine.terminate(); return; }
        worker = engine;
        const { data } = await engine.recognize(canvas);
        if (current !== revision) return;
        if (data.confidence < 55) { manual(); return; }
        Object.assign(draft, receiptFields(data.text));
        status.textContent = draft.spent_on && draft.amount_cents
          ? 'Draft ready. Verify the total and date.'
          : 'Some fields need manual entry. Check the original receipt.';
        review.hidden = false;
      } catch {
        if (current !== revision) return;
        if (draft) manual();
        else status.textContent = 'Cannot open this file. Choose a valid image on localhost or HTTPS.';
      } finally {
        if (current === revision) stop();
      }
    });
  }
  return { init, reset: () => clear() };
})();
