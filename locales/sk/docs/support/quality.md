[English](../../../../docs/support/quality.md) · **Slovenčina**

# Ako zopakovať kontroly Wallet

## Financie a obnova

- [Scenáre Gherkin](../../../../qa/python/features/finance.feature) overujú opakovanú požiadavku na vrátenie a rozpočet platný od aktuálneho mesiaca. Nainštalujte závislosti z `qa/python/requirements.txt` a spustite `python -m pytest qa/python/test_finance_bdd.py`. Test spustí Wallet na loopback s dočasnou databázou SQLite.
- Spustite `node --test qa/db/recovery.test.js` na nácvik obnovy SQLite. Test zahŕňa potvrdené zápisy z WAL a nové finančné tabuľky. Kontroluje aj porušenie cudzieho kľúča a rozdiely v obsahu. [Zálohy](backup.md).

## Strata odpovede a matica prehliadačov

Nainštalujte verzie prehliadačov cez `npx playwright install chromium firefox webkit`. Nastavte `WALLET_WEBKIT=1` a `WALLET_FIREFOX=1`. Chromium spúšťa celý súbor testov v dvoch rozmeroch. Firefox overuje stratu odpovede pri importe CSV a vklade do cieľa. WebKit overuje opakovanie importu a reštart offline aplikácie v emulácii.

```powershell
$env:WALLET_WEBKIT = '1'
$env:WALLET_FIREFOX = '1'
node qa/e2e-runner/run.js -g 'overlapping statements|lost savings reply|offline expense survives restart' --workers=2
```

Pri teste server zapíše prvú požiadavku do dočasnej databázy a prehliadač nedostane odpoveď. Po opakovaní API potvrdí jediný zápis.

GitHub zverejní súhrn pre každý pokus. Lokálne ho vytvoríte cez `node scripts/ci-trends.js <report.json>`. Pri porovnaní pridajte referenčný report z rovnakého prostredia a s rovnakým pokrytím. Nástroj kontroluje verziu Playwright a identitu scenárov. Surové chyby, cesty a prílohy zostávajú v pôvodnom reporte Playwright.

## Lokálna záťaž s Locust

Nainštalujte `qa/load/requirements.txt` do testovacieho Pythonu. Spustite `node qa/load/run-locust.js`, prípadne nastavte `PYTHON`. Skript vytvorí dočasný server a 1 000 výdavkov. Päť používateľov počas desiatich sekúnd kontroluje stránkovanie, celkové výdavky a odhad ku koncu mesiaca. Výsledky nájdete v ignorovanom priečinku `qa/reports/locust`.

## Dočasné prostredie Compose

Spustite `docker compose up --build --wait` a otvorte `http://127.0.0.1:3038`. Port môžete zmeniť cez `WALLET_QA_PORT`. Použite vymyslené údaje. Prostredie ukončíte cez `docker compose down`. Dočasná databáza SQLite sa po zastavení kontajnera odstráni. Vyžaduje sa fungujúci Docker Engine.
