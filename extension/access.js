import {send} from './common.js';

const params = new URLSearchParams(location.search);
const tabId = Number(params.get('tab'));
const origin = params.get('origin');
const allow = document.querySelector('#allow');
const back = document.querySelector('#return');
const status = document.querySelector('#status');

document.querySelector('#site').textContent = origin || 'No site selected';
allow.disabled = !(tabId > 0 && origin);

allow.onclick = async () => {
  allow.disabled = true;
  try {
    const granted = await chrome.permissions.request({origins: ['http://*/*', 'https://*/*']});
    if (!granted) throw new Error('Access was declined. You can try again or close this tab.');
    await send('start', {tabId, origin});
    allow.hidden = true;
    back.hidden = false;
    status.textContent = 'Recording started.';
  } catch (error) {
    status.textContent = error.message;
    allow.disabled = false;
  }
};

back.onclick = async () => {
  try {
    await chrome.tabs.update(tabId, {active: true});
    window.close();
  } catch { status.textContent = 'The original tab has closed.'; }
};
