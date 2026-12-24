'use strict';

// Generate both language editions of the six Wallet infographics.
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');

const models = [
  [
    "use-cases", "Wallet capabilities", "Možnosti Wallet",
    "How records flow into review, planning and recovery",
    "Ako sa záznamy používajú pri kontrole, plánovaní a obnove",
    [
      ["Record expenses", "Záznam výdavkov", [
        ["Manual entry, editing and categories","Ručné zadávanie, úpravy a kategórie"],
        ["Review CSV rows or receipt fields before saving","Pred uložením skontrolujte riadky CSV alebo údaje z bločku"],
        ["Optional AI draft with explicit Save","Voliteľný návrh AI s výslovným uložením"],
      ]],
      ["Review spending", "Kontrola výdavkov", [
        ["Six-month history and month-to-month comparison","História za šesť mesiacov a porovnanie mesiacov"],
        ["Search by note, amount, dates and category","Hľadanie podľa poznámky, sumy, dátumov a kategórie"],
        ["Current monthly and category limits","Aktuálne mesačné limity a limity kategórií"],
      ]],
      ["Plan ahead", "Plánovanie", [
        ["Upcoming payments feed the month-end estimate","Budúce platby vstupujú do odhadu na konci mesiaca"],
        ["Savings goals track contributions separately","Ciele úspor vedú samostatnú evidenciu vkladov"],
        ["Pay records an instalment in Wallet","Pay zaznamená splátku vo Wallet"],
      ]],
      ["Back up and recover", "Zálohovanie a obnova", [
        ["Server account uses portable expense and goals files","Serverový účet používa prenosné zálohy výdavkov a cieľov"],
        ["Wallet Offline has a separate local profile","Wallet Offline má samostatný lokálny profil"],
        ["Offline backup up to 8 MiB and 10,000 expenses","Offline záloha do 8 MiB a 10 000 výdavkov"],
      ]],
    ],
    ["Server features require sign-in. Wallet Offline transfers data by file.","Serverové funkcie vyžadujú prihlásenie. Wallet Offline prenáša údaje súborom."],
  ],
  [
    "ai-expense-process", "AI-assisted expense entry", "Zadanie výdavku s pomocou AI",
    "How a suggestion becomes a saved expense",
    "Ako sa z návrhu stane uložený výdavok",
    [
      ["Request a draft", "Vyžiadanie návrhu", [
        ["Describe a paid expense in euros","Opíšte už zaplatený výdavok v eurách"],
        ["Check input, mode, consent and quota","Kontrola vstupu, režimu, súhlasu a kvóty"],
        ["Demo fixture or enabled provider suggests fields","Testovací príklad alebo povolený poskytovateľ navrhne údaje"],
      ]],
      ["Review the suggestion", "Kontrola návrhu", [
        ["Ready or needs input: edit the suggested fields","Pripravený alebo neúplný návrh možno upraviť"],
        ["Unsupported input cannot be saved from the draft","Nepodporovaný vstup nemožno uložiť z návrhu"],
        ["Cancel closes the draft without an expense","Zrušenie zatvorí návrh bez zaznamenania výdavku"],
      ]],
      ["Save explicitly", "Výslovné uloženie", [
        ["Confirm the final amount, date and category","Potvrďte konečnú sumu, dátum a kategóriu"],
        ["Expense API saves the record with a retry key","API uloží výdavok s kľúčom pre opakovanie požiadavky"],
        ["An uncertain reply can be retried with the same key","Pri neistej odpovedi použite rovnaký kľúč"],
      ]],
    ],
    ["CSV and receipt imports open a separate file review. Receipt OCR runs in the browser.","CSV a bločky majú vlastnú kontrolu súboru. OCR bločku beží v prehliadači."],
  ],
  [
    "monthly-limit-process", "Monthly budget and forecast", "Mesačný rozpočet a odhad",
    "Saved expenses feed two different calculations",
    "Uložené výdavky vstupujú do dvoch samostatných výpočtov",
    [
      ["Read the selected month", "Načítanie vybraného mesiaca", [
        ["Sum stored expenses, including recorded payments","Súčet uložených výdavkov vrátane zaznamenaných platieb"],
        ["History shows spending for up to six months","História zobrazuje výdavky za najviac šesť mesiacov"],
        ["Search filters change the list of expenses","Vyhľadávacie filtre menia zoznam výdavkov"],
      ]],
      ["Compare against the current limit", "Porovnanie s aktuálnym limitom", [
        ["Unset: no limit. Zero is a valid limit.","Nenastavený znamená bez limitu. Nula je platný limit."],
        ["Spent below, equal to or above limit sets the status","Stav určuje suma pod limitom, rovná limitu alebo nad ním"],
        ["The current Month screen shows overall budget status","Obrazovka aktuálneho mesiaca zobrazuje stav rozpočtu"],
      ]],
      ["Estimate the month-end balance", "Odhad zostatku na konci mesiaca", [
        ["Income − actual spending − reserved payments","Príjem − skutočné výdavky − rezervované platby"],
        ["Reserve eligible unpaid amounts due by month-end","Rezerva zahŕňa oprávnené neuhradené platby do konca mesiaca"],
        ["Show overdue and uncertain items separately","Platby po splatnosti a neisté položky zobrazte osobitne"],
      ]],
    ],
    ["A budget status never blocks a valid expense. Savings contributions use their own ledger.","Stav rozpočtu neblokuje platný výdavok. Vklady úspor majú vlastnú evidenciu."],
  ],
  [
    "category-limit-process", "Category limits and spending detail", "Limity kategórií a detail výdavkov",
    "Category settings, saved expenses and filtered lists",
    "Nastavenia kategórií, uložené výdavky a filtrované zoznamy",
    [
      ["Manage a category limit", "Správa limitu kategórie", [
        ["PATCH updates the limit for an owned category","PATCH zmení limit vlastnej kategórie"],
        ["Enter integer cents. Zero is valid. NULL clears.","Zadajte celé centy. Nula platí a NULL odstráni limit."],
        ["Expenses and category settings save independently","Výdavky a nastavenia kategórií sa ukladajú nezávisle"],
      ]],
      ["Build and classify totals", "Výpočet a vyhodnotenie súčtov", [
        ["Include actual expenses and recorded instalments","Zahrňte skutočné výdavky a zaznamenané splátky"],
        ["Include limited categories even when spending is zero","Zahrňte kategórie s limitom aj pri nulových výdavkoch"],
        ["Derive unset, within, reached or exceeded status","Vypočítajte stav bez limitu, v limite, na limite alebo nad ním"],
      ]],
      ["Open the matching expenses", "Zobrazenie zodpovedajúcich výdavkov", [
        ["Select a category from the spending history","Vyberte kategóriu z histórie výdavkov"],
        ["Review matching expenses in the selected month","Skontrolujte položky vo vybranom mesiaci"],
        ["Uncategorised expenses count without a category limit","Výdavky bez kategórie sa započítajú bez limitu kategórie"],
      ]],
    ],
    ["Filters leave monthly totals unchanged. Past months show spending in the interface.","Filtre nemenia celkové mesačné súčty. Minulé mesiace v rozhraní zobrazujú výdavky."],
  ],
  [
    "draft-save-sequence", "Review, confirm and save", "Kontrola, potvrdenie a uloženie",
    "From a draft or file to a stored expense",
    "Od návrhu alebo súboru k uloženému výdavku",
    [
      ["Prepare and review", "Príprava a kontrola", [
        ["Manual or AI entry opens expense fields","Ručné zadanie alebo AI otvorí údaje výdavku"],
        ["CSV and receipt files are read in the browser","Súbory CSV a bločky sa čítajú v prehliadači"],
        ["Edit amount, date and category before confirming","Pred potvrdením upravte sumu, dátum a kategóriu"],
      ]],
      ["Preview the import", "Náhľad importu", [
        ["Preview checks selected expense fields without a write","Náhľad overí vybrané údaje bez zápisu"],
        ["Already imported rows keep their original identity","Importované riadky si zachovajú pôvodný identifikátor"],
        ["Review possible duplicates before confirming","Pred potvrdením skontrolujte možné duplicity"],
      ]],
      ["Confirm and persist", "Potvrdenie a zápis", [
        ["Save uses a request key. Import uses per-row identities.","Save používa kľúč požiadavky. Import používa ID riadkov."],
        ["The server validates again and commits atomically","Server overí údaje opäť a uloží ich v jednej transakcii"],
        ["A changed payload with the same key can return 409","Zmenené údaje s rovnakým kľúčom môžu vrátiť stav 409"],
      ]],
      ["Recover from an uncertain reply", "Obnova pri neistej odpovedi", [
        ["Retry the same request and identity","Zopakujte rovnakú požiadavku s tým istým identifikátorom"],
        ["A replay returns the stored result without a duplicate","Opakovanie vráti uložený výsledok bez duplicity"],
        ["A refused batch leaves the stored expenses unchanged","Odmietnutá dávka nezmení uložené výdavky"],
      ]],
    ],
    ["Raw photos and CSV files stay in the browser. Review sends selected fields.","Fotografie a súbory CSV zostávajú v prehliadači. Na kontrolu sa odošlú vybrané údaje."],
  ],
  [
    "database", "Wallet data model", "Dátový model Wallet",
    "12 SQLite tables and their declared relationships",
    "12 tabuliek SQLite a ich deklarované vzťahy",
    [
      ["Account and spending", "Účet a výdavky", [
        ["users → categories, settings, schedules, transactions","users → categories, settings, schedules, transactions"],
        ["categories → schedules and transactions (optional)","categories → schedules a transactions (voliteľné)"],
        ["schedules → transactions (optional)","schedules → transactions (voliteľné)"],
      ]],
      ["Payment evidence", "Evidencia platieb", [
        ["transactions → schedule_payments (0..1 per expense)","transactions → schedule_payments (0..1 na výdavok)"],
        ["schedules → schedule_payments (0..n per schedule)","schedules → schedule_payments (0..n na plán)"],
        ["period preserves the original payment month","period uchováva pôvodný mesiac platby"],
      ]],
      ["Savings ledger", "Evidencia úspor", [
        ["users → savings_goals, scoped by account","users → savings_goals, v rámci účtu"],
        ["savings_goals → savings_entries via (user_id, id)","savings_goals → savings_entries cez (user_id, id)"],
        ["Signed entries track contributions and corrections","Kladné a záporné záznamy evidujú vklady a opravy"],
      ]],
      ["Recovery and retry records", "Záznamy obnovy a opakovania", [
        ["users → transaction_requests, schedule_create_requests","users → transaction_requests, schedule_create_requests"],
        ["users → portable_backup_restores","users → portable_backup_restores"],
        ["ai_quota tracks limits without a foreign key","ai_quota sleduje kvóty bez cudzieho kľúča"],
      ]],
    ],
    ["Money is stored in integer cents. Forecast and monthly totals are calculated on read.","Sumy sú uložené v celých centoch. Odhad a mesačné súčty sa počítajú pri načítaní."],
  ],
];

