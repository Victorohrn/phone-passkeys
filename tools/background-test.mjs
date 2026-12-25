#!/usr/bin/env node
// Unit test for extension/background.js: runs it against a mocked `browser`
// API and a manual clock, and checks the request state machine (origin
// handling, fallback when the host is missing, the setup tab, the dialog
// window, the watchdog and the host status cache).
// Usage: node tools/background-test.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const policySource = readFileSync(path.join(here, '..', 'extension', 'policy.js'), 'utf8');
const source = readFileSync(path.join(here, '..', 'extension', 'background.js'), 'utf8');

const flush = () => new Promise((r) => setImmediate(r));
// Objects built inside the VM have its own Object.prototype; compare as JSON.
const plain = (x) => JSON.parse(JSON.stringify(x));

function event() {
  const fns = [];
  return {
    addListener: (fn) => fns.push(fn),
    fire: (...args) => fns.map((fn) => fn(...args)),
  };
}

// A fresh background page with its own mocks and clock.
// `frames` maps a frame id to what the content script of its parent reports
// about it: { parent, origin (of the parent), allow, srcOrigin }.
function boot({ hostInstalled = true, frames = {} } = {}) {
  let now = 0;
  let timerId = 0;
  const timers = new Map();
  const clock = {
    setTimeout: (fn, ms) => { timers.set(++timerId, { at: now + (ms || 0), fn }); return timerId; },
    clearTimeout: (id) => { timers.delete(id); },
    async advance(ms) {
      await flush(); // deliver pending events (e.g. a failed host spawn) first
      const end = now + ms;
      for (;;) {
        const due = [...timers.entries()].filter(([, t]) => t.at <= end).sort((a, b) => a[1].at - b[1].at)[0];
        if (!due) break;
        timers.delete(due[0]);
        now = due[1].at;
        due[1].fn();
        await flush();
      }
      now = end;
      await flush();
    },
  };

  const state = { natives: [], windows: [], removedWindows: [], focusedWindows: [], tabs: [], pings: 0 };
  const onConnect = event();
  const onMessage = event();

  const browser = {
    runtime: {
      getURL: (p) => `moz-extension://test/${p}`,
      onConnect,
      onMessage,
      onInstalled: event(),
      lastError: null,
      sendNativeMessage: async () => {
        state.pings++;
        if (!hostInstalled) throw new Error('No such native application phone_passkeys_host');
        return { type: 'pong', version: '9.9.9', bluetooth: true };
      },
      connectNative: () => {
        const port = {
          sent: [],
          onMessage: event(),
          onDisconnect: event(),
          // Firefox encodes native messages as JSON, so a BigInt throws here.
          postMessage: (m) => port.sent.push(plain(m)),
          disconnect: () => { port.disconnected = true; },
        };
        state.natives.push(port);
        if (!hostInstalled) {
          queueMicrotask(() => port.onDisconnect.fire({ error: { message: 'No such native application' } }));
        }
        return port;
      },
    },
    tabs: {
      create: async (o) => { state.tabs.push(o.url); return {}; },
      sendMessage: async (tabId, msg) => {
        assert.equal(msg.type, 'phone-passkeys:container');
        const f = frames[msg.frameId];
        if (!f) throw new Error('Could not establish connection. Receiving end does not exist.');
        return { frameId: f.parent, origin: f.origin, allow: f.allow ?? null, srcOrigin: f.srcOrigin ?? null };
      },
    },
    windows: {
      create: async (o) => { const w = { id: 100 + state.windows.length, ...o }; state.windows.push(w); return w; },
      remove: async (id) => { state.removedWindows.push(id); },
      update: async (id, o) => { if (o.focused) state.focusedWindows.push(id); },
    },
  };

  const context = vm.createContext({
    browser, console: { log() {} }, URL, Promise, queueMicrotask, crypto,
    setTimeout: clock.setTimeout, clearTimeout: clock.clearTimeout,
  });
  vm.runInContext(policySource, context);
  vm.runInContext(source, context);

  // Connects a content-script port as the given frame and starts a request.
  function request({ url = 'https://webauthn.io/login', tabUrl = url, frameId = 0, cmd = 'get', publicKey = { challenge: 'AQ', rpId: 'webauthn.io' }, extra = {}, tab = { id: 5, url: tabUrl, windowId: 1, active: true } } = {}) {
    const port = {
      name: 'phone-passkeys-request',
      sender: { url, frameId, tab },
      replies: [],
      onMessage: event(),
      onDisconnect: event(),
      postMessage: (m) => port.replies.push(m),
    };
    onConnect.fire(port);
    port.onMessage.fire({ type: 'start', requestId: `r${Math.random()}`, cmd, publicKey, ...extra });
    return port;
  }

  // Connects the page of a dialog window, as dialog.js does when it loads.
  function dialog(win = state.windows.at(-1)) {
    const port = {
      name: 'phone-passkeys-dialog',
      sender: { url: win.url },
      received: [],
      onMessage: event(),
      onDisconnect: event(),
      postMessage: (m) => port.received.push(m),
    };
    onConnect.fire(port);
    return port;
  }

  return { state, clock, request, dialog, onMessage, flush };
}

