[English](../../../../docs/support/backup.md) · **Slovenčina**

# Zálohy a používanie aplikácie Wallet offline

**Ciele majú samostatnú zálohu.** V **Month → Savings goals → Back up or restore goals** uložte súbor `wallet-goals-v1.json` do 90 KiB. Obnoviť ho môžete do prázdneho zoznamu cieľov. Prenosná záloha výdavkov neobsahuje históriu identifikátorov importu. [Čo sa prenáša](planning.md).

V serverovej aplikácii otvorte **This month → Backup and offline Wallet**. Prenosná záloha vo formáte JSON obsahuje kategórie, ručne zadané výdavky, príjem a limity jedného účtu. Prihlasovacie údaje sa do nej neukladajú. Súbor obsahuje súkromné finančné údaje. Pre účty s platobnými plánmi alebo prepojenými platbami použite úplnú kópiu databázy SQLite.

## Obnovenie zo súboru

Obe aplikácie čítajú rovnakú štruktúru JSON verzie 1. Miesto obnovy závisí od veľkosti súboru.

- Súbor `wallet-portable-v1.json` s veľkosťou najviac 90 KiB môžete obnoviť v oboch aplikáciách.
- Väčší súbor `wallet-offline-v1.json` obnovte vo Wallet Offline. Server prijíma súbory do 90 KiB.

Wallet Offline uloží celý profil s veľkosťou do 8 MiB v kódovaní UTF-8, najviac 10 000 výdavkov a 500 kategórií. Platí prvý dosiahnutý limit. Veľkosť súboru obmedzuje množstvo pamäte potrebnej na načítanie zálohy v telefóne. Pri prekročení limitu sa zachová posledný úspešne uložený stav. Pred ďalšími zmenami si stiahnite zálohu.

V aplikácii Wallet vyberte **Restore into a fresh account** alebo vo Wallet Offline **Restore into a fresh profile**. Pred nahradením predvolených kategórií sa skontroluje celý súbor. Aplikácia odmietne obnovu do používaného profilu a rozpozná opakované obnovenie toho istého súboru aj po reštarte.

## Wallet Offline na iPhone

Otvorte adresu HTTPS končiacu na `/offline/`, počkajte na **Ready for offline use** a pridajte aplikáciu na plochu. Pri aktualizáciách zachovajte rovnakú adresu vrátane protokolu, domény a portu. Pri každej zmene súboru vo vyrovnávacej pamäti zvýšte číslo verzie v `public/offline/sw.js` a zverejnite celý statický balík naraz.

Pred bežným používaním vyskúšajte aplikáciu s testovacími údajmi v režime Lietadlo. Zálohy pravidelne ukladajte do apky Súbory. Pilotná verzia umožňuje zadávať výdavky, prezerať mesačné súčty a prenášať údaje súborom. Plánované platby a AI sú dostupné v serverovej verzii.

## Úplná kópia databázy SQLite

Príkaz spustite v priečinku Wallet s nainštalovanými závislosťami Node.js. Použite absolútne cesty a súkromný priečinok prístupný iba vlastníkovi.

```powershell
node scripts/backup-database.js "C:/path/to/wallet.db" "C:/private/wallet-snapshot.db"
```

Rozhranie SQLite na online zálohovanie zahrnie aj potvrdené zápisy z WAL. Príkaz vyžaduje nový cieľový súbor a overí integritu aj cudzie kľúče. Kópia obsahuje všetky účty, odtlačky hesiel, platobné plány, platby a záznamy o opakovaných požiadavkách. Konfigurácia servera a podpisový kľúč sa spravujú samostatne.

Pri obnove použite rovnaký príkaz so zálohou ako zdrojom a novým názvom cieľového súboru. Spustite testovaciu inštanciu na samostatnom porte s `DB_PATH` nastaveným na obnovenú databázu. Pred prepnutím bežnej inštancie porovnajte súčty a históriu platieb. Pôvodný súbor ponechajte až do prijatia obnovenej inštancie. Pri bežiacej databáze použite zálohovacie rozhranie SQLite, pretože potvrdené zápisy môžu byť ešte vo WAL.

Na nácvik obnovy použite príkaz `node scripts/verify-recovery.js <snapshot.db>`. Vytvorí dočasnú kópiu, overí integritu, schému, odkazy a hodnoty vo všetkých tabuľkách a vypíše len počty. Úplná SQLite kópia obsahuje históriu rozpočtov aj vrátenia. Prenosný formát v1 nepodporuje vrátenia a uchováva len aktuálne nastavenia rozpočtu.
