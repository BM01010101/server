'use strict';

const fs = require('fs');
const path = require('path');

const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, '..', 'data');
const USERS_FILE = path.join(DATA_DIR, 'users.json');

let cache = null;
let queue = Promise.resolve();

function load() {
  if (cache) return cache;
  try {
    cache = JSON.parse(fs.readFileSync(USERS_FILE, 'utf8'));
  } catch (err) {
    if (err.code !== 'ENOENT') {
      console.error(`[store] Could not read ${USERS_FILE}: ${err.message}`);
    }
    cache = { users: [] };
  }
  if (!cache || !Array.isArray(cache.users)) cache = { users: [] };
  return cache;
}

function persist() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const tmp = `${USERS_FILE}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(cache, null, 2));
  fs.renameSync(tmp, USERS_FILE);
}

/**
 * Applies a change to the user store and writes it to disk.
 * Mutations are queued so two concurrent sign-ups cannot overwrite each other.
 * Throw inside `fn` to reject the change (nothing is written).
 */
function mutate(fn) {
  const run = queue.then(() => {
    const result = fn(load());
    persist();
    return result;
  });
  queue = run.then(
    () => {},
    () => {},
  );
  return run;
}

const findByEmail = (email) => load().users.find((user) => user.email === email) || null;
const findById = (id) => load().users.find((user) => user.id === id) || null;

module.exports = { findByEmail, findById, mutate };
