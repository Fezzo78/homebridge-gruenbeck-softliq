'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { Platform } = require('../index');

function makePlatform() {
  const api = new EventEmitter();
  const platform = new Platform({ warn() {}, error() {}, info() {}, debug() {} }, { email: 'test@example.com', password: 'test' }, api);
  return { api, platform };
}

test('shutdown cancels scheduled work', async () => {
  const { api, platform } = makePlatform();
  let called = false;
  platform.schedule(() => { called = true; }, 10);
  api.emit('shutdown');
  await new Promise((resolve) => setTimeout(resolve, 25));
  assert.equal(called, false);
  assert.equal(platform.timers.size, 0);
});

test('shutdown resolves a pending live wait', async () => {
  const { api, platform } = makePlatform();
  let resolved = false;
  const waiting = platform.wait(60000).then(() => { resolved = true; });
  api.emit('shutdown');
  await waiting;
  assert.equal(resolved, true);
  assert.equal(platform.timers.size, 0);
});
