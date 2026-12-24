'use strict';

const express = require('express');
const { db } = require('../db');
const { isValidDate, today } = require('../dates');
const { badRequest, conflict, notFound, name, MAX_AMOUNT_CENTS } = require('../validate');

const router = express.Router();
const FORMAT = 'wallet-goals-v1';
const MAX_BYTES = 90 * 1024;
const goalRows = db.prepare(`
  SELECT id, name, target_cents, due_on, archived
  FROM savings_goals WHERE user_id = ? ORDER BY seq`);
const entryRows = db.prepare(`
  SELECT goal_id, id, amount_cents, recorded_on
  FROM savings_entries WHERE user_id = ? ORDER BY seq`);
const putGoal = db.prepare(`
  INSERT INTO savings_goals(user_id, id, name, target_cents, due_on, archived)
  VALUES (?, ?, ?, ?, ?, ?)`);
const putEntry = db.prepare(`
  INSERT INTO savings_entries(user_id, goal_id, id, amount_cents, recorded_on)
  VALUES (?, ?, ?, ?, ?)`);

function fields(item, allowed) {
  if (!item || typeof item !== 'object' || Array.isArray(item) ||
      Object.keys(item).some(key => !allowed.includes(key))) {
    throw badRequest('Unexpected savings fields');
  }
}

function key(id) {
  if (typeof id !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(id)) {
    throw badRequest('A lowercase UUID v4 is required');
  }
  return id;
}

function goalData(row) {
  const title = name(row.name);
  if (!title.isWellFormed() || /[\u0000-\u001f]/.test(title)) throw badRequest('Invalid goal name');
  if (!Number.isInteger(row.target_cents) || row.target_cents < 1 || row.target_cents > MAX_AMOUNT_CENTS) {
    throw badRequest('Invalid savings target');
  }
  const due = row.due_on ?? null;
  if (due !== null && !isValidDate(due)) throw badRequest('Invalid due date');
  return { id: key(row.id), name: title, target_cents: row.target_cents, due_on: due };
}

function checkAmount(cents) {
  if (!Number.isInteger(cents) || cents === 0 || Math.abs(cents) > MAX_AMOUNT_CENTS) {
    throw badRequest('Enter a non-zero savings change in cents');
  }
}

function readArchive(userId) {
  const goals = goalRows.all(userId).map(row => ({ ...row, archived: !!row.archived, entries: [] }));
  const byId = new Map(goals.map(goal => [goal.id, goal]));
  for (const row of entryRows.all(userId)) {
    byId.get(row.goal_id).entries.push({ id: row.id, amount_cents: row.amount_cents, on: row.recorded_on });
  }
  return { format: FORMAT, goals };
}

// Use one validation path for restore and writes. The archive must stay small
// enough to round-trip through the normal server JSON parser (100 KiB).
function validateArchive(body) {
  fields(body, ['format', 'goals']);
  if (body.format !== FORMAT || !Array.isArray(body.goals)) throw badRequest('Invalid goals backup');
  const goalIds = new Set();
  const entryIds = new Set();
  const goals = body.goals.map(row => {
    fields(row, ['id', 'name', 'target_cents', 'due_on', 'archived', 'entries']);
    const goal = goalData(row);
    if (goalIds.has(goal.id) || row.name !== goal.name || !Object.hasOwn(row, 'due_on') ||
        typeof row.archived !== 'boolean' || !Array.isArray(row.entries)) {
      throw badRequest('Invalid or duplicate goal');
    }
    goalIds.add(goal.id);
    let balance = 0;
    const entries = row.entries.map(entry => {
      fields(entry, ['id', 'amount_cents', 'on']);
      const id = key(entry.id);
      checkAmount(entry.amount_cents);
      if (entryIds.has(id) || !isValidDate(entry.on)) throw badRequest('Invalid or duplicate savings entry');
      entryIds.add(id);
      balance += entry.amount_cents;
      if (balance < 0) throw badRequest('Savings cannot fall below zero');
      return { id, amount_cents: entry.amount_cents, on: entry.on };
    });
    return { ...goal, archived: row.archived, entries };
  });
  const result = { format: FORMAT, goals };
  if (Buffer.byteLength(JSON.stringify(result)) > MAX_BYTES) throw badRequest('Goals backup exceeds 90 KiB');
  return result;
}

function insertGoal(userId, goal) {
  putGoal.run(userId, goal.id, goal.name, goal.target_cents, goal.due_on, Number(goal.archived));
}

// Serialize retry checks with the writes, including across server processes.
// The response is always the latest ledger, so replay cannot rewind the UI.
function mutate(operation) {
  const change = db.transaction((userId, params, body) => {
    operation(userId, params, body);
    return validateArchive(readArchive(userId));
  });
  return (req, res) => res.set('Cache-Control', 'no-store').json(change.immediate(req.userId, req.params, req.body));
}

const snapshot = db.transaction(readArchive);
router.get('/', (req, res) => res.set('Cache-Control', 'no-store').json(snapshot(req.userId)));

const getGoal = db.prepare('SELECT * FROM savings_goals WHERE user_id = ? AND id = ?');
router.post('/', mutate((userId, _params, body) => {
  fields(body, ['id', 'name', 'target_cents', 'due_on']);
  const goal = goalData(body);
  const old = getGoal.get(userId, goal.id);
  if (!old) insertGoal(userId, { ...goal, archived: false });
  else if (old.name !== goal.name || old.target_cents !== goal.target_cents || old.due_on !== goal.due_on) {
    throw conflict('Goal ID already used');
  }
}));

router.post('/:id/entries', mutate((userId, params, body) => {
  fields(body, ['id', 'amount_cents']);
  const goal = getGoal.get(userId, key(params.id));
  if (!goal) throw notFound('Goal not found');
  checkAmount(body.amount_cents);
  const id = key(body.id);
  const old = db.prepare('SELECT goal_id, amount_cents FROM savings_entries WHERE user_id = ? AND id = ?')
    .get(userId, id);
  if (old) {
    if (old.goal_id !== goal.id || old.amount_cents !== body.amount_cents) throw conflict('Entry ID already used');
    return;
  }
  if (goal.archived) throw conflict('Reopen the goal before adding an entry');
  putEntry.run(userId, goal.id, id, body.amount_cents, today());
}));

router.patch('/:id', mutate((userId, params, body) => {
  fields(body, ['archived']);
  if (typeof body.archived !== 'boolean') throw badRequest('archived must be true or false');
  const result = db.prepare('UPDATE savings_goals SET archived = ? WHERE user_id = ? AND id = ?')
    .run(Number(body.archived), userId, key(params.id));
  if (!result.changes) throw notFound('Goal not found');
}));

router.post('/restore', mutate((userId, _params, body) => {
  const archive = validateArchive(body);
  const current = readArchive(userId);
  if (current.goals.length) {
    if (JSON.stringify(archive) !== JSON.stringify(current)) throw conflict('Restore requires an empty goals list');
    return;
  }
  for (const goal of archive.goals) {
    insertGoal(userId, goal);
    for (const entry of goal.entries) putEntry.run(userId, goal.id, entry.id, entry.amount_cents, entry.on);
  }
}));

module.exports = router;
