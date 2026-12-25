#!/usr/bin/env node
// Unit test for extension/bridge.js: runs it against a mocked window and
// `browser` API and checks which documents may start a request.
// Usage: node tools/bridge-test.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const source = readFileSync(path.join(here, '..', 'extension', 'bridge.js'), 'utf8');

// Objects built inside the VM have its own Object.prototype; compare as JSON.
const plain = (x) => JSON.parse(JSON.stringify(x));

// A fresh document with its own bridge. `request()` posts what page.js posts;
// any page can post it too.
function boot({ origin = 'https://webauthn.io', isSecureContext = true } = {}) {
  const listeners = [];
  const posted = [];
  const ports = [];
  const window = {
    origin,
    isSecureContext,
    addEventListener: (type, fn) => { if (type === 'message') listeners.push(fn); },
    postMessage: (data) => posted.push(data),
  };
  const browser = {
    runtime: {
      connect: ({ name }) => {
        const port = {
          name,
          sent: [],
          onMessage: { addListener: (fn) => { port.reply = fn; } },
          onDisconnect: { addListener() {} },
          postMessage: (m) => port.sent.push(m),
          disconnect() {},
        };
        ports.push(port);
        return port;
      },
      onMessage: { addListener() {} },
    },
  };
  vm.runInNewContext(source, { window, browser });

  function request() {
    const data = { type: 'phone-passkeys:request', requestId: 'r1', cmd: 'get', publicKey: { challenge: 'AQ' } };
    for (const fn of listeners) fn({ source: window, data });
  }
  const responses = () => plain(posted.filter((m) => m.type === 'phone-passkeys:response'));
  return { ports, request, responses };
}

let passed = 0;
async function test(name, fn) {
  try { await fn(); passed++; console.log(`ok   ${name}`); }
  catch (e) { console.log(`FAIL ${name}\n     ${e.stack}`); process.exitCode = 1; }
}

await test('a secure document reaches the background and gets its answer', () => {
  const { ports, request, responses } = boot();
  request();
  assert.equal(ports.length, 1);
  assert.equal(ports[0].name, 'phone-passkeys-request');
  assert.deepEqual(plain(ports[0].sent), [{ type: 'start', requestId: 'r1', cmd: 'get', publicKey: { challenge: 'AQ' } }]);
  assert.deepEqual(responses(), []);
  ports[0].reply({ credential: { id: 'abc' } });
  assert.deepEqual(responses(), [{ type: 'phone-passkeys:response', requestId: 'r1', credential: { id: 'abc' } }]);
});

await test('an insecure context is left to the browser', () => {
  // An https frame inside an http page: its origin alone looks fine.
  const { ports, request, responses } = boot({ isSecureContext: false });
  request();
  assert.equal(ports.length, 0);
  assert.deepEqual(responses(), [{ type: 'phone-passkeys:response', requestId: 'r1', useNative: true }]);
});

await test('an opaque origin is left to the browser', () => {
  const { ports, request, responses } = boot({ origin: 'null' });
  request();
  assert.equal(ports.length, 0);
  assert.deepEqual(responses(), [{ type: 'phone-passkeys:response', requestId: 'r1', useNative: true }]);
});

console.log(`\n${passed} test(s) passed${process.exitCode ? ', some FAILED' : ''}`);