let passed = 0;
async function test(name, fn) {
  try { await fn(); passed++; console.log(`ok   ${name}`); }
  catch (e) { console.log(`FAIL ${name}\n     ${e.stack}`); process.exitCode = 1; }
}

await test('the origin comes from the sender, not from page data', async () => {
  const { state, request } = boot();
  request({ url: 'https://webauthn.io/x', extra: { origin: 'https://bank.example' } });
  const start = state.natives[0].sent[0];
  assert.equal(start.type, 'start');
  assert.equal(start.origin, 'https://webauthn.io');
  assert.equal(start.topOrigin, undefined);
  assert.equal(start.crossOrigin, undefined);
});

await test('origins the host cannot serve go to the browser', async () => {
  const { state, request } = boot();
  const port = request({ url: 'http://127.0.0.1:8080/' });
  assert.deepEqual(plain(port.replies), [{ useNative: true }]);
  assert.equal(state.natives.length, 0);
});

await test('a tab the user is not looking at is left to the browser', async () => {
  const { state, clock, request } = boot();
  const port = request({ tab: { id: 5, url: 'https://webauthn.io/login', windowId: 1, active: false } });
  await clock.advance(1000);
  assert.deepEqual(plain(port.replies), [{ useNative: true }]);
  assert.equal(state.natives.length, 0);
  assert.equal(state.windows.length, 0);
  // The tab in front is served, and so is a sender that is not a tab.
  for (const tab of [{ id: 6, url: 'https://webauthn.io/login', windowId: 1, active: true }, null]) {
    const shown = request({ tab });
    await clock.advance(1000);
    assert.deepEqual(plain(shown.replies), []);
    shown.onMessage.fire({ type: 'cancel' });
  }
  assert.equal(state.windows.length, 2);
});

await test('an allowed cross-origin iframe runs with its top origin', async () => {
  const { state, request } = boot({
    frames: { 3: { parent: 0, origin: 'https://shop.example', allow: 'publickey-credentials-get', srcOrigin: 'https://idp.example' } },
  });
  request({ url: 'https://idp.example/frame', tabUrl: 'https://shop.example/', frameId: 3 });
  await flush();
  const start = state.natives[0].sent[0];
  assert.equal(start.topOrigin, 'https://shop.example');
  assert.equal(start.crossOrigin, true);
});

await test('a cross-origin iframe without allow= is left to the browser', async () => {
  const { state, request } = boot({ frames: { 3: { parent: 0, origin: 'https://shop.example' } } });
  const port = request({ url: 'https://ads.example/frame', tabUrl: 'https://shop.example/', frameId: 3 });
  await flush();
  assert.deepEqual(plain(port.replies), [{ useNative: true }]);
  assert.equal(state.natives.length, 0);
});

