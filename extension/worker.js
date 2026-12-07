const MAX_RECEIPTS = 24;
const MAX_HOSTS = 150;
let active;
let queue = chrome.storage.session.get('active').then(state => { active = state.active; });

function enqueue(task) {
  const result = queue.then(task);
  queue = result.catch(error => console.error('WhoElse:', error.message));
  return result;
}

function pageOrigin(url) {
  try {
    const parsed = new URL(url);
    if (['http:', 'https:'].includes(parsed.protocol)) return parsed.origin;
  } catch {}
  return null;
}

async function readStorage(tabId, expectedOrigin) {
  try {
    const [frame] = await chrome.scripting.executeScript({
      target: {tabId},
      args: [expectedOrigin],
      func: origin => {
        if (location.origin !== origin) return null;
        const result = {};
        for (const area of ['localStorage', 'sessionStorage']) {
          try {
            const store = window[area];
            const keys = [];
            if (store.length <= 100) {
              for (let i = 0; i < store.length; i++) {
                const key = store.key(i);
                if (key !== null && key.length <= 128) keys.push(key);
              }
            }
            result[area] = {count: store.length, keys: keys.sort()};
          } catch { result[area] = null; }
        }
        return result;
      }
    });
    return frame.result;
  } catch { return null; }
}

async function history() {
  return (await chrome.storage.local.get('receipts')).receipts || [];
}

async function start(tabId, expectedOrigin) {
  if (active) throw new Error('Finish the current recording first.');
  const tab = await chrome.tabs.get(tabId);
  if (tab.incognito) throw new Error('Recording is unavailable in private windows.');
  const origin = pageOrigin(tab.url);
  if (!origin || tab.status !== 'complete') throw new Error('Open a fully loaded HTTP or HTTPS page first.');
  if (expectedOrigin && origin !== expectedOrigin) throw new Error('The selected tab changed sites. Start again from its toolbar.');
  const before = await readStorage(tabId, origin);
  const current = await chrome.tabs.get(tabId);
  if (current.status !== 'complete' || pageOrigin(current.url) !== origin) throw new Error('The page changed. Try again.');
  active = {id: crypto.randomUUID(), tabId, origin, started: Date.now(), before, hosts: [], total: 0, overflow: 0};
  await chrome.storage.session.set({active});
  await chrome.action.setBadgeBackgroundColor({color: '#936149'});
  await chrome.action.setBadgeText({text: 'REC', tabId});
}

async function finish(label, reason, ended = Date.now()) {
  if (!active) throw new Error('There is no recording to save.');
  const {tabId, ...receipt} = active;
  const after = reason === 'saved' ? await readStorage(tabId, receipt.origin) : null;
  const receipts = await history();
  const saved = {...receipt, after, label: label.trim().slice(0, 50) || 'Visit', reason, ended};
  await chrome.storage.local.set({receipts: [saved, ...receipts.filter(r => r.id !== receipt.id)].slice(0, MAX_RECEIPTS)});
  await chrome.storage.session.remove('active');
  active = null;
  await chrome.action.setBadgeText({text: '', tabId}).catch(() => {});
}

function observe(details) {
  if (details.tabId < 0) return;
  enqueue(async () => {
    if (!active || details.tabId !== active.tabId || details.timeStamp < active.started) return;
    const host = new URL(details.url).hostname;
    let row = active.hosts.find(item => item.host === host);
    if (!row && active.hosts.length < MAX_HOSTS) {
      row = {host, count: 0, types: []};
      active.hosts.push(row);
    }
    if (row) {
      row.count++;
      if (!row.types.includes(details.type)) row.types.push(details.type);
    } else active.overflow++;
    active.total++;
    await chrome.storage.session.set({active});
  });
}

chrome.webRequest.onResponseStarted.addListener(observe, {urls: ['http://*/*', 'https://*/*']});

function closeVisit(tabId, time, reason) {
  enqueue(async () => {
    if (active?.tabId === tabId && time >= active.started) await finish('', reason, time);
  });
}

chrome.webNavigation.onBeforeNavigate.addListener(event => {
  if (event.frameId === 0) closeVisit(event.tabId, event.timeStamp, 'navigated');
});
chrome.tabs.onRemoved.addListener(tabId => closeVisit(tabId, Date.now(), 'tab closed'));

chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (!sender.url?.startsWith(chrome.runtime.getURL(''))) return;
  enqueue(async () => {
    switch (msg.action) {
      case 'state':
        return active ? {tabId: active.tabId, total: active.total, origin: active.origin} : null;
      case 'history':
        return history();
      case 'start':
        return start(msg.tabId, msg.origin);
      case 'save':
        return finish(msg.label || '', 'saved');
      case 'delete':
        return chrome.storage.local.set({receipts: (await history()).filter(r => r.id !== msg.id)});
      default:
        throw new Error('Unknown action.');
    }
  }).then(data => reply({ok: true, data}), error => reply({ok: false, error: error.message}));
  return true;
});
