**English** · [Slovenčina](../../locales/sk/docs/support/quality.md)

# Reproduce the Wallet QA workflows

## Finance and recovery

- [Gherkin scenarios](../../qa/python/features/finance.feature) cover a retried refund and a budget that starts in the current month. Install `qa/python/requirements.txt` and run `python -m pytest qa/python/test_finance_bdd.py`. The pytest fixture starts Wallet on loopback with temporary SQLite data.
- Run `node --test qa/db/recovery.test.js` for the SQLite recovery drill. It exercises committed WAL writes, checks the new finance tables, and detects an orphaned foreign key and unexpected content. [Backup guide](backup.md).

## Lost replies and browser matrix

Install the repository browser revisions with `npx playwright install chromium firefox webkit`. Enable `WALLET_WEBKIT=1` and `WALLET_FIREFOX=1` for the managed E2E command. Chromium covers the full suite in two viewports. Firefox covers lost replies during CSV import and savings contributions. WebKit covers CSV replay and offline restart. The offline checks use emulation.

```powershell
$env:WALLET_WEBKIT = '1'
$env:WALLET_FIREFOX = '1'
node qa/e2e-runner/run.js -g 'overlapping statements|lost savings reply|offline expense survives restart' --workers=2
```

The loss tests commit each first request on the disposable server and drop its reply in the browser. The UI retries, and the API confirms the single resulting write.

The GitHub workflow publishes a browser summary per attempt. To derive local metrics from a full Playwright report, use `node scripts/ci-trends.js <report.json>`. Add an explicitly selected baseline report from the same runner, OS and coverage to compare durations. The tool checks Playwright version and scenario identities per project. It excludes paths, raw errors and attachments. Use the Playwright report to investigate individual scenarios.

## Local load with Locust

Install `qa/load/requirements.txt` in your QA Python. Run `node qa/load/run-locust.js`, setting `PYTHON` if needed. The runner uses a disposable server, seeds 1,000 expenses and runs five users for ten seconds. Locust verifies search pagination, total spending and month-end forecast. Reports are written to ignored `qa/reports/locust`.

## Disposable Compose environment

Run `docker compose up --build --wait`, then open `http://127.0.0.1:3038`. Set `WALLET_QA_PORT` when needed. Use synthetic data. `docker compose down` ends the run. The temporary SQLite database is discarded when the container stops. This workflow requires a working Docker Engine.
