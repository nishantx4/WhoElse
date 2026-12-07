import assert from 'node:assert/strict';
import {execFileSync, spawn} from 'node:child_process';
import {once} from 'node:events';
import {mkdir, writeFile} from 'node:fs/promises';
import path from 'node:path';
import puppeteer from 'puppeteer';

const output = path.resolve(process.env.SCREENSHOT_DIR || 'screenshots');
await mkdir(output, {recursive: true});
const server = spawn('python3', ['demo/server.py'], {stdio: ['ignore', 'pipe', 'inherit']});
let browser;
try {
  const [line] = await Promise.race([
    once(server.stdout, 'data'),
    once(server, 'exit').then(() => { throw new Error('The demo server did not start'); })
  ]);
  const origin = new URL(line.toString().trim().split(' ').at(-1)).origin;
  browser = await puppeteer.launch({
    pipe: true,
    headless: false,
    enableExtensions: true,
    defaultViewport: null,
    args: ['--no-sandbox', '--window-size=1280,1000']
  });
  const version = await browser.version();
  console.log('Running', version);
  const extension = await browser.installExtension(path.resolve('extension'));
  const base = 'chrome-extension://' + extension.id;
  const shop = await browser.newPage();
  await shop.goto(origin, {waitUntil: 'networkidle0'});
  await shop.screenshot({path: path.join(output, 'demo-shop.png'), fullPage: true});

  async function openPopup() {
    await shop.bringToFront();
    await extension.triggerAction(shop);
    const target = await browser.waitForTarget(t => t.url() === base + '/popup.html');
    const popup = await target.asPage();
    await popup.waitForSelector('#record:not([disabled])');
    return popup;
  }

  async function closePopup(popup) {
    if (!popup.isClosed()) await popup.close();
    await shop.bringToFront();
  }

  for (const [label, button, count] of [['Reject all', '#reject', 1], ['Accept all', '#accept', 2]]) {
    await shop.click('#reset');
    let popup = await openPopup();
    console.log('Starting', label);
    await popup.click('#record');
    if (label === 'Reject all') {
      const accessTarget = await browser.waitForTarget(t => t.url().startsWith(base + '/access.html?'));
      const access = await accessTarget.asPage();
      await access.waitForSelector('#allow:not([disabled])');
      await access.click('#allow');
      try {
        await access.waitForSelector('#return:not([hidden])', {timeout: 2000});
      } catch {
        console.log('First-use status:', await access.$eval('#status', node => node.textContent));
        execFileSync('python3', ['tests/approve-dialog.py', path.join(output, 'permission-dialog.png')], {stdio: 'inherit'});
        await access.waitForSelector('#return:not([hidden])', {timeout: 10000});
      }
      await access.click('#return');
    } else {
      await popup.waitForFunction(() => document.querySelector('#record').textContent === 'Save receipt');
      await closePopup(popup);
    }
    await shop.click(button);
    await shop.waitForFunction(() => document.querySelector('#feedback').textContent.includes('Save your receipt'));
    popup = await openPopup();
    await popup.waitForFunction(n => parseInt(document.querySelector('#count').textContent) === n, {}, count);
    await popup.type('#label', label);
    if (label === 'Accept all') {
      await (await popup.$('body')).screenshot({path: path.join(output, 'recording-popup.png')});
    }
    await popup.click('#record');
    await popup.waitForFunction(() => document.querySelector('#notice').textContent.includes('Saved'));
    await closePopup(popup);
    console.log(label, 'saved');
  }

  const book = await browser.newPage();
  await book.goto(base + '/book.html');
  await book.waitForSelector('.paper');
  const receipts = await book.evaluate(async () => (await chrome.storage.local.get('receipts')).receipts);
  assert.equal(receipts.length, 2);
  const [accept, reject] = receipts;
  assert.deepEqual([accept.label, reject.label], ['Accept all', 'Reject all']);
  assert.deepEqual(accept.hosts.map(h => h.host).sort(), ['127.0.0.1', 'localhost']);
  assert.deepEqual(reject.hosts.map(h => h.host), ['127.0.0.1']);
  assert.deepEqual([accept.total, reject.total], [2, 1]);
  assert.deepEqual(accept.after.localStorage.keys, ['side-a:analytics', 'side-a:choice']);
  assert.deepEqual(accept.after.sessionStorage.keys, ['side-a:listening-session']);
  assert.deepEqual(reject.after.localStorage.keys, ['side-a:choice']);
  assert.deepEqual(reject.after.sessionStorage.keys, []);
  await book.select('#compare', reject.id);
  await book.waitForFunction(() => document.querySelector('.paper h2').textContent === 'Accept all / Reject all');
  await book.screenshot({path: path.join(output, 'receipt-comparison.png'), fullPage: true});
  await writeFile(path.join(output, 'result.json'), JSON.stringify({browser: version, testedAt: new Date(), receipts}, null, 2));
  console.log('PASS: actual toolbar popup, both consent paths, observed hosts, storage keys and receipt comparison.');
} finally {
  await browser?.close();
  server.kill();
}
