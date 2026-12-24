[English](../../../../docs/support/planning.md) · **Slovenčina**

# Kontrola výdavkov a plánovanie mesiaca

Tieto funkcie sú dostupné po prihlásení v serverovej aplikácii. [Wallet Offline](backup.md) má vlastný lokálny profil. Údaje medzi nimi prenášate ručne súborom.

## Ako zistiť, čo sa zmenilo

1. Otvorte **Month**. Tlačidlami **Previous month** a **Next month** prechádzajte medzi mesiacmi. Tlačidlo **This month** vás vráti do aktuálneho mesiaca.
2. Graf zobrazuje šesť mesiacov končiacich vybraným mesiacom. Mesiac bez výdavkov má nulovú hodnotu. Porovnanie vychádza z celého predchádzajúceho mesiaca, hoci aktuálny mesiac ešte trvá. V minulých mesiacoch vidíte aj posledný známy príjem a celkový limit platný pre daný mesiac. Staršie obdobia bez záznamu sú označené ako nedostupné.
3. Cez **Filter by category** otvorte položky danej kategórie. V časti **Search & filter** môžete vyhľadávať podľa poznámky, dátumov v rámci mesiaca, kategórie alebo sumy. **Show more** zachová filtre. **Reset** opäť zobrazí všetky položky vybraného mesiaca. Filtre nemenia graf ani mesačný súčet.

### Vrátenie peňazí

Otvorte bežný alebo importovaný výdavok a v poli **Total refunded (€)** zadajte celkovú vrátenú sumu. Nákup za 100 € s vrátením 30 € sa započíta ako 70 € v mesiaci nákupu. Pri úplnom vrátení zostane záznam s čistou sumou 0 €. Prázdne pole zruší opravu. Pri importovanom výdavku použite pôvodný záznam. Platby z plánov sa v tejto verzii neupravujú cez vrátenie.

## Odhad zostatku na konci mesiaca

V časti **Upcoming** rozbaľte **Payment breakdown**. Wallet odpočíta od mesačného príjmu zaevidované výdavky a neuhradené plánované platby splatné od dneška do konca mesiaca. Pri príjme 100 €, výdavkoch 12 € a rezerve 20 € zostane 68 €. Po úhrade 20 € sa výdavky zvýšia na 32 € a rezerva sa uvoľní. Odhad zostane 68 €.

Platba cez **Pay** patrí do mesiaca pôvodného dátumu úhrady. Neskoršia úprava dátumu výdavku toto priradenie nezmení. Ukončené plány, platby po splatnosti a neisté položky sa do rezervy nezapočítavajú. Pri starších alebo odstránených platbách môžu v evidencii chýbať údaje. Skontrolujte ich osobitne. Chýbajúci záznam sám osebe nepotvrdzuje dlh.

## Samostatné sledovanie úspor

V časti **Month → Savings goals** zadajte názov, cieľovú sumu v eurách a prípadne aj termín. Zaznamenávajte vklady alebo opravy. Oprava nesmie znížiť úspory pod nulu. Archivovaním cieľa pozastavíte vklady. Po opätovnom otvorení môžete pokračovať. Záznamy o úsporách nemenia výdavky ani odhad zostatku.

Cez **Back up or restore goals** uložte súbor `wallet-goals-v1.json` na bezpečné miesto. Limit 90 KiB zahŕňa všetky ciele vrátane archivovaných a históriu vkladov. Obnovu spustite s prázdnym zoznamom cieľov. [Záloha výdavkov](backup.md) túto evidenciu neobsahuje.

## Import výdavkov s kontrolou

Otvorte **Add → CSV & receipts** cez HTTPS alebo localhost. Súbor spracuje prehliadač. Na server Wallet odošle na kontrolu len vybrané polia a odvodený identifikátor. Náhľad nič neuloží. Pred stlačením **Confirm import** skontrolujte dátumy, sumy a kategórie.

### Výpis

Exportujte súbor CSV s hlavičkou v kódovaní UTF-8. Vyberte oddeľovač a formát dátumu a priraďte stĺpce. Identifikátor je voliteľný. Ukážka obsahuje vymyslené údaje.

