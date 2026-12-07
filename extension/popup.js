import {send} from './common.js';
const get = id => document.getElementById(id);
const origins = ['http://*/*', 'https://*/*'];
let tab, recording, busy = false;

async function refresh() {
  recording = await send('state');
  const url = tab?.url && /^https?:/.test(tab.url) ? new URL(tab.url) : null;
  get('status').textContent = recording ? 'Recording' : 'Selected tab';
  get('site').textContent = recording ? new URL(recording.origin).host : url?.host || 'Choose a website';
  get('count').textContent = recording ? recording.total + ' HTTP responses observed' : 'Starts here, after the page has loaded.';
  get('naming').hidden = !recording;
  get('record').textContent = recording ? 'Save receipt' : 'Start recording';
  get('record').disabled = busy || (!recording && (!url || tab.incognito));
}

get('record').addEventListener('click', async () => {
  if (busy) return;
  busy = true;
  get('record').disabled = true;
  get('notice').textContent = '';
  try {
    if (recording) {
      await send('save', {label: get('label').value});
      get('label').value = '';
      get('notice').textContent = 'Saved to your receipt book.';
    } else if (!await chrome.permissions.contains({origins})) {
      const access = new URL(chrome.runtime.getURL('access.html'));
      access.searchParams.set('tab', tab.id);
      access.searchParams.set('origin', new URL(tab.url).origin);
      await chrome.tabs.create({url: access.href});
      window.close();
    } else {
      await send('start', {tabId: tab.id});
    }
  } catch (error) { get('notice').textContent = error.message; }
  finally { busy = false; await refresh(); }
});
get('archive').addEventListener('click', () => chrome.tabs.create({url: chrome.runtime.getURL('book.html')}));
[tab] = await chrome.tabs.query({active: true, currentWindow: true});
await refresh();
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'session' && changes.active && !busy) refresh();
});
