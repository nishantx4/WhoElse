# WhoElse

One tab, two consent choices, two privacy receipts. WhoElse records which HTTP hosts responded after you started a recording and how the names of the page’s local and session storage keys changed. You choose when to record. Receipts stay in your browser.

## A quick look

The included record shop gives you two choices to compare. Rejecting sends one request to the page’s host. Accepting also contacts a second local hostname and adds two more storage keys.

![Side A Records demo shop with Reject all and Accept all buttons](demo/demo-shop.webp)

![WhoElse recording popup showing two observed HTTP responses](demo/recording-popup.webp)

![Receipt book comparing responding hosts and storage keys for both consent choices](demo/receipt-comparison.webp)

The shop screenshot is from the running loopback demo. The popup and receipt-book screenshots render the extension’s own UI with fixtures from the integration test. The screenshot below is the native permission prompt from desktop Chrome.

![Chrome’s site-access permission dialog over the WhoElse access page](demo/chrome-permission.webp)

## Install on desktop Chrome

1. Download the repository with **Code → Download ZIP** and extract it into a folder you can keep.
2. Open `chrome://extensions` and turn on **Developer mode**.
3. Click **Load unpacked** and select the **extension** folder containing `manifest.json`.
4. Pin WhoElse from the extensions menu for easy access.

The extension has no build step, account, or backend. Chrome asks for access to HTTP and HTTPS sites when you first click **Start recording**. This allows it to observe responses from hosts other than the page you are visiting. The recorder filters events to the selected tab and time window.

## Try the two-minute demo

From the extracted WhoElse folder, run:

```sh
python3 demo/server.py
```

On Windows, use `py demo/server.py`. Open **http://127.0.0.1:8765/**. If the port is in use, run the same command with `--port 8766` and open the address printed by the server.

1. Click WhoElse, then **Start recording**. Return to the demo and click **Reject all**. When the page confirms your choice, reopen WhoElse, name the receipt “Reject all”, and save.
2. Click **Reset demo**. Start a new recording on the same page, click **Accept all**, and save it as “Accept all”.
3. Open **Receipt book**. With “Accept all” selected, choose “Reject all” under **Compare with**.

| Expected after reset | Reject all | Accept all |
| --- | --- | --- |
| Hosts responding to the choice | 127.0.0.1 | 127.0.0.1 and localhost |
| Local storage keys added | side-a:choice | side-a:choice, side-a:analytics |
| Session storage keys added | None | side-a:listening-session |

The two hostnames both point to your computer. The optional request goes to the same loopback-only server using its second name. The demo doesn’t contact an analytics provider. Reset removes only the demo’s three named keys. Stop the server with Ctrl+C.

## Reading a receipt

- **Network.** Counts HTTP(S) response-start events Chrome exposes for the tab. Cached responses may count. Failed attempts without a response, WebSocket messages, and traffic from before recording are outside the receipt. A host responding does not establish what data it received or who operates it.
- **Storage.** Takes top-level page snapshots at start and manual save. It compares localStorage and sessionStorage key names. Changing the value behind an existing key leaves its name unchanged. Cookies, IndexedDB and iframe storage are outside this version.
- **Scope.** Only one tab records at a time. A full navigation, reload, or tab closure saves a partial receipt. A browser restart clears an unfinished recording. Comparisons require the same origin (scheme, hostname, and port).
- **Local data.** Saves page origins, timing, labels, response counts and types by hostname, and storage-key names. Storage keys and hostnames can contain identifiers. Request paths, query strings, bodies, headers and storage values are excluded. The receipt book keeps the newest 24 receipts. Use **Delete receipt** to remove one.
- **Limits.** Each receipt lists up to 150 hostnames. Additional responses still count toward the total. For storage areas with more than 100 keys, or key names longer than 128 characters, the receipt displays counts and marks the key list as incomplete.

## Development

`extension/worker.js` owns recording state. The popup starts and saves visits. The receipt book compares saved visits. The demo uses the Python standard library.

Run the integration check with Node 22+ and Python 3 on your PATH:

```sh
node --test tests/demo.test.mjs
```

The integration test checks tab isolation, both consent paths, storage differences, worker restart, navigation and deletion with simulated Chrome APIs. A separate Chromium check verified the demo’s one-request and two-request paths and rendered the receipt comparison. The [desktop Chrome run](https://github.com/nishantx4/WhoElse/actions/runs/47781772562) opened the extension from the toolbar and reached the real permission prompt, then timed out waiting for the Reject all response count. The full installed-extension flow has not passed yet.