const escape = text => String(text).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
const palette = {
  paper: '#F7F4ED',
  ink: '#193039',
  muted: '#4C6569',
  accent: '#0D625F',
  border: '#C4D8D2',
  mint: '#E8F4F1',
  white: '#FFFFFF',
};
const width = 1280;
const left = 60;
const cardWidth = width - 2 * left;
const cardHeight = 218;
const gap = 48;

function text(x, y, value, size, { color = palette.ink, weight = 400 } = {}) {
  return `<text x="${x}" y="${y}" font-size="${size}" font-weight="${weight}" fill="${color}">${escape(value)}</text>`;
}

function card(y, [en, sk, rows], lang) {
  const title = lang ? sk : en;
  return [
    `<rect x="${left}" y="${y}" width="${cardWidth}" height="${cardHeight}" rx="22" fill="${palette.white}" stroke="${palette.border}" stroke-width="2"/>`,
    `<rect x="${left + 1}" y="${y + 1}" width="${cardWidth - 2}" height="60" rx="20" fill="${palette.mint}"/>`,
    text(left + 30, y + 41, title, 32, { color: palette.accent, weight: 700 }),
    ...rows.flatMap((row, i) => {
      const rowY = y + 105 + i * 44;
      return [
        `<circle cx="${left + 36}" cy="${rowY - 9}" r="4" fill="${palette.accent}"/>`,
        text(left + 60, rowY, row[lang], 26),
      ];
    }),
  ].join('\n');
}

