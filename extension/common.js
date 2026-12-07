export async function send(action, fields = {}) {
  const response = await chrome.runtime.sendMessage({action, ...fields});
  if (!response?.ok) throw new Error(response?.error || 'WhoElse could not reach the recorder.');
  return response.data;
}

export function el(tag, text, className) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (className) node.className = className;
  return node;
}

export function dateLabel(time) {
  return new Date(time).toLocaleString(undefined, {month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit'});
}
