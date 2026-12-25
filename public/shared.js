// Helpers for both pages: safe HTML, gentle re-rendering and live updates.

const SILENCE_LIMIT_MS = 25_000;

class SafeHtml {
  constructor(text) {
    this.text = text;
  }
}

const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

function toHtml(value) {
  if (value instanceof SafeHtml) return value.text;
  if (Array.isArray(value)) return value.map(toHtml).join('');
  if (value === null || value === undefined || value === false) return '';
  return String(value).replace(/[&<>"']/g, (c) => ESCAPES[c]);
}

// html`<p>${name}</p>` escapes everything put into it, except other html`` parts.
export function html(strings, ...values) {
  return new SafeHtml(strings.reduce((text, part, i) => text + toHtml(values[i - 1]) + part));
}

// Changes `target` to match the new HTML, but keeps elements that are still
// there, so half-typed text, focus and open <details> survive an update.
// Give an element a data-key when it must not be reused for something else.
export function render(target, safeHtml) {
  const template = document.createElement('template');
  template.innerHTML = safeHtml.text;
  syncChildren(target, template.content);
}

function syncChildren(target, source) {
  const wanted = [...source.childNodes];
  wanted.forEach((node, i) => {
    const existing = target.childNodes[i];
    if (!existing) target.append(node);
    else if (!isSameNode(existing, node)) existing.replaceWith(node);
    else if (node.nodeType === Node.ELEMENT_NODE) syncElement(existing, node);
    else if (existing.nodeValue !== node.nodeValue) existing.nodeValue = node.nodeValue;
  });
  while (target.childNodes.length > wanted.length) target.lastChild.remove();
}

function isSameNode(a, b) {
  return a.nodeName === b.nodeName && a.dataset?.key === b.dataset?.key;
}

function syncElement(target, source) {
  for (const { name } of [...target.attributes]) {
    const openedByUser = target.nodeName === 'DETAILS' && name === 'open';
    if (!source.hasAttribute(name) && !openedByUser) target.removeAttribute(name);
  }
  for (const { name, value } of source.attributes) {
    if (target.getAttribute(name) !== value) target.setAttribute(name, value);
  }
  syncChildren(target, source);
}

// Keeps a live connection, also after the phone has been asleep.
// Calls onState with every update and onConnected with true or false.
// onRefused is called instead of retrying when the server rejects the code.
// Returns a function that ends the connection.
export function connect(url, { onState, onConnected, onRefused = () => {} }) {
  let source = null;
  let lastHeard = 0;
  let stopped = false;

  function stop() {
    stopped = true;
    source?.close();
    clearInterval(watchdog);
    document.removeEventListener('visibilitychange', onVisible);
  }

  function open() {
    source?.close();
    lastHeard = Date.now();
    source = new EventSource(url);
    source.onmessage = (event) => {
      lastHeard = Date.now();
      onConnected(true);
      onState(JSON.parse(event.data));
    };
    source.addEventListener('ping', () => (lastHeard = Date.now()));
    source.onerror = async () => {
      onConnected(false);
      // EventSource hides the reason, so ask again to find out about a wrong code.
      if (source.readyState === EventSource.CLOSED && (await isRefused(url)) && !stopped) {
        stop();
        onRefused();
      }
    };
  }

  function onVisible() {
    if (document.visibilityState === 'visible') open();
  }

  const watchdog = setInterval(() => {
    const isDead = source.readyState === EventSource.CLOSED;
    if (isDead || Date.now() - lastHeard > SILENCE_LIMIT_MS) open();
  }, 3000);
  document.addEventListener('visibilitychange', onVisible);
  open();
  return stop;
}

async function isRefused(url) {
  const abort = new AbortController();
  try {
    return (await fetch(url, { signal: abort.signal })).status === 401;
  } catch {
    return false;
  } finally {
    abort.abort();
  }
}

export const formatPoints = (points) => points.toLocaleString('da-DK');

export const listNames = (names) =>
  new Intl.ListFormat('da', { type: 'conjunction' }).format(names);
