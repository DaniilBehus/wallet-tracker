# Wallet backups and offline use

Open **This month → Backup and offline Wallet** in the server app. A portable
JSON file contains one account's categories, manual expenses, income and limits.
It holds no login credentials. Treat it as private financial data. Version 1
supports files up to 90 KiB. Profiles containing schedules or linked payments
need the full SQLite copy below.

To restore a portable file, open **Restore into a fresh account** in Wallet or
**Restore into a fresh profile** in Wallet Offline. Wallet validates the whole
file before replacing untouched starter categories. It rejects a populated
destination and recognises the same restore after restart.

For Wallet Offline on iPhone, open the deployed HTTPS address ending in
`/offline/`, wait for **Ready for offline use**, and add it to the Home Screen.
Keep the origin stable across updates. Increment the cache revision in
`public/offline/sw.js` whenever a precached file changes. Publish the entire
static package together so its service worker can install a complete revision. Test with sample data in airplane mode
before relying on it. Export copies periodically to Files. The phone pilot can
add expenses, view monthly totals and transfer files. Schedule payments and AI
remain features of the server version.

## Full SQLite copy

Run from the Wallet directory with Node dependencies installed. Use absolute
paths in a private folder with access limited to the owner.

```powershell
node scripts/backup-database.js "C:/path/to/wallet.db" "C:/private/wallet-snapshot.db"
```

SQLite's online backup API includes committed data from WAL. The command accepts
a new destination only and verifies integrity and foreign keys. The copy
contains all accounts, password hashes, schedules, payments and replay records.
The server configuration and any signing secret are managed separately.

Restore to a new filename with the same command using the snapshot as the
source. Start a test process with DB_PATH pointing at the restored file and
compare totals and payment history before switching the normal instance to it.
Keep the original file until the restored instance is accepted. Test against a
separate port and database. Do not copy a live SQLite database using a plain
file copy while its WAL may contain committed writes.
