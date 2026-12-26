'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { summarize, compare } = require('../../scripts/ci-trends');

function sample(id = 'test-1', duration = 10) {
  return { config: { version: '1.62.1' }, suites: [{ specs: [{
    id, tests: [{
      projectName: 'desktop-firefox', status: 'flaky',
      results: [{ status: 'failed', duration: 25, error: 'private fixture' }, { status: 'passed', duration }],
    }],
  }] }] };
}

test('browser summary counts first failures and hides error details', () => {
  const result = summarize(sample());
  const project = result.projects['desktop-firefox'];
  assert.equal(project.firstFailures, 1);
  assert.equal(project.flaky, 1);
  assert.equal(project.retries, 1);
  assert.equal(project.durationMs, 35);
  assert.equal(project.unexpected, 0);
  assert.doesNotMatch(JSON.stringify(result), /private fixture/);
  assert.deepEqual(compare(result, summarize(sample('test-1', 17))), { 'desktop-firefox': 7 });
});

test('browser comparison rejects different scenario sets', () => {
  assert.throws(() => compare(summarize(sample()), summarize(sample('different-test'))), /different/);
});
