import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { once } from 'node:events';
import { test } from 'node:test';
import vm from 'node:vm';

const workerSource = await readFile(new URL('../extension/worker.js', import.meta.url), 'utf8');
const shopSource = await readFile(new URL('../demo/shop.js', import.meta.url), 'utf8');

function browserStorage() {
  const data = new Map();
  return {
    get length() { return data.size; },
    key(index) { return [...data.keys()][index]; },
    setItem(key, value) { data.set(key, value); },
    removeItem(key) { data.delete(key); }
  };
}

function extensionStorage() {
  const data = {};
  return {
    async get(key) { return { [key]: structuredClone(data[key]) }; },
    async set(updates) { Object.assign(data, structuredClone(updates)); },
    async remove(key) { delete data[key]; }
  };
}

function event() {
  return { addListener(listener) { this.emit = listener; } };
}

function fixture(origin) {
  const localStorage = browserStorage();
  const sessionStorage = browserStorage();
  const tabId = 3;
  const page = vm.createContext({window: {localStorage, sessionStorage}, location: {origin}});
  const chrome = {
    runtime: { getURL: path => 'chrome-extension://test/' + path, onMessage: event() },
    action: { async setBadgeText() {}, async setBadgeBackgroundColor() {} },
    storage: { session: extensionStorage(), local: extensionStorage() },
    scripting: { async executeScript({func, args}) {
      const run = vm.runInContext('(' + func.toString() + ')', page);
      return [{result: run(...args)}];
    } },
    tabs: { async get() { return {id: tabId, url: origin, status: 'complete'}; }, onRemoved: event() },
    webRequest: { onResponseStarted: event() },
    webNavigation: { onBeforeNavigate: event() }
  };
  function boot() {
    vm.runInNewContext(workerSource, {chrome, URL, crypto: {randomUUID}, console});
  }
  boot();
  function response(url, id = tabId) {
    chrome.webRequest.onResponseStarted.emit({tabId: id, timeStamp: Date.now(), url, type: 'xmlhttprequest'});
  }
  const controls = new Map();
  function control(selector) {
    if (!controls.has(selector)) controls.set(selector, {});
    return controls.get(selector);
  }
  vm.runInNewContext(shopSource, {
    document: {querySelector: control}, localStorage, sessionStorage, URL, location: new URL(origin),
    async fetch(input, options) {
      const url = new URL(input, origin);
      const res = await fetch(url, options);
      assert.equal(res.status, 204);
      response(url.href);
      return res;
    }
  });
  async function send(action, fields = {}) {
    const result = await new Promise(resolve => chrome.runtime.onMessage.emit(
      {action, tabId, ...fields}, {url: chrome.runtime.getURL('popup.html')}, resolve
    ));
    assert.ok(result.ok, result.error);
    return result.data;
  }
  return {boot, send, response, click: selector => control(selector).onclick(), chrome, tabId};
}

test('two consent choices against the live demo server', async t => {
  const server = spawn(process.env.PYTHON || 'python3', ['server.py', '--port', '0'], {
    cwd: new URL('../demo/', import.meta.url), stdio: ['ignore', 'pipe', 'inherit']
  });
  t.after(() => server.kill());
  const [line] = await Promise.race([once(server.stdout, 'data'), once(server, 'exit').then(() => {
    throw new Error('Demo server could not start');
  })]);
  const origin = new URL(line.toString().trim().split(' ').at(-1)).origin;
  assert.equal((await fetch(origin)).status, 200);
  const {send, click, response, boot, chrome, tabId} = fixture(origin);

  await send('start');
  response('https://unrelated.example/elsewhere', tabId + 1);
  await click('#reject');
  await send('save', {label: 'Reject all'});
  await click('#reset');
  await send('start');
  await click('#accept');
  await send('state');
  boot();
  await send('save', {label: 'Accept all'});

  const [accept, reject] = await send('history');
  assert.equal(accept.label, 'Accept all');
  assert.equal(reject.total, 1);
  assert.equal(accept.total, 2);
  assert.deepEqual(Array.from(accept.hosts, h => h.host).sort(), ['127.0.0.1', 'localhost']);
  assert.deepEqual(Array.from(reject.after.localStorage.keys), ['side-a:choice']);
  assert.deepEqual(Array.from(accept.after.localStorage.keys), ['side-a:analytics', 'side-a:choice']);
  assert.deepEqual(Array.from(accept.after.sessionStorage.keys), ['side-a:listening-session']);
  assert.doesNotMatch(JSON.stringify(accept), /events\/listen/);

  await send('start');
  chrome.webNavigation.onBeforeNavigate.emit({tabId, frameId: 0, timeStamp: Date.now()});
  assert.equal(await send('state'), null);
  const [interrupted] = await send('history');
  assert.equal(interrupted.reason, 'navigated');
  assert.equal(interrupted.after, null);
  await send('delete', {id: interrupted.id});
  assert.equal((await send('history')).length, 2);
});
