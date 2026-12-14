// Tiny UI helpers. Everything is built with DOM nodes + textContent, never innerHTML,
// so a player name like "<script>" can't inject code into the page.

// h("div", { class: "card", onclick: fn }, "text", childNode, ...)
export function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(props || {})) {
    if (value == null || value === false) continue;
    if (key === "class") el.className = value;
    else if (key.startsWith("on")) el.addEventListener(key.slice(2).toLowerCase(), value);
    else if (value === true) el.setAttribute(key, "");
    else el.setAttribute(key, value);
  }
  for (const child of children.flat()) {
    if (child == null || child === false) continue;
    el.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
  return el;
}

const viewEl = document.getElementById("view");
export function show(...nodes) {
  viewEl.replaceChildren(...nodes);
}

let toastTimer;
export function toast(message) {
  const el = document.getElementById("toast");
  el.textContent = message;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.hidden = true; }, 3500);
}

export const fmtRating = (n) => Math.round(Number(n));

// Turns raw database errors into something a human can read.
export function friendlyError(err) {
  const msg = err && err.message ? err.message : String(err);
  if (/duplicate key/i.test(msg)) return "That name already exists.";
  if (/wrong passcode/i.test(msg)) return "Wrong passcode.";
  if (/failed to fetch|networkerror/i.test(msg)) return "Can't reach the server. Check your connection.";
  return msg;
}