```csv
date;description;amount;currency;id
2025-03-14;"Market, centrum";-12,50;EUR;demo-14
2025-03-15;Autobus;-2,00;EUR;demo-15
```

- Použite záporné sumy v EUR bez oddeľovača tisícov. Aplikácia označí príjmy, vratky, nepodporované meny a neplatné riadky. Limity sú 512 KiB, 500 riadkov, 80 stĺpcov a 50 vybraných výdavkov na jednu dávku.
- Uprednostnite jedinečné ID transakcie. Bez ID sa záznam identifikuje podľa súboru a riadka. Skontrolujte prekrývajúce sa výpisy. Pri rovnakom dátume a sume s odlišným ID musíte výslovne rozhodnúť, či ide o ďalší výdavok.
- Pri strate odpovede zopakujte rovnaké potvrdenie. Rovnaké ID so zmenenými údajmi alebo po odstránení pôvodného výdavku môže spôsobiť konflikt. Z neplatnej dávky sa neuloží žiadny riadok.

#### Ako skontrolovať sumy vo výpise

Po výbere **Preview selected** sa v časti **Statement breakdown** zobrazí súčet platných výdavkov v EUR z celého súboru. Vynechané riadky sú uvedené osobitne. Dôvod nájdete cez **Edit selection**. Pri každej skupine vidíte počet riadkov a pôvodnú sumu z výpisu.

| Stav | Príklad | Čo sa stane po potvrdení |
|---|---:|---|
| Already imported | 80 € | Výdavok už bol importovaný. |
| Ready to import | 35 € | Wallet pridá vybrané výdavky. |
| Needs review | 5 € | Možná duplicita sa pridá len vtedy, ak ju označíte ako samostatný výdavok. |
| Not selected | 0 € | Tieto riadky sa nekontrolovali a neuložia sa. |

Z pôvodných 120 € sa uloží 35 €. Ak je aj nákup za 5 € samostatný výdavok, označte ho a suma na import stúpne na 40 €. Ak ste sumu upravili, pri tlačidle **Confirm import** vidíte sumu po úprave. [Test prekrývajúcich sa výpisov](../../../../qa/e2e/month.spec.js#L977)

### Pokladničný blok

Vyberte obrázok JPEG, PNG alebo WebP do 10 MiB. Pri prvom použití sa zo servera Wallet načíta modul OCR, jedna verzia jadra WebAssembly a anglické jazykové dáta, spolu približne 7 MB. Rozpoznávanie prebieha v zariadení. Fotografia zostáva v prehliadači.

Porovnajte návrh s blokom. Aplikácia hľadá vytlačenú celkovú sumu v eurách, dátum a možný názov predajne. Presnosť závisí od kvality fotografie, jazyka a rozloženia textu. Chýbajúce polia doplňte ručne a vyberte kategóriu. **Cancel** zruší návrh. Rovnaká fotografia zachová identifikátor. Ďalšia fotografia toho istého nákupu môže vyžadovať ručnú kontrolu.

[Test rozpoznávania v prehliadači](../../../../qa/e2e/month.spec.js#L914) používa tri umelo vytvorené obrázky PNG. Výsledky sa vzťahujú na tieto ukážky. Pri fotografiách z telefónu môže presnosť ovplyvniť napríklad odlesk alebo rozmazanie.

| Ukážka | Čo je na bloku | Očakávaný návrh |
|---|---|---|
| MESTO MARKET | CELKOM 8,40 € | 13. 3. 2025 · 8,40 € |
| GREEN MARKET | SPOLU 12,50 €, DPH 2 €, hotovosť 20 €, výdavok 7,50 € | 14. 3. 2025 · 12,50 € |
| MINI MARKET | SPOLU 6,50 €, CELKOM 9,50 € | 15. 3. 2025 · sumu zadajte ručne |

### Obsah záloh

Prenosný súbor výdavkov obsahuje importované výdavky ako bežné položky. Nezahŕňa identifikátory opakovaných importov, plány platieb ani evidenciu úspor. Na úplnú obnovu vrátane týchto údajov použite [postup zálohovania SQLite](backup.md).
