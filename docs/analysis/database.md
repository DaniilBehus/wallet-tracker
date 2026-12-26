**English** · [Slovenčina](../../locales/sk/docs/analysis/database.md)

# Database — modular data map and formal ERD

[← Back to README](../../README.md#start-here) · [Analysis index](README.md) · [Next: user goals →](use-cases.md)

[Open modular map](database.svg) · [Formal ERD SVG](formal/database.svg) · [Editable Mermaid source](database.mmd)

The map and ERD cover 14 application tables and 16 declared foreign keys. They include expenses, budgets, payment evidence, savings and backup restores. The category limit is nullable and SQLite enforces its CHECK constraint.

<!-- diagram-source: database.mmd -->

```mermaid
erDiagram
    users ||..o{ categories : owns
    users ||..o{ schedules : owns
    users ||..o{ transactions : owns
    users ||--o| settings : has
    users ||--o{ transaction_requests : scopes
    categories |o..o{ schedules : category_id
    categories |o..o{ transactions : category_id
    schedules |o..o{ transactions : schedule_id
    users ||--o{ schedule_create_requests : scopes
    users ||--o{ portable_backup_restores : scopes
    users ||..o{ savings_goals : owns
    savings_goals ||..o{ savings_entries : "user_id and goal_id"
    transactions ||--o| schedule_payments : "one payment record"
    schedules ||..o{ schedule_payments : "records payments"
    users ||--o{ monthly_budgets : "budget history"
    transactions ||--o| transaction_refunds : "total refund"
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
        INTEGER id PK "NOT NULL; autoincrement"
        TEXT email UK "NOT NULL"
        TEXT password_hash "NOT NULL"
        TEXT created_at "NOT NULL; default now"
    }
    categories {
        INTEGER id PK "NOT NULL; autoincrement"
        INTEGER user_id FK "NOT NULL"
        TEXT name "NOT NULL; unique with user_id"
        TEXT icon "NULL allowed"
        INTEGER monthly_limit_cents "NULL or >= 0 CHECK"
    }
    schedules {
        INTEGER id PK "NOT NULL; autoincrement"
        INTEGER user_id FK "NOT NULL"
        TEXT name "NOT NULL"
        INTEGER amount_cents "NOT NULL; greater than zero"
        INTEGER category_id FK "NULL allowed"
        INTEGER day_of_month "NOT NULL; 1 to 31"
        TEXT starts_on "NOT NULL"
        INTEGER total_count "NULL or greater than zero"
        INTEGER paid_count "NOT NULL; default 0; nonnegative"
        INTEGER active "NOT NULL; default 1"
        TEXT created_at "NOT NULL; default now"
    }
    transactions {
        INTEGER id PK "NOT NULL; autoincrement"
        INTEGER user_id FK "NOT NULL"
        INTEGER amount_cents "NOT NULL; greater than zero"
        INTEGER category_id FK "NULL allowed"
        TEXT spent_on "NOT NULL"
        TEXT note "NULL allowed"
        INTEGER schedule_id FK "NULL allowed"
        TEXT created_at "NOT NULL; default now"
    }
    settings {
        INTEGER user_id PK,FK "NOT NULL; at most one row per user"
        INTEGER monthly_income_cents "NOT NULL; default 0; nonnegative"
        INTEGER monthly_limit_cents "NULL or nonnegative"
    }
    transaction_requests {
        INTEGER user_id PK,FK "NOT NULL; composite PK"
        TEXT operation_key PK "NOT NULL; composite PK"
        TEXT payload_hash "NOT NULL"
        INTEGER transaction_id "NOT NULL; deliberately NO FK"
        TEXT response_json "NOT NULL"
        TEXT created_at "NOT NULL; default now"
    }
    ai_quota {
        TEXT period PK "NOT NULL; composite PK"
        TEXT scope PK "NOT NULL; constrained enum"
        INTEGER user_id PK "NOT NULL; global sentinel 0; NO FK"
        INTEGER count "NOT NULL; default 0; nonnegative"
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
        TEXT id "unique with user_id"
        TEXT name
        INTEGER target_cents
        TEXT due_on
        INTEGER archived
    }
    savings_entries {
        INTEGER seq PK
        INTEGER user_id FK
        TEXT goal_id FK
        TEXT id "unique with user_id"
        INTEGER amount_cents
        TEXT recorded_on
    }
```

## What the lines mean

All 16 relations shown are declared SQLite foreign keys. `||` means exactly
one parent; `|o` means zero or one (nullable FK); `o{` means zero to many children.
Solid relations are identifying (parent key participates in the child's PK);
dotted relations are non-identifying, **not** unenforced. All foreign keys are
enabled on boot with `PRAGMA foreign_keys = ON`.

The user foreign keys cascade on deletion. The optional links from expenses and schedules use `NO ACTION`. Payment evidence and savings entries cascade when their parent is deleted. The route currently exposes
category creation/listing, not category deletion; nullable references do not
mean referenced parents can be deleted freely.

## Database constraints versus application rules

| Database enforces | Application additionally enforces |
|---|---|
| User email uniqueness; `(user_id, name)` category uniqueness | Authenticated access scoped to user; foreign rows hidden or refused |
| Positive expense/schedule cents; nonnegative income/limit | Whole-integer values and the 100000000-cent ceiling via validators |
| FK target exists | Category belongs to the same user; a single-column FK cannot prove this |
| Positive-or-null total count; paid count ≥ 0; day 1…31 | Total count cannot fall below already-paid count; active state updated on pay/edit |
| Date columns are non-null TEXT | Valid local calendar dates and route-specific ranges (no SQL date type) |
| Quota scope enum and nonnegative counter | Server-time periods; per-user/global caps; process-local concurrency slots |

`transaction_requests.transaction_id` intentionally has **no FK**: deleting an
expense retains the keyed-save tombstone, preventing late retry from recreating
it. The user FK remains enforced. `ai_quota.user_id` also has **no FK**, because
`0` represents the global counter. Therefore neither has a relationship line to
the corresponding table. No AI description or draft table exists.

Spending history, limit status and the month-end estimate are calculated on read. `schedule_payments` stores the original payment period. Contributions and corrections live in `savings_entries`, linked to both account and goal by a composite foreign key. Imports reuse `transaction_requests`. `portable_backup_restores` records restored file digests.

## Source and coverage

- [Category-limit specification](../../qa/docs/analysis-category-limits.md):
  additive migration, existing rows stay `NULL`, repeated boot is safe, database
  CHECK required. [Recorded local results](../../qa/docs/test-report-category-limits.md)
  preceded the [dated publication](README.md#dated-publication-evidence--2026-09-29);
  [owner-reported 13/13 acceptance](../../qa/docs/uat-category-limits.md) was recorded on the later named test build.
- [Complete schema](../../src/schema.sql) and [boot / additive limit migration](../../src/db.js).
- [Ownership and value validators](../../src/validate.js), [schedule writes and derived fields](../../src/routes/schedules.js),
  [keyed transaction writes](../../src/routes/transactions.js), [quota reservations](../../src/ai/limits.js).
- [Read-time defaults / limit state](../../src/settings.js) and [month aggregation](../../src/routes/summary.js).
- [Migration TC-DB-001–006](../../qa/db/migration.test.js), [keyed-save regression](../../qa/ai/tests/idempotency.test.js),
  [security browser tests](../../qa/e2e/security.spec.js) and [API cases](../../qa/docs/test-cases.md).