await test('create needs its own feature', async () => {
  const { state, request } = boot({
    frames: { 3: { parent: 0, origin: 'https://shop.example', allow: 'publickey-credentials-get *' } },
  });
  const port = request({ url: 'https://idp.example/frame', tabUrl: 'https://shop.example/', frameId: 3, cmd: 'create' });
  await flush();
  assert.deepEqual(plain(port.replies), [{ useNative: true }]);
  assert.equal(state.natives.length, 0);
});

await test('a disallowed frame cannot grant the feature to a frame it embeds', async () => {
  // shop.example > ads.example (no allow) > ads.example (allow="... *")
  const { state, request } = boot({
    frames: {
      4: { parent: 3, origin: 'https://ads.example', allow: 'publickey-credentials-get *' },
      3: { parent: 0, origin: 'https://shop.example' },
    },
  });
  const port = request({ url: 'https://ads.example/inner', tabUrl: 'https://shop.example/', frameId: 4 });
  await flush();
  assert.deepEqual(plain(port.replies), [{ useNative: true }]);
  assert.equal(state.natives.length, 0);
});

await test('A inside B inside A is cross-origin', async () => {
  const { state, request } = boot({
    frames: {
      7: { parent: 6, origin: 'https://b.example', allow: 'publickey-credentials-get *' },
      6: { parent: 0, origin: 'https://a.example', allow: 'publickey-credentials-get *' },
    },
  });
  request({ url: 'https://a.example/inner', tabUrl: 'https://a.example/', frameId: 7 });
  await flush();
  const start = state.natives[0].sent[0];
  assert.equal(start.crossOrigin, true);
  assert.equal(start.topOrigin, 'https://a.example');
});

await test('same-origin frames need no allow attribute', async () => {
  const { state, request } = boot({ frames: { 2: { parent: 0, origin: 'https://webauthn.io' } } });
  request({ url: 'https://webauthn.io/frame', frameId: 2 });
  await flush();
  const start = state.natives[0].sent[0];
  assert.equal(start.crossOrigin, undefined);
  assert.equal(start.topOrigin, undefined);
});

await test('frames whose parent does not answer are left to the browser', async () => {
  const { state, request } = boot();
  const port = request({ url: 'https://webauthn.io/frame', frameId: 9 });
  await flush();
  assert.deepEqual(plain(port.replies), [{ useNative: true }]);
  assert.equal(state.natives.length, 0);
});

await test('a page that goes away during the policy check starts nothing', async () => {
  const { state, request } = boot({ frames: { 2: { parent: 0, origin: 'https://webauthn.io' } } });
  const port = request({ url: 'https://webauthn.io/frame', frameId: 2 });
  port.onDisconnect.fire();
  await flush();
  assert.equal(state.natives.length, 0);
});

await test('the page window gets the focus back only after a dialog', async () => {
  const { state, clock, request } = boot();
  request().onMessage.fire({ type: 'cancel' });
  await clock.advance(1000);
  assert.equal(state.windows.length, 0);
  assert.deepEqual(state.focusedWindows, []);
  const port = request();
  await clock.advance(1000);
  assert.equal(state.windows.length, 1);
  port.onMessage.fire({ type: 'cancel' });
  assert.deepEqual(state.focusedWindows, [1]);
});

await test('missing host: hand back to the browser, no dialog, setup tab once per session', async () => {
  const { state, clock, request } = boot({ hostInstalled: false });
  const first = request();
  await clock.advance(1000);
  assert.deepEqual(plain(first.replies), [{ useNative: true }]);
  assert.equal(state.windows.length, 0, 'no dialog window flashes open');
  assert.equal(state.tabs.length, 1);
  await clock.advance(10 * 60 * 1000);
  const second = request();
  await clock.advance(1000);
  assert.deepEqual(plain(second.replies), [{ useNative: true }]);
  assert.equal(state.tabs.length, 1, 'the setup tab is not reopened');
});

