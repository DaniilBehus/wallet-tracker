**English** · [Slovenčina](../../locales/sk/docs/support/planning.md)

# Review expenses and plan the month

These tools belong to the signed-in server app. [Wallet Offline](backup.md) has its own local profile. Transferring a file is a manual step.

## Find what changed

1. Open **Month**. Use **Previous month** or **Next month** to move through history. **This month** brings you back.
2. The six-month chart ends with the selected month. A month without expenses shows zero. The comparison uses the preceding full month, so the current month is still in progress. Past months also show the latest recorded income and overall limit effective for that month. Older periods without a budget record are marked unavailable.
3. Choose **Filter by category** to inspect the entries behind a total. Use **Search & filter** to narrow by note, dates within that month, category or amount. **Show more** keeps the filters. **Reset** restores all rows for that month. Filters leave the chart and monthly total unchanged.

### Record a refund

Open a manual or imported expense and enter the cumulative refund in **Total refunded (€)**. A €100 purchase with €30 refunded counts as €70 in the purchase month. A fully refunded purchase remains visible with €0 net spending. Clear the field to remove the correction. For a refund on your bank statement, find and edit the original expense. Schedule payments are outside this workflow.

## Check the month-end estimate

In **Upcoming**, expand **Payment breakdown**. Wallet subtracts recorded spending and outstanding scheduled payments due from today through month-end from monthly income. For example, €100 income less €12 spent and €20 reserved leaves €68. Paying the €20 brings spending to €32 and releases the reserve. The estimate stays at €68.

**Pay** counts toward the month of the original payment date. A later change to the expense date does not move that payment record. Completed schedules, overdue amounts and uncertain payments are excluded from the reserve. Older or deleted payments can leave gaps. Review these separately before relying on the estimate. A missing match alone does not establish a debt.

## Track savings separately

Open **Month → Savings goals**. Enter a name, target in euros and optional date. Record contributions or corrections. Corrections cannot take savings below zero. Archive a goal to pause contributions and reopen it to resume. These entries track progress separately from spending and the estimate.

Use **Back up or restore goals** to save `wallet-goals-v1.json` privately. The 90 KiB limit covers all goals, archived goals and contributions. Restore into an empty goals list. The [expense backup](backup.md) excludes this ledger.

## Import expenses with a review step

Use **Add → CSV & receipts** over HTTPS or localhost. The browser reads the file. Only selected fields and a derived identifier go to the Wallet server for review. A preview makes no changes. Verify the dates, amounts and categories before **Confirm import**.

### Statement

Export UTF-8 CSV with a header. Choose the separator and date format, then match the columns. An ID is optional. Here is a fictitious example.

```csv
date;description;amount;currency;id
2025-03-14;"Market, centre";-12,50;EUR;demo-14
2025-03-15;Bus;-2,00;EUR;demo-15
```

- Use negative EUR debits, without thousands separators. The app flags credits, refunds, unsupported currencies and invalid rows. The limits are 512 KiB, 500 rows, 80 columns and 50 selected expenses per batch.
- Prefer unique transaction IDs. Without an ID, identity depends on the file and row. Review overlapping statements. A different ID with the same date and amount requires an explicit choice.
- If the response is lost, retry the same confirmation. Reusing an ID with different details or after deleting the original expense can produce a conflict. An invalid batch saves no rows.

#### Check the statement totals

Choose **Preview selected**. **Statement breakdown** totals the valid EUR debits in the entire file. Skipped rows are counted separately. Choose **Edit selection** to see why each was skipped. Each group shows the row count and original statement amount.

| Status | Example | What happens when you confirm |
|---|---:|---|
| Already imported | €80 | Wallet skips the earlier import. |
| Ready to import | €35 | Wallet saves the selected expenses. |
| Needs review | €5 | A possible duplicate stays out unless you include it as a separate expense. |
| Not selected | €0 | These rows were never checked for duplicates and stay out. |

Of the €120 in the file, €35 will be saved. If the €5 purchase was separate, select it to bring the import to €40. If you edited an amount, check the adjusted total beside **Confirm import**. [Overlapping statement test](../../qa/e2e/month.spec.js#L977)

### Receipt

Choose a JPEG, PNG or WebP up to 10 MiB. On first use the app loads the OCR worker, one WebAssembly engine and English language data from the Wallet server, about 7 MB altogether. Recognition runs on the device. The photo stays in the browser.

Check the draft against the receipt. The reader looks for a printed euro total, a date and a possible shop name. Photo quality, language and layout affect accuracy. Fill missing fields manually and select a category. **Cancel** clears the draft. Reusing exactly the same photo keeps the same identifier. Another photo of the same purchase can still require manual review.

The [browser OCR test](../../qa/e2e/month.spec.js#L914) uses three synthetic PNG images. These examples cover printed layouts. Glare and blur in camera photos can affect recognition.

| Sample | Printed amounts | Expected draft |
|---|---|---|
| MESTO MARKET | CELKOM €8.40 | 13 Mar 2025 · €8.40 |
| GREEN MARKET | SPOLU €12.50, DPH €2, cash €20, change €7.50 | 14 Mar 2025 · €12.50 |
| MINI MARKET | SPOLU €6.50, CELKOM €9.50 | 15 Mar 2025 · enter amount manually |

### What the files preserve

A portable expense file contains imported expenses as ordinary entries. It excludes import retry identifiers, payment schedules and the savings ledger. For complete recovery including these records, follow the [SQLite backup procedure](backup.md).
