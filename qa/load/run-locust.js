'use strict';

const { spawn } = require('node:child_process');
const { randomUUID } = require('node:crypto');
const Database = require('better-sqlite3');
const { startServer, capture, localToday, isolatedEnv } = require('../contract/support');
const { mkdirSync } = require('node:fs');

async function run() {
  const server = await startServer('off');
  try {
    const registered = await capture(server, 'POST', '/api/auth/register', {
      body: { email: 'load@example.test', password: randomUUID() },
    });
    if (registered.status !== 201) throw Error('Could not create load fixture');
    const token = registered.body.token;
    const configured = await capture(server, 'PATCH', '/api/settings', {
      token, body: { monthly_income_cents: 150000 },
    });
    if (configured.status !== 200) throw Error('Could not configure load fixture');

    const db = new Database(server.databasePath, { fileMustExist: true });
    try {
      const insert = db.prepare(`INSERT INTO transactions (user_id, amount_cents, spent_on, note)
        SELECT id, 100, ?, 'Sample expense' FROM users WHERE email = ?`);
      const day = localToday();
      db.transaction(() => {
        for (let i = 0; i < 1000; i++) insert.run(day, 'load@example.test');
      })();
    } finally { db.close(); }

    mkdirSync('qa/reports/locust', { recursive: true });
    const output = 'qa/reports/locust/' + randomUUID();
    console.log('Load report prefix ' + output);
    const status = await new Promise((resolve, reject) => {
      const python = spawn(process.env.PYTHON || 'python', [
        '-c', 'import os, runpy, site; [site.addsitedir(p) for p in os.environ.get("PYTHONPATH", "").split(os.pathsep) if p]; runpy.run_module("locust", run_name="__main__")',
        '-f', 'qa/load/locustfile.py', '--headless',
        '--users', '5', '--spawn-rate', '5', '--run-time', '10s', '--csv', output,
      ], {
        env: {
          ...isolatedEnv(),
          ...(process.env.PYTHONPATH ? { PYTHONPATH: process.env.PYTHONPATH } : {}),
          WALLET_LOCUST_TOKEN: token, WALLET_LOCUST_TARGET: server.baseUrl,
        }, stdio: 'inherit',
      });
      python.on('error', reject);
      python.on('close', resolve);
    });
    if (status !== 0) throw Error('Locust run failed');
  } finally { await server.stop(); }
}

run().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