await test('the dialog names the asking site until the host has accepted the rpId', async () => {
  const { state, clock, request, dialog } = boot();
  request({ url: 'https://login.example.com/', publicKey: { challenge: 'AQ', rpId: 'example.com' } });
  await clock.advance(1000);
  const win = dialog();
  assert.equal(win.received.at(-1).rpId, 'login.example.com');
  state.natives[0].onMessage.fire({ type: 'qr', svg: '<svg/>' });
  assert.equal(win.received.at(-1).rpId, 'example.com');
});

await test('an rpId the host refuses is never shown as the site name', async () => {
  const { state, clock, request, dialog } = boot();
  request({ url: 'http://localhost:8080/', publicKey: { challenge: 'AQ', rpId: 'accounts.google.com' } });
  await clock.advance(1000);
  const win = dialog();
  state.natives[0].onMessage.fire({ type: 'error', name: 'SecurityError', message: 'The rpId is not allowed.' });
  assert.equal(win.received.at(-1).state, 'error');
  assert.deepEqual(win.received.map((m) => m.rpId), ['localhost', 'localhost']);
});

await test('successful ceremony: dialog opens, credential is relayed, dialog closes', async () => {
  const { state, clock, request } = boot();
  const port = request();
  const native = state.natives[0];
  native.onMessage.fire({ type: 'qr', svg: '<svg/>' });
  await flush();
  assert.equal(state.windows.length, 1);
  native.onMessage.fire({ type: 'result', credential: { id: 'abc' } });
  await clock.advance(2000);
  assert.deepEqual(plain(port.replies), [{ credential: { id: 'abc' } }]);
  assert.deepEqual(state.removedWindows, [state.windows[0].id]);
  assert.ok(!native.sent.some((m) => m.type === 'cancel'), 'a completed request is not cancelled');
  assert.equal(native.disconnected, true);
});

await test('a window that loads after its request was aborted cannot end the next one', async () => {
  const { state, request, dialog } = boot();
  const first = request();
  state.natives[0].onMessage.fire({ type: 'qr', svg: '<svg id="1"/>' });
  first.onMessage.fire({ type: 'cancel' });
  const second = request();
  const late = dialog(state.windows[0]);
  late.onDisconnect.fire();
  assert.deepEqual(plain(second.replies), []);
  assert.deepEqual(plain(late.received), [{ type: 'close' }]);

  state.natives[1].onMessage.fire({ type: 'qr', svg: '<svg id="2"/>' });
  assert.equal(dialog(state.windows[1]).received[0].qrSvg, '<svg id="2"/>');
  state.natives[1].onMessage.fire({ type: 'result', credential: { id: 'abc' } });
  assert.deepEqual(plain(second.replies), [{ credential: { id: 'abc' } }]);
});

await test('an error dialog that loads late shows its own error until it is closed', async () => {
  const { state, clock, request, dialog } = boot();
  request();
  state.natives[0].onMessage.fire({ type: 'error', name: 'SecurityError', message: 'The rpId is not allowed.' });
  const next = request();
  const late = dialog(state.windows[0]);
  assert.equal(late.received[0].state, 'error');
  assert.equal(late.received[0].detail, 'The rpId is not allowed.');
  await clock.advance(8000);
  assert.deepEqual(state.removedWindows, [state.windows[0].id]);
  late.onDisconnect.fire();
  assert.deepEqual(plain(next.replies), []);
  assert.deepEqual(plain(dialog(state.windows[0]).received), [{ type: 'close' }]);
});

