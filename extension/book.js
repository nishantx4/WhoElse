import {dateLabel, el, send} from './common.js';

const detail = document.querySelector('#detail');
let receipts = [], selected, compareId;

function cellTable(headers, rows) {
  const table = el('table');
  const head = table.createTHead().insertRow();
  headers.forEach(title => head.append(el('th', title)));
  const body = table.createTBody();
  for (const values of rows) {
    const row = body.insertRow();
    values.forEach(value => row.append(el('td', value)));
  }
  return table;
}

function section(parent, title) {
  const part = el('section', undefined, 'part');
  part.append(el('h3', title));
  parent.append(part);
  return part;
}

function storageNote(receipt, area) {
  const start = receipt.before?.[area], end = receipt.after?.[area];
  if (!start || !end) return 'Snapshot unavailable';
  const count = start.count + ' → ' + end.count + ' keys';
  if (start.keys.length !== start.count || end.keys.length !== end.count) return count + ' · key list truncated';
  const added = end.keys.filter(k => !start.keys.includes(k));
  const removed = start.keys.filter(k => !end.keys.includes(k));
  const changes = [...added.map(k => '+ ' + k), ...removed.map(k => '− ' + k)];
  return count + (changes.length ? '\n' + changes.join('\n') : ' · same keys');
}

function render() {
  const receipt = receipts.find(r => r.id === selected) || receipts[0];
  const nav = document.querySelector('#visits');
  nav.replaceChildren();
  detail.replaceChildren();
  document.querySelector('#tally').textContent = receipts.length + ' / 24 saved';
  for (const item of receipts) {
    const button = el('button', undefined, 'visit');
    button.setAttribute('aria-current', item === receipt ? 'true' : 'false');
    button.append(el('strong', item.label), el('span', new URL(item.origin).host), el('small', dateLabel(item.started)));
    button.onclick = () => { selected = item.id; compareId = null; render(); };
    nav.append(button);
  }
  if (!receipt) {
    detail.append(document.querySelector('#empty').content.cloneNode(true));
    return;
  }
  const others = receipts.filter(r => r.id !== receipt.id && r.origin === receipt.origin);
  const other = others.find(r => r.id === compareId);
  const compare = el('select');
  compare.id = 'compare';
  compare.add(new Option('Single receipt', ''));
  for (const r of others) compare.add(new Option(r.label + ' · ' + dateLabel(r.started), r.id));
  compare.value = other?.id || '';
  compare.disabled = !others.length;
  compare.onchange = () => {compareId = compare.value; render();};
  const bar = el('div', undefined, 'compare-bar');
  const label = el('label', 'Compare with'); label.htmlFor = 'compare';
  bar.append(label, compare);
  detail.append(bar);
  const sheet = el('article', undefined, 'paper');
  detail.append(sheet);
  sheet.append(el('div', receipt.origin, 'eyebrow'), el('h2', other ? receipt.label + ' / ' + other.label : receipt.label));
  const comparisons = other ? [receipt, other] : [receipt];
  for (const r of comparisons) {
    const duration = Math.max(0, Math.round((r.ended - r.started) / 1000));
    const status = r.reason === 'saved' ? '' : ' · stopped when ' + (r.reason === 'navigated' ? 'the page navigated' : 'the tab closed');
    sheet.append(el('p', (other ? r.label + ' · ' : '') + dateLabel(r.started) + ' · ' + duration + 's' + status, 'meta'));
  }
  const network = section(sheet, 'Hosts that responded');
  const hosts = [...new Set(comparisons.flatMap(r => r.hosts.map(h => h.host)))].sort();
  const hostRows = hosts.map(host => {
    const name = host === new URL(receipt.origin).hostname ? host + ' (page host)' : host;
    const values = comparisons.map(r => r.hosts.find(h => h.host === host));
    if (other) return [name, ...values.map((h,i) => h?.count ?? (comparisons[i].overflow ? 'Unknown' : 0))];
    return [name, values[0].count, values[0].types.join(', ')];
  });
  if (hosts.length) network.append(cellTable(other ? ['Hostname', receipt.label, other.label] : ['Hostname', 'Responses', 'Resource types'], hostRows));
  else network.append(el('p', 'No HTTP responses observed during this recording.'));
  network.append(el('p', comparisons.map(r => (other ? r.label + ' · ' : '') + r.total + ' total responses').join('   /   '), 'meta'));
  if (comparisons.some(r => r.overflow)) network.append(el('p', 'The 150-host limit was reached. Totals include additional hosts.'));
  const storage = section(sheet, 'Page storage');
  storage.append(cellTable(['Area', ...comparisons.map(r => r.label)], ['localStorage', 'sessionStorage'].map(area => [area, ...comparisons.map(r => storageNote(r, area))])));
  sheet.append(el('p', 'Hostnames show where responses came from. A hostname alone cannot identify which personal data was sent. Storage shows changes in key names only.', 'fine'));
  const del = el('button', 'Delete receipt', 'link danger');
  del.onclick = async () => {
    if (!confirm('Delete this receipt from this device?')) return;
    await send('delete', {id: receipt.id});
    await load();
  };
  detail.append(del);
}

async function load() {
  try {
    receipts = await send('history');
    render();
  }
  catch (error) { document.querySelector('#message').textContent = error.message; }
}
chrome.storage.onChanged.addListener((changes, area) => { if (area === 'local' && changes.receipts) load(); });
await load();
