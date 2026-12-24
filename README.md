**English** · [Slovenčina](locales/sk/README.md)

<div align="center">

# Wallet Tracker

**Track spending on a phone; inspect the tests and defect reports behind every key flow.**

[![CI](https://github.com/DaniilBehus/wallet-tracker/actions/workflows/ci.yml/badge.svg)](https://github.com/DaniilBehus/wallet-tracker/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-087f6d.svg)](LICENSE)

[Analyst portfolio](#analyst-portfolio) · [Screenshots](#screenshots) · [Start here](#start-here) · [QA evidence](#qa-evidence) · [Quick start](#quick-start)

</div>

## Analyst portfolio

Explore how a personal-project feature moves from a business rule to a model,
working code and test evidence. These are descriptive models, not enterprise
experience or proof of owner acceptance.

<p align="center">
  <a href="docs/analysis/use-cases.svg"><img src="docs/analysis/use-cases.svg" width="720" alt="Modular Wallet capability map: account access connects expenses, categories, schedules, budgets, month review and optional AI drafts"></a>
</p>

<p align="center"><strong>Capabilities, not a screen map</strong> · <a href="docs/analysis/use-cases.svg">Open full-size map</a> · <a href="docs/analysis/use-cases.md">Read the scope and formal UML source</a></p>

**Choose a model:**

- [Category-limit map](docs/analysis/category-limit-process.md): set or clear a budget; saving an expense is never blocked by it.
- [Monthly-limit map](docs/analysis/monthly-limit-process.md): compare actual spending with the overall limit.
- [AI expense map](docs/analysis/ai-expense-process.md): describe → review → explicitly save, with refusal and cancellation paths.
- [Capability map](docs/analysis/use-cases.md): what a person can accomplish, and what is outside scope.
- [Draft-and-save map](docs/analysis/draft-save-sequence.md): component responsibilities, keyed retries and transaction boundaries.
- [Data-model map](docs/analysis/database.md): declared relationships, constraints and the category-limit column.

These SVGs are explanatory modular maps. Each analysis page also links its
retained formal BPMN, Mermaid or UML SVG and editable model where applicable.

**Follow one feature: category budgets**

1. [Business goal and rules](qa/docs/analysis-category-limits.md#1-business-goal-scope-and-assumptions) and [user stories / acceptance criteria](qa/docs/analysis-category-limits.md#2-requirements-and-acceptance-criteria).
2. [Process model](docs/analysis/category-limit-process.md) → [data model](docs/analysis/database.md) → [category API](src/routes/categories.js) and [summary calculation](src/routes/summary.js).
3. [Browser regression](qa/e2e/category-limits.spec.js) → [requirement-to-test traceability](qa/docs/analysis-category-limits.md#5-traceability) → [recorded results](qa/docs/test-report-category-limits.md).
4. [Owner-reported 13/13 category-limit acceptance](qa/docs/uat-category-limits.md) on the named synthetic-data test build; the [current-build record](qa/docs/uat-current-build.md) keeps optional lost Save/Pay response **NOT RUN**.

[All models, source files and dated publication evidence](docs/analysis/README.md) ·
[Whole-API contract and executable checks](docs/api/README.md) ·
[Selenium + Python browser checks](qa/selenium/README.md)

## Screenshots

<p align="center">
  <a href="docs/screenshots/1-add.png"><img src="docs/screenshots/1-add.png" width="350" alt="Add screen with amount keypad, category choices and Save button"></a>
  &nbsp;
  <a href="docs/screenshots/2-month.png"><img src="docs/screenshots/2-month.png" width="350" alt="Month screen showing €822.70 spent against an €800 limit and a category breakdown"></a>
</p>

<p align="center"><strong>Add an expense</strong> · <strong>Review the month and its limit</strong><br>Real app screens with demo account data</p>

A personal finance web app for expenses, monthly spending limits, recurring
charges and loan instalments. The repository includes its test design, automated
checks, recorded results and defect investigations.

<details>
<summary><strong>More screens: upcoming payments and schedules</strong></summary>

<p align="center">
  <a href="docs/screenshots/3-upcoming.png"><img src="docs/screenshots/3-upcoming.png" width="270" alt="Upcoming subscription payments and remaining loan instalments"></a>
  &nbsp;
  <a href="docs/screenshots/4-schedules.png"><img src="docs/screenshots/4-schedules.png" width="270" alt="Schedule form for recurring payments and finite loans"></a>
</p>

Subscriptions repeat; loans stop after a set number of instalments. Both use the same
schedule model. Recreate these four screenshots with `npm run screenshots`.

</details>

## Start here

- **See the app:** [Screenshots](#screenshots) → [Product scope](spec/architecture.md#1-product-and-scope)
- **Review analysis:** [Analyst portfolio](#analyst-portfolio) → [models and evidence paths](docs/analysis/README.md)
- **Run it:** [Quick start](#quick-start) → [Test setup](docs/testing.md)
- **Support it:** [Support pack](docs/support/README.md) → [Runbook](docs/support/runbook.md)
- **Review QA work:** [QA evidence](#qa-evidence) → [Monthly limit case study](qa/docs/analysis-monthly-limit.md)
- **Inspect the provisional synthetic import:** [Scope and owner decisions](qa/docs/analysis-synthetic-import.md) → [API routes](src/routes/imports.js) → [offline regression](qa/import/synthetic-import.test.js), [test-only loopback HTTP demonstrator](qa/import/provider-adapter.test.js), and [browser review test](qa/e2e/synthetic-import.spec.js). The browser only offers a fixed fictitious record; no provider connector is claimed.
- **Read the code:** [Folder map](#architecture) → [Architecture notes](spec/architecture.md)

For the API, open the [OpenAPI contract, runnable checks and recorded coverage](docs/api/README.md).

## QA evidence

**Start with [current QA status](docs/qa-status.md), [test design](qa/docs/test-design.md), browse the [test cases](qa/docs/test-cases.md),
then follow a [defect from reproduction to regression](qa/docs/defects/).**

| Evidence | Open the source |
|---|---|
| Plan and case design | [Test plan](qa/docs/test-plan.md) · [Design method](qa/docs/test-design.md) · [Case catalogue](qa/docs/test-cases.md) |
| API and database | [Postman collection](qa/api/wallet.postman_collection.json) · [pytest scenarios](qa/python/test_api.py) · [migration tests](qa/db/migration.test.js) · [synthetic import regression](qa/import/synthetic-import.test.js) |
| Browser flows | [Playwright specs](qa/e2e/) · [page objects](qa/e2e/pages/) · [Selenium + pytest checks](qa/selenium/) |
| Accessibility | [Browser regression](qa/a11y/) · [Local evidence and limits](qa/docs/accessibility-baseline.md) |
| Concurrency and load | [Race runner](qa/race/run.js) · [k6 workloads](qa/load/) |
| Recorded results | [Monthly limit report](qa/docs/test-report-monthly-limit.md) · [GitHub CI](https://github.com/DaniilBehus/wallet-tracker/actions/workflows/ci.yml) |
| AI boundaries | [AI case study](qa/docs/ai-case-study.md) · [evaluation limits](qa/docs/ai-evaluation.md) |

GitHub Actions runs the secret scan, migration, API, Python, Playwright, Selenium and offline AI checks.
The self-check command enforces eight invariant and coverage gates.
[Run the suites and inspect their setup →](docs/testing.md)

### Case study: a monthly spending limit

Follow one feature from requirements to acceptance checks. The analysis covers a
decision table, boundaries, states, risks, traceability and change impact.

**Follow the evidence:** [requirement](qa/docs/analysis-monthly-limit.md#2-requirements-and-acceptance-criteria)
→ [decision table](qa/docs/analysis-monthly-limit.md#3-decision-table--limit-state)
→ [test cases](qa/docs/test-cases.md#api--monthly-spending-limit--folder-12)
→ [recorded result](qa/docs/test-report-monthly-limit.md#4-results--the-local-run-of-2026-09-23)
→ [remaining acceptance limit](qa/docs/uat-monthly-limit.md#recorded-run--2026-09-23).

[Read the complete analysis](qa/docs/analysis-monthly-limit.md) · [inspect the browser test](qa/e2e/month.spec.js) · [review the migration test](qa/db/migration.test.js)

The report distinguishes recorded local results from reproducible checks. The
migration tests include a repeatable negative control; the UAT ran twice on a
disposable database — an agent's rehearsal, then the owner's own pass of all
eleven steps on build `3d4e9a7`, signed off on 2026-09-24 with no defects and
one presentation finding (UAT-OBS-01).

### Defects worth opening

| Finding | Investigation |
|---|---|
| Failed logins blocked unrelated requests | [BUG-004: load test and bcrypt fix](qa/docs/defects/BUG-004-bcrypt-blocks-event-loop.md) |
| Concurrent writes returned 500 | [BUG-012: two-process SQLite race](qa/docs/defects/BUG-012-deferred-transaction-500.md) |
| An unsupported currency became a EUR draft | [AI negative-case investigation](qa/docs/ai-case-study.md) |

[Full defect register: reproduction → root cause → fix → regression check](log/BUGS.md)

## Quick start

[History, estimates, savings and imports](docs/support/planning.md) · In the server app, open **Month** for six months of spending and savings goals, **Upcoming** for a month-end estimate, or **Add → CSV & receipts** to review a file.

In **Month → Search & filter**, combine a note, category, dates within the selected month and an amount range. The count follows your filters across pages. The chart and total always cover the whole month. **Reset** shows all expenses again. See [backups and offline use](docs/support/backup.md) for file limits and recovery.

**Requires stable Node.js `^22.14.0 || >=23.6.0` with Node-API 10+.** The installed SQLite binding needs Node-API 10; older 22.x and 23.0–23.5 runtimes are rejected before native loading. Use a current patched supported LTS release for normal use; CI's exact 22.14.0 pin is a compatibility-floor check, not a security recommendation. Clone the repository, then install the locked dependencies:

```bash
git clone https://github.com/DaniilBehus/wallet-tracker.git
cd wallet-tracker
npm ci
```

Copy `.env.example` to `.env` (`cp .env.example .env` on macOS/Linux,
`Copy-Item .env.example .env` in PowerShell). Set `JWT_SECRET` to a long random value.
You can generate one locally with:

```bash
node -e "console.log(require('node:crypto').randomBytes(48).toString('hex'))"
npm start
```

Open **http://127.0.0.1:3000**. The standard app binds explicitly to IPv4 loopback,
runs locally with SQLite and needs no AI key. For deliberate LAN listening, set
`WALLET_HOST` explicitly (for example `WALLET_HOST=0.0.0.0 npm start` on a POSIX
shell, or `$env:WALLET_HOST='0.0.0.0'; npm start` in PowerShell). An unset or empty
value stays loopback; generic `HOST` is ignored. A broader bind is not proof of
safe deployment: review firewall, authentication and network exposure separately.

For API, Python, browser and load test prerequisites, see [Running the tests](docs/testing.md).

## AI expense entry

Describe one expense in English, Ukrainian or Slovak, review the suggested fields,
then save. The server validates the amount, date and category; retrying a save uses
an idempotency key. The normal keypad remains available.

```bash
npm run ai:demo
```

The demo opens at **http://localhost:3100**, uses its own database and accepts seven
fixed example sentences. **It uses sample responses and never calls an AI service.**

The AI layer has 237 offline tests, 25 browser scenarios across two viewports,
and a 116-row fixture corpus. These check the application and evaluator;
**real-model quality has not been measured** (`MODEL_QUALITY=NOT_MEASURED`).
One offline test is skipped on hosts where file symlinks require extra privileges.

[Screenshots & modes](docs/ai-feature.md) · [Feature contract](spec/ai-expense-entry.md) · [Evaluation method & limits](qa/docs/ai-evaluation.md)

## Architecture

**Node.js `^22.14.0 || >=23.6.0` (Node-API 10+) · Express · SQLite · JWT · bcrypt**
Plain HTML, CSS and JavaScript in the browser. Four runtime dependencies, no frontend build step.

| Decision | Why it matters |
|---|---|
| Store money as integer cents | Avoid floating-point errors in totals |
| Calculate derived values on read | Keep the next charge and remaining loan balance consistent |
| Return 404 for another user's row | Avoid confirming that someone else's record exists |

| Location | Contents |
|---|---|
| [`src/`](src/) · [`public/`](public/) | Express API, SQLite schema and browser interface |
| [`qa/`](qa/) | Test suites, test design, cases and reports |
| [`spec/architecture.md`](spec/architecture.md) | Detailed architecture and development notes |
| [`docs/design-system.md`](docs/design-system.md) | Interface palette, component rules and visual checks |
| [`log/BUGS.md`](log/BUGS.md) | Defect register and regression evidence |
| [`scripts/`](scripts/) | Self-check gates and screenshot generator |

## Known limits

- The AI entry has not produced a result from a real model. The corpus labels were
  written by the normaliser's author and have not been independently reviewed.
- Phone coverage uses emulated viewports. There is no cross-browser test matrix.
- The app uses local SQLite. No deployment configuration, Docker setup, penetration
  test, dependency-CVE scan or offline sync is included.
- On restricted hosts, Playwright may need permission to launch Chromium.
  GitHub Actions is the reference browser environment.

---

Personal project by [Daniil Behus](https://github.com/DaniilBehus) · [MIT license](LICENSE)