await test('a second page with the address of an open dialog does not take it over', async () => {
  const { state, request, dialog } = boot();
  const port = request();
  state.natives[0].onMessage.fire({ type: 'qr', svg: '<svg/>' });
  const shown = dialog();
  const copy = dialog();
  copy.onDisconnect.fire();
  assert.deepEqual(plain(port.replies), []);
  assert.deepEqual(plain(copy.received), [{ type: 'close' }]);
  state.natives[0].onMessage.fire({ type: 'state', state: 'connected' });
  assert.equal(shown.received.at(-1).state, 'connected');
});

await test('a second concurrent request is rejected', async () => {
  const { request } = boot();
  request();
  const second = request();
  assert.equal(second.replies[0].error.name, 'NotAllowedError');
});

await test('options that cannot be sent to the host fail that request only', async () => {
  const { state, clock, request } = boot();
  const port = request({ publicKey: { challenge: 'AQ', rpId: 'webauthn.io', timeout: 1n } });
  assert.equal(port.replies[0]?.error.name, 'EncodingError');
  await clock.advance(1000);
  assert.equal(state.windows.length, 0);
  const next = request();
  assert.equal(next.replies.length, 0);
  assert.equal(state.natives[1].sent[0].type, 'start');
});

await test('an rpId that is not a string is left for the host to refuse', async () => {
  const { state, request } = boot();
  // Survives structured clone, but cannot be converted to a string.
  const port = request({ publicKey: { challenge: 'AQ', rpId: { toString: null, valueOf: null } } });
  assert.equal(state.natives.length, 1);
  state.natives[0].onMessage.fire({ type: 'error', name: 'EncodingError', message: 'invalid options' });
  assert.equal(port.replies[0].error.name, 'EncodingError');
  assert.equal(request().replies.length, 0);
});

await test('the watchdog ends a request whose host never answers', async () => {
  const { state, clock, request } = boot();
  const port = request();
  await clock.advance(10 * 60 * 1000);
  assert.equal(port.replies.length, 0);
  await clock.advance(61 * 1000);
  assert.equal(port.replies[0].error.name, 'NotAllowedError');
  assert.ok(state.natives[0].sent.some((m) => m.type === 'cancel'));
  // The next request is accepted again.
  const next = request();
  assert.equal(next.replies.length, 0);
});

// Runs a request that the host ends with the given error, dialog open.
async function failWith(name, message) {
  const { state, request, dialog } = boot();
  const port = request();
  state.natives[0].onMessage.fire({ type: 'qr', svg: '<svg/>' });
  const win = dialog();
  state.natives[0].onMessage.fire({ type: 'error', name, message });
  return { page: plain(port.replies), shown: win.received.at(-1).detail };
}

await test('the page is not told why the phone refused, the user is', async () => {
  const generic = [{ error: { name: 'NotAllowedError', message: 'The operation either timed out or was not allowed.' } }];
  for (const reason of ['Your phone has no passkey for this site.', 'The request was declined on your phone.']) {
    const { page, shown } = await failWith('NotAllowedError', reason);
    assert.deepEqual(page, generic);
    assert.equal(shown, reason);
  }
});

await test('other host errors reach the page unchanged', async () => {
  const { page, shown } = await failWith('SecurityError', 'The rpId is not allowed.');
  assert.deepEqual(page, [{ error: { name: 'SecurityError', message: 'The rpId is not allowed.' } }]);
  assert.equal(shown, 'The rpId is not allowed.');
});

await test('host status is cached, and refreshed on request', async () => {
  const { state, onMessage } = boot();
  const ask = (msg) => onMessage.fire(msg)[0];
  assert.equal(state.pings, 1, 'the cache is warmed at startup');
  assert.equal((await ask({ type: 'hostStatus' })).installed, true);
  await ask({ type: 'hostStatus' });
  assert.equal(state.pings, 1);
  await ask({ type: 'hostStatus', fresh: true });
  assert.equal(state.pings, 2);
});

console.log(`\n${passed} test(s) passed${process.exitCode ? ', some FAILED' : ''}`);