function render([file, en, sk, subEn, subSk, sections, notes], lang) {
  const title = lang ? sk : en;
  const subtitle = lang ? subSk : subEn;
  const note = notes[lang];
  const y0 = 173;
  const last = y0 + (sections.length - 1) * (cardHeight + gap) + cardHeight;
  const height = last + 135;
  const cards = sections.map((section, i) => card(y0 + i * (cardHeight + gap), section, lang));
  const arrows = [];
  const arrow = (d, dash = false) => `<path d="${d}" marker-end="url(#flow)" fill="none" stroke="${palette.accent}" stroke-width="3"${dash ? ' stroke-dasharray="7 6"' : ''}/>`;
  const bottom = i => y0 + i * (cardHeight + gap) + cardHeight;
  const top = i => bottom(i) - cardHeight;
  const next = i => arrow('M640 ' + (bottom(i) + 2) + 'V' + (top(i + 1) - 5));
  if (file === 'ai-expense-process') arrows.push(next(0), next(1));
  if (file === 'use-cases') arrows.push(next(0), next(1));
  if (file === 'monthly-limit-process') {
    arrows.push(next(0));
    // The forecast reads spending directly and does not depend on the limit.
    arrows.push(arrow('M1220 ' + (top(0) + 135) + 'h26V' + (top(2) + 120) + 'h-22', true));
  }
  if (file === 'category-limit-process') arrows.push(next(0), next(1));
  if (file === 'draft-save-sequence') {
    arrows.push(next(0), next(1), next(2));
    // Manual and AI saves bypass the CSV / receipt preview endpoint.
    arrows.push(arrow('M1220 ' + (top(0) + 135) + 'h26V' + (top(2) + 120) + 'h-22', true));
  }
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-labelledby="title description">`,
    `<title id="title">${escape(title)}</title>`,
    `<desc id="description">${escape(subtitle)}. ${escape(note)}</desc>`,
    `<defs><marker id="flow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M1 1L8 5L1 9" fill="none" stroke="${palette.accent}"/></marker></defs>`,
    `<rect width="${width}" height="${height}" fill="${palette.paper}"/>`,
    '<g font-family="Segoe UI, Arial, sans-serif">',
    text(left, 76, title, 49, { weight: 700 }),
    text(left, 122, subtitle, 29, { color: palette.muted }),
    ...arrows,
    ...cards,
    `<path d="M${left} ${last + 40}h${cardWidth}" stroke="${palette.border}" stroke-width="2"/>`,
    text(left, last + 83, note, 24, { color: palette.muted }),
    '</g></svg>',
    '',
  ].join('\n');
}

function main() {
  const args = process.argv.slice(2);
  const check = args.includes('--check');
  const requested = args.filter(arg => arg !== '--check');
  const ids = ['01-capability-map', '02-ai-expense-process', '03-monthly-limit-process',
    '04-category-limit-process', '05-draft-save-map', '06-database-map'];
  const selected = requested.length
    ? requested.map(name => {
      const index = models.findIndex(([file], i) => file === name || ids[i] === name);
      if (index < 0) throw new Error('Unknown diagram: ' + name);
      return models[index];
    })
    : models;
  for (const model of selected) {
    for (const [lang, prefix] of ['', 'locales/sk/'].entries()) {
      const relative = prefix + 'docs/analysis/' + model[0] + '.svg';
      const target = path.join(root, relative);
      const svg = render(model, lang);
      if (check) {
        const matches = fs.existsSync(target) && fs.readFileSync(target, 'utf8').replace(/\r\n/g, '\n') === svg;
        console.log(relative + ': ' + (matches ? 'MATCH' : 'MISMATCH'));
        if (!matches) process.exitCode = 1;
      } else {
        fs.writeFileSync(target, svg, 'utf8');
        console.log(relative + ': written');
      }
    }
  }
}

main();
