'use strict';

const fs = require('node:fs');
const { createHash } = require('node:crypto');

const outcomes = new Set(['passed', 'failed', 'timedOut', 'skipped', 'interrupted']);

function summarize(report) {
  const testsByProject = new Map();
  function visit(suite) {
    for (const spec of suite.specs || []) {
      if (!/^[\w+=/-]+$/.test(spec.id || '')) throw Error('Missing scenario identity');
      for (const test of spec.tests) {
        const name = test.projectName;
        if (!/^[a-z0-9-]+$/.test(name)) throw Error('Unexpected project name');
        if (!testsByProject.has(name)) testsByProject.set(name, []);
        const attempts = test.results || [];
        if (attempts.some(result => !outcomes.has(result.status) ||
            !Number.isSafeInteger(result.duration) || result.duration < 0)) throw Error('Invalid attempt');
        testsByProject.get(name).push({
          id: createHash('sha256').update(spec.id).digest('hex').slice(0, 16),
          durationMs: attempts.reduce((sum, attempt) => sum + attempt.duration, 0),
          retries: Math.max(0, attempts.length - 1),
          firstFailure: Boolean(attempts[0] && ['failed', 'timedOut', 'interrupted'].includes(attempts[0].status)),
          flaky: test.status === 'flaky',
          unexpected: test.status === 'unexpected',
          skipped: test.status === 'skipped' || attempts.length === 0,
        });
      }
    }
    for (const child of suite.suites || []) visit(child);
  }
  for (const suite of report.suites) visit(suite);
  if (!testsByProject.size) throw Error('No scenarios were reported');
  const projects = Object.fromEntries([...testsByProject.entries()].sort().map(([name, tests]) => {
    const ids = tests.map(test => test.id).sort();
    if (new Set(ids).size !== tests.length) throw Error('Duplicate scenario identity in ' + name);
    return [name, {
      fingerprint: createHash('sha256').update(ids.join('\n')).digest('hex'),
      count: tests.length,
      durationMs: tests.reduce((sum, test) => sum + test.durationMs, 0),
      retries: tests.reduce((sum, test) => sum + test.retries, 0),
      firstFailures: tests.filter(test => test.firstFailure).length,
      flaky: tests.filter(test => test.flaky).length,
      unexpected: tests.filter(test => test.unexpected).length,
      skipped: tests.filter(test => test.skipped).length,
      slowest: tests.sort((a, b) => b.durationMs - a.durationMs || a.id.localeCompare(b.id))
        .slice(0, 5).map(({ id, durationMs }) => ({ id, durationMs })),
    }];
  }));
  const version = report.config?.version;
  if (!/^\d+\.\d+\.\d+$/.test(version || '')) throw Error('Missing Playwright version');
  return { version, projects };
}

function compare(previous, current) {
  const names = Object.keys(current.projects);
  if (previous.version !== current.version || Object.keys(previous.projects).length !== names.length ||
      names.some(name => previous.projects[name]?.fingerprint !== current.projects[name].fingerprint)) {
    throw Error('Reports use different Playwright versions, projects or scenarios');
  }
  return Object.fromEntries(names.map(name => [
    name, current.projects[name].durationMs - previous.projects[name].durationMs,
  ]));
}

if (require.main === module) {
  try {
    const [report, baseline, ...extra] = process.argv.slice(2);
    if (!report || extra.length) throw Error('Usage: node scripts/ci-trends.js report.json [baseline-report.json]');
    const read = path => summarize(JSON.parse(fs.readFileSync(path, 'utf8')));
    const summary = read(report);
    const deltas = baseline ? compare(read(baseline), summary) : undefined;
    process.stdout.write(JSON.stringify({ ...summary, durationDeltaMs: deltas }, null, 2) + '\n');
  } catch (error) {
    console.error('Browser summary failed: ' + (error.code || error.message));
    process.exitCode = 1;
  }
}

module.exports = { summarize, compare };
