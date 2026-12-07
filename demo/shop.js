const accept = document.querySelector('#accept');
const reject = document.querySelector('#reject');
const reset = document.querySelector('#reset');
const feedback = document.querySelector('#feedback');

async function choose(optional) {
  accept.disabled = reject.disabled = reset.disabled = true;
  try {
    localStorage.setItem('side-a:choice', optional ? 'accept' : 'reject');
    await fetch('/events/choice');
    if (optional) {
      localStorage.setItem('side-a:analytics', 'on');
      sessionStorage.setItem('side-a:listening-session', 'demo');
      const url = new URL('/events/listen', location.origin);
      url.hostname = location.hostname === 'localhost' ? '127.0.0.1' : 'localhost';
      await fetch(url, {mode: 'no-cors', credentials: 'omit'});
    } else {
      localStorage.removeItem('side-a:analytics');
      sessionStorage.removeItem('side-a:listening-session');
    }
    feedback.textContent = optional ? 'All options accepted. Save your receipt.' : 'Optional analytics rejected. Save your receipt.';
  } catch {
    feedback.textContent = 'Could not finish. Check that the local server is running, then reset and retry.';
  } finally { accept.disabled = reject.disabled = reset.disabled = false; }
}
accept.onclick = () => choose(true);
reject.onclick = () => choose(false);
reset.onclick = () => {
  localStorage.removeItem('side-a:choice');
  localStorage.removeItem('side-a:analytics');
  sessionStorage.removeItem('side-a:listening-session');
  feedback.textContent = 'Demo reset. Start a fresh recording.';
};
