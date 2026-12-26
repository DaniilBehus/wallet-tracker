[English](../../../../docs/analysis/database.md) · **Slovenčina**

<!-- locale-links-v1: source-relative links rebased for locales/sk -->

<a id="database--modular-data-map-and-formal-erd"></a>
# Databáza — modulárna dátová mapa a formálny ERD

[← Späť na README](../../README.md#start-here) · [Prehľad analýzy](README.md) · [Ďalej: ciele používateľa →](use-cases.md)

[Otvoriť modulárnu mapu](database.svg) · [Formálny SVG ERD](formal/database.svg) · [Upraviteľný zdroj Mermaid](database.mmd)

Mapa a ERD zachytávajú 14 tabuliek a 16 deklarovaných vzťahov cudzích kľúčov. Zahŕňajú výdavky, rozpočty, evidenciu platieb, úspory a obnovu záloh. Limit kategórie je voliteľný a SQLite ho kontroluje.

<!-- diagram-source: database.mmd -->

```mermaid
erDiagram
    users ||..o{ categories : vlastní
    users ||..o{ schedules : vlastní
    users ||..o{ transactions : vlastní
    users ||--o| settings : má
    users ||--o{ transaction_requests : vymedzuje
    categories |o..o{ schedules : category_id
    categories |o..o{ transactions : category_id
    schedules |o..o{ transactions : schedule_id
    users ||--o{ schedule_create_requests : "viaže na účet"
    users ||--o{ portable_backup_restores : "viaže na účet"
    users ||..o{ savings_goals : vlastní
    savings_goals ||..o{ savings_entries : "user_id a goal_id"
    transactions ||--o| schedule_payments : "jeden záznam platby"
    schedules ||..o{ schedule_payments : "eviduje platby"
    users ||--o{ monthly_budgets : "história rozpočtov"
    transactions ||--o| transaction_refunds : "celková refundácia"
    monthly_budgets {
        INTEGER user_id PK, FK
        TEXT month PK
        INTEGER monthly_income_cents
        INTEGER monthly_limit_cents
    }
    transaction_refunds {
        INTEGER transaction_id PK, FK
        INTEGER refunded_cents
    }
    users {
        INTEGER id PK "NOT NULL; automatický prírastok"
        TEXT email UK "NOT NULL"
        TEXT password_hash "NOT NULL"
        TEXT created_at "NOT NULL; predvolene teraz"
    }
    categories {
        INTEGER id PK "NOT NULL; automatický prírastok"
        INTEGER user_id FK "NOT NULL"
        TEXT name "NOT NULL; jedinečné spolu s user_id"
        TEXT icon "NULL povolené"
        INTEGER monthly_limit_cents "NULL alebo >= 0 CHECK"
    }
    schedules {
        INTEGER id PK "NOT NULL; automatický prírastok"
        INTEGER user_id FK "NOT NULL"
        TEXT name "NOT NULL"
        INTEGER amount_cents "NOT NULL; väčšie ako nula"
        INTEGER category_id FK "NULL povolené"
        INTEGER day_of_month "NOT NULL; 1 až 31"
        TEXT starts_on "NOT NULL"
        INTEGER total_count "NULL alebo väčšie ako nula"
        INTEGER paid_count "NOT NULL; predvolene 0; nezáporné"
        INTEGER active "NOT NULL; predvolene 1"
        TEXT created_at "NOT NULL; predvolene teraz"
    }
    transactions {
        INTEGER id PK "NOT NULL; automatický prírastok"
        INTEGER user_id FK "NOT NULL"
        INTEGER amount_cents "NOT NULL; väčšie ako nula"
        INTEGER category_id FK "NULL povolené"
        TEXT spent_on "NOT NULL"
        TEXT note "NULL povolené"
        INTEGER schedule_id FK "NULL povolené"
        TEXT created_at "NOT NULL; predvolene teraz"
    }
    settings {
        INTEGER user_id PK,FK "NOT NULL; najviac jeden riadok na používateľa"
        INTEGER monthly_income_cents "NOT NULL; predvolene 0; nezáporné"
        INTEGER monthly_limit_cents "NULL alebo nezáporné"
    }
    transaction_requests {
        INTEGER user_id PK,FK "NOT NULL; zložený PK"
        TEXT operation_key PK "NOT NULL; zložený PK"
        TEXT payload_hash "NOT NULL"
        INTEGER transaction_id "NOT NULL; zámerne BEZ FK"
        TEXT response_json "NOT NULL"
        TEXT created_at "NOT NULL; predvolene teraz"
    }
    ai_quota {
        TEXT period PK "NOT NULL; zložený PK"
        TEXT scope PK "NOT NULL; obmedzený enum"
        INTEGER user_id PK "NOT NULL; globálna zástupná hodnota 0; BEZ FK"
        INTEGER count "NOT NULL; predvolene 0; nezáporné"
    }
    schedule_create_requests {
        INTEGER user_id PK, FK
        TEXT operation_key PK
        TEXT payload_hash
        INTEGER schedule_id
        TEXT response_json
    }
    portable_backup_restores {
        INTEGER user_id PK, FK
        TEXT digest PK
    }
    schedule_payments {
        INTEGER transaction_id PK, FK
        INTEGER schedule_id FK
        TEXT period
    }
    savings_goals {
        INTEGER seq PK
        INTEGER user_id FK
        TEXT id "jedinečné s user_id"
        TEXT name
        INTEGER target_cents
        TEXT due_on
        INTEGER archived
    }
    savings_entries {
        INTEGER seq PK
        INTEGER user_id FK
        TEXT goal_id FK
        TEXT id "jedinečné s user_id"
        INTEGER amount_cents
        TEXT recorded_on
    }
```

<a id="what-the-lines-mean"></a>
## Význam čiar

Všetkých 16 zobrazených vzťahov sú deklarované cudzie kľúče SQLite.
`||` znamená presne jedného rodiča; `|o` znamená nula alebo jeden
(cudzí kľúč môže byť NULL); `o{` znamená nula až mnoho potomkov.
Plné vzťahy sú identifikačné (kľúč rodiča je súčasťou PK potomka);
bodkované sú neidentifikačné, **nie** nevynucované. Všetky cudzie
kľúče sa pri štarte zapínajú pomocou `PRAGMA foreign_keys = ON`.

Cudzie kľúče používateľa pri mazaní kaskádujú. Voliteľné odkazy z výdavkov a plánov platieb používajú `NO ACTION`. Evidencia platieb a záznamy úspor sa odstránia pri odstránení ich rodiča. Trasa momentálne poskytuje vytvorenie/zoznam kategórií,
nie ich mazanie; nullable odkazy neznamenajú, že rodičovské záznamy
možno ľubovoľne vymazať.

<a id="database-constraints-versus-application-rules"></a>
## Databázové obmedzenia a pravidlá aplikácie

| Vynucuje databáza | Aplikácia navyše vynucuje |
|---|---|
| Jedinečnosť e-mailu používateľa; jedinečnosť kategórie `(user_id, name)` | Autentifikovaný prístup obmedzený na používateľa; cudzie riadky skryté alebo odmietnuté |
| Kladné centy výdavku/pravidelnej platby; nezáporný príjem/limit | Celočíselné hodnoty a strop 100000000 centov pomocou validátorov |
| Existenciu cieľa cudzieho kľúča | Kategória patrí rovnakému používateľovi; jedno-stĺpcový FK to nedokáže potvrdiť |
| Kladný alebo nulový počet všetkých splátok; počet zaplatených ≥ 0; deň 1…31 | Celkový počet nesmie klesnúť pod už zaplatený; stav aktivity sa mení pri platbe/úprave |
| Dátumové stĺpce sú neprázdny TEXT | Platné lokálne kalendárne dátumy a rozsahy špecifické pre trasu (bez dátového typu SQL pre dátum) |
| Enum rozsahu kvóty a nezáporné počítadlo | Obdobia podľa času servera; limity používateľa a globálne limity; miesta súbežnosti v procese |

`transaction_requests.transaction_id` zámerne **nemá FK**: vymazanie výdavku
zachová záznam o uložení s kľúčom, aby neskoré opakovanie výdavok nevytvorilo
znova. Cudzí kľúč používateľa zostáva vynucovaný. `ai_quota.user_id` tiež
**nemá FK**, pretože `0` predstavuje globálne počítadlo. Ani jeden
preto nemá čiaru vzťahu k príslušnej tabuľke. Tabuľka opisu AI ani návrhov
neexistuje.

História výdavkov, stav limitu a odhad zostatku sa počítajú pri načítaní. Tabuľka `schedule_payments` uchováva pôvodné obdobie úhrady. Vklady a opravy patria do `savings_entries`. Zápis k cieľu je viazaný zloženým cudzím kľúčom na účet aj cieľ. Import používa existujúcu tabuľku `transaction_requests`. `portable_backup_restores` eviduje odtlačky obnovených súborov.

## Zdroje a pokrytie

- [Špecifikácia limitov kategórií](../../qa/docs/analysis-category-limits.md):
  aditívna migrácia, existujúce riadky zostávajú `NULL`, opakovaný štart
  je bezpečný, databázový CHECK je povinný. [Zaznamenané lokálne výsledky](../../qa/docs/test-report-category-limits.md)
  predchádzali [datovanému publikovaniu](README.md#dated-publication-evidence--2026-09-29);
  [akceptácia 13/13 podľa vyjadrenia vlastníka](../../qa/docs/uat-category-limits.md)
  bola zaznamenaná na neskoršom pomenovanom testovacom zostavení.
- [Úplná schéma](../../../../src/schema.sql) a [štart / aditívna migrácia limitu](../../../../src/db.js).
- [Validátory vlastníctva a hodnôt](../../../../src/validate.js),
  [zápisy pravidelných platieb a odvodené polia](../../../../src/routes/schedules.js),
  [zápisy transakcií s kľúčom](../../../../src/routes/transactions.js),
  [rezervácie kvóty](../../../../src/ai/limits.js).
- [Predvolené hodnoty pri čítaní / stav limitu](../../../../src/settings.js)
  a [mesačná agregácia](../../../../src/routes/summary.js).
- [Migrácia TC-DB-001–006](../../../../qa/db/migration.test.js),
  [regresia uloženia s kľúčom](../../../../qa/ai/tests/idempotency.test.js),
  [bezpečnostné prehliadačové testy](../../../../qa/e2e/security.spec.js)
  a [prípady API](../../qa/docs/test-cases.md).
